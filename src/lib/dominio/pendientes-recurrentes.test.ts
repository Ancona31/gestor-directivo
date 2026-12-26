import { describe, expect, it } from "vitest";
import { ZONA_HORARIA } from "./fechas";
import {
  faltaEnOpciones,
  marcaDeOmisiones,
  marcaDeSerie,
  OPCIONES_SERIE_INICIALES,
  periodoDeSerie,
  pideFoto,
  puedeExigirFoto,
  seRepiteTipo,
  textoHasta,
  textoMotivo,
  textoSeRepite,
} from "./pendientes-recurrentes";

// Mérida es UTC−6 y Hermosillo UTC−7, sin horario de verano: los mismos casos que
// supabase/tests/599_pendientes_recurrentes.sql.
const MERIDA = ZONA_HORARIA; // Mérida (la zona de fábrica)
const HERMOSILLO = "America/Hermosillo";
const enA = (pared: string) => new Date(`${pared.replace(" ", "T")}:00-06:00`);
const enB = (pared: string) => new Date(`${pared.replace(" ", "T")}:00-07:00`);
const periodo = (desde: Date, hasta: Date) => ({ desde, hasta });

describe("periodoDeSerie (gemela de app.periodo_de_serie)", () => {
  it("diario: el día de guardia de 07:00 a 07:00", () => {
    expect(periodoDeSerie("diario", "2026-12-01", enA("2026-12-05 06:59"), MERIDA)).toEqual(
      periodo(enA("2026-12-04 07:00"), enA("2026-12-05 07:00")),
    );
    expect(periodoDeSerie("diario", "2026-12-01", enA("2026-12-05 07:00"), MERIDA)).toEqual(
      periodo(enA("2026-12-05 07:00"), enA("2026-12-06 07:00")),
    );
    expect(periodoDeSerie("diario", "2026-12-01", enA("2026-12-06 00:10"), MERIDA)).toEqual(
      periodo(enA("2026-12-05 07:00"), enA("2026-12-06 07:00")),
    );
    expect(periodoDeSerie("diario", "2026-12-01", enA("2026-12-31 23:50"), MERIDA)).toEqual(
      periodo(enA("2026-12-31 07:00"), enA("2027-01-01 07:00")),
    );
  });

  it("la zona de la unidad manda: la misma hora absoluta cae en días distintos", () => {
    const t = enA("2026-12-05 07:30");
    expect(periodoDeSerie("diario", null, t, HERMOSILLO)).toEqual(
      periodo(enB("2026-12-04 07:00"), enB("2026-12-05 07:00")),
    );
    expect(periodoDeSerie("diario", null, t, MERIDA)).toEqual(
      periodo(enA("2026-12-05 07:00"), enA("2026-12-06 07:00")),
    );
  });

  it("cada turno: 07–14, 14–21, 21–07", () => {
    expect(periodoDeSerie("cada_turno", null, enA("2026-12-05 13:59"), MERIDA)).toEqual(
      periodo(enA("2026-12-05 07:00"), enA("2026-12-05 14:00")),
    );
    expect(periodoDeSerie("cada_turno", null, enA("2026-12-05 14:00"), MERIDA)).toEqual(
      periodo(enA("2026-12-05 14:00"), enA("2026-12-05 21:00")),
    );
    expect(periodoDeSerie("cada_turno", null, enA("2026-12-05 23:00"), MERIDA)).toEqual(
      periodo(enA("2026-12-05 21:00"), enA("2026-12-06 07:00")),
    );
    expect(periodoDeSerie("cada_turno", null, enA("2026-12-06 06:00"), MERIDA)).toEqual(
      periodo(enA("2026-12-05 21:00"), enA("2026-12-06 07:00")),
    );
  });

  it("cada 12 h: 07–19, 19–07", () => {
    expect(periodoDeSerie("cada_12h", null, enA("2026-12-05 19:01"), MERIDA)).toEqual(
      periodo(enA("2026-12-05 19:00"), enA("2026-12-06 07:00")),
    );
    expect(periodoDeSerie("cada_12h", null, enA("2026-12-05 18:59"), MERIDA)).toEqual(
      periodo(enA("2026-12-05 07:00"), enA("2026-12-05 19:00")),
    );
  });

  it("bloques de días anclados al inicio (también hacia atrás)", () => {
    expect(periodoDeSerie("cada_2_dias", "2026-12-01", enA("2026-12-04 10:00"), MERIDA)).toEqual(
      periodo(enA("2026-12-03 07:00"), enA("2026-12-05 07:00")),
    );
    expect(periodoDeSerie("cada_3_dias", "2026-12-01", enA("2026-12-04 06:59"), MERIDA)).toEqual(
      periodo(enA("2026-12-01 07:00"), enA("2026-12-04 07:00")),
    );
    expect(periodoDeSerie("semanal", "2026-12-01", enA("2026-12-09 08:00"), MERIDA)).toEqual(
      periodo(enA("2026-12-08 07:00"), enA("2026-12-15 07:00")),
    );
    expect(periodoDeSerie("cada_2_dias", "2026-12-05", enA("2026-12-04 08:00"), MERIDA)).toEqual(
      periodo(enA("2026-12-03 07:00"), enA("2026-12-05 07:00")),
    );
  });
});

