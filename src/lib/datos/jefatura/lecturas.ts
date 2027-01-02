import type { FaltaDeAcceso } from "@/lib/acceso/configuracion-acceso";
import type { EnvioDeCodigo, EstadoAcceso, PersonaAcceso } from "@/lib/acceso/accesos-jefatura";
import { empresasDe, empresasParaAcceso, type EmpresaProveedora } from "@/lib/acceso/proveedor";
import { solicitudDeFila, type SolicitudBandeja } from "@/lib/acceso/registro";
import type { ClienteSupabase } from "@/lib/datos/cookies";
import { leerDeFuera, leerLoQueSuplen } from "@/lib/datos/agenda";
import { leerEmpresas } from "@/lib/datos/material/lecturas";
import { diaDeGuardiaEn, fechaEn } from "@/lib/dominio/fechas";
import { periodoDeFuera } from "@/lib/dominio/agenda";
import { sumarDias } from "@/lib/dominio/guardias";
import {
  terminoRotacion,
  type CierreDeRotacion,
  type ActividadSemanal,
  type Grado,
  type TipoAusencia,
  type TipoPersonal,
  type TurnoLaboral,
} from "@/lib/dominio/plantilla";
import type { EntregasNoHechasMes } from "@/lib/dominio/tablero";
import type { SesionJefe } from "./comun";
import { RUTA_QUIROFANO } from "@/lib/navegacion/bloques";

/**
 * Lectores de la jefatura sin Next (docs/auditoria-arquitectura.md §6, punto 5): guardias, rol,
 * plantilla, configuración, turnos, avisos y accesos. Reciben el `cliente` (o la `SesionJefe` cuando
 * necesitan el servicio, que sale solo de `s.jefe`, nunca de un parámetro); la RLS de su servicio
 * decide qué ve. Las pantallas los llaman desde src/app/(personal)/jefatura/datos.ts, que pone la
 * sesión de la petición (cookies) y el `cache()` de React.
 */

function falla(que: string, error: { message: string } | null): never {
  throw new Error(`No se pudo leer ${que}: ${error?.message ?? "sin datos"}`);
}

// ── Plantilla ─────────────────────────────────────────────────────────────────

export interface AusenciaFicha {
  id: string;
  tipo: TipoAusencia;
  desde: string;
  hasta: string;
  nota: string | null;
  version: number;
  suplente: string | null;
  cubre: string[];
}

/** Guardia de un residente (asignación vigente hoy). */
export interface GuardiaDePersona {
  id: string;
  nombre: string;
  activa: boolean;
}

export interface PersonaFicha {
  id: string;
  tipo: TipoPersonal;
  nombre: string;
  activo: boolean;
  /** Desde cuándo está en la lista. */
  agregadoEn: string;
  telegram: string | null;
  /** Datos propios: medicos_base o residentes (0171). Nulos si no aplican a su tipo. */
  matricula: string | null;
  // Médico de base
  turno: TurnoLaboral | null;
  ordenRol: number | null;
  // Residente
  grado: Grado | null;
  rotante: boolean;
  /** Primer día de su rotación (1600); null: de planta, o rotante de antes. */
  inicioRotacion: string | null;
  /** Último día de su rotación: después sale solo de su guardia y de la lista (1434). */
  finRotacion: string | null;
  /** Cuándo deja de entrar, si su rotación tiene último día. */
  cierre: CierreDeRotacion | null;
  /** Los periodos en que rotó antes, del más viejo al más reciente. */
  rotacionesAnteriores: { inicio: string | null; fin: string }[];
  /** Guardia vigente hoy; null = sin guardia asignada (pendiente para el jefe) o ya terminó su rotación. */
  guardia: GuardiaDePersona | null;
  /** La que empieza otro día, a las 07:00: entra a ella o, si hoy tiene otra, pasa. */
  proximaGuardia: { id: string; nombre: string; desde: string } | null;
  dias: Record<ActividadSemanal, number[]>;
  /** Ausencias vigentes o por venir (no anuladas), de la más próxima a la más lejana. */
  ausencias: AusenciaFicha[];
  /** La que cubre hoy, si hay. */
  ausenteHoy: AusenciaFicha | null;
  dispositivos: number;
  /** Enlace personal vigente (0050): desde cuándo y cuántos dispositivos entraron con él. */
  enlace: { desde: string; dispositivos: number; agotado: boolean } | null;
  /** PIN bloqueado por intentos fallidos en algún equipo (hasta cuándo). */
  pinBloqueadoHasta: string | null;
  /** Ya tiene cuenta con contraseña (jefe o suplente, 0082). */
  tieneCuenta: boolean;
  /** Suplencias de jefatura vigentes o por venir (médicos de base). */
  suplencias: { id: string; desde: string; hasta: string; version: number }[];
}

/**
 * Plantilla completa del servicio (activos e inactivos) con sus datos propios, guardia, días,
 * ausencias y dispositivos. `relevo`: el día de las 07:00 siguientes, desde el que vale un cambio de guardia.
 */
