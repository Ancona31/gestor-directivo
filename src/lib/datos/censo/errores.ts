/**
 * Errores de las operaciones del censo con un código estable para la interfaz. Las funciones
 * de 0042 responden con SQLSTATE y mensaje ya en español:
 *   22023 dato inválido · 42501 sin permiso · P0002 no encontrado · P0001 regla de negocio ·
 *   23505 + hint cama_ocupada · PT409 + hint conflicto_version · 22023 + hint cuota_adjuntos
 *   (ronda 3: el internamiento llegó al límite de adjuntos) · 42501 + hint solo_residentes (0185:
 *   la entrega la cierran residentes) u otra_guardia (0187: la cierra la guardia que entrega); es
 *   regla, la sesión sigue sirviendo · 42501 + hint sin_nombre (0252: el dispositivo no eligió su
 *   nombre; tampoco es sesión vencida: las acciones mandan antes a «Elige tu nombre»).
 * La clasificación vive en la pieza común (src/lib/datos/errores.ts, `clasificarError`); aquí
 * quedan los textos y los tipos del censo.
 */
import { choqueDeError, type Choque } from "@/lib/dominio/guardado";
import {
  baseNoContesto,
  clasificarError,
  type CodigoError,
  type ErrorDeBase,
} from "@/lib/datos/errores";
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
  /** Dos guardados chocaron y este no quedó: se vuelve a intentar (1376). */
  | "reintentar"
  | "desconocido";

export type CampoRechazado = "cirujano";

export class ErrorCenso extends Error {
  readonly codigo: CodigoErrorCenso;
  readonly sqlstate: string | null;
  /** Con `codigo` «ya_hecho»: si ya se cerró o solo avanzó al segundo tiempo. */
  readonly yaHecho: YaHecho | null;
  /** Otra persona cambió antes el dato, o hay que confirmar lo que se quita (1309): qué hay, quién y cuándo. */
  readonly choque: Choque | null;
  /** El dato rechazado, si la base lo dice y la pantalla tiene dónde corregirlo. */
  readonly campo: CampoRechazado | null;
  /** La pista de la base (`hint`), para distinguir una regla de otra. */
  readonly pista: string | null;

  constructor(
    codigo: CodigoErrorCenso,
    mensaje: string,
    sqlstate: string | null = null,
    yaHecho: YaHecho | null = null,
    choque: Choque | null = null,
    campo: CampoRechazado | null = null,
    pista: string | null = null,
  ) {
    super(mensaje);
    this.name = "ErrorCenso";
    this.codigo = codigo;
    this.sqlstate = sqlstate;
    this.yaHecho = yaHecho;
    this.choque = choque;
    this.campo = campo;
    this.pista = pista;
  }
}

type ErrorPostgrest = ErrorDeBase & { message: string };

/**
 * El resultado fallido de una acción con un ErrorCenso: el mensaje y, si otra persona ya lo hizo,
 * `yaHecho` para que la pantalla lo diga amable y vuelva a leer (0591).
 */
export function fallaCenso(e: ErrorCenso): {
  ok: false;
  error: string;
  /** Rechazado por cómo está ahora el paciente: lo que se ve ya cambió. */
  regla?: true;
  yaHecho?: YaHecho;
  choque?: Choque;
} {
  return {
    ok: false,
    error: e.message,
    ...(codigoFalla(e) === "regla" ? { regla: true as const } : {}),
    ...(e.yaHecho ? { yaHecho: e.yaHecho } : {}),
    ...(e.choque ? { choque: e.choque } : {}),
  };
}

/**
 * El código del censo a partir del común (src/lib/datos/errores.ts): restricción (23514) y formato
 * (22P02) son dato inválido, como 22023; 23505 sin pista es la cama ocupada (el `unique` que la
 * persona puede chocar en el censo); lo que el censo no distingue (traslape, y sesión o red, que la
 * base no da) es desconocido.
 */
function codigoCenso(codigo: CodigoError): CodigoErrorCenso {
  switch (codigo) {
    case "restriccion":
    case "formato":
      return "dato_invalido";
    case "repetido":
      return "cama_ocupada";
    case "traslape":
    case "sesion":
    case "red":
      return "desconocido";
    default:
      return codigo;
  }
}

/**
 * Traduce el error de PostgREST. Clasifica la pieza común (`clasificarError`); el texto es del
 * censo: el mensaje de la base se muestra tal cual (ya es para el usuario).
 */
export function errorCenso(error: ErrorPostgrest): ErrorCenso {
  const code = error.code ?? null;
  const codigo = codigoCenso(clasificarError(error));
  // Doble trabajo (0591): «Ya lo cerró Dra. Cámara · hace 2 min», corto y con la hora de ahora.
  if (codigo === "ya_hecho") {
    const detalle = leerDetalleYaHecho(error.details);
    return new ErrorCenso(
      "ya_hecho",
      detalle ? mensajeYaHecho(detalle) : error.message,
      code,
      yaHechoDeHint(error.hint),
    );
  }
  const mensaje =
    codigo === "sin_permiso" && /permission denied/i.test(error.message)
      ? "Tu sesión no tiene permiso para esta acción."
      : codigo === "reintentar"
        ? "Dos personas guardaron al mismo tiempo y esto no se guardó. Inténtalo de nuevo."
        : codigo === "desconocido" && baseNoContesto(code)
          ? "No hubo respuesta. Revisa la conexión y vuelve a intentarlo."
          : codigo === "desconocido"
            ? `No se pudo completar la operación (${error.message}).`
            : error.message;
  return new ErrorCenso(
    codigo,
    mensaje,
    code,
    null,
    choqueDeError(error),
    codigo === "dato_invalido" && error.hint === "cirujano" ? "cirujano" : null,
    error.hint ?? null,
  );
}

/** ¿Es que la base no contestó? No se sabe si quedó guardado. */
export const sinRespuestaDeLaBase = (e: unknown): boolean =>
  e instanceof ErrorCenso && e.codigo === "desconocido" && baseNoContesto(e.sqlstate);

/**
 * Lo que responden los casos de uso del piso con la sesión de captura (salidas e ingreso): el
 * código grueso que recibe la pantalla.
 */
export type CodigoFalla = "sesion" | "dato" | "regla" | "red" | "otro";

/**
 * El código grueso de un ErrorCenso (el de la red lo pone quien atrapa algo que no es ErrorCenso):
 * sin permiso → sesión · dato inválido o cama ocupada → dato · regla, no encontrado, conflicto de
 * versión, ya hecho por otra persona o reintentar → regla · lo demás → otro.
 */
export function codigoFalla(e: ErrorCenso): Exclude<CodigoFalla, "red"> {
  switch (e.codigo) {
    case "sin_permiso":
      return "sesion";
    case "dato_invalido":
    case "cama_ocupada":
      return "dato";
    case "regla":
    case "no_encontrado":
    case "conflicto_version":
    case "ya_hecho":
    case "reintentar":
      return "regla";
    default:
      return "otro";
  }
}
