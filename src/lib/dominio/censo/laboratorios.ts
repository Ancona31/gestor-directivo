/**
 * Laboratorios personalizados y adjuntos del paciente (ronda 3, 0076–0079): espejo de las reglas
 * de la base para que la pantalla avise antes de enviar. Quien decide es la base
 * (app.fn_agregar_laboratorio, app.fn_reservar_adjunto); las pruebas de este directorio usan los
 * mismos casos que supabase/tests/077_censo_ronda3.sql.
 *
 * El valor de un laboratorio personalizado es TEXTO: hay resultados que no son números
 * ("negativo", "1:160", "< 0.01"). Cuando el texto es un número simple, la base deriva
 * `valor_numero` (columna generada) para ordenar o graficar; aquí, `valorNumerico`.
 */
import { instanteDePared } from "../corte-guardia";
import { fechaEnZona } from "../fechas";
import { claveDeNombre, nombreNormal } from "../historico-labs";
import { ahoraDelServidor } from "../reloj";
import { estudioSeguro } from "./estudios-pendiente";
import { estudiosEnValor, estudiosParecidos } from "./lectura-de-laboratorios";

export interface LabPersonalizado {
  id: string;
  nombre: string;
  valor: string;
  valor_numero: number | null;
  unidad: string | null;
  tomado_en: string;
  creado_en: string;
  version: number;
  capturado_por: { id: string; nombre: string | null } | null;
  corregido_en: string | null;
  anulado_en: string | null;
  anulado_motivo: string | null;
}

/** Lo que trae cada fila del censo (app.censo_labs_personalizados). */
export interface ResumenLabsPersonalizados {
  total: number;
  /** Tomados o capturados desde que empezó la guardia. */
  de_la_guardia: number;
  /** El último de cada nombre, hasta 3, el más reciente primero. */
  ultimos: Pick<LabPersonalizado, "id" | "nombre" | "valor" | "unidad" | "tomado_en">[];
}

/** Sugerencia de autocompletar (app.sugerencias_laboratorio). */
export interface SugerenciaLaboratorio {
  nombre: string;
  unidad: string | null;
  usos: number;
}

export const LARGO_NOMBRE_LAB = 60;
/**
 * Antigüedad máxima de una toma respecto del ingreso (ronda del 2-dic, punto 20): los de consulta
 * externa llegan con tres meses o más. Igual que app.censo_validar_toma (0300): 730 días.
 */
export const DIAS_MAXIMOS_TOMA = 730;
export const TOMA_DEMASIADO_VIEJA = "La fecha de toma es de hace más de dos años: revísala";
export const LARGO_VALOR_LAB = 40;
export const LARGO_UNIDAD_LAB = 20;

/** Los fijos entran al semáforo: no se capturan como personalizados (igual que la base). */
const NOMBRES_FIJOS = new Set([
  "hb",
  "hemoglobina",
  "tp",
  "tiempo de protrombina",
  "plaquetas",
  "glucosa",
  "tsh",
]);

/** Igual que app.texto_corto: sin espacios repetidos ni a los lados; vacío = null. */
export function textoCorto(t: string | null | undefined): string | null {
  if (t == null) return null;
  const limpio = t.trim().replace(/\s+/g, " ");
  return limpio === "" ? null : limpio;
}

/** Igual que la columna generada valor_numero: solo números simples ("1450", "0.8", "-2.5"). */
export function valorNumerico(valor: string): number | null {
  return /^-?[0-9]{1,12}(\.[0-9]{1,6})?$/.test(valor) ? Number(valor) : null;
}

/** Hb, TP, plaquetas, glucosa o TSH: ni nuevos ni corregidos como «otro» (0076). */
export function esLaboratorioClasico(nombre: string): boolean {
  return NOMBRES_FIJOS.has((textoCorto(nombre) ?? "").toLowerCase());
}

/**
 * ¿Va en su renglón de la batería y no como «otro»? Los clásicos siempre; desde 0710, INR, TTPa,
 * creatinina, PCR y procalcitonina (con sus sinónimos) cuando el valor es un número
 * (app.lab_otro_motivo). Un resultado que no es número («< 0.05») sí se queda como «otro»: el
 * renglón es numérico.
 */
export function esLaboratorioFijo(nombre: string, valor?: string | null): boolean {
  if (esLaboratorioClasico(nombre)) return true;
  // También los clásicos con otro nombre («Glucosa central»): fuera de su renglón no avisan (pedido 98).
  if (estudioSeguro(nombre) === null && claveDeNombre(nombre) === null) return false;
  const v = textoCorto(valor ?? "");
  return valor === undefined || valor === null || !v || valorNumerico(v) !== null;
}