export async function leerPlantilla(
  cliente: ClienteSupabase,
  zona: string,
): Promise<{ personas: PersonaFicha[]; hoy: string; relevo: string }> {
  const ahora = new Date();
  const hoy = fechaEn(ahora, zona);
  const diaGuardia = diaDeGuardiaEn(ahora, zona);
  const [
    personal,
    base,
    residentes,
    asignaciones,
    guardias,
    telegram,
    dias,
    ausencias,
    sesiones,
    enlaces,
    bloqueos,
    suplencias,
    rotaciones,
  ] = await Promise.all([
    cliente
      .from("personal")
      .select("id, tipo, nombre_completo, activo, requiere_segundo_factor, creado_en")
      .order("nombre_completo"),
    cliente.from("medicos_base").select("personal_id, matricula, turno, orden_rol"),
    cliente
      .from("residentes")
      .select("personal_id, matricula, grado, rotante, inicio_rotacion, fin_rotacion"),
    cliente
      .from("guardia_asignaciones")
      .select("residente_id, guardia_id, desde, hasta")
      .is("anulado_en", null)
      .or(`hasta.is.null,hasta.gte.${diaGuardia}`)
      .order("desde", { ascending: false }),
    cliente.from("guardias").select("id, nombre, activa"),
    cliente.schema("app").rpc("personal_telegram"),
    cliente
      .from("asignaciones_semanales")
      .select("personal_id, dia_semana, actividad")
      .is("anulado_en", null),
    cliente
      .from("ausentismos")
      .select("id, personal_id, tipo, desde, hasta, nota, version, suplente_id, cubre_dias")
      .is("anulado_en", null)
      .gte("hasta", hoy)
      .order("desde"),
    cliente
      .from("sesiones_dispositivo")
      .select("personal_declarado_id")
      .is("revocada_en", null)
      .not("personal_declarado_id", "is", null),
    cliente.schema("app").rpc("enlaces_del_personal"),
    cliente.schema("app").rpc("pines_bloqueados"),
    cliente
      .from("suplencias_jefatura")
      .select("id, personal_id, desde, hasta, version")
      .is("anulado_en", null)
      .gte("hasta", hoy)
      .order("desde"),
    cliente.schema("app").rpc("rotaciones_del_servicio"),
  ]);
  if (personal.error || !personal.data) falla("la plantilla", personal.error);
  if (base.error) falla("los médicos de base", base.error);
  if (residentes.error) falla("los residentes", residentes.error);
  if (asignaciones.error) falla("las guardias", asignaciones.error);
  if (guardias.error) falla("las guardias", guardias.error);
  if (dias.error) falla("los días", dias.error);
  if (ausencias.error) falla("las ausencias", ausencias.error);
  if (sesiones.error) falla("los dispositivos", sesiones.error);
  if (enlaces.error) falla("los enlaces", enlaces.error);
  if (rotaciones.error) falla("las rotaciones", rotaciones.error);

  const baseDe = new Map((base.data ?? []).map((m) => [m.personal_id, m]));
  const residenteDe = new Map((residentes.data ?? []).map((r) => [r.personal_id, r]));
  const guardiaPorId = new Map((guardias.data ?? []).map((g) => [g.id, g]));
  const guardiaDe = new Map(
    (asignaciones.data ?? [])
      .filter((a) => a.desde <= diaGuardia)
      .map((a) => [a.residente_id, guardiaPorId.get(a.guardia_id)]),
  );
  // De la más lejana a la más próxima: queda la que empieza primero.
  const proximaDe = new Map(
    (asignaciones.data ?? [])
      .filter((a) => a.desde > diaGuardia)
      .map((a) => [a.residente_id, { g: guardiaPorId.get(a.guardia_id), desde: a.desde }]),
  );
  const rotacionDe = new Map((rotaciones.data ?? []).map((x) => [x.residente_id, x]));
  const enlaceDe = new Map((enlaces.data ?? []).map((e) => [e.personal_id, e]));
  const telegramDe = new Map((telegram.data ?? []).map((t) => [t.personal_id, t.telegram_usuario]));
  const personas = personal.data.map((p): PersonaFicha => {
    const suyas = (ausencias.data ?? [])
      .filter((a) => a.personal_id === p.id)
      .map((a) => ({
        id: a.id,
        tipo: a.tipo,
        desde: a.desde,
        hasta: a.hasta,
        nota: a.nota,
        version: a.version,
        suplente: a.suplente_id,
        cubre: a.cubre_dias,
      }));
    const diasDe = (actividad: ActividadSemanal) =>
      (dias.data ?? [])
        .filter((d) => d.personal_id === p.id && d.actividad === actividad)
        .map((d) => d.dia_semana)
        .sort((a, b) => a - b);
    const m = baseDe.get(p.id);
    const r = residenteDe.get(p.id);
    const finRotacion = r?.fin_rotacion ?? null;
    const termino = terminoRotacion({ finRotacion }, hoy);
    const g = termino ? undefined : guardiaDe.get(p.id);
    const proxima = termino ? undefined : proximaDe.get(p.id);
    const rotacion = rotacionDe.get(p.id);
    const enlace = enlaceDe.get(p.id);
    return {
      id: p.id,
      tipo: p.tipo,
      nombre: p.nombre_completo,
      activo: p.activo,
      agregadoEn: p.creado_en,
      telegram: telegramDe.get(p.id) ?? null,
      matricula: m?.matricula ?? r?.matricula ?? null,
      turno: m?.turno ?? null,
      ordenRol: m?.orden_rol ?? null,
      grado: (r?.grado as Grado | null | undefined) ?? null,
      rotante: r?.rotante ?? false,
      inicioRotacion: r?.inicio_rotacion ?? null,
      finRotacion,
      cierre: rotacion?.cierra_en
        ? { en: rotacion.cierra_en, deGuardia: rotacion.de_guardia }
        : null,
      rotacionesAnteriores: (rotacion?.anteriores ??
        []) as unknown as PersonaFicha["rotacionesAnteriores"],
      guardia: g ? { id: g.id, nombre: g.nombre, activa: g.activa } : null,
      proximaGuardia: proxima?.g
        ? { id: proxima.g.id, nombre: proxima.g.nombre, desde: proxima.desde }
        : null,
      dias: { quirofano: diasDe("quirofano"), consulta: diasDe("consulta") },
      ausencias: suyas,
      ausenteHoy: suyas.find((a) => a.desde <= hoy && hoy <= a.hasta) ?? null,
      dispositivos: (sesiones.data ?? []).filter((s) => s.personal_declarado_id === p.id).length,
      enlace: enlace
        ? { desde: enlace.creado_en, dispositivos: enlace.dispositivos, agotado: enlace.agotado }
        : null,
      pinBloqueadoHasta:
        (bloqueos.data ?? []).find((b) => b.personal_id === p.id)?.bloqueado_hasta ?? null,
      tieneCuenta: p.requiere_segundo_factor,
      suplencias: (suplencias.data ?? [])
        .filter((x) => x.personal_id === p.id)
        .map((x) => ({ id: x.id, desde: x.desde, hasta: x.hasta, version: x.version })),
    };
  });
  return { personas, hoy, relevo: sumarDias(diaGuardia, 1) };
}

