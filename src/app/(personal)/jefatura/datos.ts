import { cache } from "react";
import { fechaMerida } from "@/lib/dominio/fechas";
import type {
  ActividadSemanal,
  Grado,
  TipoAusencia,
  TipoPersonal,
  TurnoLaboral,
} from "@/lib/dominio/plantilla";
import { exigirJefe } from "@/lib/datos/exigir-sesion";

/**
 * Lecturas de las pantallas de la jefatura, siempre con la sesión del jefe (la RLS de su
 * servicio decide qué ve). Una sola lectura de la cuenta por petición.
 */
export const jefeDeLaPeticion = cache(exigirJefe);

export interface AusenciaFicha {
  id: string;
  tipo: TipoAusencia;
  desde: string;
  hasta: string;
  nota: string | null;
  version: number;
}

export interface PersonaFicha {
  id: string;
  tipo: TipoPersonal;
  nombre: string;
  matricula: string | null;
  grado: Grado | null;
  turno: TurnoLaboral | null;
  activo: boolean;
  ordenRol: number | null;
  version: number;
  telegram: string | null;
  dias: Record<ActividadSemanal, number[]>;
  /** Ausencias vigentes o por venir (no anuladas), de la más próxima a la más lejana. */
  ausencias: AusenciaFicha[];
  /** La que cubre hoy, si hay. */
  ausenteHoy: AusenciaFicha | null;
  dispositivos: number;
  /** Enlace personal vigente (0050): desde cuándo y cuántos dispositivos entraron con él. */
  enlace: { desde: string; dispositivos: number; agotado: boolean } | null;
  /** Fin de rotación (0080): desde el día siguiente su acceso se apaga solo. */
  accesoHasta: string | null;
  /** PIN bloqueado por intentos fallidos en algún equipo (hasta cuándo). */
  pinBloqueadoHasta: string | null;
  /** Ya tiene cuenta con contraseña (jefe o suplente, 0082). */
  tieneCuenta: boolean;
  /** Suplencias de jefatura vigentes o por venir (médicos de base). */
  suplencias: { id: string; desde: string; hasta: string; version: number }[];
}

function falla(que: string, error: { message: string } | null): never {
  throw new Error(`No se pudo leer ${que}: ${error?.message ?? "sin datos"}`);
}