describe("marcas", () => {
  it("se repite · frecuencia", () => {
    expect(textoSeRepite("diario")).toBe("se repite · diario");
    expect(textoSeRepite("cada_12h")).toBe("se repite · cada 12 h");
  });

  it("lee la marca de los datos del pendiente", () => {
    expect(marcaDeSerie({ serie: { id: "s1", frecuencia: "diario", numero: 2 } })).toMatchObject({
      id: "s1",
      numero: 2,
    });
    expect(marcaDeSerie({ serie: { id: "s1", frecuencia: "cada_hora" } })).toBeNull();
    expect(marcaDeSerie({})).toBeNull();
    expect(marcaDeSerie(null)).toBeNull();
  });

  it("omisiones: total y seguidas", () => {
    expect(marcaDeOmisiones({ frecuencia: "diario", omisiones: 0, racha: 0 })).toBeNull();
    expect(marcaDeOmisiones({ frecuencia: "diario", omisiones: 3, racha: 3 })).toBe(
      "no se hizo ayer · 3 omisiones",
    );
    expect(marcaDeOmisiones({ frecuencia: "diario", omisiones: 3, racha: 2 })).toBe(
      "no se hizo ayer · 3 omisiones (2 seguidas)",
    );
    expect(marcaDeOmisiones({ frecuencia: "cada_turno", omisiones: 1, racha: 1 })).toBe(
      "no se hizo el turno pasado · 1 omisión",
    );
    expect(marcaDeOmisiones({ frecuencia: "diario", omisiones: 2, racha: 0 })).toBe("2 omisiones");
  });

  it("motivo y hasta cuándo", () => {
    expect(textoMotivo("quirofano")).toBe("estaba en quirófano");
    expect(textoMotivo("en_pausa")).toBeNull();
    expect(textoHasta({ hasta: "alta", veces: null, hasta_fecha: null })).toBe("hasta el alta");
    expect(textoHasta({ hasta: "veces", veces: 1, hasta_fecha: null })).toBe("1 vez");
    expect(textoHasta({ hasta: "veces", veces: 5, hasta_fecha: null })).toBe("5 veces");
    expect(textoHasta({ hasta: "fecha", veces: null, hasta_fecha: "2026-12-12" })).toMatch(
      /^hasta el 12 dic/,
    );
  });
});

describe("qué se repite y qué pide foto", () => {
  it("gemelas de la base", () => {
    expect(seRepiteTipo("curacion")).toBe(true);
    expect(seRepiteTipo("vpa")).toBe(false);
    expect(puedeExigirFoto("curacion")).toBe(true);
    // Todos los de la lista menos el material, que se cumple eligiéndolo (Ángel, 25 dic).
    expect(puedeExigirFoto("hb_posquirurgica")).toBe(true);
    expect(puedeExigirFoto("material_osteosintesis")).toBe(false);
  });

  it("pide foto lo pedido «Con foto» y la vuelta de una serie que la pide", () => {
    expect(pideFoto({ escrito: true, exige_foto: true })).toBe(true);
    expect(pideFoto({ serie: { id: "s", frecuencia: "diario", exige_foto: true } })).toBe(true);
    expect(pideFoto({ escrito: true })).toBe(false);
    expect(pideFoto(null)).toBe(false);
  });

  it("opciones completas", () => {
    expect(faltaEnOpciones(OPCIONES_SERIE_INICIALES)).toBeNull();
    expect(faltaEnOpciones({ ...OPCIONES_SERIE_INICIALES, hasta: "veces", veces: null })).toMatch(
      /veces/,
    );
    expect(faltaEnOpciones({ ...OPCIONES_SERIE_INICIALES, hasta: "fecha" })).toMatch(/fecha/);
  });
});
