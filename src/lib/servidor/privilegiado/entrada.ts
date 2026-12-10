import { randomUUID } from "node:crypto";
import { cookies, headers } from "next/headers";
import { esPinValido } from "@/lib/acceso/pin";
import { COOKIE_HOSPITAL } from "@/lib/acceso/rutas-acceso";
import { normalizarCodigo, tipoPorLargo, type TipoCodigo } from "@/lib/acceso/codigos";
import type { ClienteSupabase } from "@/lib/datos/cookies";
import { clienteServidor } from "@/lib/datos/servidor";
import { huellaEquipo } from "@/lib/servidor/equipo";
import { ipDelCliente } from "@/lib/servidor/origen";
import {
  claveDeIntento,
  descartarUsuarioAnonimo,
  registrarIntento,
  revocarSesion,
  type SesionCanjeada,
} from "./acceso";
import { clientePrivilegiado } from "./cliente";
import { deBytea } from "./credenciales";
import { comoBytea, huellaParaBuscar, prehashParaBase } from "./pimienta";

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

/** Código de la hoja que trajo el QR (/h/<código>?c=…): 10 min, solo para «Hola, …». */
export const COOKIE_CODIGO_QR = "gd_codigo";
/** Sujeto del reto de la entrada con huella (sin sesión todavía): 5 min. */
const COOKIE_RETO = "gd_reto_entrada";

const UN_ANIO = 400 * 24 * 60 * 60;
const FORMA_HOSPITAL = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const FORMA_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/**
 * Freno por IP de cada punto público de la entrada, además del de la base por equipo y por unidad
 * (que un atacante esquiva cambiando de cookie de equipo, pero no de IP). La IP sale solo de
 * ipDelCliente (src/lib/servidor/origen.ts); detrás del NAT del hospital comparten IP muchos
 * teléfonos, por eso los máximos son holgados para el cambio de turno.
 */
const FRENO_IP = {
  entrar_con_pin: { maximo: 60, ventanaSegundos: 10 * 60 },
  codigo_entrada: { maximo: 60, ventanaSegundos: 10 * 60 },
  buscar_personas: { maximo: 300, ventanaSegundos: 10 * 60 },
  huella_entrada: { maximo: 60, ventanaSegundos: 10 * 60 },
  direccion_hospital: { maximo: 120, ventanaSegundos: 10 * 60 },
} as const;

