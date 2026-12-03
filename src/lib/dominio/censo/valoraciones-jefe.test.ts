import { describe, expect, it } from "vitest";
import type { NodoHilo, VueltaHilo } from "./hilo";
import { valoracionesAntiguas } from "./revaloracion";
import {
  decisionesDeCirugia,
  rutaDecision,
  valoracionesAtoradas,
  valoracionesDetenidas,
  type PacienteConHilo,
} from "./valoraciones-jefe";

const AHORA = "2026-12-10T12:00:00Z";

const madre = (x: Partial<NodoHilo>): NodoHilo => ({
  pendienteId: "m",
  estanciaId: "e",
  tipo: "vpo",
  madre: true,
  madreId: "m",
  madreTipo: "vpo",
  nivel: 0,
  padreId: null,
  fase: "espera",
  quien: "Medicina interna",
  dueno: "Medicina interna",
  pelota: null,
  ultima: null,
  espera: [],
  vueltas: [],
  pedidoPor: null,
  valora: false,
  nacioEn: "2026-12-01T12:00:00Z",
  ...x,
});

const vuelta = (x: Partial<VueltaHilo>): VueltaHilo => ({
  vueltaId: "v",
  quien: "Medicina interna",
  respuesta: "no_apto",
  motivo: null,
  siguiente: "revalora",
  pasaA: null,
  en: "2026-12-05T12:00:00Z",
  porId: null,
  valoracionId: null,
  interconsulta: false,
  ...x,
});

const paciente = (id: string, ...hilos: NodoHilo[]): PacienteConHilo => ({
  estancia_id: id,
  cama: `3${id}`,
  paciente: { nombre: `Paciente Prueba ${id}` },
  pendientes: hilos.map((h) => ({ id: h.pendienteId, hilo: h })),
});

const noCandidato = madre({
  pendienteId: "nc",
  fase: "jefatura",
  vueltas: [vuelta({ siguiente: "no_candidato" })],
  decision: {
    decisionId: "d1",
    sobre: "no_candidato",
    aJefatura: true,
    en: "2026-12-08T12:00:00Z",
    quien: "Medicina interna",
    motivo: "Cardiopatía descompensada",
    hijo: null,
  },
});

const noSePudoDelResidente = madre({
  pendienteId: "nsp",
  fase: "no_se_pudo",
  decision: {
    decisionId: "d2",
    sobre: "no_se_pudo",
    aJefatura: false,
    en: "2026-12-09T12:00:00Z",
    quien: null,
    motivo: null,
    hijo: { pendienteId: "h", tipo: "otro", descripcion: "Ecocardiograma", nota: null },
  },
});

const noSePudoDelJefe = madre({
  ...noSePudoDelResidente,
  pendienteId: "nsj",
  madreTipo: "vpa",
  decision: { ...noSePudoDelResidente.decision!, decisionId: "d3", aJefatura: true },
});

describe("lo de las valoraciones que le toca al jefe (entregas 5 y 6)", () => {
  it("«Decisiones de cirugía»: no candidato y los «no se pudo» que se le pasaron, la más vieja primero", () => {
    const d = decisionesDeCirugia([
      paciente("1", noSePudoDelJefe),
      paciente("2", noCandidato, noSePudoDelResidente),
    ]);
    expect(d.map((x) => [x.pendienteId, x.modo])).toEqual([
      ["nc", "decidir"],
      ["nsj", "no_se_pudo"],
    ]);
    expect(d[0]!.texto).toBe("VPO: no es candidato a cirugía (cardiopatía descompensada)");
    expect(d[1]!.texto).toBe("VPA: no se pudo ecocardiograma");
    expect(rutaDecision(d[0]!)).toBe("/censo/2/valoracion?pendiente=nc&modo=decidir");
  });

  it("lo atorado: decisión, luego la segunda vuelta no apta, luego la pelota nuestra > 12 h", () => {
    const segunda = madre({
      pendienteId: "s",
      fase: "espera",
      vueltas: [vuelta({}), vuelta({ en: "2026-12-09T08:00:00Z" })],
    });
    const sinMandar = (desde: string, id: string) =>
      madre({
        pendienteId: id,
        fase: "revalorar",
        pelota: { pelota: "residente", quien: null, desde },
      });
    const a = valoracionesAtoradas(
      [
        paciente("1", sinMandar("2026-12-10T04:00:00Z", "reciente")),
        paciente("2", sinMandar("2026-12-09T08:00:00Z", "vieja")),
        paciente("3", segunda),
        paciente("4", noCandidato),
      ],
      AHORA,
    );
    expect(a.map((x) => [x.pendienteId, x.razon])).toEqual([
      ["nc", "decision"],
      ["s", "segunda_no_apta"],
      ["vieja", "sin_mandar"],
    ]);
    expect(a[1]!.texto).toBe("VPO: 2.ª vuelta no apta");
    expect(a[2]!.texto).toBe("Solicitar revaloración a Medicina interna (VPO)");
  });

  it("«Valoraciones detenidas»: las que ya contestaron o esperan decisión; la antigüedad no se reinicia", () => {
    const recien = madre({ pendienteId: "r", fase: "revisar", nacioEn: "2026-12-09T12:00:00Z" });
    const contestada = madre({
      pendienteId: "c",
      vueltas: [vuelta({})],
      nacioEn: "2026-11-30T12:00:00Z",
    });
    expect(
      valoracionesDetenidas([paciente("1", recien, contestada), paciente("2", noCandidato)]),
    ).toEqual({
      n: 2,
      masAntiguaDesde: "2026-11-30T12:00:00Z",
    });
    expect(valoracionesDetenidas([])).toEqual({ n: 0, masAntiguaDesde: null });
  });
});

describe("la valoración no caduca: aviso a los 30 días (entrega 7)", () => {
  const apta = (fecha: string) => ({
    resultado: "apto" as const,
    fecha,
    nota: null,
    riesgo: null,
  });

  it("avisa a los 30 días o más, solo de las aptas y sin una revaloración abierta", () => {
    const v = {
      vpo: apta("2026-11-06"),
      vpa: apta("2026-11-20"),
    } as unknown as Parameters<typeof valoracionesAntiguas>[0];
    expect(valoracionesAntiguas(v, "2026-12-10")).toEqual([
      { tipo: "vpo", dias: 34, texto: "VPO de hace 34 días" },
    ]);
    expect(valoracionesAntiguas(v, "2026-12-10", { vpo: true })).toEqual([]);
    // A los 29 días, todavía no.
    expect(valoracionesAntiguas(v, "2026-12-05")).toEqual([]);
    const noApta = {
      vpo: { ...apta("2026-10-01"), resultado: "no_apto" },
      vpa: null,
    } as unknown as Parameters<typeof valoracionesAntiguas>[0];
    expect(valoracionesAntiguas(noApta, "2026-12-10")).toEqual([]);
  });
});
