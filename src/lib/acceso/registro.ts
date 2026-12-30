/**
 * Registro con un enlace o un QR y bandeja de autorización (Acceso, 1003–1004; plan
 * docs/propuestas/acceso-registro-plan.md; maqueta acceso-registro.html). Reglas puras que usan el
 * formulario público (/registro), el servidor que lo recibe y la bandeja de Jefatura › Accesos.
 * La base vuelve a revisar todo; aquí solo se decide qué se muestra y qué se manda.
 *
 * Primera entrega: residentes y médicos de base del servicio. La colegiada va después.
 */

import { haceCuanto } from "@/lib/dominio/censo/antiguedad";
import { codigoDeSqlstate } from "@/lib/datos/errores";
import { sumarDias } from "@/lib/dominio/guardias";
import { fechaCorta, GRADOS, matriculaValida, type Grado } from "@/lib/dominio/plantilla";
import { quienYCuando, type Choque } from "@/lib/dominio/guardado";
import { RUTA_SOLICITUDES } from "@/lib/navegacion/configuracion";

/** Cookie httpOnly con el código del enlace que abrió este teléfono (lo deja /r/<código>). */
export const COOKIE_REGISTRO = "gd_registro";

/** Página del formulario (a la que lleva /r/<código>). */
export const RUTA_REGISTRO = "/registro";

/**
 * La bandeja: Configuración › Personas y acceso › Solicitudes (entrega 2A; el «Revisar» del tablero
 * lleva aquí). En Jefatura › Accesos sigue también, en su sección #solicitudes.
 */
export const RUTA_BANDEJA = RUTA_SOLICITUDES;

/** Pendientes por servicio: con estas, el enlace deja de recibir hasta que Jefatura revise. */
export const TOPE_PENDIENTES = 30;

/** Segundos para «Deshacer» antes de mandar «Autorizar» o «No autorizar». */
export const SEGUNDOS_DESHACER = 5;

const FORMA_CODIGO = /^[2-9a-hjkmnp-z]{4}-[2-9a-hjkmnp-z]{4}-[2-9a-hjkmnp-z]{4}$/;

/** Código del enlace (12 símbolos al azar en 3 grupos), en minúsculas, o null si no tiene forma. */
export function codigoDeInvitacion(texto: string | null | undefined): string | null {
  const codigo = (texto ?? "").trim().toLowerCase();
  return FORMA_CODIGO.test(codigo) ? codigo : null;
}

export type CategoriaSolicitud =
  "residente" | "medico_base" | "colegiada_medico" | "colegiada_asistente";

/** Las de la colegiada (segunda entrega, 1101): eligen su servicio del hospital. */
export function esDeColegiada(categoria: string | null | undefined): boolean {
  return categoria === "colegiada_medico" || categoria === "colegiada_asistente";
}

/** Un servicio del hospital de la lista cerrada del enlace (Quirófano, 1007). */
export interface ServicioDelHospital {
  id: string;
  nombre: string;
  /** Opera (admite médicos); si no, solo asiste (solo asistentes). */
  opera: boolean;
}

/** La lista cerrada que se ofrece a cada categoría: un médico solo en servicios que operan. */
export function serviciosPara(
  categoria: CategoriaSolicitud | null,
  servicios: readonly ServicioDelHospital[],
): ServicioDelHospital[] {
  if (categoria === "colegiada_medico") return servicios.filter((s) => s.opera);
  if (categoria === "colegiada_asistente") return [...servicios];
  return [];
}

export interface DatosSolicitud {
  nombre: string;
  categoria: CategoriaSolicitud | null;
  /** Solo residentes: R1 a R8. Un rotante también lo dice. */
  grado: Grado | null;
  /** Solo residentes: viene de otro servicio u hospital por un tiempo. */
  rotante: boolean;
  /** Solo la colegiada: su servicio del hospital (de la lista cerrada). */
  servicioHospital?: string | null;
  /** Solo el médico de base, y obligatoria (1481). */
  matricula?: string;
}

/** El nombre como se guarda: sin espacios de más. */
export function limpiarNombre(nombre: string): string {
  return nombre.replace(/\s+/g, " ").trim();
}

