import { describe, expect, it } from "vitest";
import { COLUMNAS_CENSO_FABRICA } from "@/lib/pdf/plantillas/censo-datos";
import {
  COLUMNAS_PREAJUSTE,
  ESTILO_IMPRESO_FABRICA,
  mismoEstilo,
  normalizarEstiloImpreso,
  normalizarOpcionesImpreso,
  textoPacientesImpreso,
} from "./opciones-impreso";

describe("opciones del censo impreso (puntos 34–37 del 2 dic)", () => {
  it("de fábrica: barra, color, compacto; columnas como en pantalla, con filtros", () => {
    expect(ESTILO_IMPRESO_FABRICA).toEqual({ estilo: "barra", color: "color", tamano: "compacto" });
    expect(normalizarOpcionesImpreso(undefined)).toEqual({
      ...ESTILO_IMPRESO_FABRICA,
      columnas: "pantalla",
      filtros: true,
    });
  });

  it("listas cerradas: lo desconocido vale lo de la jefatura; nada elige servicio ni pacientes", () => {
    const jefatura = { estilo: "tinta", color: "grises", tamano: "normal" } as const;
    const o = normalizarOpcionesImpreso(
      {
        estilo: "neón",
        color: "grises",
        tamano: 9,
        columnas: "todas",
        filtros: false,
        servicio_id: "otro",
        pacientes: ["x"],
      },
      jefatura,
    );
    expect(o).toEqual({
      estilo: "tinta",
      color: "grises",
      tamano: "normal",
      columnas: "pantalla",
      filtros: false,
    });
    expect(Object.keys(o).sort()).toEqual(["color", "columnas", "estilo", "filtros", "tamano"]);
    expect(normalizarEstiloImpreso("banda")).toEqual(ESTILO_IMPRESO_FABRICA);
    expect(normalizarOpcionesImpreso({ columnas: "mas", filtros: "no" })).toMatchObject({
      columnas: "mas",
      filtros: true,
    });
  });

  it("preajustes de columnas como en la maqueta: 8, 14 (las de fábrica) y 17, la cama primero", () => {
    expect(COLUMNAS_PREAJUSTE.menos).toHaveLength(8);
    expect(COLUMNAS_PREAJUSTE.fabrica).toEqual(COLUMNAS_CENSO_FABRICA);
    expect(COLUMNAS_PREAJUSTE.mas).toHaveLength(17);
    for (const lista of Object.values(COLUMNAS_PREAJUSTE)) {
      expect(lista[0]).toBe("cama");
      expect(new Set(lista).size).toBe(lista.length);
    }
    for (const c of COLUMNAS_CENSO_FABRICA) expect(COLUMNAS_PREAJUSTE.mas).toContain(c);
    expect(COLUMNAS_PREAJUSTE.mas).toEqual(
      expect.arrayContaining(["tipoSangre", "viaIngreso", "estudiosImagen"]),
    );
  });

  it("dice cuántos pacientes salen", () => {
    expect(textoPacientesImpreso(30, 30)).toBe("30 de 30");
    expect(textoPacientesImpreso(8, 30)).toBe("8 de 30 · filtrado");
    expect(mismoEstilo(ESTILO_IMPRESO_FABRICA, { ...ESTILO_IMPRESO_FABRICA })).toBe(true);
    expect(
      mismoEstilo(ESTILO_IMPRESO_FABRICA, { ...ESTILO_IMPRESO_FABRICA, color: "grises" }),
    ).toBe(false);
  });
});