/** Una persona del servicio por su id (la RLS decide si se ve), para registrar su ausencia. */
export async function leerPersonaParaAusencia(cliente: ClienteSupabase, id: string) {
  const { data } = await cliente
    .from("personal")
    .select("id, nombre_completo, tipo, activo")
    .eq("id", id)
    .maybeSingle();
  return data;
}

// ── Guardias (0172–0174) ──────────────────────────────────────────────────────

export interface GuardiaCatalogo {
  id: string;
  nombre: string;
  activa: boolean;
}

export interface PersonaEnGuardia {
  id: string;
  nombre: string;
  grado: string | null;
}

export interface DiaDeGuardia {
  dia: string;
  guardia: { id: string; nombre: string } | null;
  cubren: PersonaEnGuardia[];
  /** El jefe siempre recibe el motivo; el tipo admite null como la cobertura (0270). */
  faltan: (PersonaEnGuardia & { motivo: string | null; hasta: string })[];
}

export interface Guardias {
  catalogo: GuardiaCatalogo[];
  /**
   * Rotación que rige desde mañana (o la de hoy): el ancla (día que cubre orden[0]; sin ancla,
   * "desde", 0186) y el orden de ids.
   */
  rotacion: { desde: string; ancla: string | null; orden: string[] } | null;
  /** Día de guardia de hoy (AAAA-MM-DD). */
  hoy: string;
  calendario: DiaDeGuardia[];
}

/** Catálogo, rotación y calendario de `dias` días desde hoy (app.calendario_guardias). */
export async function leerGuardias(
  cliente: ClienteSupabase,
  zona: string,
  dias = 28,
): Promise<Guardias> {
  const hoy = diaDeGuardiaEn(new Date(), zona);
  const [catalogo, rotaciones, calendario] = await Promise.all([
    cliente.from("guardias").select("id, nombre, activa").order("creado_en"),
    cliente
      .from("guardia_rotaciones")
      .select("desde, ancla, orden")
      .is("anulado_en", null)
      .lte("desde", sumarDias(hoy, 1))
      .order("desde", { ascending: false })
      .limit(1),
    cliente
      .schema("app")
      .rpc("calendario_guardias", { desde: hoy, hasta: sumarDias(hoy, dias - 1) }),
  ]);
  if (catalogo.error) falla("las guardias", catalogo.error);
  if (rotaciones.error) falla("la rotación", rotaciones.error);
  if (calendario.error) falla("el calendario de guardias", calendario.error);
  return {
    catalogo: catalogo.data ?? [],
    rotacion: rotaciones.data?.[0] ?? null,
    hoy,
    calendario: (calendario.data ?? []) as unknown as DiaDeGuardia[],
  };
}

// ── Rol ───────────────────────────────────────────────────────────────────────

export interface LugarRol {
  id: string;
  nombre: string;
  ordenRol: number | null;
  ausente: boolean;
  ausenteHasta: string | null;
  ultimo: boolean;
  siguiente: boolean;
}

/** Médicos de base activos con su lugar en el rol (app.rol_del_servicio). */
export async function leerRol(cliente: ClienteSupabase): Promise<LugarRol[]> {
  const [{ data, error }, deFuera] = await Promise.all([
    cliente.schema("app").rpc("rol_del_servicio", {}),
    leerDeFuera(cliente),
  ]);
  if (error || !data || !deFuera) falla("el rol", error);
  // El suplente de fuera no entra al rol (1446).
  return data
    .filter((r) => !deFuera.includes(r.personal_id))
    .map((r) => ({
      id: r.personal_id,
      nombre: r.nombre_completo,
      ordenRol: r.orden_rol,
      ausente: r.ausente,
      ausenteHasta: r.ausente_hasta,
      ultimo: r.ultimo,
      siguiente: r.siguiente,
    }));
}

// ── Configuración ─────────────────────────────────────────────────────────────

