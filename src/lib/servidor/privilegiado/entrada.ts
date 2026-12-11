import { randomUUID } from "node:crypto";
import { cookies, headers } from "next/headers";
import { esPinValido } from "@/lib/acceso/pin";
import { COOKIE_HOSPITAL } from "@/lib/acceso/rutas-acceso";
import {
  codigoConForma,
  generarCodigo,
  normalizarCodigo,
  type TipoCodigo,
} from "@/lib/acceso/codigos";
import type { ClienteSupabase } from "@/lib/datos/cookies";
import { clienteServidor } from "@/lib/datos/servidor";
import { huellaEquipo } from "@/lib/servidor/equipo";
import { enVercel, ipDelCliente, origenDeIp } from "@/lib/servidor/origen";
import {
  claveDeIntento,
  descartarUsuarioAnonimo,
  revocarSesion,
  type SesionCanjeada,
} from "./acceso";
import { clientePrivilegiado } from "./cliente";
import { deBytea } from "./credenciales";
import { comoBytea, esFaltaDePimienta, huellaParaBuscar, prehashParaBase } from "./pimienta";

/**
 * Entrada en un equipo nuevo con la clave de servicio (plan técnico de Acceso §3.1, §3.3 y §3.5).
 * Antes de la sesión no hay nadie a quien preguntarle: lo que se comprueba primero es el hospital
 * que este equipo recuerda (cookie httpOnly gd_hospital, solo el código de la dirección fija
 * /h/<código>; la unidad la deriva la base con app.unidad_de_codigo, nunca viaja un id) y el equipo
 * (cookie httpOnly gd_equipo; a la base solo va su SHA-256). Sin hospital, nada.
 *
 * El boleto que la base entrega tras un PIN, una huella o un código correctos NUNCA sale del
 * servidor: se canjea aquí mismo, en la misma petición, por la sesión anónima de este navegador
 * (app.canjear_boleto, que además exige el mismo equipo para el que se emitió).
 */

/** Sujeto del reto de la entrada con huella (sin sesión todavía): 5 min. */
const COOKIE_RETO = "gd_reto_entrada";

const UN_ANIO = 400 * 24 * 60 * 60;
const FORMA_HOSPITAL = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const FORMA_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/**
 * Freno por IP de cada punto público de la entrada, además de los de la base por equipo, por
 * persona y por origen (0815–0828). La IP sale solo de ipDelCliente (src/lib/servidor/origen.ts).
 * Detrás del NAT del hospital comparten IP todos los teléfonos, así que (tercera a quinta auditoría):
 *  - Ventana DESLIZANTE por minuto (app.freno_por_ip, 0825): nada se reinicia de golpe.
 *  - La clave es la del hospital y el origen (IPv4, o el /48 de una IPv6): un hospital no gasta el
 *    freno de otro.
 *  - Primero el hospital (app.origen_de_confianza, 0828): si no existe, «sin hospital» sin escribir
 *    nada. Y si la red es «de confianza» (por ella entraron bien 5 personas distintas en 7 días: la
 *    del hospital), todos los máximos son 10 veces mayores: nadie de fuera la llena.
 *  - En la entrada con PIN y con código cuentan solo los FALLOS, nunca los «ok», y aparte los que
 *    la base COMPROBÓ (había un PIN o un código vigente de esa persona) de los que no (refs que no
 *    existen, gente sin PIN): 300 refs inventadas ya no gastan el freno de los PIN de verdad. La
 *    marca `comprobado` se queda en el servidor; la respuesta a la persona no cambia.
 *  - Sin IP: en producción (Vercel, o ACCESO_EXIGIR_IP=1) no se entra con PIN ni con código ni se
 *    busca (respuesta de configuración: es un problema del servidor, no de la persona). En local y
 *    en las pruebas (sin esa configuración) el freno por IP no se aplica y quedan los de la base.
 * Números (fuera de la red de confianza):
 *  - entrar_con_pin: 150 fallos comprobados en 15 min. El freno fino contra adivinanzas es el de
 *    la base (por persona, origen y unidad, 0828: a lo más 130 PIN comprobados al día desde fuera).
 *  - pin_sin_comprobar y codigo_sin_comprobar: 600 en 15 min (nadie de buena fe los produce).
 *  - codigo_entrada: 100 fallos comprobados en 15 min (revisar y canjear).
 *  - buscar_personas: 200 búsquedas en 2 min. El freno por equipo de la búsqueda está en la base
 *    (app.buscar_personas, ya con el hospital comprobado).
 *  - huella_entrada: 300 en 10 min; direccion_hospital: 600 en 10 min (cada apertura de /h/).
 */
