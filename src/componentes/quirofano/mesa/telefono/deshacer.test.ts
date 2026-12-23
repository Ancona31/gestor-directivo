import { describe, expect, it } from "vitest";
import type { CirugiaMesa } from "@/lib/dominio/quirofano/mesa/tipos";
import {
  apilarPaso,
  cambiarId,
  lugarDe,
  MAX_PASOS,
  mismoLugar,
  sigueComoQuedo,
  type LugarTel,
  type PasoMesa,
} from "./deshacer";

const a: LugarTel = {
  salaId: "s1",
  fecha: "2027-01-11",
  turno: "matutino",
  espacio: 1,
  completo: false,
};
const b: LugarTel = { ...a, fecha: "2027-01-12", espacio: 2 };
const cirugia = (l: LugarTel, x: Partial<CirugiaMesa> = {}) =>
  ({
    programacionId: "p1",
    salaId: l.salaId,
    fecha: l.fecha,
    turno: l.turno,
    espacio: l.espacio,
    turnoCompleto: l.completo,
    duracionMin: 120,
    porAutorizar: null,
    ...x,
  }) as CirugiaMesa;
const mover: PasoMesa = { tipo: "mover", programacionId: "p1", desde: a, hacia: b };

describe("Deshacer en la mesa del teléfono", () => {
  it("guarda a lo más diez pasos", () => {
    let pila: PasoMesa[] = [];
    for (let i = 0; i < 14; i++) pila = apilarPaso(pila, { ...mover, programacionId: `p${i}` });
    expect(pila).toHaveLength(MAX_PASOS);
    expect(pila[0].programacionId).toBe("p4");
  });
  it("compara lugares: en turno completo no cuenta el espacio", () => {
    expect(mismoLugar(a, { ...a })).toBe(true);
    expect(mismoLugar(a, b)).toBe(false);
    expect(mismoLugar({ ...a, completo: true }, { ...a, completo: true, espacio: 2 })).toBe(true);
    expect(mismoLugar({ ...a, completo: true }, a)).toBe(false);
    expect(lugarDe(cirugia(a, { turno: null }))).toBeNull();
  });
  it("solo deshace si la cirugía sigue como quedó", () => {
    expect(sigueComoQuedo(mover, cirugia(b))).toBe(true);
    expect(sigueComoQuedo(mover, cirugia(a))).toBe(false);
    expect(sigueComoQuedo(mover, null)).toBe(false);
    expect(sigueComoQuedo(mover, cirugia(b, { porAutorizar: "mover" }))).toBe(false);
    const dur: PasoMesa = { tipo: "duracion", programacionId: "p1", antes: 90, despues: 120 };
    expect(sigueComoQuedo(dur, cirugia(a))).toBe(true);
    expect(sigueComoQuedo(dur, cirugia(a, { duracionMin: 135 }))).toBe(false);
    const lib: PasoMesa = {
      tipo: "liberar",
      programacionId: "p1",
      ref: { tipo: "pendiente", id: "x" },
      desde: a,
      duracionMin: 120,
    };
    expect(sigueComoQuedo(lib, null)).toBe(true);
    expect(sigueComoQuedo(lib, cirugia(a))).toBe(false);
  });
  it("al volver a apartar, los pasos anteriores siguen a la programación nueva", () => {
    expect(cambiarId([mover], "p1", "p9")[0].programacionId).toBe("p9");
    expect(cambiarId([mover], "p2", "p9")[0].programacionId).toBe("p1");
  });
});
