import { describe, expect, it } from "vitest";
import type { CirugiaMesa } from "@/lib/dominio/quirofano/mesa/tipos";
import {
  apilarPaso,
  cambiarId,
  lugarDe,
  MAX_PASOS,
  mismoLugar,
  pasosMesaQueSePueden,
  sigueComoQuedo,
  type LugarTel,
  type PasoMesa,
  completarPasoMesa,
} from "./deshacer";
import { leerReemplazo } from "@/lib/dominio/quirofano/lugar";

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
  it("una recién apartada para hoy se ofrece solo mientras sale su aviso", () => {
    const pila: PasoMesa[] = [
      mover,
      { tipo: "apartar", programacionId: "p2", hacia: a },
      { tipo: "apartar", programacionId: "p3", hacia: b },
    ];
    expect(pasosMesaQueSePueden(pila, a.fecha, true)).toBe(pila);
    expect(pasosMesaQueSePueden(pila, a.fecha, false)).toEqual([pila[0], pila[2]]);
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
    const dur: PasoMesa = { tipo: "duracion", programacionId: "p1", tenia: 90, despues: 120 };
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

describe("con lo que contestó la base (1453)", () => {
  const enBase = (espacio: number) => ({
    sala_id: "s2",
    fecha: "2027-01-06",
    turno: "vespertino" as const,
    espacio,
    turno_completo: false,
  });
  const hacia = {
    salaId: "s1",
    fecha: "2027-01-05",
    turno: "matutino" as const,
    espacio: 1,
    completo: false,
  };
  const r = (antes: object | null, cambio = true) =>
    leerReemplazo({ cambio, protegido: true, antes, quedo: { lugar: enBase(1) } });

  it("regresa a lo que ese guardado reemplazó y manda cómo quedó", () => {
    const paso = completarPasoMesa(
      { tipo: "mover", programacionId: "p", desde: hacia, hacia },
      r({ lugar: enBase(2) }),
    );
    expect(paso).toMatchObject({
      tipo: "mover",
      desde: { salaId: "s2", espacio: 2 },
      protegido: true,
      quedo: { lugar: enBase(1) },
    });
  });
  it("si ya estaba igual no se ofrece; encima de otro lugar, se deshace a ese", () => {
    const paso = { tipo: "apartar", programacionId: "p", hacia } as const;
    expect(completarPasoMesa(paso, r(null, false))).toBeNull();
    expect(completarPasoMesa(paso, r({ lugar: null }))?.tipo).toBe("apartar");
    expect(completarPasoMesa(paso, r({ lugar: enBase(2) }))).toMatchObject({
      tipo: "mover",
      desde: { salaId: "s2" },
    });
  });
  it("el tiempo y la cola, con lo que había en la base", () => {
    expect(
      completarPasoMesa(
        { tipo: "duracion", programacionId: "p", tenia: 60, despues: 90 },
        r({ lugar: enBase(1), tiempo: 75 }),
      ),
    ).toMatchObject({ tenia: 75 });
    expect(
      completarPasoMesa(
        {
          tipo: "liberar",
          programacionId: "p",
          ref: { tipo: "cirugia", id: "c" },
          desde: hacia,
          duracionMin: 60,
        },
        r({ lugar: enBase(2), tiempo: 75 }),
      ),
    ).toMatchObject({ desde: { espacio: 2 }, duracionMin: 75 });
  });
});
