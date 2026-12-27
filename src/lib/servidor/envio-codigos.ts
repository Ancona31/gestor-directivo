"use server";

import { headers } from "next/headers";
import { refresh } from "next/cache";
import { recibeCodigo } from "@/lib/acceso/accesos-jefatura";
import { formatearCodigo, type TipoCodigo } from "@/lib/acceso/codigos";
import type { GrupoColegiada } from "@/lib/acceso/colegiada";
import { esReferencia, MAXIMO_EMPRESA } from "@/lib/acceso/proveedor";
import {
  mensajeParaCompartir,
  revisarTelefono,
  telefonoLegible,
} from "@/lib/acceso/mensaje-codigo";
import type { TelefonoVisto } from "@/lib/acceso/guardado-datos";
import { leerLoQueSuplen } from "@/lib/datos/agenda";
import { leerZonaDeLaUnidad } from "@/lib/datos/censo/zona";
import type { ClienteSupabase } from "@/lib/datos/cookies";
import { periodoDeFuera } from "@/lib/dominio/agenda";
import { fechaEn } from "@/lib/dominio/fechas";
import { guardarTelefono } from "@/lib/datos/jefatura/datos-personas";
import type { Choque } from "@/lib/dominio/guardado";
import type { Proteccion } from "@/lib/dominio/guardado-personas";
import { leer, NO_SE_PUDO_COMPROBAR, SIN_COMPROBAR, SIN_LEER } from "@/lib/acceso/sin-comprobar";
import { clienteServidor } from "@/lib/datos/servidor";
import { agregarPersonas, type PersonaAgregada } from "@/lib/servidor/codigos-jefatura";
import { agregarALaColegiada, type PersonaDeLaHoja } from "@/lib/servidor/colegiada";
import { origenPublico } from "@/lib/servidor/origen";
import { agregarProveedores, type ProveedorAgregado } from "@/lib/servidor/proveedores";
import { comprobarCodigosParaModerador } from "@/lib/servidor/privilegiado/codigos-colegiada";
import { CODIGO_SIN_CLAVE } from "@/lib/acceso/configuracion-acceso";
import { codigosParaJefatura, SIN_CLAVE } from "@/lib/servidor/privilegiado/pimienta";
import {
  abrirSelloParaQuienEnvia,
  abrirSellosParaQuienEnvia,
  duenoDelSello,
  sellarCodigo,
  type DuenoSello,
} from "@/lib/servidor/privilegiado/sello-codigo";
import {
  estadoDelEnvio,
  mandarCodigoPorTelegram,
  telegramConfigurado,
  type EstadoTelegram,
} from "@/lib/servidor/privilegiado/telegram-codigos";

/**
 * Mandar y compartir los códigos de Acceso (0816; maqueta acceso-telegram.html, secciones 1, 3, 4 y
 * 5). Lo usan Jefatura › Accesos (jefe y suplente, su gente de Piso) y /colegiada (el moderador,
 * su colegiada): las mismas acciones; la base decide a quién puede tocar cada uno (42501 si no).
 *
 * Sin ids libres: cada acción corre con la sesión de quien llama; los códigos los genera el
 * servidor solo tras comprobar que esa sesión es la de la jefatura o la de un moderador
 * (codigosParaJefatura / codigosParaModerador), y la base vuelve a comprobar la persona. El
 * teléfono completo solo lo lee el servidor (app.telefono_de, con la sesión de quien llama) para
 * mandarlo a Telegram; a la pantalla solo vuelve tapado («···· 0177») salvo en la ficha
 * (leerTelefono).
 *
 * El código en claro: en el alta en bloque, una vez (para la hoja y «Compartir»); al mandar uno
 * suelto, solo si no se entregó por Telegram o si se pidió compartirlo a mano. Para «No le llegó:
 * ver el código» y «Compartir» después, la pantalla guarda un sello cifrado (sello-codigo.ts) que
 * solo el servidor abre, y solo para la jefatura o el moderador vigentes.
 */

/**
 * Estado del envío de un código:
 * - los de la bitácora para Telegram: 'pendiente' (mandado, sin confirmar), 'entregado',
 *   'sin_telegram', 'fallo', 'sin_saldo';
 * - 'no_configurado': no hay TELEGRAM_GATEWAY_TOKEN; 'sin_telefono': la persona no tiene teléfono;
 *   'telefono_sin_leer': no se pudo leer si tiene; 'no_pedido': se pidió compartirlo a mano. En esos
 *   cuatro no se intentó nada (no van a la bitácora).
 */
export type EstadoEnvioCodigo =
  EstadoTelegram | "no_configurado" | "sin_telefono" | "telefono_sin_leer" | "no_pedido";

/** Los 10 números, null si no tiene, o `SIN_LEER`. */
type TelefonoLeido = string | null | typeof SIN_LEER;

