import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  CAPTURA_VACIA,
  codigosParaProgramar,
  errorVisibleComplemento,
  faltaParaProgramar,
  type CapturaCodigos,
} from "./codigo-al-programar";
import {
  BIOPSIAS_EN_QUIROFANO,
  EXCLUIDOS_PESE_A_Q,
  ULTIMO_CAPITULO_QUIRURGICO,
} from "./procedimientos-quirurgicos";

const OP = { codigo: "81.52", descripcion: "Sustitución parcial de cadera" };
const DX = { codigo: "S72.0", descripcion: "Fractura del cuello del fémur" };
const con = (c: Partial<CapturaCodigos>): CapturaCodigos => ({ ...CAPTURA_VACIA, ...c });

describe("el código se pide al programar (1138)", () => {
  it("sin nada que falte: la hoja de siempre (nada que pedir ni que mandar)", () => {
    expect(faltaParaProgramar(null, CAPTURA_VACIA)).toBe(null);
    expect(codigosParaProgramar(null, CAPTURA_VACIA)).toEqual({});
  });

  it("no deja programar sin código ni con un complemento que no sirve", () => {
    const falta = { operacion: true, diagnostico: false };
    expect(faltaParaProgramar(falta, CAPTURA_VACIA)).toBe(
      "Falta elegir el código de la operación.",
    );
    expect(faltaParaProgramar(falta, con({ operacion: { codigo: OP, texto: "" } }))).toMatch(
      /^Falta el complemento de la operación/,
    );
    expect(
      faltaParaProgramar(
        falta,
        con({ operacion: { codigo: OP, texto: "sustitucion PARCIAL de cadera" } }),
      ),
    ).toBe(null);
    expect(faltaParaProgramar(falta, con({ operacion: { codigo: OP, texto: "Bi" } }))).toMatch(
      /muy corto/,
    );
    expect(
      faltaParaProgramar(falta, con({ operacion: { codigo: OP, texto: "Bipolar derecha" } })),
    ).toBe(null);
  });

  it("el diagnóstico solo se pide si faltaba, después de la operación", () => {
    const falta = { operacion: true, diagnostico: true };
    const op = { codigo: OP, texto: "Bipolar derecha" };
    expect(faltaParaProgramar(falta, con({ operacion: op }))).toBe(
      "Falta elegir el código del diagnóstico.",
    );
    const c = con({ operacion: op, diagnostico: { codigo: DX, texto: " Subcapital   derecha " } });
    expect(faltaParaProgramar(falta, c)).toBe(null);
    expect(codigosParaProgramar(falta, c)).toEqual({
      operacion: { codigo: "81.52", complemento: "Bipolar derecha" },
      diagnostico: { codigo: "S72.0", complemento: "Subcapital derecha" },
    });
    // Lo que no faltaba no se manda.
    expect(codigosParaProgramar({ operacion: true, diagnostico: false }, c)).toEqual({
      operacion: { codigo: "81.52", complemento: "Bipolar derecha" },
    });
  });

  it("el error del complemento no se pinta en rojo antes de escribir", () => {
    expect(errorVisibleComplemento("cie9", { codigo: OP, texto: "" })).toBeUndefined();
    expect(errorVisibleComplemento("cie9", { codigo: OP, texto: "ab" })).toMatch(/muy corto/);
  });

  it("la base usa la misma regla de «es cirugía» que el buscador (1138)", () => {
    const sql = readFileSync(
      join(process.cwd(), "supabase/migrations/1138_quirofano_codigo_al_programar.sql"),
      "utf8",
    );
    const regla = sql.slice(
      sql.indexOf("function app.cie9_quirurgico"),
      sql.indexOf("comment on function app.cie9_quirurgico"),
    );
    expect(regla).toContain(`between 0 and ${ULTIMO_CAPITULO_QUIRURGICO}`);
    for (const x of EXCLUIDOS_PESE_A_Q) expect(regla).toContain(`'${x}'`);
    const enSql = [...regla.matchAll(/'(\d{2}\.\d{1,2})'/g)].map((m) => m[1]);
    expect(new Set(enSql.filter((x) => !EXCLUIDOS_PESE_A_Q.includes(x)))).toEqual(
      new Set(BIOPSIAS_EN_QUIROFANO),
    );
  });
});
