import { execFileSync } from "node:child_process";
import { randomBytes, randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "../../src/tipos/bd";

/**
 * Apoyo de las pruebas E2E contra el Supabase LOCAL (`npm run supabase:local`): siembra
 * datos ficticios y hace de "la base" (crear y revocar enlaces y sesiones) con la clave
 * secreta de desarrollo que está en .env.local. Nunca apuntar esto a un proyecto real.
 */
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const secreta = process.env.SUPABASE_SECRET_KEY;

export const haySupabase = Boolean(
  url && secreta && process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
);
export const motivoSinSupabase = "Sin Supabase local: corre `npm run supabase:local` y recompila.";

if (haySupabase && !/^http:\/\/(127\.0\.0\.1|localhost)[:/]/.test(url!)) {
  throw new Error("Las pruebas E2E de acceso solo corren contra un Supabase local.");
}
if (!haySupabase && process.env.CI) {
  throw new Error(`En CI las pruebas de acceso son obligatorias. ${motivoSinSupabase}`);
}

function base() {
  return createClient<Database>(url!, secreta!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

function sinError<T>(r: { data: T | null; error: { message: string } | null }, que: string): T {
  if (r.error) throw new Error(`${que}: ${r.error.message}`);
  return r.data as T;
}

export interface Servicio {
  servicioId: string;
  residente: string;
  medico: string;
}

/** Unidad y servicio propios de la prueba, con jefe, un residente y un médico de base. */
export async function sembrarServicio(): Promise<Servicio> {
  const bd = base();
  const unidadId = randomUUID();
  const servicioId = randomUUID();
  const sufijo = randomBytes(3).toString("hex");
  sinError(
    await bd.from("unidades").insert({ id: unidadId, nombre: `Hospital E2E ${sufijo}` }),
    "unidad",
  );
  sinError(
    await bd
      .from("servicios")
      .insert({ id: servicioId, unidad_id: unidadId, nombre: "Ortopedia E2E", clave: "ortopedia" }),
    "servicio",
  );
  const residente = `Residente E2E ${sufijo}`;
  const medico = `Médico E2E ${sufijo}`;
  sinError(
    await bd.from("personal").insert([
      {
        unidad_id: unidadId,
        servicio_id: servicioId,
        tipo: "jefe",
        nombre_completo: `Jefe E2E ${sufijo}`,
      },
      {
        unidad_id: unidadId,
        servicio_id: servicioId,
        tipo: "residente",
        nombre_completo: residente,
        grado: "R2",
      },
      {
        unidad_id: unidadId,
        servicio_id: servicioId,
        tipo: "medico_base",
        nombre_completo: medico,
        matricula: String(10_000_000 + Math.floor(Math.random() * 89_999_999)),
      },
    ]),
    "personal",
  );
  return { servicioId, residente, medico };
}

export interface Jefatura {
  servicioId: string;
  correo: string;
  contrasena: string;
  jefe: string;
  medicos: string[];
  residente: string;
}

/**
 * Servicio con configuración, un jefe con cuenta (correo y contraseña de prueba), tres médicos
 * de base en el rol y un residente. Todo ficticio.
 */
export async function sembrarJefatura(): Promise<Jefatura> {
  const bd = base();
  const unidadId = randomUUID();
  const servicioId = randomUUID();
  const sufijo = randomBytes(3).toString("hex");
  const correo = `jefe-${sufijo}@ejemplo.test`;
  const contrasena = `Prueba-${randomBytes(6).toString("hex")}`;
  sinError(
    await bd.from("unidades").insert({ id: unidadId, nombre: `Hospital E2E ${sufijo}` }),
    "unidad",
  );
  sinError(
    await bd.from("servicios").insert({
      id: servicioId,
      unidad_id: unidadId,
      nombre: `Ortopedia E2E ${sufijo}`,
      clave: "ortopedia",
    }),
    "servicio",
  );
  sinError(
    await bd
      .from("configuracion_servicio")
      .insert({ servicio_id: servicioId, unidad_id: unidadId }),
    "configuración",
  );
  const { data: cuenta, error } = await bd.auth.admin.createUser({
    email: correo,
    password: contrasena,
    email_confirm: true,
  });
  if (error || !cuenta.user) throw new Error(`cuenta del jefe: ${error?.message}`);
  const jefe = `Jefe E2E ${sufijo}`;
  const medicos = ["Uno", "Dos", "Tres"].map((n) => `Dr. Prueba ${n} ${sufijo}`);
  const residente = `Residente E2E ${sufijo}`;
  sinError(
    await bd.from("personal").insert([
      {
        unidad_id: unidadId,
        servicio_id: servicioId,
        tipo: "jefe",
        nombre_completo: jefe,
        auth_user_id: cuenta.user.id,
      },
      ...medicos.map((nombre, i) => ({
        unidad_id: unidadId,
        servicio_id: servicioId,
        tipo: "medico_base" as const,
        nombre_completo: nombre,
        matricula: String(10_000_000 + Math.floor(Math.random() * 89_999_999)),
        orden_rol: i + 1,
        turno: "matutino" as const,
      })),
      {
        unidad_id: unidadId,
        servicio_id: servicioId,
        tipo: "residente",
        nombre_completo: residente,
        grado: "R2",
      },
    ]),
    "personal",
  );
  return { servicioId, correo, contrasena, jefe, medicos, residente };
}

type Ambito = Database["public"]["Enums"]["ambito_acceso"];

/**
 * Crea (o regenera, revocando el anterior) el enlace de un dispositivo compartido del servicio
 * (quirófano, kiosko o pantalla). El del personal es por persona: crearEnlacePersona.
 */
export async function crearEnlace(
  servicioId: string,
  ambito: Exclude<Ambito, "personal">,
): Promise<string> {
  return sinError(
    await base().schema("app").rpc("crear_enlace", { servicio: servicioId, ambito }),
    "crear_enlace",
  );
}

/** Id de una persona del servicio por su nombre. */
export async function idDe(servicioId: string, nombre: string): Promise<string> {
  const { data, error } = await base()
    .from("personal")
    .select("id")
    .eq("servicio_id", servicioId)
    .eq("nombre_completo", nombre)
    .single();
  if (error || !data) throw new Error(`No existe ${nombre} en el servicio`);
  return data.id;
}

/** Crea (o regenera) el enlace personal de alguien del servicio (0032). */
export async function crearEnlacePersona(servicioId: string, nombre: string): Promise<string> {
  const persona = await idDe(servicioId, nombre);
  return sinError(
    await base().schema("app").rpc("crear_enlace_persona", { persona }),
    "crear_enlace_persona",
  );
}

/**
 * Última fila de la bitácora sobre una sesión de dispositivo. `auditoria` no está expuesto
 * por la API (ni para la clave secreta), así que se lee con psql como postgres de la base
 * local (credenciales de desarrollo del stack local).
 */
export function ultimaBitacoraDeSesion(sesionId: string): {
  operacion: string;
  navegador: string | null;
  ip: string | null;
  contexto_origen: string;
  campos: string[];
} | null {
  if (!/^[0-9a-f-]{36}$/.test(sesionId)) throw new Error("id de sesión inválido");
  const consulta = `select coalesce(json_build_object('operacion', operacion, 'navegador', navegador,
      'ip', host(ip), 'contexto_origen', contexto_origen, 'campos', campos)::text, '')
    from auditoria.cambios
   where tabla = 'public.sesiones_dispositivo' and registro_id = '${sesionId}'
   order by id desc limit 1`;
  const salida = execFileSync(
    "psql",
    ["-X", "-q", "-A", "-t", "-v", "ON_ERROR_STOP=1", "-c", consulta],
    {
      env: {
        ...process.env,
        PGHOST: "127.0.0.1",
        PGPORT: process.env.SUPABASE_BD_PUERTO ?? "54322",
        PGUSER: "postgres",
        PGPASSWORD: "postgres",
        PGDATABASE: "postgres",
      },
      encoding: "utf8",
    },
  ).trim();
  return salida ? JSON.parse(salida) : null;
}

/** Sesión de Supabase guardada en las cookies sb-…-auth-token (puede venir en trozos .0, .1…). */
export function sesionDeCookies(cookies: { name: string; value: string }[]): {
  access_token: string;
  refresh_token: string;
  expires_at: number;
} | null {
  const trozos = cookies
    .filter((c) => /^sb-.+-auth-token(\.\d+)?$/.test(c.name))
    .sort((a, b) => a.name.localeCompare(b.name, "en", { numeric: true }));
  if (trozos.length === 0) return null;
  const valor = trozos.map((c) => c.value).join("");
  const json = valor.startsWith("base64-")
    ? Buffer.from(valor.slice("base64-".length), "base64url").toString("utf8")
    : decodeURIComponent(valor);
  return JSON.parse(json);
}

export async function sesionesDe(servicioId: string) {
  return sinError(
    await base()
      .from("sesiones_dispositivo")
      .select("id, personal_declarado_id, revocada_en, ip")
      .eq("servicio_id", servicioId)
      .order("creado_en"),
    "sesiones",
  );
}

export async function revocarSesion(sesionId: string) {
  sinError(
    await base().schema("app").rpc("revocar_sesion", { sesion: sesionId }),
    "revocar_sesion",
  );
}

/** Cliente sin sesión con la clave pública (lo que tendría cualquiera en internet). */
export function clienteAnonimo() {
  return createClient<Database>(url!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

/**
 * Dispositivo de una persona del servicio sin pasar por el navegador: sesión anónima de Auth
 * canjeada por el enlace personal de esa persona (como hace /e/[token]); queda ligado a ella.
 * Sin nombre, es el dispositivo del médico de base de la prueba. Devuelve el cliente con esa
 * sesión (clave pública + token del usuario: la RLS y Storage la tratan como al celular).
 */
export async function dispositivoDe(servicioId: string, nombre?: string) {
  const cliente = clienteAnonimo();
  const { data, error } = await cliente.auth.signInAnonymously();
  if (error || !data.user) throw new Error(`signInAnonymously: ${error?.message ?? "sin usuario"}`);
  const persona = nombre ?? (await medicoDe(servicioId));
  const token = await enlaceSinRevocar(servicioId, persona);
  sinError(
    await base()
      .schema("app")
      .rpc("canjear_enlace", { token, usuario: data.user.id, navegador: "E2E", ip: null }),
    "canjear_enlace",
  );
  return cliente;
}

async function medicoDe(servicioId: string): Promise<string> {
  const { data } = await base()
    .from("personal")
    .select("nombre_completo")
    .eq("servicio_id", servicioId)
    .eq("tipo", "medico_base")
    .limit(1)
    .single();
  if (!data) throw new Error("El servicio de prueba no tiene médico de base");
  return data.nombre_completo;
}

// Un enlace por persona para todos sus dispositivos de la prueba (regenerarlo revocaría a los
// que ya canjearon).
const enlaces = new Map<string, string>();
async function enlaceSinRevocar(servicioId: string, nombre: string): Promise<string> {
  const llave = `${servicioId}:${nombre}`;
  const previo = enlaces.get(llave);
  if (previo) return previo;
  const token = await crearEnlacePersona(servicioId, nombre);
  enlaces.set(llave, token);
  return token;
}

/** Token con la forma correcta (43 caracteres base64url) que no existe en la base. */
export function tokenFalso(): string {
  return randomBytes(32).toString("base64url");
}

/** IP de documentación (2001:db8::/32) distinta por prueba, para no compartir el freno de intentos. */
export function ipDePrueba(): string {
  const [a, b] = [randomBytes(2).toString("hex"), randomBytes(2).toString("hex")];
  return `2001:db8::${a}:${b}`;
}
