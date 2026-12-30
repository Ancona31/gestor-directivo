import { describe, expect, it, vi } from "vitest";
import type { ClienteSupabase } from "@/lib/datos/cookies";
import {
  alergiasGuardadas,
  armarDiaGuardado,
  leerColegiadaGuardada,
  leerCopiasDeDias,
  leerDiaGuardado,
  registrarConsultaDeCopia,
} from "./copias";

const CICLO = "00000000-0000-4000-8000-000000000001";
const paciente = (alergias: string[]) => ({
  alergias,
  sin_alergias_conocidas: false,
  unidades: { zona_horaria: "America/Tijuana" },
  estancias: [],
});
const cirugia = (id: string) => ({ programacionId: id, cirugiaId: `c-${id}` });
const contenido = {
  lectura: {
    hoy: "2027-01-11",
    puedeProgramar: true,
    publicaciones: { "2027-01-12": { version: 3 } },
    dias: ["2027-01-12"],
    salas: [],
    turnos: [
      { espacios: [{ espacio: 1, cirugia: cirugia("p1") }, { espacio: 2 }], noRealizadas: [] },
    ],
    fueraDeTurno: [],
    franjaColegiada: [{ programacionId: "p2" }],
  },
  alergias: { p1: { paciente: paciente(["Penicilina"]), operadaEn: null } },
  cirugiaDe: { p1: "c-p1", p2: "c-p2" },
  material: [{ cirugia_id: "c-p2", estado: "completo", opcion: 2, nombre: "Placa" }],
};

describe("armar la copia de un día", () => {
  it("queda en solo lectura y nada «ya pasó»", () => {
    const l = armarDiaGuardado(contenido)!;
    expect(l.puedeProgramar).toBe(false);
    expect(l.hoy).toBe("2027-01-12");
    expect(l.publicaciones).toEqual({});
  });

  it("trae las alergias y el material de ese momento, también en la franja de la colegiada", () => {
    const l = armarDiaGuardado(contenido)!;
    expect(l.turnos[0].espacios[0].cirugia?.alergias).toEqual(["Penicilina"]);
    // Sin las suyas guardadas: «no se pudieron leer», nunca «no tiene».
    expect(l.franjaColegiada[0].alergias).toBe("no_leido");
    expect(l.franjaColegiada[0].materialPedido).toMatchObject({ opcion: 2, nombre: "Placa" });
  });

  it("sin su contenido no se inventa un día vacío", () => {
    for (const mal of [null, {}, { lectura: {} }, { lectura: { turnos: [] } }])
      expect(armarDiaGuardado(mal)).toBeNull();
    expect(alergiasGuardadas(null)("p1")).toBe("no_leido");
  });
});

/** Un cliente que contesta lo mismo a cualquier consulta y anota lo que se le pide. */
function cliente(respuestas: unknown[]) {
  const pedidos: unknown[][] = [];
  const sig = () => Promise.resolve(respuestas.length > 1 ? respuestas.shift() : respuestas[0]);
  const consulta: Record<string, unknown> = {};
  for (const m of ["select", "order", "eq"])
    consulta[m] = (...a: unknown[]) => (pedidos.push([m, ...a]), consulta);
  consulta.range = (...a: unknown[]) => (pedidos.push(["range", ...a]), sig());
  consulta.maybeSingle = sig;
  const rpc = vi.fn(sig);
  const from = vi.fn(() => consulta);
  return {
    pedidos,
    rpc,
    from,
    c: { from, schema: () => ({ rpc }) } as unknown as ClienteSupabase,
  };
}
const fila = (fecha: string) => ({
  id: `id-${fecha}`,
  fecha,
  zona_horaria: "America/Tijuana",
  programado_para: "2027-01-12T07:59:00Z",
  tomado_en: "2027-01-12T07:59:10Z",
  cirugias: 2,
});

describe("leer las copias", () => {
  it("con más de mil días, los lee todos", async () => {
    const mil = Array.from({ length: 1000 }, () => fila("2027-01-12"));
    const { c, pedidos } = cliente([
      { data: mil, error: null },
      { data: [fila("2024-01-01")], error: null },
    ]);
    const todas = await leerCopiasDeDias(c);
    expect(todas).toHaveLength(1001);
    expect(pedidos.filter((p) => p[0] === "range")).toEqual([
      ["range", 0, 999],
      ["range", 1000, 1999],
    ]);
  });

  it("un error no pasa por «no hay copias»", async () => {
    const error = { data: null, error: { message: "sin conexión" } };
    await expect(leerCopiasDeDias(cliente([error]).c)).rejects.toThrow();
    await expect(leerDiaGuardado(cliente([error]).c, "2027-01-12")).rejects.toThrow();
    await expect(leerColegiadaGuardada(cliente([error]).c, CICLO)).rejects.toThrow();
  });

  it("sin copia de ese día, null; con una fecha o un id que no lo son, ni pregunta", async () => {
    const vacio = cliente([{ data: null, error: null }]);
    expect(await leerDiaGuardado(vacio.c, "2027-01-12")).toBeNull();
    expect(await leerColegiadaGuardada(vacio.c, CICLO)).toBeNull();
    vacio.from.mockClear();
    vacio.rpc.mockClear();
    expect(await leerDiaGuardado(vacio.c, "2027-02-30")).toBeNull();
    expect(await leerColegiadaGuardada(vacio.c, "x")).toBeNull();
    expect(vacio.from).not.toHaveBeenCalled();
    expect(vacio.rpc).not.toHaveBeenCalled();
  });

  it("una fila sin contenido legible es una falla, no un día sin cirugías", async () => {
    const { c } = cliente([{ data: { ...fila("2027-01-12"), contenido: {} }, error: null }]);
    await expect(leerDiaGuardado(c, "2027-01-12")).rejects.toThrow();
  });

  it("si la consulta no se pudo anotar, la copia se ve igual", async () => {
    const { c, rpc } = cliente([]);
    rpc.mockRejectedValueOnce(new Error("sin conexión"));
    await expect(
      Promise.resolve(registrarConsultaDeCopia(c, "programacion_guardada", CICLO)),
    ).resolves.toBeUndefined();
  });
});
