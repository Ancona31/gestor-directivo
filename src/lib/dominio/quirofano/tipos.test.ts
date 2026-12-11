import { describe, expect, it } from "vitest";
import { Constants } from "@/tipos/bd";
import {
  ADMITE_SALA,
  ASIGNACIONES_TRAMO,
  ESTADOS_MATERIAL,
  ESTADOS_PROGRAMACION,
  ETIQUETA_HERIDA,
  ETIQUETA_MATERIAL,
  ETIQUETA_TURNO,
  FASES_CICLO,
  FINES_PROGRAMACION,
  ORIGENES_MATERIAL,
  PATRON_CIE9,
  TIPOS_HERIDA,
  TURNOS_QUIRURGICOS,
} from "./tipos";

describe("contrato de Quirófano", () => {
  it("los enums repiten los de la base, en su orden", () => {
    const base = Constants.public.Enums;
    expect(TURNOS_QUIRURGICOS).toEqual(base.turno_quirurgico);
    expect(ASIGNACIONES_TRAMO).toEqual(base.asignacion_tramo);
    expect(ADMITE_SALA).toEqual(base.admite_sala);
    expect(ESTADOS_PROGRAMACION).toEqual(base.estado_programacion);
    expect(FINES_PROGRAMACION).toEqual(base.fin_programacion);
    expect(TIPOS_HERIDA).toEqual(base.tipo_herida);
    expect(ESTADOS_MATERIAL).toEqual(base.estado_material);
    expect(ORIGENES_MATERIAL).toEqual(base.origen_material);
    expect(FASES_CICLO).toEqual(base.fase_ciclo);
  });

  it("cada valor tiene su rótulo en llano", () => {
    expect(Object.keys(ETIQUETA_TURNO)).toEqual([...TURNOS_QUIRURGICOS]);
    expect(Object.keys(ETIQUETA_HERIDA)).toEqual([...TIPOS_HERIDA]);
    expect(Object.keys(ETIQUETA_MATERIAL)).toEqual([...ESTADOS_MATERIAL]);
    for (const r of [ETIQUETA_TURNO, ETIQUETA_HERIDA, ETIQUETA_MATERIAL])
      for (const t of Object.values(r)) expect(t).not.toMatch(/_/);
  });

  it("la clave CIE-9 es la canónica de la base", () => {
    for (const c of ["79.35", "00.A1", "01.6X", "81", "79.3"])
      expect(PATRON_CIE9.test(c)).toBe(true);
    for (const c of ["7935", "79.", "7.35", "79.355", "79.a1", ""])
      expect(PATRON_CIE9.test(c)).toBe(false);
  });
});