/** Configuración vigente del servicio del jefe. */
export async function leerConfiguracion(s: SesionJefe) {
  const { data, error } = await s.cliente
    .from("configuracion_servicio")
    .select(
      "servicio_id, umbrales, quirofano, turnos_atencion, camas_censables, version, actualizado_en",
    )
    .eq("servicio_id", s.jefe.servicioId)
    .maybeSingle();
  if (error) falla("la configuración", error);
  return data;
}

export interface VersionConfig {
  version: number;
  desde: string;
  cambios: string[];
}

const NOMBRES_SECCION: Record<string, string> = {
  camas_censables: "Camas censables",
  quirofano: "Quirófano",
  turnos_atencion: "Turnos de atención",
  membrete: "Membrete",
  banderas: "Opciones",
};

/** Últimas versiones de la configuración y qué cambió en cada una (contra la anterior). */
export async function leerVersiones(
  s: SesionJefe,
  nombresUmbral: Record<string, string>,
  limite = 12,
): Promise<VersionConfig[]> {
  const { data, error } = await s.cliente
    .from("configuracion_historial")
    .select("version, contenido, vigente_desde")
    .eq("servicio_id", s.jefe.servicioId)
    .order("version", { ascending: false })
    .limit(limite + 1);
  if (error || !data) falla("las versiones", error);
  return data.slice(0, limite).map((v, i) => {
    const previa = data[i + 1]?.contenido as Record<string, unknown> | undefined;
    const actual = v.contenido as Record<string, unknown>;
    const cambios: string[] = [];
    if (previa) {
      for (const [clave, nombre] of Object.entries(NOMBRES_SECCION)) {
        if (JSON.stringify(actual[clave]) === JSON.stringify(previa[clave])) continue;
        // El orden (0206) y las columnas prendidas (0218) del censo se nombran aparte de las
        // demás opciones.
        const censoDe = (c: Record<string, unknown>) =>
          (c.banderas as { censo?: Record<string, unknown> } | null)?.censo;
        const orden = (c: Record<string, unknown>) => JSON.stringify(censoDe(c)?.orden_columnas);
        const apagadas = (c: Record<string, unknown>) =>
          JSON.stringify(censoDe(c)?.columnas_apagadas);
        const sinColumnas = (c: Record<string, unknown>) => {
          const b = structuredClone((c.banderas ?? {}) as { censo?: Record<string, unknown> });
          if (b.censo) {
            delete b.censo.orden_columnas;
            delete b.censo.columnas_apagadas;
          }
          return JSON.stringify(b);
        };
        if (clave === "banderas") {
          const cambioOrden = orden(actual) !== orden(previa);
          const cambioApagadas = apagadas(actual) !== apagadas(previa);
          if (cambioOrden) cambios.push("Orden de columnas del censo");
          if (cambioApagadas) cambios.push("Columnas del censo");
          if ((cambioOrden || cambioApagadas) && sinColumnas(actual) === sinColumnas(previa))
            continue;
        }
        cambios.push(nombre);
      }
      const ua = (actual.umbrales ?? {}) as Record<string, unknown>;
      const up = (previa.umbrales ?? {}) as Record<string, unknown>;
      for (const clave of Object.keys(ua)) {
        if (ua[clave] !== up[clave]) cambios.push(nombresUmbral[clave] ?? clave);
      }
    }
    return { version: v.version, desde: v.vigente_desde, cambios };
  });
}

/**
 * Configuración del censo del servicio de la sesión (app.config_censo), cruda: se normaliza con
 * `normalizarConfig`. Si la base responde con error, `null`; si la llamada falla, rechaza.
 */
export function leerConfigCenso(s: SesionJefe) {
  return s.cliente
    .schema("app")
    .rpc("config_censo", { servicio: s.jefe.servicioId })
    .then((r) => r.data);
}

/** Rangos de laboratorio (0710) del servicio de la sesión; null si no se pueden leer. */
export function leerConfigLabsDeSesion(cliente: ClienteSupabase) {
  return cliente
    .schema("app")
    .rpc("config_labs_de_sesion")
    .then(
      (r) => (r.error ? null : r.data),
      () => null,
    );
}

/** Ocupación de camas del servicio (app.ocupacion_servicio). */
export async function leerOcupacion(s: SesionJefe) {
  const { data } = await s.cliente
    .schema("app")
    .rpc("ocupacion_servicio", { servicio: s.jefe.servicioId });
  return data?.[0] ?? null;
}

/** Nombre de un servicio, con el id que sale de la sesión; null si no se pudo leer. */
export async function leerNombreDelServicio(cliente: SesionJefe["cliente"], servicioId: string) {
  const { data } = await cliente
    .from("servicios")
    .select("nombre")
    .eq("id", servicioId)
    .maybeSingle();
  return data?.nombre ?? null;
}

/** Nombre del servicio del jefe. */
export async function leerServicio(s: SesionJefe) {
  const nombre = await leerNombreDelServicio(s.cliente, s.jefe.servicioId);
  return { jefe: s.jefe, servicio: nombre ?? "Servicio" };
}

// ── Dispositivos ──────────────────────────────────────────────────────────────

export interface Dispositivo {
  id: string;
  ambito: string;
  personaId: string | null;
  persona: string | null;
  /** Médico de base o residente: la lista los distingue. */
  personaTipo: TipoPersonal | null;
  navegador: string | null;
  etiqueta: string | null;
  creado: string;
  ultimoUso: string;
  /** Computadora compartida del piso (0080). */
  compartida: boolean;
  /** Proveedor de material: su empresa (0820); null si no es proveedor. */
  empresa: string | null;
}

