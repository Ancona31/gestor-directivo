import { describe, expect, it } from "vitest";
import { finCadena, hhmm, horasDelTurno, textoHoras } from "./cadena";
import { CASOS_MESA, type CasoMesa } from "./casos";
import { espacioExtra } from "./extra";
import { aMinutos, HORARIO_DE_FABRICA, rotuloTurno } from "./horario";
import { cabe, conNueva, quedanMin, textoConfirmarForzar, textoNoCabe } from "./suma";

const N = 2;
const UMBRAL = 180;

function resolver(c: CasoMesa) {
  const h = aMinutos(c.horario ?? HORARIO_DE_FABRICA[c.turno]);
  if (c.nueva && "completo" in c.nueva && c.filas.length > 0) {
    return { error: "Turno completo solo con el turno vacío" };
  }
  const filas = c.nueva
    ? conNueva(
        c.filas,
        "completo" in c.nueva ? { completo: true } : { espacio: c.nueva.espacio },
        c.nueva.duracionMin,
      )
    : c.filas;
  const horas = horasDelTurno(h, filas, N);
  const texto: Record<number, string> = {};
  for (const [e, x] of horas) texto[e] = textoHoras(x.inicio, x.fin);
  const r = c.nueva
    ? cabe(
        h,
        c.filas,
        N,
        "completo" in c.nueva ? { completo: true } : { espacio: c.nueva.espacio },
        c.nueva.duracionMin,
      )
    : null;
  const extra = espacioExtra(h, filas, N, UMBRAL);
  let extraInicio: string | undefined;
  if (extra !== null) {
    let t = h.P;
    for (let e = 1; e < extra; e++) {
      const x = horas.get(e);
      if (x) t = x.fin;
      else if (e === 1) t = Math.max(t, h.S);
    }
    extraInicio = hhmm(t);
  }
  return {
    horas: texto,
    cabe: r?.cabe,
    mensaje:
      r && !r.cabe
        ? c.quien === "moderador"
          ? textoConfirmarForzar(r.terminaMin)
          : textoNoCabe(h, r.terminaMin)
        : undefined,
    extra,
    extraInicio,
    quedan: quedanMin(h, c.filas),
  };
}

describe("casos numéricos de la mesa (mesa-decisiones §4.8)", () => {
  for (const c of CASOS_MESA.filter((x) => !x.soloBase)) {
    it(`${c.n}. ${c.titulo}`, () => {
      const r = resolver(c);
      const e = c.esperado;
      if (e.error) {
        expect(r.error).toBe(e.error);
        return;
      }
      if (e.horas)
        for (const [k, v] of Object.entries(e.horas)) expect(r.horas?.[Number(k)]).toBe(v);
      if (e.cabe !== undefined) expect(r.cabe).toBe(e.cabe);
      if (e.mensaje !== undefined) expect(r.mensaje).toBe(e.mensaje);
      if (e.extra !== undefined) expect(r.extra).toBe(e.extra);
      if (e.extraInicio !== undefined) expect(r.extraInicio).toBe(e.extraInicio);
      if (e.quedan !== undefined) expect(r.quedan).toBe(e.quedan);
    });
  }

  it("son los 22 de la especificación", () => {
    expect(CASOS_MESA.map((c) => c.n)).toEqual(Array.from({ length: 22 }, (_, i) => i + 1));
  });

  it("caso 17: en sábado el matutino se rotula «Mañana»", () => {
    expect(rotuloTurno("matutino", "acumulada")).toBe("Mañana");
    expect(rotuloTurno("matutino", "entre_semana")).toBe("Matutino");
  });
});

describe("cadena", () => {
  const h = aMinutos(HORARIO_DE_FABRICA.matutino);

  it("minuto 59 y la medianoche", () => {
    expect(textoHoras(480, 600)).toBe("08:00–09:59");
    expect(hhmm(1500)).toBe("01:00");
    expect(textoHoras(1380, 1500)).toBe("23:00–00:59");
  });

  it("un hueco en medio no consume tiempo", () => {
    const horas = horasDelTurno(
      h,
      [
        { espacio: 1, duracionMin: 60, turnoCompleto: false, horaFija: false },
        { espacio: 3, duracionMin: 30, turnoCompleto: false, horaFija: false },
      ],
      2,
    );
    expect(horas.get(3)).toEqual({ inicio: 540, fin: 570 });
  });

  it("el fin de la cadena sin nada es la primera", () => {
    expect(finCadena(h, [], 2)).toBe(480);
  });
});