/** Para comparar nombres (como app.nombre_normalizado): sin acentos, sin mayúsculas, sin dobles espacios. */
export function nombreBuscable(nombre: string): string {
  return limpiarNombre(nombre)
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
}

/** Qué le falta al formulario para «Continuar» (null si nada). Mismas reglas que la base. */
export function problemaSolicitud(d: DatosSolicitud): string | null {
  const nombre = limpiarNombre(d.nombre);
  if (nombre.length < 3 || !/\p{L}/u.test(nombre)) return "Escribe tu nombre completo.";
  if (nombre.length > 200) return "El nombre es demasiado largo.";
  if (!d.categoria) return "Elige tu categoría.";
  if (d.categoria === "residente" && !d.grado) return "Elige tu grado.";
  if (d.categoria === "medico_base" && !matriculaValida(d.matricula ?? ""))
    return "Escribe tu matrícula: de 5 a 12 números.";
  if (esDeColegiada(d.categoria) && !d.servicioHospital) return "Elige tu servicio del hospital.";
  return null;
}

/** Lo que va a la base: el grado y si es rotante, solo de un residente. */
export function gradoYRotante(d: Pick<DatosSolicitud, "categoria" | "grado" | "rotante">): {
  grado: Grado | null;
  rotante: boolean;
} {
  return d.categoria === "residente"
    ? { grado: d.grado, rotante: d.rotante }
    : { grado: null, rotante: false };
}

export const esGrado = (x: unknown): x is Grado => GRADOS.includes(x as Grado);

/** «Residente R2», «Residente rotante R3», «Médico de base de Ortopedia». */
export function textoCategoria(
  s: {
    categoria: string;
    grado: string | null;
    rotante: boolean;
    servicioHospital?: string | null;
  },
  servicio?: string | null,
): string {
  if (s.categoria === "colegiada_medico")
    return s.servicioHospital ? `Médico · ${s.servicioHospital}` : "Médico de la colegiada";
  if (s.categoria === "colegiada_asistente")
    return s.servicioHospital ? `Asistente · ${s.servicioHospital}` : "Asistente de la colegiada";
  if (s.categoria === "residente")
    return ["Residente", s.rotante ? "rotante" : null, s.grado].filter(Boolean).join(" ");
  return servicio ? `Médico de base de ${servicio}` : "Médico de base";
}

/** El primer nombre para saludar («Ya tienes acceso, Mariana»). */
export function primerNombre(nombre: string): string {
  return limpiarNombre(nombre).split(" ")[0] ?? "";
}

export type EstadoSolicitud = "pendiente" | "autorizada" | "rechazada" | "vencida" | "retirada";

export interface SolicitudBandeja {
  id: string;
  nombre: string;
  categoria: CategoriaSolicitud;
  grado: string | null;
  rotante: boolean;
  /** Solo la colegiada: el nombre de su servicio del hospital. */
  servicioHospital: string | null;
  estado: EstadoSolicitud;
  creadaEn: string;
  resueltaEn: string | null;
  /** A quién se parece (alguien del servicio o, si no, otra solicitud), o null. */
  parecido: {
    nombre: string;
    /** Grupo de la persona que ya está; null si es otra solicitud. */
    tipo: string | null;
    /** Desde cuándo entra (su primer equipo) o está en la lista. */
    desde: string | null;
    esSolicitud: boolean;
  } | null;
  /** La que escribió el médico de base al registrarse. */
  matricula: string | null;
  /** De quién es ya esa matrícula (el nombre va en `parecido`, menos el de otro servicio), o null. */
  matriculaDe: "persona" | "baja" | "solicitud" | "otro_servicio" | null;
  /** Se resuelve sola: no entra en «Autorizar a todos». La base no dice por qué. */
  aparte: boolean;
}

/** Un médico de base sin matrícula, o con la de alguien que ya está: la base no lo deja entrar. */
export function noSePuedeAutorizar(
  s: Pick<SolicitudBandeja, "categoria" | "matricula" | "matriculaDe">,
): boolean {
  return (
    s.categoria === "medico_base" &&
    (!s.matricula || (s.matriculaDe !== null && s.matriculaDe !== "solicitud"))
  );
}