const FRENO_IP = {
  entrar_con_pin: { maximo: 150, ventanaSegundos: 15 * 60, soloFallos: true },
  pin_sin_comprobar: { maximo: 600, ventanaSegundos: 15 * 60, soloFallos: true },
  codigo_entrada: { maximo: 100, ventanaSegundos: 15 * 60, soloFallos: true },
  codigo_sin_comprobar: { maximo: 600, ventanaSegundos: 15 * 60, soloFallos: true },
  buscar_personas: { maximo: 200, ventanaSegundos: 2 * 60, soloFallos: false },
  huella_entrada: { maximo: 300, ventanaSegundos: 10 * 60, soloFallos: false },
  direccion_hospital: { maximo: 600, ventanaSegundos: 10 * 60, soloFallos: false },
} as const;

/** En una red de confianza los máximos se multiplican por esto. */
const POR_CONFIANZA = 10;

type OperacionFrenada = keyof typeof FRENO_IP;

/** ¿Hay que tener la IP del cliente para entrar? En Vercel siempre; fuera, si se pide. */
function ipObligatoria(): boolean {
  return enVercel() || process.env.ACCESO_EXIGIR_IP === "1";
}

/**
 * La clave del freno (HMAC del servidor), o null si sin IP ese freno no se aplica. La IP se agrupa
 * como en la base (IPv4 tal cual, IPv6 por su /48) y va con el hospital si se conoce.
 */
function claveDelFreno(operacion: OperacionFrenada, ip: string | null, hospital?: string) {
  const origen = origenDeIp(ip);
  return origen ? claveDeIntento(operacion, `${hospital ?? "-"}|${origen}`) : null;
}

/** Operaciones cuyo freno lleno se avisa a la jefatura del hospital (app.registrar_freno_ip). */
const SE_AVISA = new Set<OperacionFrenada>([
  "entrar_con_pin",
  "pin_sin_comprobar",
  "codigo_entrada",
  "codigo_sin_comprobar",
  "buscar_personas",
]);

async function frenoPorIp(
  clave: string,
  operacion: OperacionFrenada,
  sumar: boolean,
  confianza: boolean,
) {
  const { maximo, ventanaSegundos } = FRENO_IP[operacion];
  const { data, error } = await clientePrivilegiado()
    .schema("app")
    .rpc("freno_por_ip", {
      p_clave: clave,
      p_maximo: confianza ? maximo * POR_CONFIANZA : maximo,
      p_ventana: `${ventanaSegundos} seconds`,
      p_sumar: sumar,
    });
  if (error) throw new Error(`freno_por_ip falló: ${error.message}`);
  return data === true;
}

/**
 * true si esta IP sigue dentro del freno de esa operación en ese hospital. Las que cuentan todo
 * suman este intento; las de `soloFallos` solo consultan (el fallo lo suma `contarFallo`).
 */
async function dentroDelFreno(
  operacion: OperacionFrenada,
  ip: string | null,
  hospital?: string,
  confianza = false,
) {
  const clave = claveDelFreno(operacion, ip, hospital);
  if (!clave) return true;
  const dentro = await frenoPorIp(clave, operacion, !FRENO_IP[operacion].soloFallos, confianza);
  // Lleno: la jefatura se entera (a lo más un aviso al día; nunca falla hacia arriba).
  if (!dentro && hospital && SE_AVISA.has(operacion))
    await clientePrivilegiado()
      .schema("app")
      .rpc("registrar_freno_ip", { p_hospital: hospital, p_operacion: operacion })
      .then(
        () => undefined,
        () => undefined,
      );
  return dentro;
}

