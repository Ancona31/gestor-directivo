/**
 * Errores de las operaciones del censo con un código estable para la interfaz. Las funciones
 * de 0042 responden con SQLSTATE y mensaje ya en español:
 *   22023 dato inválido · 42501 sin permiso · P0002 no encontrado · P0001 regla de negocio ·
 *   23505 + hint cama_ocupada · 40001 + hint conflicto_version · 22023 + hint cuota_adjuntos
 *   (ronda 3: el internamiento llegó al límite de adjuntos) · 42501 + hint solo_residentes (0185:
 *   la entrega la cierran residentes) u otra_guardia (0187: la cierra la guardia que entrega); es
 *   regla, la sesión sigue sirviendo · 42501 + hint sin_nombre (0252: el dispositivo no eligió su
 *   nombre; tampoco es sesión vencida: las acciones mandan antes a «Elige tu nombre»).
 */
import {
  leerDetalleYaHecho,
  mensajeYaHecho,
  yaHechoDeHint,
  type YaHecho,
} from "@/lib/dominio/censo/ya-hecho";

export type CodigoErrorCenso =
  | "dato_invalido"
  | "sin_permiso"
  | "no_encontrado"
  | "regla"
  | "cama_ocupada"
  | "conflicto_version"
  | "cuota_adjuntos"
  /** Otra persona ya lo cerró o ya cumplió su primer tiempo (0591): aviso amable, no error. */
  | "ya_hecho"
  | "desconocido";

export class ErrorCenso extends Error {
  readonly codigo: CodigoErrorCenso;
  readonly sqlstate: string | null;
  /** Con `codigo` «ya_hecho»: si ya se cerró o solo avanzó al segundo tiempo. */
  readonly yaHecho: YaHecho | null;

  constructor(
    codigo: CodigoErrorCenso,
    mensaje: string,
    sqlstate: string | null = null,
    yaHecho: YaHecho | null = null,
  ) {
    super(mensaje);
    this.name = "ErrorCenso";
    this.codigo = codigo;
    this.sqlstate = sqlstate;
    this.yaHecho = yaHecho;
  }
}

interface ErrorPostgrest {
  code?: string | null;
  message: string;
  hint?: string | null;
  details?: string | null;
}

/**
 * El resultado fallido de una acción con un ErrorCenso: el mensaje y, si otra persona ya lo hizo,
 * `yaHecho` para que la pantalla lo diga amable y vuelva a leer (0591).
 */
export function fallaCenso(e: ErrorCenso): { ok: false; error: string; yaHecho?: YaHecho } {
  return e.yaHecho
    ? { ok: false, error: e.message, yaHecho: e.yaHecho }
    : { ok: false, error: e.message };
}

/** Traduce el error de PostgREST. El mensaje de la base se muestra tal cual (ya es para el usuario). */
export function errorCenso(error: ErrorPostgrest): ErrorCenso {
  const code = error.code ?? null;
  // Doble trabajo (0591): «Ya lo cerró Dra. Cámara · hace 2 min», corto y con la hora de ahora.
  const ya = yaHechoDeHint(error.hint);
  if (ya) {
    const detalle = leerDetalleYaHecho(error.details);
    return new ErrorCenso("ya_hecho", detalle ? mensajeYaHecho(detalle) : error.message, code, ya);
  }
  const codigo: CodigoErrorCenso =
    error.hint === "cama_ocupada"
      ? "cama_ocupada"
      : error.hint === "conflicto_version" || code === "40001"
        ? "conflicto_version"
        : error.hint === "cuota_adjuntos"
          ? "cuota_adjuntos"
          : // Permiso del papel, no de la sesión (0185: la entrega la cierran residentes): la
            // sesión sigue sirviendo, así que no se manda a abrir el enlace de nuevo.
            error.hint === "solo_residentes" ||
              error.hint === "otra_guardia" ||
              error.hint === "sin_nombre" ||
              // 0401/1000: completan el jefe, el médico de base y el residente; nadie más.
              error.hint === "no_completa" ||
              // 0599: ya se repite ese pendiente / la vuelta pide foto / la serie ya terminó.
              error.hint === "serie_repetida" ||
              error.hint === "falta_foto" ||
              error.hint === "serie_terminada"
            ? "regla"
            : code === "22023" || code === "23514" || code === "22P02"
              ? "dato_invalido"
              : code === "42501"
                ? "sin_permiso"
                : code === "P0002"
                  ? "no_encontrado"
                  : code === "P0001"
                    ? "regla"
                    : code === "23505"
                      ? "cama_ocupada"
                      : "desconocido";
  const mensaje =
    codigo === "sin_permiso" && /permission denied/i.test(error.message)
      ? "Tu sesión no tiene permiso para esta acción."
      : codigo === "desconocido"
        ? `No se pudo completar la operación (${error.message}).`
        : error.message;
  return new ErrorCenso(codigo, mensaje, code);
}
