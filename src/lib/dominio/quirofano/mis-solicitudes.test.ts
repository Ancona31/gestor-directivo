import { describe, expect, it } from "vitest";
import {
  agruparSolicitudes,
  estudiosPorRenovar,
  problemaDeRenovacion,
  queNecesita,
  type SolicitudParaAgrupar,
} from "./mis-solicitudes";

const HOY = "2026-12-23";
const VIG = { laboratorios: 3, vpo: 6, vpa: 3 };
const vigente = { laboratorios: "2026-12-01", vpo: "2026-12-01", vpa: "2026-12-01" };
const sol = (x: Partial<SolicitudParaAgrupar> = {}): SolicitudParaAgrupar => ({
  estado: "en_cola",
  programada: null,
  retiro: null,
  suspension: null,
  protocolo: vigente,
  ...x,
});

describe("qué necesita del médico", () => {
  it("nada si está vigente o si no se leyó el protocolo", () => {
    expect(queNecesita(sol(), HOY, VIG)).toEqual([]);
    expect(queNecesita(sol({ protocolo: null }), HOY, VIG)).toEqual([]);
  });
  it("un estudio vencido (el día que vence ya no vale)", () => {
    const p = { ...vigente, laboratorios: "2026-09-23" };
    expect(queNecesita(sol({ protocolo: p }), HOY, VIG)).toEqual(["Laboratorios vencidos"]);
    expect(queNecesita(sol({ protocolo: { ...p, laboratorios: "2026-09-24" } }), HOY, VIG)).toEqual(
      [],
    );
  });
  it("con fecha: lo que vence antes de la cirugía", () => {
    const s = sol({
      estado: "programada",
      programada: { fecha: "2027-01-10" },
      protocolo: { ...vigente, vpa: "2026-10-01" },
    });
    expect(queNecesita(s, HOY, VIG)).toEqual([
      "La valoración preanestésica vence antes de la cirugía",
    ]);
  });
  it("suspendida: lo que se escribió que falta", () => {
    const s = sol({ estado: "suspendida", suspension: { queFalta: "repetir laboratorios" } });
    expect(queNecesita(s, HOY, VIG)).toEqual(["Falta: repetir laboratorios"]);
    expect(
      queNecesita(sol({ estado: "suspendida", suspension: { queFalta: null } }), HOY, VIG),
    ).toEqual([]);
  });
  it("una cerrada ya no necesita nada", () => {
    const viejo = { laboratorios: "2025-01-01", vpo: "2025-01-01", vpa: "2025-01-01" };
    expect(queNecesita(sol({ estado: "realizada", protocolo: viejo }), HOY, VIG)).toEqual([]);
    const retiro = { en: "2026-12-20T10:00:00Z", motivo: "x", porMi: true };
    expect(queNecesita(sol({ retiro, protocolo: viejo }), HOY, VIG)).toEqual([]);
  });
});

describe("renovar un estudio", () => {
  it("solo los que ya no valen, con su punto", () => {
    const p = { laboratorios: "2026-08-01", vpo: "2026-12-01", vpa: "2026-08-01" };
    expect(estudiosPorRenovar(sol({ protocolo: p }), HOY, VIG)).toEqual([
      { punto: "laboratorios", texto: "Laboratorios vencidos" },
      { punto: "vpa", texto: "Valoración preanestésica vencida" },
    ]);
    expect(estudiosPorRenovar(sol({ estado: "realizada", protocolo: p }), HOY, VIG)).toEqual([]);
  });
  it("la fecha nueva: ni futura, ni la de antes, ni ya vencida", () => {
    const problema = (fecha: string) =>
      problemaDeRenovacion("laboratorios", fecha, "2026-08-01", HOY, VIG);
    expect(problema(HOY)).toBeNull();
    expect(problema("2026-12-24")).toBe("Esa fecha es futura.");
    expect(problema("2026-08-01")).toBe("Tiene que ser después del 1 de agosto.");
    expect(problema("2026-09-01")).toBe("Con esa fecha también venció, el 1 de diciembre.");
  });
});

describe("grupos", () => {
  it("primero lo del médico, luego con fecha (por fecha), en espera y terminadas; sin vacíos", () => {
    const tarde = sol({ estado: "programada", programada: { fecha: "2027-01-05" } });
    const pronto = sol({ estado: "programada", programada: { fecha: "2026-12-28" } });
    const espera = sol();
    const mia = sol({ estado: "suspendida", suspension: { queFalta: "Hb de control" } });
    const operada = sol({ estado: "realizada" });
    const g = agruparSolicitudes([operada, tarde, espera, pronto, mia], HOY, VIG);
    expect(g.map((x) => x.clave)).toEqual(["tuyas", "con_fecha", "en_espera", "terminadas"]);
    expect(g[1].solicitudes.map((x) => x.s)).toEqual([pronto, tarde]);
    expect(agruparSolicitudes([espera], HOY, VIG).map((x) => x.clave)).toEqual(["en_espera"]);
  });
});