export interface CodigoMandado {
  personaId: string;
  tipo: TipoCodigo;
  venceEn: string;
  estado: EstadoEnvioCodigo;
  /** «···· 0177», o null sin teléfono. */
  telefonoTapado: string | null;
  /** «0000»: solo si no llegó por Telegram (o no se intentó). Si no, verCodigoEnviado. */
  codigo: string | null;
  /** Para verCodigoEnviado y mensajeParaCompartirCodigo. Opaco: la pantalla no lo puede leer. */
  sello: string;
}

export interface EnvioRepetido {
  personaId: string;
  estado: EstadoEnvioCodigo;
  /** «···· 0177», o null sin teléfono (o sin poder leerlo). */
  telefonoTapado: string | null;
}

type Hecho = { ok: true } | { ok: false; error: string };

const SIN_PERMISO = "Tu sesión terminó o no puedes hacer esto. Vuelve a entrar.";
const NO_SE_PUDO = "No se pudo. Vuelve a intentarlo.";
const INTENTOS_23505 = 3;
/** Envíos a Telegram a la vez en un alta en bloque. */
const ENVIOS_A_LA_VEZ = 4;

function tapado(telefono: TelefonoLeido): string | null {
  return telefono && telefono !== SIN_LEER ? `···· ${telefono.slice(-4)}` : null;
}

function mensajeDeError(error: { code?: string; message?: string } | null): string {
  if (!error) return NO_SE_PUDO;
  if (error.code === "42501")
    return /huella/i.test(error.message ?? "")
      ? "Confirma con tu huella o cara."
      : "Solo el jefe, su suplente o el moderador, para alguien a su cargo.";
  if (error.code === "23505") return "Ese teléfono ya es de otra persona del servicio.";
  if (error.code === "22023") {
    const m = error.message ?? "";
    if (/PIN/.test(m))
      return "Ya creó su PIN. Si lo olvidó, mándale un código para crear uno nuevo.";
    if (/teléfono|Renglón|Persona \d/i.test(m)) return m;
    return "Revisa los datos: hay algo que no es válido.";
  }
  return NO_SE_PUDO;
}

/** El teléfono completo de esa persona (con la sesión de quien llama), o null. */
async function telefonoDe(cliente: ClienteSupabase, personaId: string): Promise<string | null> {
  const { data, error } = await cliente.schema("app").rpc("telefono_de", { p_persona: personaId });
  if (error) throw error;
  return data ?? null;
}

/**
 * ¿La sesión administra a esa persona? (app.telefono_de: 42501 si no; para abrir un sello.) Lanza si
 * no se pudo leer.
 */
function administraA(cliente: ClienteSupabase) {
  return (personaId: string) =>
    telefonoDe(cliente, personaId).then(
      () => true,
      (e: { code?: string }) => {
        if (e?.code === "42501") return false;
        throw e;
      },
    );
}

/**
 * Manda por Telegram el código que la base ya aceptó para esa persona y lo apunta en la bitácora
 * (solo si se intentó). Nunca lanza por el proveedor.
 */
async function mandarYApuntar(
  cliente: ClienteSupabase,
  datos: { personaId: string; tipo: TipoCodigo; codigo: string; telefono: TelefonoLeido },
): Promise<EstadoEnvioCodigo> {
  if (datos.telefono === SIN_LEER) return "telefono_sin_leer";
  if (!datos.telefono) return "sin_telefono";
  const r = await mandarCodigoPorTelegram({
    telefono: datos.telefono,
    codigo: datos.codigo,
    tipo: datos.tipo,
  });
  if (r.estado === "no_configurado") return "no_configurado";
  await cliente
    .schema("app")
    .rpc("fn_registrar_envio", {
      p_persona: datos.personaId,
      p_tipo: datos.tipo,
      p_canal: "telegram",
      p_estado: r.estado,
      ...(r.proveedorId ? { p_proveedor_id: r.proveedorId } : {}),
    })
    .then(
      ({ error }) => {
        if (error) console.warn(`envio-codigos: bitácora (${error.code ?? "?"})`);
      },
      () => undefined,
    );
  return r.estado;
}

/** El código se muestra solo si no se entregó (o no se intentó). */
function mostrarCodigo(estado: EstadoEnvioCodigo): boolean {
  return estado !== "entregado" && estado !== "pendiente";
}

/** Corre `tarea` sobre cada elemento, de `cuantos` en `cuantos`, en orden. */
async function enLotes<T, R>(
  lista: T[],
  cuantos: number,
  tarea: (x: T) => Promise<R>,
): Promise<R[]> {
  const salida: R[] = [];
  for (let i = 0; i < lista.length; i += cuantos)
    salida.push(...(await Promise.all(lista.slice(i, i + cuantos).map(tarea))));
  return salida;
}

/** Revisa los teléfonos de una lista (10 números o vacío); error con el renglón. */
function telefonosDeLaLista(
  telefonos: (string | null)[],
  palabra: "Renglón" | "Persona",
): { ok: true; telefonos: (string | null)[] } | { ok: false; error: string } {
  const salida: (string | null)[] = [];
  for (const [i, t] of telefonos.entries()) {
    const r = revisarTelefono(String(t ?? ""));
    if (!r.ok) return { ok: false, error: `${palabra} ${i + 1}: ${r.error}` };
    const repetido = r.telefono ? salida.indexOf(r.telefono) : -1;
    if (repetido >= 0)
      return {
        ok: false,
        error: `${palabra === "Renglón" ? "Renglones" : "Personas"} ${repetido + 1} y ${i + 1}: el mismo teléfono`,
      };
    salida.push(r.telefono);
  }
  return { ok: true, telefonos: salida };
}

