import { describe, expect, it } from "vitest";
import type { EstudiosSolicitud, SolicitudServicio } from "./concentrado";
import {
  agruparSolicitudes,
  porActualizar,
  problemaDeRenovacion,
  queNecesita,
} from "./mis-solicitudes";
import { venceEl, type ProtocoloExterna } from "./vigencias";

const HOY = "2026-12-23";
const VIG = { laboratorios: 3, vpo: 6, vpa: 3 };
const vigente = { laboratorios: "2026-12-01", vpo: "2026-12-01", vpa: "2026-12-01" };
const viejo = { laboratorios: "2025-01-01", vpo: "2025-01-01", vpa: "2025-01-01" };
const protocolo = (p: ProtocoloExterna): SolicitudServicio["protocolo"] => {
  const x = (k: keyof ProtocoloExterna) => ({ fecha: p[k], vence: venceEl(p[k], VIG[k]) });
  return { laboratorios: x("laboratorios"), vpo: x("vpo"), vpa: x("vpa") };
};
const estudios = (x: Partial<EstudiosSolicitud>): EstudiosSolicitud => ({
  faltan: [],
  por: {},
  piso: null,
  ...x,
});
const sol = (x: Partial<SolicitudServicio> = {}) =>
  ({
    estado: "en_cola",
    fechaCirugia: null,
    queFalta: null,
    protocolo: protocolo(vigente),
    estudios: estudios({}),
    ...x,
  }) as SolicitudServicio;

describe("qué necesita del médico", () => {
  it("nada si está vigente", () => {
    expect(queNecesita(sol(), HOY)).toEqual([]);
  });
  it("un estudio vencido (el día que vence ya no vale)", () => {
    const con = (laboratorios: string) =>
      queNecesita(sol({ protocolo: protocolo({ ...vigente, laboratorios }) }), HOY);
    expect(con("2026-09-23")).toEqual(["Laboratorios vencidos"]);
    expect(con("2026-09-24")).toEqual([]);
  });
  it("con fecha: lo que vence antes de la cirugía", () => {
    const s = sol({
      estado: "programada",
      fechaCirugia: "2027-01-10",
      protocolo: protocolo({ ...vigente, vpa: "2026-10-01" }),
    });
    expect(queNecesita(s, HOY)).toEqual(["La valoración preanestésica vence antes de la cirugía"]);
  });
  it("suspendida: los estudios que marcaron, lo que se anotó y lo vencido, sin repetir", () => {
    const s = sol({
      estado: "suspendida",
      queFalta: " repetir Hb ",
      estudios: estudios({ faltan: ["laboratorios", "vpa"] }),
      protocolo: protocolo({ ...viejo, vpa: vigente.vpa }),
    });
    expect(queNecesita(s, HOY)).toEqual([
      "Falta: laboratorios y valoración preanestésica",
      "Falta: repetir Hb",
      "Valoración preoperatoria vencida",
    ]);
    expect(porActualizar(s, HOY).map((x) => x.punto)).toEqual(["laboratorios", "vpo", "vpa"]);
    expect(queNecesita(sol({ estado: "suspendida" }), HOY)).toEqual([]);
  });
  it("internado, nada: se captura en Piso", () => {
    const piso = { cama: "208", laboratorios: null, vpo: null, vpa: null };
    const s = sol({
      estado: "suspendida",
      queFalta: "Hb",
      protocolo: protocolo(viejo),
      estudios: estudios({ faltan: ["vpo"], piso }),
    });
    expect(queNecesita(s, HOY)).toEqual([]);
  });
  it("una cerrada ya no necesita nada", () => {
    const p = { protocolo: protocolo(viejo), estudios: null };
    expect(queNecesita(sol({ estado: "operada", ...p }), HOY)).toEqual([]);
    expect(queNecesita(sol({ estado: "retirada", ...p }), HOY)).toEqual([]);
  });
});

describe("la fecha del estudio nuevo", () => {
  const problema = (fecha: string, anterior = "2026-08-01", falta = false) =>
    problemaDeRenovacion("laboratorios", fecha, anterior, HOY, VIG, falta);
  it("ni futura, ni anterior a la que tenía, ni ya vencida", () => {
    expect(problema(HOY)).toBeNull();
    expect(problema("2026-12-24")).toBe("Esa fecha es futura.");
    expect(problema("2026-08-01")).toBe("Tiene que ser después del 1 de agosto.");
    expect(problema("2026-09-01")).toBe("Con esa fecha también venció, el 1 de diciembre.");
  });
  it("la misma sirve si sigue vigente y no se pidió uno nuevo", () => {
    expect(problema("2026-12-01", "2026-12-01")).toBeNull();
    expect(problema("2026-12-01", "2026-12-01", true)).toBe(
      "Tiene que ser después del 1 de diciembre.",
    );
  });
});

describe("grupos", () => {
  const tarde = sol({ estado: "programada", fechaCirugia: "2027-01-05" });
  const pronto = sol({ estado: "programada", fechaCirugia: "2026-12-28" });
  it("primero lo del médico, luego con fecha (por fecha), en espera y terminadas; sin vacíos", () => {
    const espera = sol();
    const mia = sol({ estado: "suspendida", queFalta: "Hb de control" });
    const g = agruparSolicitudes([sol({ estado: "operada" }), tarde, espera, pronto, mia], HOY);
    expect(g.map((x) => x.clave)).toEqual(["tuyas", "con_fecha", "en_espera", "terminadas"]);
    expect(g[1].solicitudes.map((x) => x.s)).toEqual([pronto, tarde]);
    expect(agruparSolicitudes([espera], HOY).map((x) => x.clave)).toEqual(["en_espera"]);
  });
  it("con un orden elegido, «Con fecha» también lo respeta", () => {
    const g = agruparSolicitudes([tarde, pronto], HOY, true);
    expect(g[0].solicitudes.map((x) => x.s)).toEqual([tarde, pronto]);
  });
});