/** El estado con que se veía cada solicitud al tocarla, por id. */
export type SolicitudesVistas = Record<string, string>;

const COMO_ESTA: Record<string, string> = {
  pendiente: "En espera",
  autorizada: "Autorizada",
  rechazada: "No autorizada",
  vencida: "Caducó sin respuesta",
  retirada: "La retiró quien la envió",
};
export function textoEstadoSolicitud(estado: unknown): string {
  return (typeof estado === "string" && COMO_ESTA[estado]) || "Ya resuelta";
}

/**
 * Qué decir cuando no todo quedó como se pidió; null si todo quedó o si toca la tarjeta de choque.
 * La tarjeta es solo para una: alguien no la autorizó y quien toca quería autorizarla.
 */
export function avisoAlResolver(
  p: { accion: "autorizar" | "rechazar"; ids: readonly string[]; nombre: string },
  r: { ok: true; valor: number } | { ok: false; error: string; choque?: Choque },
  zona?: string | null,
  ahora?: number,
): string | null {
  const una = p.ids.length === 1;
  const hizo = p.accion === "autorizar" ? "Se autorizó" : "No se autorizó";
  if (r.ok) {
    if (r.valor >= p.ids.length) return null;
    if (una)
      return `No se guardó: la solicitud de ${p.nombre} ya estaba resuelta. Revisa la lista.`;
    return r.valor === 0
      ? "No se guardó: esas solicitudes ya estaban resueltas. Revisa la lista."
      : `${hizo} a ${r.valor} de ${p.ids.length}. Las demás ya estaban resueltas: revisa la lista.`;
  }
  if (!r.choque || r.choque.tipo === "egresado") return r.error;
  if (!una) return "No se guardó: alguien ya resolvió esas solicitudes. Revisa la lista.";
  if (ofreceAutorizar(p, r.choque)) return null;
  const [d] = r.choque.datos;
  const quien = quienYCuando(d, zona, ahora);
  return `No se guardó. La solicitud de ${p.nombre} ya cambió: ${textoEstadoSolicitud(d.ahora).toLowerCase()}${quien ? ` (${quien})` : ""}.`;
}

/** ¿Se puede poner lo mío? Solo autorizar a quien no fue autorizado: lo demás ya no tiene regreso. */
export function ofreceAutorizar(
  p: { accion: "autorizar" | "rechazar"; ids: readonly string[] },
  choque: Choque,
): boolean {
  return (
    p.accion === "autorizar" &&
    p.ids.length === 1 &&
    choque.tipo === "cambio" &&
    choque.datos[0]?.ahora === "rechazada"
  );
}

/**
 * «Autorizar a los de base» se salta las que van aparte (los posibles duplicados). A los residentes se les autoriza uno por
 * uno, con su guardia. El moderador, en la suya, autoriza a todos los de la colegiada.
 */
export function idsParaTodos(
  solicitudes: readonly SolicitudBandeja[],
  de: "jefatura" | "colegiada" = "jefatura",
): string[] {
  return solicitudes
    .filter(
      (s) =>
        s.estado === "pendiente" &&
        !s.aparte &&
        (de === "colegiada" ? esDeColegiada(s.categoria) : s.categoria === "medico_base"),
    )
    .map((s) => s.id);
}

/** Lo que Jefatura decide al autorizar a un residente. Sin guardia: se le asigna después. */
export interface AltaDeResidente {
  grado: Grado;
  guardia: string | null;
  /** Solo el rotante: primer y último día de su rotación. */
  inicio: string | null;
  fin: string | null;
}

/** El primer día no puede caer en su rotación anterior (`terminoAntes`, su último día), ni en una de antes. */
export function seEncima(inicio: string, terminoAntes: string | null, anio: number): string | null {
  return inicio && terminoAntes && inicio <= terminoAntes
    ? `Empieza después del ${fechaCorta(terminoAntes, anio)}, cuando terminó la anterior.`
    : null;
}