/** Cuenta un fallo en el freno por IP de esa operación (nunca falla hacia arriba). */
async function contarFallo(
  operacion: OperacionFrenada,
  ip: string | null,
  hospital: string,
  confianza: boolean,
) {
  const clave = claveDelFreno(operacion, ip, hospital);
  if (clave) await frenoPorIp(clave, operacion, true, confianza).catch(() => undefined);
}

/**
 * Antes de cualquier freno por IP de la entrada: el hospital existe y si esta red es de confianza
 * (app.origen_de_confianza, 0828). null: el hospital no existe (nada se escribe).
 */
async function confianzaDe(hospital: string, ip: string | null): Promise<boolean | null> {
  const { data, error } = await clientePrivilegiado()
    .schema("app")
    .rpc("origen_de_confianza", { p_hospital: hospital, p_ip: ip as string });
  if (error) falla("origen_de_confianza", error);
  if (data !== "confianza" && data !== "normal") return null;
  return data === "confianza";
}

/** Freno por IP de la dirección fija del hospital (/h/<código>). */
export async function frenoDeLaDireccion(): Promise<boolean> {
  return dentroDelFreno("direccion_hospital", ipDelCliente(await headers()));
}

function opcionesCookie(maxAge: number) {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge,
  };
}

/**
 * Supabase respondió 429 a signInAnonymously: su límite de inicios anónimos por hora (que cuenta la
 * IP de este servidor, no la del teléfono). La persona ve DEMASIADAS_ENTRADAS; la jefatura, el aviso.
 */
export class LimiteDeAnonimos extends Error {
  constructor() {
    super("Límite de inicios anónimos de Supabase");
    this.name = "LimiteDeAnonimos";
  }
}

export function esLimiteDeAnonimos(e: unknown): e is LimiteDeAnonimos {
  return e instanceof LimiteDeAnonimos;
}

/** ¿Es el 429 del límite de inicios anónimos? */
export function esRespuestaDeLimite(error: { status?: number; code?: string } | null): boolean {
  return error?.status === 429 || error?.code === "over_request_rate_limit";
}

/** Apunta el 429 en la bitácora del servicio del boleto o del enlace (nunca falla hacia arriba). */
export async function apuntarLimiteDeAnonimos(de: { boleto?: string; enlace?: string }) {
  await clientePrivilegiado()
    .schema("app")
    .rpc("registrar_limite_anonimos", {
      p_boleto: de.boleto ?? (null as unknown as string),
      p_enlace: de.enlace ?? (null as unknown as string),
    })
    .then(
      () => undefined,
      () => undefined,
    );
}

function falla(que: string, error: { message: string } | null): never {
  throw new Error(`${que} falló: ${error?.message ?? "sin datos"}`);
}

/** Código del hospital con forma válida (minúsculas), o null. */
export function codigoDeHospital(texto: string | null | undefined): string | null {
  const codigo = (texto ?? "").trim().toLowerCase();
  return codigo.length >= 3 && codigo.length <= 40 && FORMA_HOSPITAL.test(codigo) ? codigo : null;
}

/** El hospital que este equipo recuerda (solo el código), o null. */
export async function hospitalRecordado(): Promise<string | null> {
  return codigoDeHospital((await cookies()).get(COOKIE_HOSPITAL)?.value);
}

/** Nombre del hospital de ese código (app.hospital_de_codigo), o null si no es de ninguno. */
export async function nombreDelHospital(codigo: string): Promise<string | null> {
  const limpio = codigoDeHospital(codigo);
  if (!limpio) return null;
  const { data, error } = await clientePrivilegiado()
    .schema("app")
    .rpc("hospital_de_codigo", { p_hospital: limpio });
  if (error) falla("hospital_de_codigo", error);
  return data ?? null;
}

