import { describe, expect, it } from "vitest";
import {
  ingresosDeLaGuardia,
  nombreGrupo,
  ventanasDeIngresos,
  type IngresoFuente,
} from "./ingresos";

/** Hora de pared de la zona de fábrica (UTC−6 todo el año) → instante ISO. Datos ficticios. */
const m = (pared: string) => new Date(Date.parse(`${pared}:00-06:00`)).toISOString();

const ingreso = (id: string, pared: string, extra: Partial<IngresoFuente> = {}): IngresoFuente => ({
  estancia_id: id,
  nombre: `Paciente Prueba ${id}`,
  cama: null,
  ingreso_en: m(pared),
  ...extra,
});

describe("ventanasDeIngresos (corte a la hora del cambio de guardia)", () => {
  it("lunes 10:00: la previa es domingo 07:00 → lunes 07:00; la actual, de lunes 07:00 a ahora", () => {
    const v = ventanasDeIngresos(m("2026-12-14T10:00"));
    expect(v.previa.dia).toBe("2026-12-13");
    expect(v.previa.desde.toISOString()).toBe(m("2026-12-13T07:00"));
    expect(v.previa.hasta.toISOString()).toBe(m("2026-12-14T07:00"));
    expect(v.actual.dia).toBe("2026-12-14");
    expect(v.actual.desde.toISOString()).toBe(m("2026-12-14T07:00"));
    expect(v.actual.hasta.toISOString()).toBe(m("2026-12-14T10:00"));
  });

  it("06:59: aún no cambia la guardia; a las 07:00 ya cambió", () => {
    const antes = ventanasDeIngresos(m("2026-12-14T06:59"));
    expect(antes.actual.dia).toBe("2026-12-13");
    expect(antes.previa.dia).toBe("2026-12-12");
    const justo = ventanasDeIngresos(m("2026-12-14T07:00"));
    expect(justo.actual.dia).toBe("2026-12-14");
    expect(justo.previa.dia).toBe("2026-12-13");
  });

  it("después de medianoche sigue la misma guardia actual", () => {
    const v = ventanasDeIngresos(m("2026-12-15T00:30"));
    expect(v.actual.dia).toBe("2026-12-14");
    expect(v.actual.desde.toISOString()).toBe(m("2026-12-14T07:00"));
    expect(v.previa.dia).toBe("2026-12-13");
  });

  it("cambio de mes y de año", () => {
    const v = ventanasDeIngresos(m("2027-01-01T08:00"));
    expect(v.actual.dia).toBe("2027-01-01");
    expect(v.previa.dia).toBe("2026-12-31");
    expect(v.previa.desde.toISOString()).toBe(m("2026-12-31T07:00"));
  });
});

describe("ingresosDeLaGuardia", () => {
  const ahora = m("2026-12-14T10:00");

  it("reparte por la hora de ingreso: el corte es 07:00, no la hora de la entrega", () => {
    const r = ingresosDeLaGuardia({
      ahora,
      ingresos: [
        ingreso("viejo", "2026-12-13T06:59"),
        ingreso("a", "2026-12-13T07:00"),
        ingreso("b", "2026-12-14T02:15", { cama: "305" }),
        ingreso("c", "2026-12-14T06:59"),
        ingreso("d", "2026-12-14T07:00"),
        ingreso("e", "2026-12-14T09:40", { egresado: true }),
      ],
      guardias: { "2026-12-13": "B", "2026-12-14": "C" },
    });
    expect(r.previa.lista.map((i) => i.estanciaId)).toEqual(["a", "b", "c"]);
    expect(r.actual.lista.map((i) => i.estanciaId)).toEqual(["d", "e"]);
    expect(r.previa.guardia).toBe("B");
    expect(r.actual.guardia).toBe("C");
    expect(r.previa.lista[1]).toMatchObject({ cama: "305", hora: "02:15", fecha: "2026-12-14" });
    expect(r.actual.lista[1].egresado).toBe(true);
  });

  it("una estancia que llega en las dos listas cuenta una vez; el diagnóstico con su complemento", () => {
    const x = ingreso("x", "2026-12-14T08:00", {
      diagnostico: { cie10: "s82.6", texto: "Fractura de maléolo lateral", lado: "derecho" },
    });
    const r = ingresosDeLaGuardia({ ahora, ingresos: [x, x] });
    expect(r.actual.lista).toHaveLength(1);
    expect(r.actual.lista[0].diagnostico).toBe("S82.6 - Fractura de maléolo lateral derecho");
    expect(r.previa.lista).toEqual([]);
  });

  it("sin rol de guardias: «Guardia previa» y «Guardia actual»", () => {
    const r = ingresosDeLaGuardia({ ahora, ingresos: [] });
    expect(nombreGrupo(r.previa, "previa")).toBe("Guardia previa");
    expect(nombreGrupo(r.actual, "actual")).toBe("Guardia actual");
    expect(r.actual.lista[0]).toBeUndefined();
  });
});