/** Qué está mal en el periodo (null si nada o si aún falta un día). */
export function problemaPeriodo(inicio: string, fin: string, hoy: string): string | null {
  if (!inicio || !fin) return null;
  if (fin < inicio) return "El último día va después del primero.";
  return fin < hoy ? "El último día ya pasó." : null;
}

/** Desde qué día vale la guardia que se da ahora: las 07:00 siguientes o el primer día de su rotación. */
export function desdeQueVale(diaDeGuardia: string, inicio: string | null): string {
  const siguiente = sumarDias(diaDeGuardia, 1);
  return inicio && inicio > siguiente ? inicio : siguiente;
}

/** «Mariana Euán Pech, Andrea Poot Chan y Emilio Tun Cauich» (con «y N más» desde la cuarta). */
export function unirNombres(nombres: readonly string[], maximo = 3): string {
  if (nombres.length <= 1) return nombres[0] ?? "";
  if (nombres.length > maximo) {
    const vistos = nombres.slice(0, maximo - 1);
    return `${vistos.join(", ")} y ${nombres.length - vistos.length} más`;
  }
  return `${nombres.slice(0, -1).join(", ")} y ${nombres[nombres.length - 1]}`;
}

/** Aviso del tablero: «3 personas esperan tu autorización» o «Mariana Euán Pech espera…». */
export function avisoDeSolicitudes(
  pendientes: readonly (Pick<
    SolicitudBandeja,
    "nombre" | "categoria" | "grado" | "rotante" | "creadaEn"
  > &
    Partial<Pick<SolicitudBandeja, "servicioHospital">>)[],
  ahora: Date,
): { titulo: string; detalle: string } | null {
  if (!pendientes.length) return null;
  // La más vieja primero (la que lleva más esperando).
  const orden = [...pendientes].sort((a, b) => a.creadaEn.localeCompare(b.creadaEn));
  const primera = orden[0]!;
  if (orden.length === 1)
    return {
      titulo: `${primera.nombre} espera tu autorización`,
      detalle: `${textoCategoria(primera)} · ${haceCuanto(primera.creadaEn, ahora)}`,
    };
  return {
    titulo: `${orden.length} personas esperan tu autorización`,
    detalle: `${unirNombres(orden.map((p) => p.nombre))} · la primera ${haceCuanto(primera.creadaEn, ahora)}`,
  };
}

/** La última solicitud de este teléfono, como la ve su pantalla (/registro). */
export interface MiSolicitud {
  estado: EstadoSolicitud;
  nombre: string;
  categoria: CategoriaSolicitud;
  grado: string | null;
  rotante: boolean;
  creadaEn: string;
  resueltaEn: string | null;
  /** Zona IANA del hospital al que la mandó: la saca la base del código del enlace. */
  zonaHoraria: string;
  /** Autorizada y activa: para entrar con su nombre y su PIN (flujo normal). */
  persona: { ref: string; nombre: string; grupo: string; detalle: string | null } | null;
}

/** Lo que responde el servidor al mandar el formulario. */
export type ResultadoRegistro =
  | "recibida"
  | "ya_pendiente"
  | "apagado"
  | "lleno"
  | "demasiadas"
  | "servicio"
  | "configuracion"
  | "error";

const MENSAJES: Record<Exclude<ResultadoRegistro, "recibida" | "ya_pendiente">, string> = {
  apagado: "Este enlace no está recibiendo solicitudes. Pídele a tu jefatura el enlace nuevo.",
  lleno: "Jefatura tiene muchas solicitudes por revisar. Inténtalo más tarde.",
  demasiadas:
    "Desde este teléfono ya se mandaron varias solicitudes hoy. Podrás mandar otra mañana.",
  servicio: "Ese servicio no se puede elegir con esa categoría. Elige otro.",
  configuracion: "Por ahora no se pueden crear PIN. Avisa a tu jefatura.",
  error: "No se pudo enviar. Vuelve a intentarlo.",
};

export function mensajeRegistro(r: ResultadoRegistro): string | null {
  return r === "recibida" || r === "ya_pendiente" ? null : MENSAJES[r];
}