/**
 * Cookie que deja la dirección fija del hospital: solo su código. El QR de la hoja (0816) lleva a
 * la persona y su código en el fragmento (`#p=…&c=…`), que nunca llega al servidor: lo lee la
 * página de /entrada y lo manda por acción de servidor.
 */
export function cookiesDelHospital(hospital: string) {
  return [{ nombre: COOKIE_HOSPITAL, valor: hospital, opciones: opcionesCookie(UN_ANIO) }];
}

/** Hospital, equipo, navegador e IP de esta petición. Sin hospital recordado: null. */
async function contexto() {
  const hospital = await hospitalRecordado();
  if (!hospital) return null;
  const peticion = await headers();
  const equipo = await huellaEquipo(true);
  if (!equipo) return null;
  return {
    hospital,
    equipo,
    navegador: (peticion.get("user-agent") ?? "").slice(0, 512),
    ip: ipDelCliente(peticion),
  };
}

type Contexto = NonNullable<Awaited<ReturnType<typeof contexto>>>;

/**
 * El contexto y, antes de cualquier freno por IP, si el hospital existe y si esta red es de
 * confianza. Sin IP donde es obligatoria, no se sigue (ni se escribe nada).
 */
async function llegada(): Promise<
  { c: Contexto; confianza: boolean } | { falta: "sin_hospital" | "sin_ip" }
> {
  const c = await contexto();
  if (!c) return { falta: "sin_hospital" };
  if (!c.ip && ipObligatoria()) return { falta: "sin_ip" };
  const confianza = await confianzaDe(c.hospital, c.ip);
  if (confianza === null) return { falta: "sin_hospital" };
  return { c, confianza };
}

// ── Búsqueda de nombre ───────────────────────────────────────────────────────

export interface Coincidencia {
  ref: string;
  nombre: string;
  grupo: string;
  detalle: string | null;
}

export type ResultadoBusqueda =
  | { ok: true; personas: Coincidencia[] }
  | { ok: false; motivo: "sin_hospital" | "demasiadas" | "espera" | "error" };

/** Desde 3 letras, hasta 6 coincidencias del hospital de este equipo; nunca la lista completa. */
export async function buscarPersonas(texto: string): Promise<ResultadoBusqueda> {
  const l = await llegada();
  if ("falta" in l) return { ok: false, motivo: l.falta === "sin_ip" ? "error" : "sin_hospital" };
  const { c, confianza } = l;
  // Lleno el de la IP: esperar un minuto, no el resto del día. (El de cada equipo está en la base.)
  if (!(await dentroDelFreno("buscar_personas", c.ip, c.hospital, confianza)))
    return { ok: false, motivo: "espera" };
  const { data, error } = await clientePrivilegiado()
    .schema("app")
    .rpc("buscar_personas", {
      p_hospital: c.hospital,
      p_texto: texto.slice(0, 120),
      p_equipo: c.equipo,
    });
  if (error) return { ok: false, motivo: error.code === "54000" ? "demasiadas" : "error" };
  return {
    ok: true,
    personas: (data ?? []).map((p) => ({
      ref: p.ref,
      nombre: p.nombre,
      grupo: p.grupo,
      detalle: p.detalle,
    })),
  };
}

// ── Canje del boleto (nunca sale de aquí) ────────────────────────────────────

export interface Canje {
  sesion: SesionCanjeada;
  /** Cliente con la sesión nueva de este navegador (sus cookies ya van en la respuesta). */
  cliente: ClienteSupabase;
}

/**
 * Sesión anónima nueva para este navegador y canje del boleto con ella. La sesión anterior de este
 * navegador (si la había) se cierra si es del mismo servicio. Null si el boleto ya no sirve.
 */