/** Avisan en su renglón: si un nombre solo se les parece, se pregunta. Los demás se guardan aparte. */
const SIN_AVISO: readonly string[] = ["creatinina", "inr", "ttpa", "pcr", "procalcitonina"];

/** Espejo de app.lab_otro_motivo (1430): por qué no se guarda como «otro»; null si se puede. */
function motivoDeOtro(nombre: string, valor: string): "fijo" | "dudoso" | null {
  if (esLaboratorioFijo(nombre, valor)) return "fijo";
  return /[0-9]/.test(`${nombre} ${valor}`) &&
    estudiosParecidos(nombre).length > 0 &&
    !SIN_AVISO.includes(estudioSeguro(nombre) ?? "")
    ? "dudoso"
    : null;
}

/**
 * La regla de la captura (app.lab_otro_valido). Al corregir, lo que conserva su nombre pasa si ya estaba
 * así o si su nombre no dice con seguridad cuál es.
 */
function problemaDeNombre(
  nombre: string,
  valor: string,
  antes?: { nombre: string; valor: string } | null,
): string | null {
  const motivo = motivoDeOtro(nombre, valor);
  if (!motivo) return null;
  if (
    antes &&
    !esLaboratorioClasico(nombre) &&
    nombreNormal(nombre) === nombreNormal(antes.nombre) &&
    (motivoDeOtro(antes.nombre, antes.valor) === motivo ||
      (estudioSeguro(nombre) === null && claveDeNombre(nombre) === null))
  )
    return null;
  return motivo === "fijo"
    ? `${nombre} ya tiene su renglón: captúralo en la batería de laboratorios`
    : `Di qué resultado es «${nombre}»: si es uno que avisa, va en su renglón`;
}

/**
 * Lo que la base rechazaría al agregar o corregir (null si está bien). `ahora` e `ingresoEn`
 * para la fecha de toma: no futura (5 min de margen) ni de más de DIAS_MAXIMOS_TOMA antes del ingreso.
 */
export function problemaLaboratorio(
  entrada: {
    nombre: string;
    valor: string;
    unidad?: string | null;
    tomadoEn?: Date;
    /** Al corregir, lo que estaba guardado. */
    antes?: { nombre: string; valor: string } | null;
  },
  ingresoEn: Date,
  ahora: Date = ahoraDelServidor(),
): string | null {
  const nombre = textoCorto(entrada.nombre);
  const valor = textoCorto(entrada.valor);
  const unidad = textoCorto(entrada.unidad);
  if (!nombre || nombre.length > LARGO_NOMBRE_LAB) return "El nombre va de 1 a 60 caracteres";
  const deNombre = problemaDeNombre(nombre, valor ?? "", entrada.antes);
  if (deNombre) return deNombre;
  if (!valor || valor.length > LARGO_VALOR_LAB) return "El valor va de 1 a 40 caracteres";
  if (estudiosEnValor(valor).length)
    return `«${valor}» va en «Capturar laboratorios», en su renglón: ahí sí avisa`;
  if (unidad && unidad.length > LARGO_UNIDAD_LAB) return "La unidad va hasta 20 caracteres";
  const tomado = entrada.tomadoEn ?? ahora;
  if (tomado.getTime() > ahora.getTime() + 5 * 60_000)
    return "La fecha del laboratorio no puede ser futura";
  if (tomado.getTime() < ingresoEn.getTime() - DIAS_MAXIMOS_TOMA * 86_400_000) {
    return TOMA_DEMASIADO_VIEJA;
  }
  return null;
}

/** AAAA-MM-DD de un instante, en Mérida. */
export function fechaMerida(instante: Date = new Date()): string {
  return instante.toLocaleDateString("en-CA", { timeZone: "America/Merida" });
}