/** Dispositivos con sesión vigente en el servicio. */
export async function leerDispositivos(cliente: ClienteSupabase): Promise<Dispositivo[]> {
  const [sesiones, personal, proveedores] = await Promise.all([
    cliente
      .from("sesiones_dispositivo")
      .select(
        "id, ambito, personal_declarado_id, navegador, etiqueta, creado_en, ultimo_uso_en, compartida",
      )
      .is("revocada_en", null)
      .order("ultimo_uso_en", { ascending: false }),
    cliente.from("personal").select("id, nombre_completo, tipo"),
    // Los proveedores no se leen en personal (su RLS solo deja jefe, médicos y residentes): su
    // nombre y su empresa, con la lectura acotada al servicio de la sesión (0820).
    cliente.schema("app").rpc("nombres_de_proveedores_con_equipo"),
  ]);
  if (sesiones.error || !sesiones.data) falla("los dispositivos", sesiones.error);
  const personas = new Map<string, { nombre_completo: string; tipo: TipoPersonal }>(
    (personal.data ?? []).map((p) => [p.id, p]),
  );
  const empresas = new Map<string, string>();
  for (const p of proveedores.data ?? []) {
    personas.set(p.personal_id, { nombre_completo: p.nombre, tipo: "proveedor" });
    empresas.set(p.personal_id, p.empresa_nombre);
  }
  return sesiones.data.map((s) => ({
    id: s.id,
    ambito: s.ambito,
    personaId: s.personal_declarado_id,
    persona: s.personal_declarado_id
      ? (personas.get(s.personal_declarado_id)?.nombre_completo ?? null)
      : null,
    personaTipo: s.personal_declarado_id
      ? (personas.get(s.personal_declarado_id)?.tipo ?? null)
      : null,
    navegador: s.navegador,
    etiqueta: s.etiqueta,
    creado: s.creado_en,
    ultimoUso: s.ultimo_uso_en,
    compartida: s.compartida,
    empresa: s.personal_declarado_id ? (empresas.get(s.personal_declarado_id) ?? null) : null,
  }));
}

// ── Turnos de atención ────────────────────────────────────────────────────────

export interface TurnoDelDia {
  id: string;
  numero: number;
  nombre: string;
  motivo: string;
  canal: string;
  fueraDeCupo: boolean;
  tomado: string;
  cerrado: boolean;
}

/** Turnos de atención de hoy, en la zona de la unidad. */
export async function leerTurnosDeHoy(s: SesionJefe): Promise<TurnoDelDia[]> {
  const hoy = fechaEn(new Date(), s.jefe.zonaHoraria);
  const { data: jornada } = await s.cliente
    .from("turnos_jornadas")
    .select("id")
    .eq("servicio_id", s.jefe.servicioId)
    .eq("fecha", hoy)
    .maybeSingle();
  if (!jornada) return [];
  const { data, error } = await s.cliente
    .from("turnos")
    .select("id, numero, nombre, motivo, canal, fuera_de_cupo, tomado_en, cerrado_en")
    .eq("jornada_id", jornada.id)
    .is("quitado_en", null)
    .order("numero");
  if (error || !data) falla("los turnos", error);
  return data.map((t) => ({
    id: t.id,
    numero: t.numero,
    nombre: t.nombre,
    motivo: t.motivo,
    canal: t.canal,
    fueraDeCupo: t.fuera_de_cupo,
    tomado: t.tomado_en,
    cerrado: t.cerrado_en !== null,
  }));
}

// ── Avisos ────────────────────────────────────────────────────────────────────

export interface AvisoJefatura {
  id: string;
  tipo: string;
  severidad: string;
  titulo: string;
  cuerpo: string | null;
  creado: string;
  recursoTipo: string | null;
  recursoId: string | null;
}

/** Avisos automáticos al jefe sin leer (dispositivo nuevo, ráfaga, alta, PIN, rotante; 0080–0083). */
export async function leerAvisos(cliente: ClienteSupabase): Promise<AvisoJefatura[]> {
  const { data, error } = await cliente
    .from("notificaciones")
    .select("id, tipo, severidad, titulo, cuerpo, creado_en, recurso_tipo, recurso_id")
    .is("destinatario_id", null)
    .is("leida_en", null)
    .is("resuelta_en", null)
    .order("creado_en", { ascending: false })
    .limit(20);
  if (error) falla("los avisos", error);
  return (data ?? []).map((n) => ({
    id: n.id,
    tipo: n.tipo,
    severidad: n.severidad,
    titulo: n.titulo,
    cuerpo: n.cuerpo,
    creado: n.creado_en,
    recursoTipo: n.recurso_tipo,
    recursoId: n.recurso_id,
  }));
}

export interface AvisoAcceso extends AvisoJefatura {
  /** Acción propia del aviso además de "Listo". */
  accion:
    | { tipo: "revisar"; href: string }
    | { tipo: "desbloquear"; personaId: string; nombre: string }
    | null;
}

export interface PinBloqueado {
  personaId: string;
  nombre: string;
  hasta: string;
}