async function canjear(boleto: string, equipo: string, recordar: boolean): Promise<Canje | null> {
  const cliente = await clienteServidor();
  const { data: previas } = await cliente.auth.getClaims().catch(() => ({ data: null }));
  const anterior = previas?.claims?.is_anonymous ? (previas.claims.sub as string) : null;
  const { data: alta, error: errorAlta } = await cliente.auth.signInAnonymously();
  if (esRespuestaDeLimite(errorAlta)) {
    await apuntarLimiteDeAnonimos({ boleto });
    throw new LimiteDeAnonimos();
  }
  if (errorAlta || !alta.user) falla("signInAnonymously", errorAlta);
  const { data, error } = await clientePrivilegiado().schema("app").rpc("canjear_boleto", {
    p_boleto: boleto,
    p_usuario: alta.user.id,
    p_recordar: recordar,
    p_equipo: equipo,
  });
  if (error || !data) {
    await descartarUsuarioAnonimo(alta.user.id).catch(() => undefined);
    await cliente.auth.signOut({ scope: "local" }).catch(() => undefined);
    if (error?.code === "28000") return null;
    falla("canjear_boleto", error);
  }
  if (anterior && anterior !== data.id)
    await revocarSesion(anterior, data.id).catch(() => undefined);
  return { sesion: data, cliente };
}

// ── Nombre + PIN ─────────────────────────────────────────────────────────────

/**
 * «frenado»: PIN equivocado desde un origen (IP o equipo) frenado para esa persona (0825); no cuenta
 * contra ella. `pausadoHasta`: cuándo se puede probar otra vez desde ahí.
 * «en_espera»: desde ese origen todavía no le toca otro intento; NO se comprobó el PIN (0825).
 * «configuracion»: la clave de los PIN del servidor falta o no es con la que se guardó el PIN (0824).
 */
export type ResultadoEntrada =
  | "ok"
  | "incorrecto"
  | "pausado"
  | "apagado"
  | "terminado"
  | "tope_hospital"
  | "demasiados"
  | "frenado"
  | "en_espera"
  | "configuracion"
  | "sin_hospital";

export interface Entrada {
  resultado: ResultadoEntrada;
  pausadoHasta: string | null;
  canje: Canje | null;
}

/**
 * Lo que cuenta como fallo en el freno por IP del servidor: solo un PIN COMPROBADO y equivocado
 * (cuarta auditoría, F). «en_espera», «pausado» y «apagado» no comprueban nada: si contaran, cien
 * peticiones baratas dejarían al hospital entero en «Demasiados intentos».
 */
const FALLOS_DE_PIN = new Set<ResultadoEntrada>(["incorrecto", "frenado"]);

const ENTRADAS: readonly string[] = [
  "ok",
  "incorrecto",
  "pausado",
  "apagado",
  "terminado",
  "tope_hospital",
  "demasiados",
  "frenado",
  "en_espera",
  "configuracion",
];

/**
 * Nombre (la `ref` de la búsqueda) + PIN de 6 en un equipo nuevo. Freno por IP aquí y por equipo y
 * unidad en la base; el PIN va como prehash con la pimienta. Solo con «ok» se crea la sesión.
 */