// ── (i) Alta en bloque con teléfonos ─────────────────────────────────────────

export interface PersonaConCodigo {
  /** Renglón de la lista recibida (desde 1). */
  orden: number;
  personaId: string;
  nombre: string;
  /** Ya estaba en la plantilla (sin código nuevo ni envío). */
  yaEstaba: boolean;
  /** «0000»: una sola vez, para la hoja y «Compartir». Nulo si ya estaba. */
  codigo: string | null;
  venceEn: string | null;
  telefonoTapado: string | null;
  /** Resultado del envío por Telegram; nulo si ya estaba. */
  envio: EstadoEnvioCodigo | null;
  sello: string | null;
}

export interface PersonaNueva {
  nombre: string;
  /** 10 números (se aceptan espacios, guiones y +52), o vacío. */
  telefono: string | null;
}

async function enviarLosNuevos(
  cliente: ClienteSupabase,
  dueno: DuenoSello,
  nuevos: {
    orden: number;
    personaId: string;
    nombre: string;
    codigo: string;
    venceEn: string;
    telefono: TelefonoLeido;
  }[],
  porTelegram: boolean,
): Promise<Map<string, PersonaConCodigo>> {
  const resultados = await enLotes(nuevos, ENVIOS_A_LA_VEZ, async (n) => {
    const codigo = n.codigo.replace(/\D/g, "");
    const envio: EstadoEnvioCodigo = porTelegram
      ? await mandarYApuntar(cliente, {
          personaId: n.personaId,
          tipo: "alta",
          codigo,
          telefono: n.telefono,
        })
      : n.telefono === SIN_LEER
        ? "telefono_sin_leer"
        : n.telefono
          ? "no_pedido"
          : "sin_telefono";
    const fila: PersonaConCodigo = {
      orden: n.orden,
      personaId: n.personaId,
      nombre: n.nombre,
      yaEstaba: false,
      codigo: formatearCodigo(codigo),
      venceEn: n.venceEn,
      telefonoTapado: tapado(n.telefono),
      envio,
      sello: sellarCodigo({
        personaId: n.personaId,
        codigo,
        tipo: "alta",
        venceEn: n.venceEn,
        ...dueno,
      }),
    };
    return fila;
  });
  return new Map(resultados.map((r) => [r.personaId, r]));
}

/**
 * «Agregar personas» de Jefatura › Accesos con teléfono por persona (maqueta, sección 1): alta en
 * bloque (todo o nada; errores por renglón), y a cada persona nueva con teléfono le manda su
 * código por Telegram (`porTelegram` falso: «Agregar sin enviar (imprimir hoja)»). Devuelve, en el
 * orden recibido, el código en claro de cada persona nueva (una sola vez) y cómo le fue al envío.
 */
export async function agregarPersonasYEnviar(
  personas: PersonaNueva[],
  grupo: "medico_base" | "residente",
  fin: string | null,
  porTelegram = true,
): Promise<{ ok: true; personas: PersonaConCodigo[] } | { ok: false; error: string }> {
  if (!Array.isArray(personas) || personas.length === 0 || personas.length > 200)
    return { ok: false, error: "Agrega de 1 a 200 personas." };
  const revisados = telefonosDeLaLista(
    personas.map((p) => p.telefono),
    "Renglón",
  );
  if (!revisados.ok) return revisados;
  const cliente = await clienteServidor();
  // Primero la sesión: a quién queda atado el sello (la jefatura de su servicio).
  const dueno = await duenoDelSello(cliente);
  if (dueno === SIN_COMPROBAR) return NO_SE_PUDO_COMPROBAR;
  if (!dueno) return { ok: false, error: SIN_PERMISO };
  const r = await agregarPersonas(
    personas.map((p) => String(p.nombre ?? "")),
    grupo,
    fin,
    revisados.telefonos,
  );
  if (!r.ok) return r;
  const nuevos = r.personas
    .filter((p): p is PersonaAgregada & { codigo: string; venceEn: string } =>
      Boolean(!p.yaEstaba && p.codigo && p.venceEn),
    )
    .map((p) => ({
      orden: p.orden,
      personaId: p.persona,
      nombre: p.nombre,
      codigo: p.codigo,
      venceEn: p.venceEn,
      telefono: revisados.telefonos[p.orden - 1] ?? null,
    }));
  const enviados = await enviarLosNuevos(cliente, dueno, nuevos, porTelegram !== false);
  refresh();
  return {
    ok: true,
    personas: r.personas.map(
      (p) =>
        enviados.get(p.persona) ?? {
          orden: p.orden,
          personaId: p.persona,
          nombre: p.nombre,
          yaEstaba: true,
          codigo: null,
          venceEn: null,
          telefonoTapado: null,
          envio: null,
          sello: null,
        },
    ),
  };
}

