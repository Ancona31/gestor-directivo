import { describe, expect, it } from "vitest";
import {
  codigoFalla,
  ErrorCenso,
  errorCenso,
  type CodigoErrorCenso,
  type CodigoFalla,
} from "@/lib/datos/censo/errores";
import { leerDetalleYaHecho, mensajeYaHecho, yaHechoDeHint } from "@/lib/dominio/censo/ya-hecho";
import {
  clasificarError,
  codigoDeSqlstate,
  PISTAS_DE_REGLA,
  type CodigoError,
  type ErrorDeBase,
} from "./errores";

const DETALLE = JSON.stringify({
  ya: "cerrado",
  por: { nombre: "Dra. Ficticia", tipo: "medico", grado: null },
  en: new Date(Date.now() - 2 * 60_000).toISOString(),
});

/** Cada SQLSTATE y cada pista especial → el código común esperado. */
const CASOS: { caso: string; error: ErrorDeBase & { message: string }; codigo: CodigoError }[] = [
  {
    caso: "22023",
    error: { code: "22023", message: "Falta el diagnóstico" },
    codigo: "dato_invalido",
  },
  { caso: "23514", error: { code: "23514", message: "viola check" }, codigo: "restriccion" },
  { caso: "22P02", error: { code: "22P02", message: "uuid inválido" }, codigo: "formato" },
  {
    caso: "42501 propio",
    error: { code: "42501", message: "Solo el jefe reasigna" },
    codigo: "sin_permiso",
  },
  {
    caso: "42501 permission denied",
    error: { code: "42501", message: "permission denied for function x" },
    codigo: "sin_permiso",
  },
  { caso: "P0002", error: { code: "P0002", message: "No existe" }, codigo: "no_encontrado" },
  { caso: "P0001", error: { code: "P0001", message: "Regla" }, codigo: "regla" },
  { caso: "PT409", error: { code: "PT409", message: "cambió" }, codigo: "conflicto_version" },
  {
    caso: "PT409 gana a cuota_adjuntos",
    error: { code: "PT409", message: "Cambió", hint: "cuota_adjuntos" },
    codigo: "conflicto_version",
  },
  { caso: "40001", error: { code: "40001", message: "cambió" }, codigo: "conflicto_version" },
  { caso: "23505 sin pista", error: { code: "23505", message: "duplicada" }, codigo: "repetido" },
  { caso: "23P01", error: { code: "23P01", message: "traslape" }, codigo: "traslape" },
  { caso: "XX000", error: { code: "XX000", message: "boom" }, codigo: "desconocido" },
  { caso: "sin código", error: { message: "boom" }, codigo: "desconocido" },
  { caso: "código null", error: { code: null, message: "boom" }, codigo: "desconocido" },
  {
    caso: "pista cama_ocupada",
    error: { code: "23505", message: "Cama ocupada", hint: "cama_ocupada" },
    codigo: "cama_ocupada",
  },
  {
    caso: "pista cama_ocupada con otro código",
    error: { code: "P0001", message: "Cama ocupada", hint: "cama_ocupada" },
    codigo: "cama_ocupada",
  },
  {
    caso: "pista conflicto_version",
    error: { code: "P0001", message: "Cambió", hint: "conflicto_version" },
    codigo: "conflicto_version",
  },
  {
    caso: "pista cuota_adjuntos",
    error: { code: "22023", message: "Límite de adjuntos", hint: "cuota_adjuntos" },
    codigo: "cuota_adjuntos",
  },
  {
    caso: "40001 gana a cuota_adjuntos",
    error: { code: "40001", message: "Cambió", hint: "cuota_adjuntos" },
    codigo: "conflicto_version",
  },
  {
    caso: "cama_ocupada gana a 40001",
    error: { code: "40001", message: "Cama", hint: "cama_ocupada" },
    codigo: "cama_ocupada",
  },
  ...[...PISTAS_DE_REGLA].map((hint) => ({
    caso: `42501 + pista ${hint}`,
    error: { code: "42501", message: `Regla ${hint}`, hint },
    codigo: "regla" as const,
  })),
  {
    caso: "22023 + pista sin_nombre",
    error: { code: "22023", message: "Elige tu nombre", hint: "sin_nombre" },
    codigo: "regla",
  },
  {
    caso: "pista desconocida no cambia nada",
    error: { code: "42501", message: "Solo el jefe", hint: "otra_cosa" },
    codigo: "sin_permiso",
  },
  {
    caso: "ya_cerrado con detalle",
    error: { code: "P0001", message: "Ya estaba cerrado", hint: "ya_cerrado", details: DETALLE },
    codigo: "ya_hecho",
  },
  {
    caso: "ya_avanzado sin detalle",
    error: { code: "P0001", message: "Ya avanzó", hint: "ya_avanzado" },
    codigo: "ya_hecho",
  },
  {
    caso: "ya_cerrado gana a cama_ocupada y 40001",
    error: { code: "40001", message: "Ya", hint: "ya_cerrado", details: "no es json" },
    codigo: "ya_hecho",
  },
];