export async function entrarConPin(ref: string, pin: string, recordar = true): Promise<Entrada> {
  const l = await llegada();
  if ("falta" in l)
    return {
      resultado: l.falta === "sin_ip" ? "configuracion" : "sin_hospital",
      pausadoHasta: null,
      canje: null,
    };
  const { c, confianza } = l;
  if (
    !(await dentroDelFreno("entrar_con_pin", c.ip, c.hospital, confianza)) ||
    !(await dentroDelFreno("pin_sin_comprobar", c.ip, c.hospital, confianza))
  )
    return { resultado: "demasiados", pausadoHasta: null, canje: null };
  // Una ref o un PIN con forma inválida responden igual y en el mismo tiempo que un PIN
  // incorrecto: se comprueba en la base como alguien que no existe (bcrypt ficticio, sin atajo).
  const conForma = FORMA_UUID.test(ref) && esPinValido(pin);
  const persona = conForma ? ref : randomUUID();
  let prehash: string;
  try {
    prehash = prehashParaBase(persona, conForma ? pin : "000000");
  } catch (e) {
    // Sin la clave de los PIN no hay nada que comprobar: no es un intento fallido de nadie.
    if (esFaltaDePimienta(e))
      return { resultado: "configuracion", pausadoHasta: null, canje: null };
    throw e;
  }
  const { data, error } = await clientePrivilegiado()
    .schema("app")
    .rpc("entrar_con_pin", {
      p_hospital: c.hospital,
      p_persona: persona,
      p_prehash: prehash,
      p_equipo: c.equipo,
      p_navegador: c.navegador,
      p_ip: c.ip as string,
    });
  if (error?.code === "54000") return { resultado: "demasiados", pausadoHasta: null, canje: null };
  const fila = (Array.isArray(data) ? data[0] : data) as {
    resultado?: string;
    boleto?: string | null;
    pausado_hasta?: string | null;
    comprobado?: boolean | null;
  } | null;
  if (error || !fila?.resultado || !ENTRADAS.includes(fila.resultado))
    falla("entrar_con_pin", error);
  const resultado = fila.resultado as ResultadoEntrada;
  // `comprobado` (hubo un PIN contra el cual comparar) decide el freno; nunca sale de aquí.
  if (FALLOS_DE_PIN.has(resultado))
    await contarFallo(
      fila.comprobado ? "entrar_con_pin" : "pin_sin_comprobar",
      c.ip,
      c.hospital,
      confianza,
    );
  if (resultado !== "ok" || !fila.boleto)
    return { resultado, pausadoHasta: fila.pausado_hasta ?? null, canje: null };
  const canje = await canjear(fila.boleto, c.equipo, recordar);
  return canje
    ? { resultado: "ok", pausadoHasta: null, canje }
    : { resultado: "incorrecto", pausadoHasta: null, canje: null };
}

// ── Códigos de un solo uso (0816: atados a la persona) ───────────────────────

export type ResultadoCodigo =
  | "ok"
  | "incorrecto"
  | "anulado"
  | "vencido"
  | "usado"
  | "demasiados"
  | "configuracion"
  | "sin_hospital";

const RESULTADOS_CODIGO: readonly string[] = [
  "ok",
  "incorrecto",
  "anulado",
  "vencido",
  "usado",
  "configuracion",
];

export interface RevisionCodigo {
  resultado: ResultadoCodigo;
  nombre: string | null;
  tipo: TipoCodigo | null;
  /** Con «incorrecto»: intentos que le quedan a esa persona (1–4). */
  restantes: number | null;
}

/**
 * La persona (la `ref` de la búsqueda o la del QR) y la huella del código escrito. Una ref o un
 * código con forma inválida van igual a la base (como alguien que no existe, o como un código
 * equivocado): misma respuesta, mismo trabajo y el intento cuenta.
 */
function personaYHuella(ref: string, texto: string) {
  const persona = FORMA_UUID.test(ref) ? ref.toLowerCase() : randomUUID();
  const escrito = normalizarCodigo(texto);
  const codigo = codigoConForma(escrito) ? escrito : generarCodigo();
  try {
    return { persona, huella: comoBytea(huellaParaBuscar(codigo)) };
  } catch (e) {
    // Sin la clave de los PIN no se puede buscar ningún código (y no cuenta como fallo).
    if (esFaltaDePimienta(e)) return null;
    throw e;
  }
}

/** Lo que cuenta como fallo de código en el freno por IP (adivinar da «incorrecto» o «anulado»). */
const FALLOS_DE_CODIGO = new Set<ResultadoCodigo>(["incorrecto", "anulado"]);

/** Los dos frenos por IP de los códigos (los comprobados y los que no) tienen lugar. */
async function dentroDelDeCodigo(c: Contexto, confianza: boolean) {
  return (
    (await dentroDelFreno("codigo_entrada", c.ip, c.hospital, confianza)) &&
    (await dentroDelFreno("codigo_sin_comprobar", c.ip, c.hospital, confianza))
  );
}