/**
 * «Agregar personas» de la colegiada (moderador, maqueta, sección 6): lo mismo que el de la
 * jefatura, con grupo y servicio de origen para toda la lista. Las que ya estaban no vuelven.
 */
export async function agregarALaColegiadaYEnviar(
  personas: PersonaNueva[],
  grupo: GrupoColegiada,
  servicioOrigen: string | null,
  porTelegram = true,
): Promise<{ ok: true; personas: PersonaConCodigo[] } | { ok: false; error: string }> {
  if (!Array.isArray(personas) || personas.length === 0 || personas.length > 200)
    return { ok: false, error: "Agrega de 1 a 200 personas." };
  const revisados = telefonosDeLaLista(
    personas.map((p) => p.telefono),
    "Persona",
  );
  if (!revisados.ok) return revisados;
  const cliente = await clienteServidor();
  const dueno = await duenoDelSello(cliente);
  if (dueno === SIN_COMPROBAR) return NO_SE_PUDO_COMPROBAR;
  if (!dueno) return { ok: false, error: SIN_PERMISO };
  const r = await agregarALaColegiada(
    personas.map((p) => String(p.nombre ?? "")),
    grupo,
    servicioOrigen,
    revisados.telefonos,
  );
  if (!r.ok) return r;
  const enviados = await enviarLosNuevos(
    cliente,
    dueno,
    r.personas.map((p: PersonaDeLaHoja) => ({
      orden: p.orden,
      personaId: p.personaId,
      nombre: p.nombre,
      codigo: p.codigo,
      venceEn: p.venceEn,
      telefono: revisados.telefonos[p.orden - 1] ?? null,
    })),
    porTelegram !== false,
  );
  refresh();
  return { ok: true, personas: [...enviados.values()] };
}

/**
 * «Agregar proveedores» de Jefatura › Accesos (maqueta acceso-telegram.html, 9B): lo mismo que
 * «Agregar personas», con la empresa (y, si se eligió una de Material, su id: queda ligada en este
 * paso; agregarProveedores lo comprueba) para toda la lista. Solo el jefe titular o el suplente (la base lo comprueba:
 * app.fn_alta_proveedores_en_bloque). Alta en bloque (todo o nada; errores por persona), envío por
 * Telegram a quien tenga teléfono, bitácora y sello. Los que ya estaban no vuelven a recibir código.
 */
export async function agregarProveedoresYEnviar(
  personas: PersonaNueva[],
  empresa: string,
  referencia: string | null,
  porTelegram = true,
): Promise<{ ok: true; personas: PersonaConCodigo[] } | { ok: false; error: string }> {
  if (!Array.isArray(personas) || personas.length === 0 || personas.length > 200)
    return { ok: false, error: "Agrega de 1 a 200 proveedores." };
  const laEmpresa = String(empresa ?? "")
    .replace(/\s+/g, " ")
    .trim();
  if (!laEmpresa || laEmpresa.length > MAXIMO_EMPRESA)
    return { ok: false, error: "Escribe el nombre de la empresa (hasta 120 letras)." };
  const ref = referencia && esReferencia(referencia) ? referencia : null;
  const revisados = telefonosDeLaLista(
    personas.map((p) => p.telefono),
    "Persona",
  );
  if (!revisados.ok) return revisados;
  const cliente = await clienteServidor();
  // Primero la sesión: a quién queda atado el sello (la jefatura de su servicio).
  const dueno = await duenoDelSello(cliente);
  if (dueno === SIN_COMPROBAR) return NO_SE_PUDO_COMPROBAR;
  if (!dueno?.servicioId) return { ok: false, error: SIN_PERMISO };
  const r = await agregarProveedores(
    personas.map((p, i) => ({
      nombre: String(p.nombre ?? ""),
      empresa: laEmpresa,
      telefono: revisados.telefonos[i],
      referencia: ref,
    })),
  );
  if (!r.ok) return r;
  const nuevos = r.personas
    .filter((p): p is ProveedorAgregado & { codigo: string; venceEn: string } =>
      Boolean(!p.yaEstaba && p.codigo && p.venceEn),
    )
    .map((p) => ({
      orden: p.orden,
      personaId: p.personaId,
      nombre: p.nombre,
      codigo: p.codigo,
      venceEn: p.venceEn,
      telefono: revisados.telefonos[p.orden - 1] ?? null,
    }));
  const enviados = await enviarLosNuevos(cliente, dueno, nuevos, porTelegram !== false);
  refresh();
  return {
    ok: true,
    personas: r.personas.map(
      (p) =>
        enviados.get(p.personaId) ?? {
          orden: p.orden,
          personaId: p.personaId,
          nombre: p.nombre,
          yaEstaba: true,
          codigo: null,
          venceEn: null,
          telefonoTapado: null,
          envio: null,
          sello: null,
        },
    ),
  };
}