/** Plantilla completa del servicio (activos e inactivos) con días, ausencias y dispositivos. */
export async function leerPlantilla(): Promise<{ personas: PersonaFicha[]; hoy: string }> {
  const { cliente } = await jefeDeLaPeticion();
  const hoy = fechaMerida(new Date());
  const [personal, telegram, dias, ausencias, sesiones, enlaces, bloqueos, suplencias] =
    await Promise.all([
      cliente
        .from("personal")
        .select(
          "id, tipo, nombre_completo, matricula, grado, turno, activo, orden_rol, version, acceso_hasta, requiere_segundo_factor",
        )
        .order("nombre_completo"),
      cliente.schema("app").rpc("personal_telegram"),
      cliente
        .from("asignaciones_semanales")
        .select("personal_id, dia_semana, actividad")
        .is("anulado_en", null),
      cliente
        .from("ausentismos")
        .select("id, personal_id, tipo, desde, hasta, nota, version")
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
    ]);
  if (personal.error || !personal.data) falla("la plantilla", personal.error);
  if (dias.error) falla("los días", dias.error);
  if (ausencias.error) falla("las ausencias", ausencias.error);
  if (sesiones.error) falla("los dispositivos", sesiones.error);

  if (enlaces.error) falla("los enlaces", enlaces.error);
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
      }));
    const diasDe = (actividad: ActividadSemanal) =>
      (dias.data ?? [])
        .filter((d) => d.personal_id === p.id && d.actividad === actividad)
        .map((d) => d.dia_semana)
        .sort((a, b) => a - b);
    return {
      id: p.id,
      tipo: p.tipo,
      nombre: p.nombre_completo,
      matricula: p.matricula,
      grado: (p.grado as Grado | null) ?? null,
      turno: p.turno,
      activo: p.activo,
      ordenRol: p.orden_rol,
      version: p.version,
      telegram: telegramDe.get(p.id) ?? null,
      dias: { quirofano: diasDe("quirofano"), consulta: diasDe("consulta") },
      ausencias: suyas,
      ausenteHoy: suyas.find((a) => a.desde <= hoy && hoy <= a.hasta) ?? null,
      dispositivos: (sesiones.data ?? []).filter((s) => s.personal_declarado_id === p.id).length,
      enlace: enlaceDe.has(p.id)
        ? {
            desde: enlaceDe.get(p.id)!.creado_en,
            dispositivos: enlaceDe.get(p.id)!.dispositivos,
            agotado: enlaceDe.get(p.id)!.agotado,
          }
        : null,
      accesoHasta: p.acceso_hasta,
      pinBloqueadoHasta:
        (bloqueos.data ?? []).find((b) => b.personal_id === p.id)?.bloqueado_hasta ?? null,
      tieneCuenta: p.requiere_segundo_factor,
      suplencias: (suplencias.data ?? [])
        .filter((x) => x.personal_id === p.id)
        .map((x) => ({ id: x.id, desde: x.desde, hasta: x.hasta, version: x.version })),
    };
  });
  return { personas, hoy };
}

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
export async function leerRol(): Promise<LugarRol[]> {
  const { cliente } = await jefeDeLaPeticion();
  const { data, error } = await cliente.schema("app").rpc("rol_del_servicio", {});
  if (error || !data) falla("el rol", error);
  return data.map((r) => ({
    id: r.personal_id,
    nombre: r.nombre_completo,
    ordenRol: r.orden_rol,
    ausente: r.ausente,
    ausenteHasta: r.ausente_hasta,
    ultimo: r.ultimo,
    siguiente: r.siguiente,
  }));
}