export interface AvisosAcceso {
  avisos: AvisoAcceso[];
  /** Solicitudes del enlace que esperan autorización (1004): el aviso del tablero y el número. */
  solicitudes: SolicitudBandeja[];
  /** Avisos que no son de acceso (alta de un paciente): en el tablero, nunca en Accesos. */
  otros: AvisoAcceso[];
  /** Cirugías que quitó un egreso, y en qué quedaron si se deshizo (1424): también del tablero. */
  cirugias: AvisoAcceso[];
  /** Suspendidas de consulta externa que ya tienen sus estudios (1416): «Pide tu decisión». */
  completas: AvisoAcceso[];
  /** PIN bloqueados ahora sin aviso pendiente (ya leído o anterior). */
  pinesSinAviso: PinBloqueado[];
  /** Renglones del tablero: el número del engrane. */
  total: number;
  /** Para Configuración: PIN bloqueados (Accesos) y dispositivos nuevos por revisar. */
  pinesBloqueados: number;
  dispositivosNuevos: number;
}

export const RUTA_DISPOSITIVOS = "/jefatura/dispositivos";

/** Avisos automáticos que no son de acceso (0083): no van al tablero ni al número del engrane. */
const EXTERNA_COMPLETA = "externa_completa";
const TIPOS_NO_ACCESO = new Set(["egreso_alta", "cirugia_egreso", EXTERNA_COMPLETA]);

/**
 * La bandeja del registro con enlace (app.solicitudes_de_mi_servicio, 1004): pendientes y no
 * autorizadas de los últimos 30 días del servicio de la sesión.
 */
export async function leerSolicitudesDeAcceso(
  cliente: ClienteSupabase,
): Promise<SolicitudBandeja[]> {
  const { data, error } = await cliente.schema("app").rpc("solicitudes_de_mi_servicio");
  if (error) falla("las solicitudes de acceso", error);
  return (data ?? []).map(solicitudDeFila);
}

/**
 * Avisos sin leer más los PIN bloqueados en este momento (app.pines_bloqueados). `solicitudes`
 * permite pasar la lectura de la bandeja ya compartida en la petición (la pantalla la guarda con
 * `cache()`); sin ella, se lee aquí.
 */
export async function leerAvisosAcceso(
  cliente: ClienteSupabase,
  solicitudes: () => Promise<SolicitudBandeja[]> = () => leerSolicitudesDeAcceso(cliente),
): Promise<AvisosAcceso> {
  const [todos, pines, personal, bandeja] = await Promise.all([
    leerAvisos(cliente),
    cliente.schema("app").rpc("pines_bloqueados"),
    cliente.from("personal").select("id, nombre_completo"),
    solicitudes().catch(() => [] as SolicitudBandeja[]),
  ]);
  if (pines.error) falla("los PIN bloqueados", pines.error);
  const avisos = todos.filter((a) => !TIPOS_NO_ACCESO.has(a.tipo));
  const deTipo = (tipo: string) =>
    todos.filter((a) => a.tipo === tipo).map((a): AvisoAcceso => ({ ...a, accion: null }));
  // Mi servicio abre con la cirugía tomada. Se quita solo al reprogramarla.
  const completas = todos
    .filter((a) => a.tipo === EXTERNA_COMPLETA && a.recursoId)
    .map((a): AvisoAcceso => ({
      ...a,
      accion: { tipo: "revisar", href: `${RUTA_QUIROFANO}?programar=${a.recursoId}` },
    }));
  const nombres = new Map((personal.data ?? []).map((p) => [p.id, p.nombre_completo]));
  const bloqueados = (pines.data ?? []).map((b) => ({
    personaId: b.personal_id,
    nombre: nombres.get(b.personal_id) ?? "Alguien del servicio",
    hasta: b.bloqueado_hasta,
  }));
  const conAccion: AvisoAcceso[] = avisos.map((a): AvisoAcceso => {
    if (a.tipo === "dispositivo_nuevo") {
      return { ...a, accion: { tipo: "revisar", href: RUTA_DISPOSITIVOS } };
    }
    const bloqueado =
      a.tipo === "pin_bloqueado" && a.recursoId
        ? bloqueados.find((b) => b.personaId === a.recursoId)
        : undefined;
    return {
      ...a,
      accion: bloqueado
        ? { tipo: "desbloquear", personaId: bloqueado.personaId, nombre: bloqueado.nombre }
        : null,
    };
  });
  // Un aviso por persona bloqueada basta; los avisos repetidos del mismo PIN se quedan sin botón.
  const vistos = new Set<string>();
  for (const a of conAccion) {
    if (a.accion?.tipo !== "desbloquear") continue;
    if (vistos.has(a.accion.personaId)) a.accion = null;
    else vistos.add(a.accion.personaId);
  }
  const pinesSinAviso = bloqueados.filter((b) => !vistos.has(b.personaId));
  const esperan = bandeja.filter((x) => x.estado === "pendiente");
  return {
    avisos: conAccion,
    solicitudes: esperan,
    otros: deTipo("egreso_alta"),
    cirugias: deTipo("cirugia_egreso"),
    completas,
    pinesSinAviso,
    total: conAccion.length + pinesSinAviso.length + esperan.length,
    pinesBloqueados: bloqueados.length,
    dispositivosNuevos: avisos.filter((a) => a.tipo === "dispositivo_nuevo").length,
  };
}

// ── Tablero ───────────────────────────────────────────────────────────────────

/** La cuenta del mes de entregas «No se entregó» por guardia (0222); null si no se pudo leer. */
export async function leerEntregasNoHechas(
  cliente: ClienteSupabase,
): Promise<EntregasNoHechasMes | null> {
  try {
    const { data, error } = await cliente.schema("app").rpc("entregas_no_hechas_mes");
    return error || !data ? null : (data as unknown as EntregasNoHechasMes);
  } catch {
    return null;
  }
}