/** Estados de app.accesos_del_servicio() de quien aún no tiene un PIN que sirva. */
const SIN_PIN = new Set(["falta_pin", "codigo_vencido", "codigo_anulado"]);

/**
 * «Entregar códigos a los N que faltan» (contador de Jefatura › Accesos): a cada persona del
 * personal (médicos de base y residentes; no los proveedores ni la colegiada) que aún no crea su
 * PIN, un código de alta NUEVO (el anterior deja de servir) y, si tiene teléfono y Telegram está
 * configurado, se lo manda. Quiénes son lo decide el servidor con la sesión de la jefatura
 * (app.accesos_del_servicio), nunca una lista del navegador. Devuelve, como «Agregar personas», el
 * código en claro de cada una (una sola vez, para compartir o imprimir) y cómo le fue al envío. Si
 * algo falla a la mitad, devuelve lo que alcanzó a hacer y el error.
 */
export async function entregarCodigosFaltantes(
  porTelegram = true,
): Promise<
  { ok: true; personas: PersonaConCodigo[]; error: string | null } | { ok: false; error: string }
> {
  const cliente = await clienteServidor();
  const dueno = await duenoDelSello(cliente);
  if (dueno === SIN_COMPROBAR) return NO_SE_PUDO_COMPROBAR;
  if (!dueno?.servicioId) return { ok: false, error: SIN_PERMISO };
  const { data, error } = await cliente.schema("app").rpc("accesos_del_servicio");
  if (error || !data) return { ok: false, error: mensajeDeError(error) };
  const sinPin = data.filter((p) => SIN_PIN.has(p.estado));
  // Al suplente de fuera que hoy no puede tener código se le salta: la base lo rechazaría y los que
  // siguen se quedarían sin el suyo.
  const suplen = await leerLoQueSuplen(cliente);
  if (!suplen) return NO_SE_PUDO_COMPROBAR;
  let hoy = "";
  if (sinPin.some((p) => suplen.has(p.personal_id))) {
    const zona = await leerZonaDeLaUnidad(cliente).catch(() => null);
    if (!zona) return NO_SE_PUDO_COMPROBAR;
    hoy = fechaEn(new Date(), zona);
  }
  const faltan = sinPin
    .filter((p) => {
      const suple = suplen.get(p.personal_id);
      return recibeCodigo({ fuera: suple && periodoDeFuera(suple, hoy) }, hoy);
    })
    .slice(0, 200);
  if (!faltan.length) return { ok: true, personas: [], error: null };
  const creados: {
    orden: number;
    personaId: string;
    nombre: string;
    codigo: string;
    venceEn: string;
  }[] = [];
  let fallo: string | null = null;
  for (const [i, p] of faltan.entries()) {
    const c = await crearCodigo(cliente, p.personal_id, "alta");
    if (!c.ok) {
      fallo = c.error;
      break;
    }
    creados.push({
      orden: i + 1,
      personaId: p.personal_id,
      nombre: p.nombre,
      codigo: c.codigo,
      venceEn: c.venceEn,
    });
  }
  const conTelefono = await enLotes(creados, ENVIOS_A_LA_VEZ, async (c) => ({
    ...c,
    telefono: await leer(telefonoDe(cliente, c.personaId)),
  }));
  const enviados = await enviarLosNuevos(cliente, dueno, conTelefono, porTelegram !== false);
  if (creados.length) refresh();
  return {
    ok: true,
    personas: creados.map((c) => enviados.get(c.personaId)!).filter(Boolean),
    error: fallo,
  };
}

// ── (ii) y (iii) Un código para una persona ──────────────────────────────────

/**
 * Código nuevo para esa persona (alta o PIN nuevo), con la sesión de quien llama: primero la
 * sesión (jefatura o moderador) genera el código; la base lo acepta para esa persona (o 42501).
 */
async function crearCodigo(
  cliente: ClienteSupabase,
  personaId: string,
  tipo: TipoCodigo,
): Promise<{ ok: true; codigo: string; venceEn: string } | { ok: false; error: string }> {
  for (let intento = 0; intento < INTENTOS_23505; intento++) {
    const generados =
      (await codigosParaJefatura(cliente)) ?? (await comprobarCodigosParaModerador(cliente, tipo));
    if (generados === SIN_CLAVE) return { ok: false, error: CODIGO_SIN_CLAVE };
    if (generados === SIN_COMPROBAR) return NO_SE_PUDO_COMPROBAR;
    if (!generados) return { ok: false, error: SIN_PERMISO };
    const [{ codigo, huella }] = generados;
    const args = { p_persona: personaId, p_huella: huella };
    const { data, error } =
      tipo === "alta"
        ? await cliente.schema("app").rpc("fn_nuevo_codigo_alta", args)
        : await cliente.schema("app").rpc("fn_dar_codigo_pin", args);
    if (error?.code === "23505") continue;
    if (error || !data) return { ok: false, error: mensajeDeError(error) };
    return { ok: true, codigo, venceEn: data };
  }
  return { ok: false, error: NO_SE_PUDO };
}