/** Un código equivocado: al freno de los comprobados (había un código vigente) o al otro. */
async function contarFalloDeCodigo(
  c: Contexto,
  confianza: boolean,
  comprobado: boolean | null | undefined,
) {
  await contarFallo(
    comprobado ? "codigo_entrada" : "codigo_sin_comprobar",
    c.ip,
    c.hospital,
    confianza,
  );
}

function aResultado(valor: string | undefined): ResultadoCodigo {
  return (valor && RESULTADOS_CODIGO.includes(valor) ? valor : "incorrecto") as ResultadoCodigo;
}

/** «Hola, [nombre]» antes de gastar el código (no lo gasta; un código equivocado sí cuenta). */
export async function revisarCodigo(ref: string, texto: string): Promise<RevisionCodigo> {
  const nada = (resultado: ResultadoCodigo): RevisionCodigo => ({
    resultado,
    nombre: null,
    tipo: null,
    restantes: null,
  });
  const l = await llegada();
  if ("falta" in l) return nada(l.falta === "sin_ip" ? "configuracion" : "sin_hospital");
  const { c, confianza } = l;
  if (!(await dentroDelDeCodigo(c, confianza))) return nada("demasiados");
  const buscado = personaYHuella(ref, texto);
  if (!buscado) return nada("configuracion");
  const { persona, huella } = buscado;
  const { data, error } = await clientePrivilegiado().schema("app").rpc("revisar_codigo", {
    p_hospital: c.hospital,
    p_persona: persona,
    p_huella: huella,
    p_equipo: c.equipo,
  });
  if (error?.code === "54000") return nada("demasiados");
  const fila = (Array.isArray(data) ? data[0] : data) as {
    resultado?: string;
    nombre?: string | null;
    tipo?: string | null;
    restantes?: number | null;
    comprobado?: boolean | null;
  } | null;
  if (error || !fila?.resultado) falla("revisar_codigo", error);
  const resultado = aResultado(fila.resultado);
  if (FALLOS_DE_CODIGO.has(resultado)) await contarFalloDeCodigo(c, confianza, fila.comprobado);
  return {
    resultado,
    nombre: resultado === "ok" ? (fila.nombre ?? null) : null,
    tipo: fila.tipo === "alta" || fila.tipo === "pin" ? fila.tipo : null,
    restantes: resultado === "incorrecto" ? (fila.restantes ?? null) : null,
  };
}

export interface EntradaConCodigo {
  resultado: ResultadoCodigo;
  tipo: TipoCodigo | null;
  persona: string | null;
  restantes: number | null;
  canje: Canje | null;
}

/** Tras «Hola»: gasta el código y crea la sesión de este navegador (origen 'codigo'). */
export async function entrarConCodigo(ref: string, texto: string): Promise<EntradaConCodigo> {
  const nada = (resultado: ResultadoCodigo, restantes: number | null = null): EntradaConCodigo => ({
    resultado,
    tipo: null,
    persona: null,
    restantes,
    canje: null,
  });
  const l = await llegada();
  if ("falta" in l) return nada(l.falta === "sin_ip" ? "configuracion" : "sin_hospital");
  const { c, confianza } = l;
  if (!(await dentroDelDeCodigo(c, confianza))) return nada("demasiados");
  const buscado = personaYHuella(ref, texto);
  if (!buscado) return nada("configuracion");
  const { persona, huella } = buscado;
  const { data, error } = await clientePrivilegiado()
    .schema("app")
    .rpc("canjear_codigo", {
      p_hospital: c.hospital,
      p_persona: persona,
      p_huella: huella,
      p_equipo: c.equipo,
      p_navegador: c.navegador,
      p_ip: c.ip as string,
    });
  if (error?.code === "54000") return nada("demasiados");
  const fila = (Array.isArray(data) ? data[0] : data) as {
    resultado?: string;
    persona?: string | null;
    tipo?: string | null;
    boleto?: string | null;
    restantes?: number | null;
    comprobado?: boolean | null;
  } | null;
  if (error || !fila?.resultado) falla("canjear_codigo", error);
  const resultado = aResultado(fila.resultado);
  if (FALLOS_DE_CODIGO.has(resultado)) await contarFalloDeCodigo(c, confianza, fila.comprobado);
  if (resultado !== "ok" || !fila.boleto || !fila.persona)
    return nada(resultado === "ok" ? "incorrecto" : resultado, fila.restantes ?? null);
  const canje = await canjear(fila.boleto, c.equipo, true);
  if (!canje) return nada("usado");
  const tipo = fila.tipo === "pin" ? "pin" : "alta";
  return { resultado: "ok", tipo, persona: fila.persona, restantes: null, canje };
}