/**
 * `errorCenso` tal como estaba antes de la pieza común (develop, 17 dic 2026), congelado como
 * referencia: la nueva debe dar el mismo código, el mismo mensaje, el mismo SQLSTATE y el mismo
 * `yaHecho` para cada caso.
 */
function errorCensoAntes(error: {
  code?: string | null;
  message: string;
  hint?: string | null;
  details?: string | null;
}): ErrorCenso {
  const code = error.code ?? null;
  const ya = yaHechoDeHint(error.hint);
  if (ya) {
    const detalle = leerDetalleYaHecho(error.details);
    return new ErrorCenso("ya_hecho", detalle ? mensajeYaHecho(detalle) : error.message, code, ya);
  }
  const codigo: CodigoErrorCenso =
    error.hint === "cama_ocupada"
      ? "cama_ocupada"
      : error.hint === "conflicto_version" || code === "PT409" || code === "40001"
        ? "conflicto_version"
        : error.hint === "cuota_adjuntos"
          ? "cuota_adjuntos"
          : error.hint === "solo_residentes" ||
              error.hint === "otra_guardia" ||
              error.hint === "sin_nombre" ||
              error.hint === "no_completa" ||
              error.hint === "serie_repetida" ||
              error.hint === "falta_foto" ||
              error.hint === "serie_terminada" ||
              error.hint === "pasado_el_corte"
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
      : codigo === "desconocido" && !code
        ? // 26-dic: sin código es que la base no contestó; ya no se enseña el texto técnico.
          "No hubo respuesta. Revisa la conexión y vuelve a intentarlo."
        : codigo === "desconocido"
          ? `No se pudo completar la operación (${error.message}).`
          : error.message;
  return new ErrorCenso(codigo, mensaje, code);
}

/** La traducción ErrorCenso → código grueso que repetían salidas.ts e ingreso-completo.ts. */
function codigoFallaAntes(e: ErrorCenso): CodigoFalla {
  if (e.codigo === "sin_permiso") return "sesion";
  if (e.codigo === "dato_invalido" || e.codigo === "cama_ocupada") return "dato";
  if (e.codigo === "regla" || e.codigo === "no_encontrado" || e.codigo === "conflicto_version")
    return "regla";
  return "otro";
}

describe("clasificarError (pieza común)", () => {
  it.each(CASOS)("$caso → $codigo", ({ error, codigo }) => {
    expect(clasificarError(error)).toBe(codigo);
  });

  it("codigoDeSqlstate no mira la pista", () => {
    expect(codigoDeSqlstate("42501")).toBe("sin_permiso");
    expect(codigoDeSqlstate("PT409")).toBe("conflicto_version");
    expect(codigoDeSqlstate("40001")).toBe("conflicto_version");
    expect(codigoDeSqlstate("23505")).toBe("repetido");
    expect(codigoDeSqlstate("40P01")).toBe("reintentar");
    expect(codigoDeSqlstate("22023")).toBe("dato_invalido");
    expect(codigoDeSqlstate("23514")).toBe("restriccion");
    expect(codigoDeSqlstate("22P02")).toBe("formato");
    expect(codigoDeSqlstate(undefined)).toBe("desconocido");
    expect(codigoDeSqlstate(null)).toBe("desconocido");
  });

  it("nunca da sesion ni red: esos los pone quien llama", () => {
    for (const { error } of CASOS) {
      expect(["sesion", "red"]).not.toContain(clasificarError(error));
    }
  });
});

describe("errorCenso sobre la pieza común = errorCenso de antes", () => {
  it.each(CASOS)("$caso", ({ error }) => {
    const antes = errorCensoAntes(error);
    const ahora = errorCenso(error);
    expect(ahora).toBeInstanceOf(ErrorCenso);
    expect(ahora.codigo).toBe(antes.codigo);
    expect(ahora.message).toBe(antes.message);
    expect(ahora.sqlstate).toBe(antes.sqlstate);
    expect(ahora.yaHecho).toBe(antes.yaHecho);
  });

  it("codigoFalla = la traducción que repetían salidas e ingreso", () => {
    const codigos: CodigoErrorCenso[] = [
      "dato_invalido",
      "sin_permiso",
      "no_encontrado",
      "regla",
      "cama_ocupada",
      "conflicto_version",
      "cuota_adjuntos",
      "ya_hecho",
      "desconocido",
    ];
    for (const c of codigos) {
      const e = new ErrorCenso(c, "x");
      expect(codigoFalla(e)).toBe(codigoFallaAntes(e));
    }
  });
});
