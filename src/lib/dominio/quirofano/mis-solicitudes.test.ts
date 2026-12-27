import { describe, expect, it } from "vitest";
import type { MiSolicitud } from "@/lib/datos/quirofano/solicitud-externa";
import { FILTROS_VACIOS, ordenar, pasaFiltros } from "./concentrado";
import {
  agruparSolicitudes,
  estudiosPorRenovar,
  problemaDeRenovacion,
  queNecesita,
  renglonesDeSolicitudes,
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
  it("con un orden elegido, «Con fecha» también lo respeta", () => {
    const tarde = sol({ estado: "programada", programada: { fecha: "2027-01-05" } });
    const pronto = sol({ estado: "programada", programada: { fecha: "2026-12-28" } });
    const g = agruparSolicitudes([tarde, pronto], HOY, VIG, true);
    expect(g[0].solicitudes.map((x) => x.s)).toEqual([tarde, pronto]);
  });
});

describe("una solicitud propia como renglón de «Solicitudes»", () => {
  let n = 0;
  const mia = (x: Partial<MiSolicitud> = {}): MiSolicitud => {
    n++;
    return {
      solicitudId: `s${n}`,
      cirugiaId: `c${n}`,
      paciente: `Paciente Ficticio ${n}`,
      edad: 40,
      nss: "42086719001",
      agregado: "2F1986OR",
      diagnostico: "Coxartrosis primaria",
      diagnosticoCie10: "M16.1",
      procedimiento: "Reemplazo total de cadera",
      procedimientoCie9: "81.51",
      estado: "en_cola",
      enviadaEl: "2026-11-30",
      esperaDiasHabiles: 17,
      incapacidad: null,
      prolongada: false,
      prioritaria: false,
      ruta: "con_ingreso",
      programada: null,
      archivos: 0,
      retiro: null,
      suspension: null,
      protocolo: vigente,
      ...x,
    };
  };
  const c = { hoy: HOY, zona: "America/Tijuana", espera: 20, vigencias: VIG };
  const uno = (x: Partial<MiSolicitud> = {}) => renglonesDeSolicitudes([mia(x)], c)[0];

  it("en la cola: espera, semáforo, días de incapacidad y vencimientos", () => {
    const r = uno({ incapacidad: { tipo: "RT", inicio: "2026-12-14" } });
    expect(r).toMatchObject({ estado: "en_cola", espera: 17, esperaCorre: true, mia: true });
    expect(r.semaforo).not.toBeNull();
    expect(r.incapacidad).toMatchObject({ tipo: "RT", prolongada: false });
    expect(r.protocolo?.laboratorios).toEqual({ fecha: "2026-12-01", vence: "2027-03-01" });
  });

  it("con fecha: programada, y la espera que la base no manda no se inventa", () => {
    const r = uno({
      estado: "programada",
      programada: { fecha: "2027-01-05", turno: "matutino", inicio: null, propuesta: false },
      esperaDiasHabiles: null,
    });
    expect(r).toMatchObject({ estado: "programada", fechaCirugia: "2027-01-05", espera: null });
    expect(r.semaforo).toBeNull();
    expect(uno({ estado: "realizada" }).estado).toBe("operada");
  });

  it("con fecha propuesta sigue en cola, sin fecha, hasta que sea firme", () => {
    const programada = { fecha: "2027-01-05", turno: "matutino", inicio: null, propuesta: true };
    const r = uno({ programada });
    expect(r).toMatchObject({ estado: "en_cola", espera: 17, fechaCirugia: null, turno: null });
    // En teléfono, igual: en espera.
    expect(agruparSolicitudes([mia({ programada })], HOY, VIG)[0].clave).toBe("en_espera");
  });

  it("si no se leyó el protocolo, «Vigencia por vencer» no la esconde", () => {
    const f = { ...FILTROS_VACIOS, vence: true };
    expect(pasaFiltros(uno({ protocolo: null }), f, HOY)).toBe(true);
    expect(pasaFiltros(uno(), f, HOY)).toBe(false);
    expect(pasaFiltros(uno({ estado: "realizada", protocolo: null }), f, HOY)).toBe(false);
  });

  it("la que quitó la jefatura es cancelada; la que quitó el médico, retirada", () => {
    const retiro = { en: "2026-12-21T05:00:00Z", motivo: "Se resolvió", porMi: true };
    expect(uno({ retiro })).toMatchObject({
      estado: "retirada",
      cerradaPor: "medico",
      motivo: "Se resolvió",
      // Las 5:00 UTC del 21 son las 21:00 del 20 en la zona del hospital.
      cerradaEl: "2026-12-20",
    });
    expect(uno({ retiro: { ...retiro, porMi: false } })).toMatchObject({
      estado: "cancelada",
      cerradaPor: "jefatura",
    });
  });

  it("suspendida: causa, qué falta y el día; lo que no llega se queda vacío", () => {
    const r = uno({
      estado: "suspendida",
      suspension: {
        tipo: "suspendida",
        causa: "Paciente · fiebre",
        queFalta: "Laboratorios",
        en: "2026-12-20T18:00:00Z",
      },
    });
    expect(r).toMatchObject({
      estado: "suspendida",
      motivo: "Paciente · fiebre",
      queFalta: "Laboratorios",
      suspendidaEl: "2026-12-20",
      cerradaPor: null,
      diagnosticoComplemento: null,
      procedimientoComplemento: null,
      sala: null,
      historial: [],
    });
    expect(uno({ protocolo: null }).protocolo).toBeNull();
  });

  it("las del mismo día conservan el orden en que llegan", () => {
    const l = renglonesDeSolicitudes([mia(), mia(), mia({ enviadaEl: "2026-11-02" })], c);
    const orden = ordenar([l[2], l[1], l[0]], { clave: "fecha", dir: -1 }, "todas");
    expect(orden).toEqual(l);
  });
});