// ── Huella o cara en un equipo nuevo (passkey reconocible) ───────────────────

/** Sujeto del reto de la entrada con huella: uuid al azar en una cookie httpOnly de 5 min. */
export async function sujetoDeEntrada(crear: boolean): Promise<string | null> {
  if (!(await hospitalRecordado())) return null;
  const almacen = await cookies();
  const actual = almacen.get(COOKIE_RETO)?.value ?? "";
  if (FORMA_UUID.test(actual) && !crear) return actual;
  if (!crear) return null;
  const nuevo = randomUUID();
  almacen.set(COOKIE_RETO, nuevo, opcionesCookie(5 * 60));
  return nuevo;
}

/**
 * La llave de esa credencial si es de una persona del hospital de este equipo (para verificar).
 * Pasa por el freno por IP: sin lugar, null (como una credencial que no es de nadie).
 */
export async function personaDeCredencial(credencial: string) {
  const hospital = await hospitalRecordado();
  if (!hospital || credencial.length > 1024) return null;
  if (!(await dentroDelFreno("huella_entrada", ipDelCliente(await headers()), hospital)))
    return null;
  const { data, error } = await clientePrivilegiado()
    .schema("app")
    .rpc("persona_de_credencial", { p_hospital: hospital, p_credencial: credencial });
  if (error) falla("persona_de_credencial", error);
  const fila = data?.[0];
  if (!fila) return null;
  return {
    personaId: fila.personal_id,
    llave: deBytea(fila.llave_publica as unknown as string),
    contador: Number(fila.contador),
    transportes: fila.transportes ?? [],
    manejador: fila.manejador ? deBytea(fila.manejador as unknown as string) : null,
  };
}

export type ResultadoPasskey = "ok" | "no_valida" | "terminado" | "sin_hospital";

/**
 * Tras verificar la firma (src/lib/servidor/passkeys.ts) con lo de personaDeCredencial: guarda el
 * contador, emite el boleto y lo canjea aquí mismo.
 */
export async function entrarConPasskey(
  credencial: string,
  contador: number,
): Promise<{ resultado: ResultadoPasskey; canje: Canje | null }> {
  const c = await contexto();
  if (!c) return { resultado: "sin_hospital", canje: null };
  const { data, error } = await clientePrivilegiado()
    .schema("app")
    .rpc("entrar_con_passkey", {
      p_hospital: c.hospital,
      p_credencial: credencial,
      p_contador: contador,
      p_equipo: c.equipo,
      p_navegador: c.navegador,
      p_ip: c.ip as string,
    });
  const fila = (Array.isArray(data) ? data[0] : data) as {
    resultado?: string;
    boleto?: string | null;
  } | null;
  if (error || !fila?.resultado) falla("entrar_con_passkey", error);
  if (fila.resultado !== "ok" || !fila.boleto)
    return { resultado: fila.resultado === "terminado" ? "terminado" : "no_valida", canje: null };
  const canje = await canjear(fila.boleto, c.equipo, true);
  return canje ? { resultado: "ok", canje } : { resultado: "no_valida", canje: null };
}
