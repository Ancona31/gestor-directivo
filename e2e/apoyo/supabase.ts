import { execFileSync } from "node:child_process";
import { createHmac, randomBytes, randomUUID } from "node:crypto";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "../../src/tipos/bd";

// La entrega de guardia se puede cerrar todo el relevo (corte 19:00, 0219): las pruebas no
// dependen de la hora del día. El corte de las 09:00 se prueba en SQL (219) y en entrega-relevo.
export const BANDERAS_E2E = { censo: { entrega_hora_corte: "19:00" } };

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

/**
 * JWT del rol `pruebas_e2e` (supabase/local/rol_pruebas_e2e.sql), firmado con el secreto JWT
 * del stack LOCAL (SUPABASE_JWT_SECRET, que escribe scripts/supabase-local.sh en .env.local).
 */
function jwtDePruebas(): string {
  const secreto = process.env.SUPABASE_JWT_SECRET;
  if (!secreto) throw new Error("Falta SUPABASE_JWT_SECRET (corre `npm run supabase:local`).");
  const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString("base64url");
  const cabeza = b64({ alg: "HS256", typ: "JWT" });
  const cuerpo = b64({
    role: "pruebas_e2e",
    iss: "pruebas-e2e",
    exp: Math.floor(Date.now() / 1000) + 3600,
  });
  const firma = createHmac("sha256", secreto).update(`${cabeza}.${cuerpo}`).digest("base64url");
  return `${cabeza}.${cuerpo}.${firma}`;
}

/**
 * "La base" de las pruebas: tablas y funciones (PostgREST) con el rol `pruebas_e2e`; Auth
 * (cuentas) y Storage con la clave de servicio. Las tablas NO van con la clave de servicio: la
 * app usa esa clave con los privilegios de la nube (0102, sin privilegios implícitos), y sembrar
 * con ella obligaría a dárselos otra vez y ocultaría defectos como el de staging.
 */