async function mandarUno(
  personaId: string,
  tipo: TipoCodigo,
  porTelegram: boolean,
): Promise<{ ok: true; envio: CodigoMandado } | { ok: false; error: string }> {
  if (typeof personaId !== "string") return { ok: false, error: NO_SE_PUDO };
  const cliente = await clienteServidor();
  const dueno = await duenoDelSello(cliente);
  if (dueno === SIN_COMPROBAR) return NO_SE_PUDO_COMPROBAR;
  if (!dueno) return { ok: false, error: SIN_PERMISO };
  const creado = await crearCodigo(cliente, personaId, tipo);
  if (!creado.ok) return creado;
  const telefono = await leer(telefonoDe(cliente, personaId));
  const estado: EstadoEnvioCodigo = porTelegram
    ? await mandarYApuntar(cliente, { personaId, tipo, codigo: creado.codigo, telefono })
    : "no_pedido";
  refresh();
  return {
    ok: true,
    envio: {
      personaId,
      tipo,
      venceEn: creado.venceEn,
      estado,
      telefonoTapado: tapado(telefono),
      codigo: mostrarCodigo(estado) ? formatearCodigo(creado.codigo) : null,
      sello: sellarCodigo({
        personaId,
        codigo: creado.codigo,
        tipo,
        venceEn: creado.venceEn,
        ...dueno,
      }),
    },
  };
}

/**
 * «Mandar otro código de alta» (o «Reimprimir su código»): código nuevo de 7 días para quien aún
 * no crea su PIN; el anterior deja de servir. `porTelegram` falso = «Mejor lo comparto yo» (no se
 * manda y vuelve en claro).
 */
export async function mandarCodigoAlta(personaId: string, porTelegram = true) {
  return mandarUno(personaId, "alta", porTelegram !== false);
}

/**
 * «Mandar código para crear PIN nuevo» (10 minutos). Antes, la pantalla confirma la huella o cara
 * de quien lo manda (passkeys.ts::verificarCuenta): la base exige que sea de hace menos de 5 min y
 * avisa a la persona. Vuelve en claro solo si no se entregó por Telegram.
 */
export async function mandarCodigoPin(personaId: string, porTelegram = true) {
  return mandarUno(personaId, "pin", porTelegram !== false);
}

/** «No le llegó: ver el código»: el código del sello, para la jefatura o el moderador vigentes. */
export async function verCodigoEnviado(
  sello: string,
): Promise<{ ok: true; codigo: string; venceEn: string } | { ok: false; error: string }> {
  const cliente = await clienteServidor();
  const d = await abrirSelloParaQuienEnvia(cliente, String(sello), administraA(cliente)).catch(
    () => null,
  );
  if (d === SIN_COMPROBAR) return NO_SE_PUDO_COMPROBAR;
  if (!d) return { ok: false, error: "Ese código ya venció o tu sesión terminó." };
  return { ok: true, codigo: formatearCodigo(d.codigo), venceEn: d.venceEn };
}

/**
 * «Intentar de nuevo por Telegram» (maqueta, 1B): el MISMO código de cada sello, otra vez a su
 * teléfono (no se crea uno nuevo, así la hoja o el mensaje ya compartido siguen sirviendo). Solo
 * para la jefatura o el moderador que lo sellaron; el sello que no abre se salta.
 */
export async function reintentarPorTelegram(
  sellos: string[],
): Promise<EnvioRepetido[] | { ok: false; error: string }> {
  if (!Array.isArray(sellos) || sellos.length === 0) return [];
  const cliente = await clienteServidor();
  const abiertos = await abrirSellosParaQuienEnvia(
    cliente,
    sellos.slice(0, 200),
    administraA(cliente),
  ).catch(() => []);
  // Nada se mandó: cada envío se queda como estaba y se puede repetir.
  if (abiertos === SIN_COMPROBAR) return NO_SE_PUDO_COMPROBAR;
  const salida = await enLotes(abiertos, ENVIOS_A_LA_VEZ, async (d) => {
    if (!d || d === SIN_COMPROBAR) return null;
    const telefono = await leer(telefonoDe(cliente, d.personaId));
    const estado = await mandarYApuntar(cliente, {
      personaId: d.personaId,
      tipo: d.tipo,
      codigo: d.codigo,
      telefono,
    });
    return { personaId: d.personaId, estado, telefonoTapado: tapado(telefono) };
  });
  refresh();
  return salida.filter((x): x is EnvioRepetido => x !== null);
}

/** «Anular este código» (jefatura o moderador): los códigos vigentes de esa persona dejan de servir. */
export async function anularCodigoDe(personaId: string): Promise<Hecho> {
  if (typeof personaId !== "string") return { ok: false, error: NO_SE_PUDO };
  const cliente = await clienteServidor();
  const { error } = await cliente.schema("app").rpc("fn_anular_codigo", { p_persona: personaId });
  if (error) return { ok: false, error: mensajeDeError(error) };
  refresh();
  return { ok: true };
}

// ── (iv) «Lo compartí yo» ────────────────────────────────────────────────────