/** Un renglón de app.solicitudes_de_mi_servicio (1004) como lo usa la bandeja. */
export interface FilaSolicitud {
  id: string;
  nombre: string;
  categoria: string;
  grado: string | null;
  rotante: boolean;
  estado: string;
  creada_en: string;
  resuelta_en: string | null;
  parecido_nombre: string | null;
  parecido_tipo: string | null;
  parecido_desde: string | null;
  parecido_es_solicitud: boolean | null;
  servicio_hospital?: string | null;
  /** Solo la bandeja de la colegiada (1478). */
  aparte?: boolean;
  /** Solo la bandeja de la jefatura (1481). */
  matricula?: string | null;
  matricula_de?: string | null;
}

const ESTADOS = new Set<EstadoSolicitud>([
  "pendiente",
  "autorizada",
  "rechazada",
  "vencida",
  "retirada",
]);

export function solicitudDeFila(f: FilaSolicitud): SolicitudBandeja {
  const matricula = f.matricula ?? null;
  return {
    id: f.id,
    nombre: f.nombre,
    categoria: (["medico_base", "colegiada_medico", "colegiada_asistente"].includes(f.categoria)
      ? f.categoria
      : "residente") as CategoriaSolicitud,
    grado: f.grado ?? null,
    rotante: f.rotante === true,
    servicioHospital: f.servicio_hospital ?? null,
    estado: ESTADOS.has(f.estado as EstadoSolicitud) ? (f.estado as EstadoSolicitud) : "pendiente",
    creadaEn: f.creada_en,
    resueltaEn: f.resuelta_en ?? null,
    parecido: f.parecido_nombre
      ? {
          nombre: f.parecido_nombre,
          tipo: f.parecido_es_solicitud ? null : (f.parecido_tipo ?? null),
          desde: f.parecido_es_solicitud ? null : (f.parecido_desde ?? null),
          esSolicitud: f.parecido_es_solicitud === true,
        }
      : null,
    matricula,
    matriculaDe: (f.matricula_de ?? null) as SolicitudBandeja["matriculaDe"],
    aparte:
      f.aparte === true ||
      !!f.parecido_nombre ||
      !!f.matricula_de ||
      (f.categoria === "medico_base" && !matricula),
  };
}

const POR_PISTA: Record<string, string> = {
  falta_matricula: "No trae su matrícula. No la autorices y pídele que mande otra con el enlace.",
  falta_grado: "Elige su grado antes de autorizar.",
  periodo: "Revisa el primer y el último día de su rotación.",
  guardia: "Esa guardia ya no está activa. Elige otra.",
  residente_con_guardia:
    "A los residentes se les autoriza uno por uno, con su guardia. Actualiza la página.",
};

/**
 * Los errores de la colegiada al autorizar (Quirófano 1007, Acceso 1101), en palabras llanas: la
 * unidad ya no tiene colegiada, o su servicio del hospital ya no está o solo asiste.
 */
export function mensajeAlAutorizar(
  error: { code?: string; message?: string; hint?: string | null },
  sinSesion: string,
): string {
  const codigo = codigoDeSqlstate(error.code);
  if (codigo === "sin_permiso") return sinSesion;
  const m = error.message ?? "";
  if (codigo === "repetido" && /matricula/.test(m))
    return "No se autorizó: esa matrícula ya es de otra persona. Actualiza la página para ver de quién.";
  const p = error.hint ? POR_PISTA[error.hint] : undefined;
  if (p) return p;
  if (error.code === "P0002" && /no tiene colegiada/.test(m))
    return "El hospital ya no tiene programación colegiada: no se puede autorizar a esta persona.";
  if (error.code === "P0002") return "Esa persona no quedó en la colegiada. Vuelve a intentarlo.";
  if (error.code === "22023" && /solo asiste/.test(m))
    return `${m}. No se puede autorizar como médico: que pida acceso como asistente.`;
  if (error.code === "22023" && /servicio del hospital/.test(m))
    return "Su servicio del hospital ya no está en la lista. No autorices esta solicitud y que pida otra.";
  return "No se pudo autorizar. Vuelve a intentarlo.";
}