// ── Accesos ───────────────────────────────────────────────────────────────────

export interface DireccionHospital {
  /** Código de la dirección fija (/h/<código>); null si la unidad aún no tiene uno. */
  codigo: string | null;
  hospital: string;
  servicio: string;
}

export interface LecturaAccesos {
  personas: PersonaAcceso[];
  /** Quien modera la colegiada la ve en el filtro «Colegiada» (solo lista). */
  colegiada: PersonaAcceso[] | null;
  /** Proveedores activos del servicio (lista propia; no cuentan en «N de M»). */
  proveedores: PersonaAcceso[];
  /** Empresas para el campo «Empresa»: las activas de Material y las de cuentas ya dadas de alta. */
  empresas: EmpresaProveedora[];
  resumen: {
    total: number;
    conPin: number;
    /** Día en que se apagan los enlaces personales; null si el plazo aún no empieza (0823). */
    enlacesHasta: string | null;
    /** Hoy en el reloj del servicio (para contar los días que faltan). */
    hoy: string | null;
    /** Personas del servicio que aún tienen un enlace personal vivo. */
    conEnlace: number;
  };
  /** Lo que le falta al acceso fuera de la app (aviso rojo); vacío si nada. */
  faltan: FaltaDeAcceso[];
  /** Quien mira es el jefe titular (solo él cambia la dirección). */
  titular: boolean;
  direccion: DireccionHospital;
  /** Origen público de la app (para la dirección y el QR de la hoja). */
  origen: string;
  fotos: Record<string, string>;
  /** Hoy en el reloj del servicio, para la fecha mínima del fin de rotación. */
  generadoEn: string;
  /** ¿Está configurado el envío de códigos por Telegram? (si no, compartir o imprimir). */
  telegram: boolean;
  /** El enlace de invitación del servicio (/r/<código>, 1003); null si no se pudo leer. */
  invitacion: { codigo: string; recibe: boolean; esperan: number } | null;
  /** La bandeja: pendientes y no autorizadas de los últimos 30 días. */
  solicitudes: SolicitudBandeja[];
  /** Guardias activas: al autorizar a un residente se le da una. */
  guardias: { id: string; nombre: string }[];
}

/** Lo de Accesos que sale de la base (sin fotos, faltas, origen ni Telegram, que no son lecturas). */
export type AccesosDelServicio = Pick<
  LecturaAccesos,
  | "personas"
  | "colegiada"
  | "proveedores"
  | "empresas"
  | "resumen"
  | "direccion"
  | "invitacion"
  | "guardias"
>;

const ESTADOS = new Set<EstadoAcceso>([
  "activo",
  "falta_pin",
  "codigo_vencido",
  "codigo_anulado",
  "pin_apagado",
  "termina_rotacion",
  "baja",
]);

function estado(texto: string | null): EstadoAcceso {
  return ESTADOS.has(texto as EstadoAcceso) ? (texto as EstadoAcceso) : "falta_pin";
}

function codigo(tipo: string | null, vence: string | null): PersonaAcceso["codigo"] {
  return (tipo === "alta" || tipo === "pin") && vence ? { tipo, venceEn: vence } : null;
}

function envio(
  canal: string | null,
  estadoEnvio: string | null,
  en: string | null,
): EnvioDeCodigo | null {
  return (canal === "telegram" || canal === "compartido" || canal === "hoja") && estadoEnvio && en
    ? { canal, estado: estadoEnvio, en }
    : null;
}

/**
 * Accesos del servicio de la sesión: la base decide el servicio y la unidad
 * (app.accesos_del_servicio y app.resumen_accesos_del_servicio, 0807; app.direccion_del_hospital,
 * 0812). La colegiada se lista solo si quien mira la modera (app.personas_de_la_colegiada, 0810);
 * si no, no aparece. Los proveedores activos del servicio (app.proveedores_del_servicio, 0819–0820)
 * van en su propia lista, con los mismos estados que el personal. Las empresas de Material (1269)
 * dicen quién está ligado y se sugieren al dar acceso.
 */