/**
 * «Sí, ya lo envié» al volver de compartir (canal 'compartido'), o la hoja impresa y entregada
 * (canal 'hoja'): queda en la bitácora para «Faltan por entregar». Necesita un código vigente.
 */
export async function marcarCompartido(
  personaId: string,
  tipo: TipoCodigo,
  canal: "compartido" | "hoja" = "compartido",
): Promise<Hecho> {
  if (canal !== "compartido" && canal !== "hoja") return { ok: false, error: NO_SE_PUDO };
  const cliente = await clienteServidor();
  const { error } = await cliente.schema("app").rpc("fn_registrar_envio", {
    p_persona: personaId,
    p_tipo: tipo,
    p_canal: canal,
    p_estado: "compartido",
  });
  if (error) return { ok: false, error: mensajeDeError(error) };
  refresh();
  return { ok: true };
}

// ── (v) Teléfono ─────────────────────────────────────────────────────────────

/**
 * Pone, cambia o (null o '') quita el teléfono. Devuelve el tapado. Si otra persona lo cambió antes,
 * contesta con el choque (el número completo, solo para quien ya puede verlo).
 */
export async function ponerTelefono(
  personaId: string,
  telefono: string | null,
  proteccion?: Proteccion<TelefonoVisto>,
): Promise<{ ok: true; tapado: string | null } | { ok: false; error: string; choque?: Choque }> {
  const r = await guardarTelefono(await clienteServidor(), personaId, telefono, proteccion);
  if (r.refrescar) refresh();
  return r.resultado.ok ? { ok: true, tapado: r.resultado.valor } : r.resultado;
}

/** El teléfono completo para la ficha («999 555 0177»), solo jefatura o moderador. */
export async function leerTelefono(
  personaId: string,
): Promise<{ ok: true; telefono: string | null } | { ok: false; error: string }> {
  const cliente = await clienteServidor();
  try {
    const t = await telefonoDe(cliente, personaId);
    return { ok: true, telefono: t ? telefonoLegible(t) : null };
  } catch (e) {
    return { ok: false, error: mensajeDeError(e as { code?: string; message?: string }) };
  }
}

// ── (vi) Mensaje para compartir ──────────────────────────────────────────────

/**
 * Los datos del mensaje de esa persona; «sin_direccion» si su hospital no tiene dirección vigente
 * (0822 lo impide; sería una base rota), «no_leido» si la lectura de la dirección falló (otra vez
 * puede salir) o null si la persona ya no la administra quien llama.
 */
type DatosMensajeDe = (personaId: string) =>
  | {
      nombre: string;
      servicio: string;
      direccion: string;
      /** Suplente de fuera: los días que entra. */
      suple?: { desde: string; hasta: string }[];
    }
  | "sin_direccion"
  | "no_leido"
  | null;

/**
 * Nombre de cada persona, su servicio y la dirección del hospital, con la sesión de quien llama
 * (una lectura por lista, para todo un lote de mensajes).
 */
async function datosParaLosMensajes(cliente: ClienteSupabase): Promise<DatosMensajeDe> {
  const origen = origenPublico(await headers());
  const app = cliente.schema("app");
  // Jefatura: su gente de Piso. Moderador: su colegiada (42501 a quien no modera: lista vacía).
  // Proveedores: solo la jefatura (42501 a los demás: lista vacía).
  const [piso, dirPiso, colegiada, dirColegiada, proveedores, suplen] = await Promise.all([
    app.rpc("accesos_del_servicio"),
    app.rpc("direccion_del_hospital"),
    app.rpc("personas_de_la_colegiada"),
    app.rpc("hospital_de_la_colegiada"),
    app.rpc("proveedores_del_servicio"),
    leerLoQueSuplen(cliente),
  ]);
  const dp = dirPiso.data?.[0];
  const dc = dirColegiada.data?.[0];
  return (personaId) => {
    const dePiso =
      piso.data?.find((p) => p.personal_id === personaId) ??
      proveedores.data?.find((p) => p.personal_id === personaId && p.activo);
    if (dePiso) {
      if (dirPiso.error || !suplen) return "no_leido";
      return dp?.codigo
        ? {
            nombre: dePiso.nombre,
            servicio: dp.servicio,
            direccion: `${origen}/h/${dp.codigo}`,
            suple: suplen.get(personaId),
          }
        : "sin_direccion";
    }
    const deColegiada = colegiada.data?.find((p) => p.personal_id === personaId);
    if (deColegiada) {
      if (dirColegiada.error) return "no_leido";
      return dc?.codigo
        ? {
            nombre: deColegiada.nombre,
            servicio: dc.anfitrion ?? dc.hospital,
            direccion: `${origen}/h/${dc.codigo}`,
          }
        : "sin_direccion";
    }
    // Una lista que no se pudo leer (no el 42501 de quien no la administra): otra vez puede salir.
    const fallida = [piso, colegiada, proveedores].some((r) => r.error && r.error.code !== "42501");
    return fallida ? "no_leido" : null;
  };
}