/** true si esta IP sigue dentro del freno de esa operación (y cuenta el intento). */
async function dentroDelFreno(operacion: keyof typeof FRENO_IP, ip: string | null) {
  const { maximo, ventanaSegundos } = FRENO_IP[operacion];
  return registrarIntento(claveDeIntento(operacion, ip), maximo, ventanaSegundos);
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

/** Cookies que deja la dirección fija del hospital: su código y, si vino en el QR, el de la hoja. */
export function cookiesDelHospital(hospital: string, codigoQr: string | null) {
  const lista = [{ nombre: COOKIE_HOSPITAL, valor: hospital, opciones: opcionesCookie(UN_ANIO) }];
  const codigo = codigoQr ? normalizarCodigo(codigoQr) : "";
  if (tipoPorLargo(codigo) === "alta")
    lista.push({ nombre: COOKIE_CODIGO_QR, valor: codigo, opciones: opcionesCookie(10 * 60) });
  return lista;
}

/** El código de la hoja que trajo el QR (y se olvida: sirve una vez). */
export async function tomarCodigoDelQr(): Promise<string | null> {
  const almacen = await cookies();
  const codigo = normalizarCodigo(almacen.get(COOKIE_CODIGO_QR)?.value ?? "");
  try {
    almacen.delete(COOKIE_CODIGO_QR);
  } catch {
    // Server Component: no puede borrar; la cookie vence sola a los 10 min.
  }
  return tipoPorLargo(codigo) === "alta" ? codigo : null;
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

// ── Búsqueda de nombre ───────────────────────────────────────────────────────

export interface Coincidencia {
  ref: string;
  nombre: string;
  grupo: string;
  detalle: string | null;
}

export type ResultadoBusqueda =
  | { ok: true; personas: Coincidencia[] }
  | { ok: false; motivo: "sin_hospital" | "demasiadas" | "error" };

/** Desde 3 letras, hasta 6 coincidencias del hospital de este equipo; nunca la lista completa. */
export async function buscarPersonas(texto: string): Promise<ResultadoBusqueda> {
  const c = await contexto();
  if (!c) return { ok: false, motivo: "sin_hospital" };
  if (!(await dentroDelFreno("buscar_personas", c.ip))) return { ok: false, motivo: "demasiadas" };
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

export type ResultadoEntrada =
  | "ok"
  | "incorrecto"
  | "pausado"
  | "apagado"
  | "terminado"
  | "tope_hospital"
  | "demasiados"
  | "sin_hospital";

export interface Entrada {
  resultado: ResultadoEntrada;
  pausadoHasta: string | null;
  canje: Canje | null;
}

const ENTRADAS: readonly string[] = [
  "ok",
  "incorrecto",
  "pausado",
  "apagado",
  "terminado",
  "tope_hospital",
];

/**
 * Nombre (la `ref` de la búsqueda) + PIN de 6 en un equipo nuevo. Freno por IP aquí y por equipo y
 * unidad en la base; el PIN va como prehash con la pimienta. Solo con «ok» se crea la sesión.
 */
export async function entrarConPin(ref: string, pin: string, recordar = true): Promise<Entrada> {
  const c = await contexto();
  if (!c) return { resultado: "sin_hospital", pausadoHasta: null, canje: null };
  if (!(await dentroDelFreno("entrar_con_pin", c.ip)))
    return { resultado: "demasiados", pausadoHasta: null, canje: null };
  // Una ref o un PIN con forma inválida responden igual y en el mismo tiempo que un PIN
  // incorrecto: se comprueba en la base como alguien que no existe (bcrypt ficticio, sin atajo).
  const conForma = FORMA_UUID.test(ref) && esPinValido(pin);
  const persona = conForma ? ref : randomUUID();
  const { data, error } = await clientePrivilegiado()
    .schema("app")
    .rpc("entrar_con_pin", {
      p_hospital: c.hospital,
      p_persona: persona,
      p_prehash: prehashParaBase(persona, conForma ? pin : "000000"),
      p_equipo: c.equipo,
      p_navegador: c.navegador,
      p_ip: c.ip as string,
    });
  if (error?.code === "54000") return { resultado: "demasiados", pausadoHasta: null, canje: null };
  const fila = (Array.isArray(data) ? data[0] : data) as {
    resultado?: string;
    boleto?: string | null;
    pausado_hasta?: string | null;
  } | null;
  if (error || !fila?.resultado || !ENTRADAS.includes(fila.resultado))
    falla("entrar_con_pin", error);
  const resultado = fila.resultado as ResultadoEntrada;
  if (resultado !== "ok" || !fila.boleto)
    return { resultado, pausadoHasta: fila.pausado_hasta ?? null, canje: null };
  const canje = await canjear(fila.boleto, c.equipo, recordar);
  return canje
    ? { resultado: "ok", pausadoHasta: null, canje }
    : { resultado: "incorrecto", pausadoHasta: null, canje: null };
}

// ── Códigos de un solo uso ───────────────────────────────────────────────────

export type ResultadoCodigo =
  "ok" | "no_valido" | "vencido" | "usado" | "demasiados" | "sin_hospital";

export interface RevisionCodigo {
  resultado: ResultadoCodigo;
  nombre: string | null;
  tipo: TipoCodigo | null;
}

/** El código escrito, normalizado, y su huella; null si no tiene la forma de ninguno. */
function codigoEscrito(texto: string, tipo: TipoCodigo | null) {
  const codigo = normalizarCodigo(texto);
  const porLargo = tipoPorLargo(codigo);
  if (!porLargo || (tipo && porLargo !== tipo)) return null;
  return comoBytea(huellaParaBuscar(codigo));
}

/** «Hola, [nombre]» antes de gastar el código (no lo gasta). */
export async function revisarCodigo(
  texto: string,
  tipo: TipoCodigo | null,
): Promise<RevisionCodigo> {
  const c = await contexto();
  if (!c) return { resultado: "sin_hospital", nombre: null, tipo: null };
  if (!(await dentroDelFreno("codigo_entrada", c.ip)))
    return { resultado: "demasiados", nombre: null, tipo: null };
  const huella = codigoEscrito(texto, tipo);
  if (!huella) return { resultado: "no_valido", nombre: null, tipo: null };
  const { data, error } = await clientePrivilegiado()
    .schema("app")
    .rpc("revisar_codigo", { p_hospital: c.hospital, p_huella: huella, p_equipo: c.equipo });
  if (error?.code === "54000") return { resultado: "demasiados", nombre: null, tipo: null };
  const fila = (Array.isArray(data) ? data[0] : data) as {
    resultado?: string;
    nombre?: string | null;
    tipo?: string | null;
  } | null;
  if (error || !fila?.resultado) falla("revisar_codigo", error);
  const resultado = (
    ["ok", "vencido", "usado"].includes(fila.resultado) ? fila.resultado : "no_valido"
  ) as ResultadoCodigo;
  return {
    resultado,
    nombre: resultado === "ok" ? (fila.nombre ?? null) : null,
    tipo: fila.tipo === "alta" || fila.tipo === "pin" ? fila.tipo : null,
  };
}

export interface EntradaConCodigo {
  resultado: ResultadoCodigo;
  tipo: TipoCodigo | null;
  persona: string | null;
  canje: Canje | null;
}

/** «Sí, soy yo»: gasta el código y crea la sesión de este navegador (origen 'codigo'). */
export async function entrarConCodigo(texto: string, tipo: TipoCodigo): Promise<EntradaConCodigo> {
  const nada = (resultado: ResultadoCodigo): EntradaConCodigo => ({
    resultado,
    tipo: null,
    persona: null,
    canje: null,
  });
  const c = await contexto();
  if (!c) return nada("sin_hospital");
  if (!(await dentroDelFreno("codigo_entrada", c.ip))) return nada("demasiados");
  const huella = codigoEscrito(texto, tipo);
  if (!huella) return nada("no_valido");
  const { data, error } = await clientePrivilegiado()
    .schema("app")
    .rpc("canjear_codigo", {
      p_hospital: c.hospital,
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
  } | null;
  if (error || !fila?.resultado) falla("canjear_codigo", error);
  if (fila.resultado !== "ok" || !fila.boleto || !fila.persona)
    return nada(
      (["vencido", "usado"].includes(fila.resultado)
        ? fila.resultado
        : "no_valido") as ResultadoCodigo,
    );
  const canje = await canjear(fila.boleto, c.equipo, true);
  if (!canje) return nada("no_valido");
  return { resultado: "ok", tipo, persona: fila.persona, canje };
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
  if (!(await dentroDelFreno("huella_entrada", ipDelCliente(await headers())))) return null;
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