export function clienteDePruebas(): SupabaseClient<Database> {
  const rest = createClient<Database>(url!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, {
    accessToken: async () => jwtDePruebas(),
  });
  const servicio = createClient<Database>(url!, secreta!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  return new Proxy(rest, {
    get(destino, prop) {
      if (prop === "auth" || prop === "storage") return Reflect.get(servicio, prop);
      return Reflect.get(destino, prop);
    },
  });
}

function base() {
  return clienteDePruebas();
}

function sinError<T>(r: { data: T | null; error: { message: string } | null }, que: string): T {
  if (r.error) throw new Error(`${que}: ${r.error.message}`);
  return r.data as T;
}

export interface PersonaSembrada {
  tipo: "jefe" | "medico_base" | "residente";
  nombre: string;
  authUserId?: string;
  /** Médico de base: lugar en el rol (nulo = fuera del rol). */
  ordenRol?: number | null;
  turno?: "matutino" | "vespertino" | "nocturno";
  /** Residente: grado y guardia ("A", "B"…; la crea si no existe). */
  grado?: string;
  guardia?: string;
}

const sqlTexto = (t: string) => `'${t.replace(/'/g, "''")}'`;

/** Ese servicio lee por el registro de cambios (fase 3) o como siempre. «quirofano» mueve a todo su hospital. */
export function leerPorCambios(
  servicioId: string,
  activo: boolean,
  modulos: ("piso" | "quirofano")[] = ["piso"],
) {
  for (const m of modulos)
    psql(`select app.leer_por_cambios('${uuid(servicioId)}', '${m}', ${activo})`);
}

/**
 * Siembra personas en un servicio en UNA transacción (psql): identidad en personal y sus datos
 * propios en medicos_base o residentes (0171: la base exige las dos filas al confirmar, así que
 * no se puede por la API en dos llamadas). Las guardias que se nombren se crean con una rotación
 * desde hoy en el orden en que aparecen. Devuelve los ids por nombre.
 */
export function sembrarPersonas(
  unidadId: string,
  servicioId: string,
  personas: PersonaSembrada[],
): Map<string, string> {
  const u = uuid(unidadId);
  const s = uuid(servicioId);
  const ids = new Map(personas.map((p) => [p.nombre, randomUUID()]));
  const guardias = [...new Set(personas.map((p) => p.guardia).filter((g): g is string => !!g))];
  const idGuardia = new Map(guardias.map((g) => [g, randomUUID()]));
  const sentencias: string[] = ["begin;"];
  for (const p of personas) {
    const id = ids.get(p.nombre)!;
    sentencias.push(
      `insert into public.personal (id, unidad_id, servicio_id, tipo, nombre_completo, auth_user_id)
       values ('${id}', '${u}', '${s}', '${p.tipo}', ${sqlTexto(p.nombre)}, ${p.authUserId ? `'${uuid(p.authUserId)}'` : "null"});`,
    );
    if (p.tipo === "medico_base")
      sentencias.push(
        `insert into public.medicos_base (personal_id, unidad_id, servicio_id, matricula, turno, orden_rol)
         values ('${id}', '${u}', '${s}', '${10_000_000 + Math.floor(Math.random() * 89_999_999)}',
                 ${p.turno ? `'${p.turno}'` : "null"}, ${p.ordenRol ?? "null"});`,
      );
    if (p.tipo === "residente")
      sentencias.push(
        `insert into public.residentes (personal_id, unidad_id, servicio_id, grado)
         values ('${id}', '${u}', '${s}', ${sqlTexto(p.grado ?? "R2")});`,
      );
  }
  for (const [nombre, id] of idGuardia)
    sentencias.push(
      `insert into public.guardias (id, unidad_id, servicio_id, nombre) values ('${id}', '${u}', '${s}', ${sqlTexto(nombre)});`,
    );
  if (guardias.length)
    sentencias.push(
      `insert into public.guardia_rotaciones (unidad_id, servicio_id, desde, orden)
       values ('${u}', '${s}', app.dia_de_guardia(now()) - 12,
               array[${[...idGuardia.values()].map((g) => `'${g}'`).join(", ")}]::uuid[]);`,
    );
  for (const p of personas)
    if (p.tipo === "residente" && p.guardia)
      sentencias.push(
        `insert into public.guardia_asignaciones (unidad_id, servicio_id, residente_id, guardia_id, desde)
         values ('${u}', '${s}', '${ids.get(p.nombre)}', '${idGuardia.get(p.guardia)}', app.dia_de_guardia(now()) - 30);`,
      );
  sentencias.push("commit;");
  psql(sentencias.join("\n"));
  // Con E2E_POR_CAMBIOS=1, las mismas pruebas con el interruptor del registro de cambios encendido.
  if (process.env.E2E_POR_CAMBIOS === "1") leerPorCambios(servicioId, true, ["piso", "quirofano"]);
  return ids;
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
  sembrarPersonas(unidadId, servicioId, [
    { tipo: "jefe", nombre: `Jefe E2E ${sufijo}` },
    { tipo: "residente", nombre: residente, grado: "R2", guardia: "A" },
    { tipo: "medico_base", nombre: medico },
  ]);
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
export async function sembrarJefatura(
  opciones: {
    /** Más residentes, cada uno con su grado y su guardia (se crean las que falten). */
    otrosResidentes?: { nombre: string; grado: string; guardia: string }[];
  } = {},
): Promise<Jefatura> {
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
      .insert({ servicio_id: servicioId, unidad_id: unidadId, banderas: BANDERAS_E2E }),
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
  sembrarPersonas(unidadId, servicioId, [
    { tipo: "jefe", nombre: jefe, authUserId: cuenta.user.id },
    ...medicos.map((nombre, i) => ({
      tipo: "medico_base" as const,
      nombre,
      ordenRol: i + 1,
      turno: "matutino" as const,
    })),
    { tipo: "residente", nombre: residente, grado: "R2", guardia: "A" },
    ...(opciones.otrosResidentes ?? []).map((r) => ({ tipo: "residente" as const, ...r })),
  ]);
  return { servicioId, correo, contrasena, jefe, medicos, residente };
}

type Ambito = Database["public"]["Enums"]["ambito_acceso"];

/**
 * Un enlace sin persona, como los que hay en la historia: apagado, porque la base ya no deja tenerlos
 * vigentes (1460). El del personal es crearEnlacePersona; el de la computadora del piso, crearEnlacePiso.
 */
export function enlaceSinPersona(servicioId: string, ambito: Ambito): string {
  const token = tokenFalso();
  psql(`insert into privado.enlaces_acceso (servicio_id, unidad_id, ambito, token_hash, revocado_en)
        select s.id, s.unidad_id, '${ambito}', sha256('${token}'::bytea), now()
          from public.servicios s where s.id = '${uuid(servicioId)}'`);
  return token;
}

/** Enlace de la computadora compartida del piso (0080): nombre + PIN para capturar. */
export async function crearEnlacePiso(servicioId: string): Promise<string> {
  return sinError(
    await base().schema("app").rpc("crear_enlace_piso", { servicio: servicioId }),
    "crear_enlace_piso",
  );
}

/** Enlace de instalación (o contraseña nueva) de la cuenta de alguien (0082), como el script de operador. */
export async function crearInstalacionCuenta(personaId: string): Promise<string> {
  return sinError(
    await base().schema("app").rpc("crear_instalacion_cuenta", { persona: personaId }),
    "crear_instalacion_cuenta",
  );
}

/** Nombra suplente de jefatura a un médico de base, de hoy a mañana (hora de Mérida). */
export function nombrarSuplenteHoy(personaId: string) {
  psql(`insert into public.suplencias_jefatura (unidad_id, servicio_id, personal_id, desde, hasta)
        select p.unidad_id, p.servicio_id, p.id, app.fecha_merida(now()), app.fecha_merida(now()) + 1
          from public.personal p where p.id = '${uuid(personaId)}'`);
}

/** Exige segundo factor (passkey) a la cuenta de una persona (como tras instalarla, 0082). */
export function exigirSegundoFactor(personaId: string) {
  psql(`update public.personal set requiere_segundo_factor = true where id = '${uuid(personaId)}'`);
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

/** PIN de prueba (6 números, 0802) que reciben por omisión las personas con enlace (ver crearEnlacePersona). */
export const PIN_DE_PRUEBA = "246810";

/**
 * Crea (o regenera) el enlace personal de alguien del servicio (0050). Por omisión le deja un
 * PIN de prueba, para que su dispositivo no pase por /proteger (0081); `{ pin: null }` lo deja
 * sin PIN (y sin quitar uno previo).
 */
export async function crearEnlacePersona(
  servicioId: string,
  nombre: string,
  { pin = PIN_DE_PRUEBA }: { pin?: string | null } = {},
): Promise<string> {
  const persona = await idDe(servicioId, nombre);
  if (pin !== null) darPin(persona, pin);
  return sinError(
    await base().schema("app").rpc("crear_enlace_persona", { persona }),
    "crear_enlace_persona",
  );
}

/**
 * Deja la estancia operada (0640: la Hb posquirúrgica solo nace en un operado): una cirugía
 * realizada con salida hace 3 h, como la deja la programación. Datos ficticios.
 */
export function marcarOperado(estanciaId: string) {
  psql(`insert into public.cirugias (unidad_id, servicio_id, paciente_id, estancia_id, origen, estado,
                                     entrada_quirofano, salida_quirofano)
        select e.unidad_id, e.servicio_id, e.paciente_id, e.id, 'piso', 'realizada',
               now() - interval '5 hours', now() - interval '3 hours'
          from public.estancias e where e.id = '${uuid(estanciaId)}'`);
}

/**
 * SQL directo como postgres de la base LOCAL (credenciales de desarrollo del stack local), para
 * lo que la API no expone: `privado`, `auditoria` y el reloj de las sesiones.
 */
export function psql(consulta: string): string {
  return execFileSync("psql", ["-X", "-q", "-A", "-t", "-v", "ON_ERROR_STOP=1", "-c", consulta], {
    env: {
      ...process.env,
      PGHOST: "127.0.0.1",
      PGPORT: process.env.SUPABASE_BD_PUERTO ?? "54322",
      PGUSER: "postgres",
      PGPASSWORD: "postgres",
      PGDATABASE: "postgres",
    },
    encoding: "utf8",
  }).trim();
}

/**
 * Pone la unidad en una zona fija (`Etc/GMT±N`), que aquí hace de reloj: no es de las de México y
 * también se adelanta con pacientes ya puestos. Por eso quita de la base local, que solo usan las
 * pruebas, las reglas de la zona (1352 y 1392). Esas las cuidan las pruebas de `supabase/tests`.
 */
export function ponerZonaFija(unidadId: string, zona: string) {
  psql(
    `do $$ begin
       if exists (select from pg_trigger where tgname in ('zona_de_mexico', 'zona_fija') and tgrelid = 'public.unidades'::regclass) then
         drop trigger if exists zona_de_mexico on public.unidades;
         drop trigger if exists zona_fija on public.unidades;
       end if;
     end $$;
     update public.unidades set zona_horaria = '${zona}' where id = '${uuid(unidadId)}'`,
  );
}

/**
 * Pone la unidad del servicio en una zona fija (`Etc/GMT±N`) en la que ahora es la hora local
 * `hora` (±1 h, por los minutos): pruebas que dependen de la guardia (07:00–07:00) o del relevo
 * (19:00) sin depender de la hora real. No toca el reloj de nadie.
 */
export function horaLocalDelServicio(servicioId: string, hora: number, despuesDe?: number) {
  const desfaseDe = (h: number) => ((h - new Date().getUTCHours() + 36) % 24) - 12; // de −12 a +11
  // Con `despuesDe` (la hora que se puso antes, menor): el mismo día local, unas horas más tarde.
  // Sin eso, dos llamadas seguidas podían caer a un lado y otro de la línea de fecha (p. ej. 06 →
  // UTC+11 y 08 → UTC−11 cuando en UTC son las 19) y el «después» quedaba un día ANTES.
  const desfase =
    despuesDe === undefined ? desfaseDe(hora) : desfaseDe(despuesDe) + (hora - despuesDe); // ≤ +14
  // Etc/GMT va al revés: UTC+5 es «Etc/GMT-5».
  const zona = desfase === 0 ? "Etc/GMT" : `Etc/GMT${desfase > 0 ? "-" : "+"}${Math.abs(desfase)}`;
  ponerZonaFija(
    psql(`select unidad_id from public.servicios where id = '${uuid(servicioId)}'`),
    zona,
  );
}

function uuid(valor: string): string {
  if (!/^[0-9a-f-]{36}$/.test(valor)) throw new Error("id inválido");
  return valor;
}

/**
 * Prehash del PIN como lo calcula el servidor (src/lib/servidor/privilegiado/pimienta.ts):
 * HMAC-SHA256 con la pimienta de pruebas (ACCESO_PIMIENTA de .env.local, la misma que lee la app).
 */
function prehashDePrueba(personaId: string, pin: string): string {
  const pimienta = process.env.ACCESO_PIMIENTA;
  if (!pimienta) throw new Error("Falta ACCESO_PIMIENTA: corre `npm run supabase:local`.");
  return createHmac("sha256", Buffer.from(pimienta, "base64"))
    .update(`${personaId.toLowerCase()}:${pin}`)
    .digest("hex");
}

/**
 * Versión de la pimienta de pruebas como la deriva el servidor (pimienta.ts::versionDePimienta):
 * 2 + HMAC(pimienta, 'argus:version-de-pimienta')[0..2] mód 32766.
 */
export function versionDePimientaDePrueba(): number {
  const pimienta = process.env.ACCESO_PIMIENTA;
  if (!pimienta) throw new Error("Falta ACCESO_PIMIENTA: corre `npm run supabase:local`.");
  const h = createHmac("sha256", Buffer.from(pimienta, "base64"))
    .update("argus:version-de-pimienta")
    .digest();
  return 2 + (h.readUInt16BE(0) % 32766);
}

/**
 * Deja (o cambia) el PIN de 6 de una persona como lo guarda la app (0815): bcrypt del prehash y la
 * versión real de la pimienta. `version: 1` solo para la prueba de compatibilidad con lo de antes
 * de 0815. Limpia sus fallos y el apagado (como un PIN nuevo).
 */
export function darPin(personaId: string, pin: string, { version }: { version?: number } = {}) {
  if (!/^\d{6}$/.test(pin)) throw new Error("PIN de 6 dígitos");
  const id = uuid(personaId);
  const prehash = prehashDePrueba(id, pin);
  const v = version ?? versionDePimientaDePrueba();
  if (!Number.isInteger(v)) throw new Error("versión inválida");
  psql(`insert into privado.pines (personal_id, hash, version, pimienta_version, apagado_en)
        values ('${id}', extensions.crypt('${prehash}', extensions.gen_salt('bf', 4)), 2, ${v}, null)
        on conflict (personal_id) do update
          set hash = excluded.hash, version = 2, pimienta_version = ${v}, apagado_en = null,
              actualizado_en = now();
        update privado.pin_fallos
           set fallos_tanda = 0, tandas = 0, fallos_desde_ok = 0, pausado_hasta = null
         where personal_id = '${id}'`);
}

/** Lleva la última actividad de una sesión N minutos al pasado (para probar el bloqueo). */
export function envejecerSesion(sesionId: string, minutos: number) {
  const hace = `now() - make_interval(mins => ${Math.trunc(minutos)})`;
  psql(`update public.sesiones_dispositivo
           set creado_en = least(creado_en, ${hace}), ultimo_uso_en = least(ultimo_uso_en, ${hace})
         where id = '${uuid(sesionId)}';
        update privado.actividad_sesiones
           set actividad_en = least(actividad_en, ${hace}),
               desbloqueada_en = least(desbloqueada_en, ${hace})
         where sesion_id = '${uuid(sesionId)}'`);
}

/** Avisos sin leer del jefe de un servicio (tipo y título). */
export function avisosDelJefe(servicioId: string): { tipo: string; titulo: string }[] {
  const salida = psql(`select coalesce(json_agg(json_build_object('tipo', tipo, 'titulo', titulo)
                         order by creado_en), '[]')::text
                         from public.notificaciones
                        where servicio_id = '${uuid(servicioId)}' and destinatario_id is null
                          and leida_en is null`);
  return JSON.parse(salida || "[]");
}

/**
 * Sube el máximo de dispositivos por persona de un servicio de prueba (0080; por omisión 2):
 * los ayudantes que abren varios "celulares" de la misma persona no prueban ese límite.
 */
export function ampliarDispositivos(servicioId: string, maximo = 50) {
  psql(`insert into public.configuracion_servicio (servicio_id, unidad_id)
        select id, unidad_id from public.servicios where id = '${uuid(servicioId)}'
        on conflict do nothing;
        update public.configuracion_servicio
           set banderas = banderas || jsonb_build_object('dispositivos_por_persona', ${Math.trunc(maximo)})
         where servicio_id = '${uuid(servicioId)}'`);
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
  const salida =
    psql(`select coalesce(json_build_object('operacion', operacion, 'navegador', navegador,
      'ip', host(ip), 'contexto_origen', contexto_origen, 'campos', campos)::text, '')
    from auditoria.cambios
   where tabla = 'public.sesiones_dispositivo' and registro_id = '${uuid(sesionId)}'
   order by id desc limit 1`);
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

/** Revoca una sesión directo con el rol de pruebas (app.revocar_sesion pide la sesión nueva, 0801). */
export async function revocarSesion(sesionId: string) {
  sinError(
    await base()
      .from("sesiones_dispositivo")
      .update({ revocada_en: new Date().toISOString() })
      .eq("id", sesionId)
      .is("revocada_en", null),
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
export async function dispositivoDe(servicioId: string, nombre?: string, enlace?: string) {
  const cliente = clienteAnonimo();
  const { data, error } = await cliente.auth.signInAnonymously();
  if (error || !data.user) throw new Error(`signInAnonymously: ${error?.message ?? "sin usuario"}`);
  const persona = nombre ?? (await medicoDe(servicioId));
  const token = enlace ?? (await enlaceSinRevocar(servicioId, persona));
  sinError(
    await base()
      .schema("app")
      .rpc("canjear_enlace", { token, usuario: data.user.id, navegador: "E2E", ip: null }),
    "canjear_enlace",
  );
  // Es un "celular" de la prueba, no un intruso: su aviso de dispositivo nuevo queda leído para
  // que la alerta "¿No fuiste tú?" no tape las pantallas del navegador de la misma persona.
  psql(`update public.notificaciones set leida_en = now()
         where tipo = 'dispositivo_nuevo' and recurso_id = '${uuid(data.user.id)}'`);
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
  ampliarDispositivos(servicioId);
  const token = await crearEnlacePersona(servicioId, nombre);
  enlaces.set(llave, token);
  return token;
}

/** Token con la forma correcta (43 caracteres base64url) que no existe en la base. */
export function tokenFalso(): string {
  return randomBytes(32).toString("base64url");
}

/**
 * IPv6 al azar distinta por prueba, para no compartir el freno de intentos. Cambia su red /48 (no
 * solo el final): los frenos por origen de la base y del servidor (0825, cuarta auditoría) cuentan
 * una IPv6 por su /48. 32 bits al azar en el /48: dos pruebas casi nunca comparten origen.
 */
export function ipDePrueba(): string {
  const [a, b] = [randomBytes(2).toString("hex"), randomBytes(2).toString("hex")];
  return `2001:${a}:${b}::1`;
}

/**
 * Publica el día de todos los servicios de la unidad, como hace la base al liberar la programación
 * oficial (1246); nadie publica a mano desde 1247.
 */
export function publicarAlLiberar(servicioId: string, fecha: string) {
  psql(`select app.oficial_publicar_servicios(
          (select unidad_id from public.servicios where id = '${servicioId}'), '${fecha}', null)`);
}

/**
 * Quita a la unidad de la prueba los festivos de fábrica de estas semanas (los que la prueba agregó se
 * quedan): si el primer lugar libre cae en 25 de diciembre, la app pregunta antes de guardar.
 */
export function sinFestivosDeFabrica(unidadId: string, servicioId: string): void {
  for (const id of [unidadId, servicioId])
    if (!/^[0-9a-f-]{36}$/.test(id)) throw new Error(`id inválido: ${id}`);
  psql(`insert into public.festivos (unidad_id, servicio_id, fecha, nombre, cambio)
        select '${unidadId}', '${servicioId}', f.fecha, f.nombre, 'quitado'
          from app.hoy_de_la_unidad('${unidadId}') hoy,
               app.festivos_de_unidad('${unidadId}', hoy - 14, hoy + 60) f
         where not exists (select from public.festivos x
                            where x.unidad_id = '${unidadId}' and x.fecha = f.fecha and x.anulado_en is null)`);
}
