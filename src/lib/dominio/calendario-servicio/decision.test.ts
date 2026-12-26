import { describe, expect, it } from "vitest";
import {
  decisionDeCirugiasPorEgreso,
  DECISIONES_VISIBLES,
  decisionesDeRelojes,
  decisionesDeSuspensiones,
  ordenarDecisiones,
  partirDecisiones,
  vencidas,
  type ItemDecision,
} from "./decision";

// Datos ficticios. Hoy = jueves 17 de diciembre de 2026.
const HOY = "2026-12-17";

function item(p: Partial<ItemDecision> & Pick<ItemDecision, "clave">): ItemDecision {
  return {
    tipo: "prueba",
    bloque: "piso",
    tono: "normal",
    desde: null,
    cuando: "",
    titulo: p.clave,
    detalle: "",
    accion: null,
    ...p,
  };
}

describe("ordenarDecisiones", () => {
  it("vencido primero, luego hoy, luego lo demás; dentro, lo más antiguo primero y sin fecha al final", () => {
    const l = ordenarDecisiones([
      item({ clave: "normal-sin-fecha" }),
      item({ clave: "hoy-reciente", tono: "hoy", desde: "2026-12-17T10:00:00Z" }),
      item({ clave: "normal-vieja", desde: "2026-12-10" }),
      item({ clave: "vencido-reciente", tono: "vencido", desde: "2026-12-17T08:00:00Z" }),
      item({ clave: "hoy-viejo", tono: "hoy", desde: "2026-12-17T07:00:00Z" }),
      item({ clave: "vencido-viejo", tono: "vencido", desde: "2026-12-16T22:00:00Z" }),
    ]);
    expect(l.map((i) => i.clave)).toEqual([
      "vencido-viejo",
      "vencido-reciente",
      "hoy-viejo",
      "hoy-reciente",
      "normal-vieja",
      "normal-sin-fecha",
    ]);
    expect(vencidas(l)).toBe(2);
  });

  it("una clave repetida sale una vez", () => {
    expect(ordenarDecisiones([item({ clave: "a" }), item({ clave: "a" })])).toHaveLength(1);
  });
});

describe("partirDecisiones", () => {
  const muchas = Array.from({ length: DECISIONES_VISIBLES + 3 }, (_, i) =>
    item({ clave: `k${i}` }),
  );

  it("muestra las primeras y cuenta el resto para «Ver N más»", () => {
    const p = partirDecisiones(muchas, false);
    expect(p.visibles).toHaveLength(DECISIONES_VISIBLES);
    expect(p.resto).toBe(3);
  });

  it("con «ver todas» o pocas, no hay resto", () => {
    expect(partirDecisiones(muchas, true).resto).toBe(0);
    expect(partirDecisiones(muchas.slice(0, 2), false)).toMatchObject({ resto: 0 });
  });
});

describe("decisionesDeSuspensiones", () => {
  const base = {
    cirugia_id: "c-1",
    causa: "Paciente no apto",
    detalle: null,
    fecha: HOY,
    inicio: "08:00",
    fin: "10:00",
    sala: "Sala 3",
    paciente: "Paciente Prueba",
    procedimiento: "Osteosíntesis de fémur",
    cama: "7",
  };

  it("solo las de hoy y ayer; la suspendida de hoy pide reprogramar con tono «hoy»", () => {
    const l = decisionesDeSuspensiones(
      [
        {
          ...base,
          id: "s-hoy",
          tipo: "suspendida",
          registrada_en: "2026-12-17T15:00:00Z",
          registro: "2026-12-17T09:00:00",
        },
        {
          ...base,
          id: "s-ayer",
          tipo: "suspendida",
          registrada_en: "2026-12-16T15:00:00Z",
          registro: "2026-12-16T09:00:00",
        },
        {
          ...base,
          id: "c-ayer",
          tipo: "cancelada",
          registrada_en: "2026-12-16T16:00:00Z",
          registro: "2026-12-16T10:00:00",
        },
        {
          ...base,
          id: "s-vieja",
          tipo: "suspendida",
          registrada_en: "2026-12-15T15:00:00Z",
          registro: "2026-12-15T09:00:00",
        },
        {
          ...base,
          id: "s-resuelta",
          tipo: "suspendida",
          registrada_en: "2026-12-17T15:00:00Z",
          registro: "2026-12-17T09:00:00",
          resuelta: true,
        },
      ],
      HOY,
    );
    const porClave = Object.fromEntries(l.map((i) => [i.clave, i]));
    expect(Object.keys(porClave).sort()).toEqual([
      "cancelada:c-ayer",
      "suspendida:s-ayer",
      "suspendida:s-hoy",
    ]);
    expect(porClave["suspendida:s-hoy"].tono).toBe("hoy");
    expect(porClave["suspendida:s-hoy"].cuando).toBe("hoy 09:00");
    expect(porClave["suspendida:s-hoy"].accion).toMatchObject({ texto: "Reprogramar" });
    expect(porClave["suspendida:s-ayer"].tono).toBe("normal");
    expect(porClave["suspendida:s-ayer"].cuando).toBe("ayer 09:00");
    expect(porClave["suspendida:s-hoy"].detalle).toContain("Motivo: Paciente no apto");
  });
});

describe("decisionDeCirugiasPorEgreso (1369)", () => {
  const uno = { titulo: "Cirugía suspendida: A", cuerpo: "Quedó libre.", creado: "2026-12-26T12:00:00Z" };
  const pared = (iso: string) => iso.slice(0, 16);
  it("uno dice lo suyo; varios, un solo renglón con sus nombres", () => {
    expect(decisionDeCirugiasPorEgreso([], "2026-12-26", pared)).toEqual([]);
    expect(decisionDeCirugiasPorEgreso([uno], "2026-12-26", pared)[0]).toMatchObject({
      titulo: uno.titulo,
      detalle: "Quedó libre.",
      tono: "normal",
      bloque: "quirofano",
    });
    const dos = { ...uno, titulo: "Cirugía suspendida: B", creado: "2026-12-26T10:00:00Z" };
    expect(decisionDeCirugiasPorEgreso([uno, dos], "2026-12-26", pared)).toMatchObject([
      {
        titulo: "2 avisos de cirugías",
        detalle: "Cirugía suspendida: A · Cirugía suspendida: B",
        desde: dos.creado,
      },
    ]);
  });
});

describe("decisionesDeRelojes", () => {
  it("rojo es vencido, amarillo es de hoy; sin reloj o en verde no pide nada", () => {
    const reloj = (horas: number) => ({
      nombre: "cadera",
      horas,
      horas_amarillo: 24,
      horas_rojo: 48,
    });
    const l = decisionesDeRelojes(
      [
        { estancia_id: "e1", paciente: "Paciente Uno", cama: "3", reloj: reloj(52) },
        { estancia_id: "e2", paciente: "Paciente Dos", cama: "4", reloj: reloj(30) },
        { estancia_id: "e3", paciente: "Paciente Tres", cama: "5", reloj: reloj(5) },
        { estancia_id: "e4", paciente: "Paciente Cuatro", cama: "6", reloj: null },
      ],
      "2026-12-17T16:00:00.000Z",
    );
    expect(l.map((i) => i.tono)).toEqual(["vencido", "hoy"]);
    expect(ordenarDecisiones(l)[0].desde! < ordenarDecisiones(l)[1].desde!).toBe(true);
  });
});