/** HH:MM de un instante, en Mérida. */
export function horaMerida(instante: Date): string {
  return instante.toLocaleTimeString("en-GB", {
    timeZone: "America/Merida",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
}

/**
 * Instante de toma de un laboratorio personalizado (lote 4): la fecha es obligatoria y la hora
 * opcional. Con hora, se guarda esa hora real (de la zona de la unidad). Sin hora: hoy = ahora; otro día =
 * 08:00 de ese día, como antes.
 */
export function instanteDeToma(
  fecha: string,
  hora: string | null | undefined,
  ahora: Date = ahoraDelServidor(),
  zona?: string | null,
): Date {
  const h = hora?.trim();
  if (h && /^\d{2}:\d{2}$/.test(h)) return instanteDePared(fecha, h, zona);
  if (fecha === fechaEnZona(ahora, zona)) return ahora;
  return instanteDePared(fecha, "08:00", zona);
}

/** Texto de una línea para el censo: "NT-proBNP 1450 pg/mL". */
export function textoLaboratorio(l: Pick<LabPersonalizado, "nombre" | "valor" | "unidad">): string {
  return [l.nombre, l.valor, l.unidad].filter(Boolean).join(" ");
}

/** Filtra las sugerencias ya cargadas mientras se teclea (sin volver a la base). */
export function filtrarSugerencias(
  sugerencias: readonly SugerenciaLaboratorio[],
  tecleado: string,
): SugerenciaLaboratorio[] {
  const t = (textoCorto(tecleado) ?? "").toLowerCase();
  if (!t) return [...sugerencias];
  const empiezan = sugerencias.filter((s) => s.nombre.toLowerCase().startsWith(t));
  const contienen = sugerencias.filter(
    (s) => !s.nombre.toLowerCase().startsWith(t) && s.nombre.toLowerCase().includes(t),
  );
  return [...empiezan, ...contienen];
}

// ── Adjuntos ─────────────────────────────────────────────────────────────────
export type TipoAdjunto = "estudio" | "documento";
export type ModalidadEstudio = "rx" | "tac" | "rm" | "otro";

export const ETIQUETA_MODALIDAD: Readonly<Record<ModalidadEstudio, string>> = {
  rx: "Radiografía",
  tac: "TAC",
  rm: "Resonancia",
  otro: "Otro estudio",
};

/** Una fila de app.adjuntos_de_estancia / app.adjuntos_de_paciente. */
export interface Adjunto {
  id: string;
  archivo_id: string;
  estancia_id: string;
  tipo: TipoAdjunto;
  modalidad: ModalidadEstudio | null;
  descripcion: string | null;
  titulo: string | null;
  fecha: string | null;
  paginas: number | null;
  mime: string;
  bytes: number;
  subido_en: string;
  creado_en: string;
  version: number;
  creado_por: { id: string; nombre: string | null } | null;
  /** Solo el jefe ve los anulados. */
  anulado_en: string | null;
  anulado_motivo: string | null;
  /** Solo en el historial del paciente. */
  ingreso_en?: string;
  /** Foto de VPO, VPA o ECG: el pendiente al que quedó ligada (0120). */
  pendiente_id?: string | null;
  pendiente_tipo?: TipoPendienteConFoto | null;
  /** Foto de la hoja de laboratorio: la batería a la que quedó ligada (0145). */
  bateria_id?: string | null;
  /** Foto del estudio de imagen (1129): su vista; null en las de antes. Ver estudios-de-imagen.ts. */
  vista?: "ap" | "lateral" | "corte" | null;
  /** Resultado posquirúrgico: la cirugía de la que es (1129). */
  cirugia_id?: string | null;
  /** Lesión, resultado posquirúrgico o control (1129, derivado del pendiente). */
  momento?: "lesion" | "resultado" | "control" | null;
}

/**
 * Pendientes cuya foto tiene lugar fijo (0135): VPO, VPA y ECG van como documento (PDF);
 * tele de tórax y radiografía de control, como estudio de imagen (Rx por omisión, editable).
 */
export type TipoPendienteConFoto = "vpo" | "vpa" | "ecg" | "rx_lesion" | "rx_torax" | "rx_control";
export const PENDIENTES_DOCUMENTO_CON_FOTO: readonly TipoPendienteConFoto[] = ["vpo", "vpa", "ecg"];
export const PENDIENTES_ESTUDIO_CON_FOTO: readonly TipoPendienteConFoto[] = [
  "rx_lesion",
  "rx_torax",
  "rx_control",
];
export const esPendienteConFoto = (t: string): t is TipoPendienteConFoto =>
  (PENDIENTES_DOCUMENTO_CON_FOTO as readonly string[]).includes(t) ||
  (PENDIENTES_ESTUDIO_CON_FOTO as readonly string[]).includes(t);
export const fotoEsEstudio = (t: TipoPendienteConFoto) =>
  (PENDIENTES_ESTUDIO_CON_FOTO as readonly string[]).includes(t);

/** Lugar fijo: un pendiente con foto (abierto o resuelto) y sus fotos (app.fotos_de_pendientes). */
export interface FotosDePendiente {
  pendiente_id: string;
  tipo: TipoPendienteConFoto;
  estado: "abierto" | "resuelto";
  creado_en: string;
  cerrado_en: string | null;
  fotos: Adjunto[];
}

/** Nombre corto para la lista: "Radiografía · Cadera derecha AP" o el título del documento. */
export function textoAdjunto(
  a: Pick<Adjunto, "tipo" | "modalidad" | "descripcion" | "titulo">,
): string {
  if (a.tipo === "documento") return a.titulo ?? "Documento";
  const m = ETIQUETA_MODALIDAD[a.modalidad ?? "otro"];
  return a.descripcion ? `${m} · ${a.descripcion}` : m;
}
