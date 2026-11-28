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

/** Crea (o regenera, revocando el anterior) el enlace del ámbito personal. */
export async function crearEnlace(servicioId: string): Promise<string> {
  return sinError(
    await base().schema("app").rpc("crear_enlace", { servicio: servicioId, ambito: "personal" }),
    "crear_enlace",
  );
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

/** Token con la forma correcta (43 caracteres base64url) que no existe en la base. */
export function tokenFalso(): string {
  return randomBytes(32).toString("base64url");
}

/** IP de documentación (2001:db8::/32) distinta por prueba, para no compartir el freno de intentos. */
export function ipDePrueba(): string {
  const [a, b] = [randomBytes(2).toString("hex"), randomBytes(2).toString("hex")];
  return `2001:db8::${a}:${b}`;
}