export async function leerAccesosDelServicio(
  cliente: ClienteSupabase,
): Promise<AccesosDelServicio> {
  const [
    filas,
    resumen,
    direccion,
    residentes,
    colegiada,
    proveedores,
    invitacion,
    guardias,
    material,
    suplen,
  ] = await Promise.all([
    cliente.schema("app").rpc("accesos_del_servicio"),
    cliente.schema("app").rpc("resumen_accesos_del_servicio"),
    cliente.schema("app").rpc("direccion_del_hospital"),
    cliente.from("residentes").select("personal_id, grado"),
    cliente.schema("app").rpc("personas_de_la_colegiada"),
    cliente.schema("app").rpc("proveedores_del_servicio"),
    cliente.schema("app").rpc("invitacion_de_mi_servicio"),
    cliente.from("guardias").select("id, nombre").eq("activa", true).order("creado_en"),
    // Si Material no responde, Accesos sigue: quedan las empresas de las cuentas y, al guardar, el
    // servidor vuelve a buscar la empresa.
    leerEmpresas(cliente).catch(() => null),
    leerLoQueSuplen(cliente),
  ]);
  if (!suplen) falla("los suplentes de fuera", null);
  if (filas.error || !filas.data) falla("los accesos", filas.error);
  if (resumen.error) falla("el resumen de accesos", resumen.error);
  if (direccion.error) falla("la dirección del hospital", direccion.error);
  if (guardias.error) falla("las guardias", guardias.error);
  const grado = new Map((residentes.data ?? []).map((r) => [r.personal_id, r.grado]));

  const hoy = resumen.data?.[0]?.hoy ?? "";
  const personas = filas.data.map((f): PersonaAcceso => ({
    id: f.personal_id,
    nombre: f.nombre,
    grupo: f.grupo === "medico_base" ? "medico_base" : "residente",
    detalle: f.grupo === "residente" ? (grado.get(f.personal_id) ?? null) : null,
    estado: estado(f.estado),
    codigo: codigo(f.codigo_tipo, f.codigo_vence_en),
    vencioEn: f.codigo_vencio_en ?? null,
    fin: suplen.has(f.personal_id) ? null : f.fin_acceso,
    fuera: suplen.has(f.personal_id)
      ? periodoDeFuera(suplen.get(f.personal_id) ?? [], hoy)
      : undefined,
    ultimoIngreso: f.ultimo_ingreso,
    equipos: f.equipos ?? 0,
    faltaFoto: f.falta_foto === true,
    telefonoTapado: f.telefono_tapado ?? null,
    envio: envio(f.envio_canal, f.envio_estado, f.envio_en),
  }));
  // La colegiada: solo si quien mira la modera (si no, la base responde 42501 y no se muestra).
  const deColegiada = colegiada.error
    ? null
    : (colegiada.data ?? [])
        .filter((c) => c.activo)
        .map((c): PersonaAcceso => ({
          id: c.personal_id,
          nombre: c.nombre,
          grupo: "colegiada",
          detalle: c.servicio_origen_nombre,
          estado: estado(c.estado),
          codigo: codigo(c.codigo_tipo, c.codigo_vence_en),
          vencioEn: c.codigo_vencio_en ?? null,
          fin: null,
          ultimoIngreso: c.ultimo_ingreso,
          equipos: c.equipos ?? 0,
          faltaFoto: false,
          telefonoTapado: c.telefono_tapado ?? null,
          envio: envio(c.envio_canal, c.envio_estado, c.envio_en),
        }));

  // Proveedores: solo la jefatura los lee (si la base dice que no, la lista sale vacía).
  const todosProveedores = proveedores.error ? [] : (proveedores.data ?? []);
  const deCuentas = todosProveedores.map((p) => ({
    empresa: p.empresa_nombre,
    referencia: p.referencia ?? null,
  }));
  const deMaterial = material && new Set(material.map((m) => m.id));
  const deProveedores = todosProveedores
    .filter((p) => p.activo)
    .map((p): PersonaAcceso => ({
      id: p.personal_id,
      nombre: p.nombre,
      grupo: "proveedor",
      detalle: p.empresa_nombre,
      estado: estado(p.estado),
      codigo: codigo(p.codigo_tipo, p.codigo_vence_en),
      vencioEn: p.codigo_vencio_en ?? null,
      fin: null,
      ultimoIngreso: p.ultimo_ingreso,
      equipos: p.equipos ?? 0,
      faltaFoto: false,
      telefonoTapado: p.tiene_telefono ? (p.telefono_tapado ?? null) : null,
      envio: envio(p.envio_canal, p.envio_estado, p.envio_en),
      ligada: Boolean(p.referencia && (!deMaterial || deMaterial.has(p.referencia))),
      referencia: p.referencia ?? null,
    }));

  const r = resumen.data?.[0];
  const d = direccion.data?.[0];
  return {
    personas,
    colegiada: deColegiada && deColegiada.length ? deColegiada : null,
    proveedores: deProveedores,
    empresas: material ? empresasParaAcceso(material, deCuentas) : empresasDe(deCuentas),
    resumen: {
      total: r?.total ?? 0,
      conPin: r?.con_pin ?? 0,
      enlacesHasta: r?.enlaces_hasta ?? null,
      hoy: r?.hoy ?? null,
      conEnlace: r?.con_enlace ?? 0,
    },
    direccion: {
      codigo: d?.codigo ?? null,
      hospital: d?.hospital ?? "",
      servicio: d?.servicio ?? "",
    },
    guardias: guardias.data ?? [],
    invitacion: invitacion.data?.[0]
      ? {
          codigo: invitacion.data[0].codigo,
          recibe: invitacion.data[0].recibe,
          esperan: invitacion.data[0].esperan,
        }
      : null,
  };
}

/** Ids de quienes moderan la colegiada; null si quien mira no puede verlo. */
export function leerIdsDeModeradores(cliente: ClienteSupabase) {
  return cliente
    .schema("app")
    .rpc("moderadores_de_la_colegiada")
    .then(
      (r) => (r.error ? null : (r.data ?? []).map((m) => m.personal_id)),
      () => null,
    );
}

/**
 * La matrícula de quien lleva la jefatura: la del titular en `jefes` (1480); la del suplente es la que ya tiene
 * como médico de base. null: todavía no la escribe. undefined: su ficha no se lee en este servicio.
 */
export async function leerMiMatricula({
  cliente,
  jefe,
}: SesionJefe): Promise<string | null | undefined> {
  const { data, error } = await (
    jefe.titular
      ? cliente.from("jefes").select("matricula")
      : cliente.from("medicos_base").select("matricula")
  )
    .eq("personal_id", jefe.id)
    .maybeSingle();
  if (error) falla("tu matrícula", error);
  return data ? data.matricula : jefe.titular ? null : undefined;
}