const SIN_DIRECCION =
  "Tu hospital no tiene dirección para entrar. Avisa a quien administra la app.";
const NO_LEIDO = "No se pudo armar el mensaje. Vuelve a intentarlo.";
const YA_NO_ADMINISTRAS = "Esa persona ya no está en tu lista.";
const SELLO_VENCIDO = "Ese código ya venció o tu sesión terminó.";

/**
 * El mensaje completo para el menú de compartir o «Copiar mensaje» (maqueta, sección 3): dirección,
 * pasos y código. Lo arma el servidor con el código del sello.
 */
export async function mensajeParaCompartirCodigo(
  sello: string,
): Promise<{ ok: true; mensaje: string } | { ok: false; error: string }> {
  const [r] = await mensajesParaCompartir([sello]);
  return r ?? { ok: false, error: SELLO_VENCIDO };
}

/**
 * Los mensajes de un lote de sellos (el resultado de «Agregar personas»), en el mismo orden: la
 * pantalla los tiene listos antes del toque, porque el menú de compartir del teléfono solo se abre
 * en el momento del toque.
 */
export async function mensajesParaCompartir(
  sellos: string[],
): Promise<({ ok: true; mensaje: string } | { ok: false; error: string })[]> {
  if (!Array.isArray(sellos) || sellos.length === 0) return [];
  const cliente = await clienteServidor();
  const abiertos = await abrirSellosParaQuienEnvia(
    cliente,
    sellos.slice(0, 200),
    administraA(cliente),
  ).catch(() => sellos.slice(0, 200).map(() => null));
  if (abiertos === SIN_COMPROBAR) return sellos.slice(0, 200).map(() => NO_SE_PUDO_COMPROBAR);
  if (!abiertos.some(Boolean)) return abiertos.map(() => ({ ok: false, error: SELLO_VENCIDO }));
  // G7: un error al leer no es «sin dirección»: se dice tal cual (y se puede reintentar).
  let datosDe: DatosMensajeDe;
  try {
    datosDe = await datosParaLosMensajes(cliente);
  } catch {
    return abiertos.map(() => ({ ok: false, error: NO_LEIDO }));
  }
  return abiertos.map((d) => {
    if (d === SIN_COMPROBAR) return NO_SE_PUDO_COMPROBAR;
    if (!d) return { ok: false, error: SELLO_VENCIDO };
    const datos = datosDe(d.personaId);
    if (datos === "sin_direccion") return { ok: false, error: SIN_DIRECCION };
    if (datos === "no_leido") return { ok: false, error: NO_LEIDO };
    if (!datos) return { ok: false, error: YA_NO_ADMINISTRAS };
    const { suple = [], ...suyos } = datos;
    const dias = periodoDeFuera(suple, fechaEn(new Date(), d.zona));
    return {
      ok: true,
      mensaje: mensajeParaCompartir({
        ...suyos,
        desde: dias?.cuando === "despues" ? dias.desde : null,
        codigo: d.codigo,
        tipo: d.tipo,
        venceEn: d.venceEn,
        zona: d.zona,
      }),
    };
  });
}

// ── Estado del servicio de Telegram y de los envíos ──────────────────────────

/** ¿Está configurado el envío por Telegram? (si no, la pantalla ofrece compartir o imprimir). */
export async function telegramDisponible(): Promise<boolean> {
  return telegramConfigurado();
}

/**
 * Pregunta a Telegram por los envíos 'pendiente' de la última hora (de la jefatura o del
 * moderador que llama) y apunta los que ya se entregaron o fallaron. Devuelve cuántos cambiaron y
 * el estado nuevo de cada persona que cambió (para la pantalla de «Enviados»).
 */
export async function actualizarEnviosPendientes(): Promise<{
  actualizados: number;
  estados: { personaId: string; estado: EstadoTelegram }[];
}> {
  if (!telegramConfigurado()) return { actualizados: 0, estados: [] };
  const cliente = await clienteServidor();
  const app = cliente.schema("app");
  const [piso, colegiada] = await Promise.all([
    app.rpc("envios_del_servicio", { p_limite: 100 }),
    app.rpc("envios_de_la_colegiada", { p_limite: 100 }),
  ]);
  const desde = Date.now() - 60 * 60 * 1000;
  const pendientes = [...(piso.data ?? []), ...(colegiada.data ?? [])]
    .filter(
      (e) =>
        e.canal === "telegram" &&
        e.estado === "pendiente" &&
        e.proveedor_id &&
        Date.parse(e.creado_en) >= desde,
    )
    .slice(0, 50);
  const estados: { personaId: string; estado: EstadoTelegram }[] = [];
  await enLotes(pendientes, ENVIOS_A_LA_VEZ, async (e) => {
    const estado = await estadoDelEnvio(e.proveedor_id as string);
    if (!estado || estado === "pendiente") return;
    const { data } = await app.rpc("fn_actualizar_envio", { p_envio: e.id, p_estado: estado });
    if (data) estados.push({ personaId: e.personal_id, estado });
  });
  if (estados.length) refresh();
  return { actualizados: estados.length, estados };
}