/** Configuración vigente del servicio del jefe. */
export async function leerConfiguracion() {
  const { cliente, jefe } = await jefeDeLaPeticion();
  const { data, error } = await cliente
    .from("configuracion_servicio")
    .select(
      "servicio_id, umbrales, quirofano, turnos_atencion, camas_censables, version, actualizado_en",
    )
    .eq("servicio_id", jefe.servicioId)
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
  nombresUmbral: Record<string, string>,
  limite = 12,
): Promise<VersionConfig[]> {
  const { cliente, jefe } = await jefeDeLaPeticion();
  const { data, error } = await cliente
    .from("configuracion_historial")
    .select("version, contenido, vigente_desde")
    .eq("servicio_id", jefe.servicioId)
    .order("version", { ascending: false })
    .limit(limite + 1);
  if (error || !data) falla("las versiones", error);
  return data.slice(0, limite).map((v, i) => {
    const previa = data[i + 1]?.contenido as Record<string, unknown> | undefined;
    const actual = v.contenido as Record<string, unknown>;
    const cambios: string[] = [];
    if (previa) {
      for (const [clave, nombre] of Object.entries(NOMBRES_SECCION)) {
        if (JSON.stringify(actual[clave]) !== JSON.stringify(previa[clave])) cambios.push(nombre);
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

export interface Dispositivo {
  id: string;
  ambito: string;
  personaId: string | null;
  persona: string | null;
  navegador: string | null;
  etiqueta: string | null;
  creado: string;
  ultimoUso: string;
  /** Computadora compartida del piso (0080). */
  compartida: boolean;
}

/** Dispositivos con sesión vigente en el servicio. */
export async function leerDispositivos(): Promise<Dispositivo[]> {
  const { cliente } = await jefeDeLaPeticion();
  const [sesiones, personal] = await Promise.all([
    cliente
      .from("sesiones_dispositivo")
      .select(
        "id, ambito, personal_declarado_id, navegador, etiqueta, creado_en, ultimo_uso_en, compartida",
      )
      .is("revocada_en", null)
      .order("ultimo_uso_en", { ascending: false }),
    cliente.from("personal").select("id, nombre_completo"),
  ]);
  if (sesiones.error || !sesiones.data) falla("los dispositivos", sesiones.error);
  const nombres = new Map((personal.data ?? []).map((p) => [p.id, p.nombre_completo]));
  return sesiones.data.map((s) => ({
    id: s.id,
    ambito: s.ambito,
    personaId: s.personal_declarado_id,
    persona: s.personal_declarado_id ? (nombres.get(s.personal_declarado_id) ?? null) : null,
    navegador: s.navegador,
    etiqueta: s.etiqueta,
    creado: s.creado_en,
    ultimoUso: s.ultimo_uso_en,
    compartida: s.compartida,
  }));
}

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

/** Turnos de atención de hoy (Mérida). */
export async function leerTurnosDeHoy(): Promise<TurnoDelDia[]> {
  const { cliente, jefe } = await jefeDeLaPeticion();
  const hoy = fechaMerida(new Date());
  const { data: jornada } = await cliente
    .from("turnos_jornadas")
    .select("id")
    .eq("servicio_id", jefe.servicioId)
    .eq("fecha", hoy)
    .maybeSingle();
  if (!jornada) return [];
  const { data, error } = await cliente
    .from("turnos")
    .select("id, numero, nombre, motivo, canal, fuera_de_cupo, tomado_en, cerrado_en")
    .eq("jornada_id", jornada.id)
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

/** Ocupación de camas del servicio (app.ocupacion_servicio). */
export async function leerOcupacion() {
  const { cliente, jefe } = await jefeDeLaPeticion();
  const { data } = await cliente
    .schema("app")
    .rpc("ocupacion_servicio", { servicio: jefe.servicioId });
  return data?.[0] ?? null;
}

/** Nombre del servicio del jefe. */
export async function leerServicio() {
  const { cliente, jefe } = await jefeDeLaPeticion();
  const { data } = await cliente
    .from("servicios")
    .select("nombre")
    .eq("id", jefe.servicioId)
    .maybeSingle();
  return { jefe, servicio: data?.nombre ?? "Servicio" };
}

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
export async function leerAvisos(): Promise<AvisoJefatura[]> {
  const { cliente } = await jefeDeLaPeticion();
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

// ── Avisos de acceso (tablero, engrane y Configuración) ──────────────────────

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
  /** Avisos que no son de acceso (alta de un paciente): solo en la pantalla de Accesos. */
  otros: AvisoAcceso[];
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
const TIPOS_NO_ACCESO = new Set(["egreso_alta"]);

/**
 * Avisos sin leer más los PIN bloqueados en este momento (app.pines_bloqueados). Una lectura por
 * petición: la usan el tablero, el contador del engrane y Configuración.
 */
export const leerAvisosAcceso = cache(async (): Promise<AvisosAcceso> => {
  const { cliente } = await jefeDeLaPeticion();
  const [todos, pines, personal] = await Promise.all([
    leerAvisos(),
    cliente.schema("app").rpc("pines_bloqueados"),
    cliente.from("personal").select("id, nombre_completo"),
  ]);
  if (pines.error) falla("los PIN bloqueados", pines.error);
  const avisos = todos.filter((a) => !TIPOS_NO_ACCESO.has(a.tipo));
  const otros = todos
    .filter((a) => TIPOS_NO_ACCESO.has(a.tipo))
    .map((a): AvisoAcceso => ({ ...a, accion: null }));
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
  return {
    avisos: conAccion,
    otros,
    pinesSinAviso,
    total: conAccion.length + pinesSinAviso.length,
    pinesBloqueados: bloqueados.length,
    dispositivosNuevos: avisos.filter((a) => a.tipo === "dispositivo_nuevo").length,
  };
});
