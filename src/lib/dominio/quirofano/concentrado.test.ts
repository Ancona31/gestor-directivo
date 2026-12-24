import { describe, expect, it } from "vitest";
import {
  FILTROS_VACIOS,
  alternarOrden,
  apellidoCorto,
  buscarPatologias,
  catalogoPatologias,
  chipsMedicos,
  coincideBusqueda,
  enOracion,
  filtrosActivos,
  lineaProtocolo,
  nombrePatologia,
  ordenar,
  pasaFiltros,
  protocoloDe,
  resumen,
  unirSolicitudes,
  type SolicitudServicio,
} from "./concentrado";

const HOY = "2026-12-16";

let n = 0;
function s(c: Partial<SolicitudServicio> = {}): SolicitudServicio {
  n++;
  return {
    solicitudId: `s${n}`,
    cirugiaId: `c${n}`,
    version: 1,
    pacienteId: `p${n}`,
    paciente: `Paciente Ficticio ${n}`,
    edad: 40,
    nss: `42086719${String(n).padStart(2, "0")}`,
    agregado: "2F1963OR",
    estado: "en_cola",
    cerradaPor: null,
    motivo: null,
    queFalta: null,
    medicoId: "m1",
    medico: "Dra. Prueba Ficticia",
    mia: false,
    cirujano: null,
    enviadaEl: "2026-11-02",
    enviadaEn: "2026-11-02T15:00:00Z",
    programadaEl: null,
    fechaCirugia: null,
    turno: null,
    inicio: null,
    propuesta: false,
    sala: null,
    operadaEl: null,
    suspendidaEl: null,
    cerradaEl: null,
    espera: 10,
    esperaCorre: true,
    semaforo: "verde",
    incapacidad: null,
    diagnosticoCie10: "M16.1",
    diagnostico: "Coxartrosis primaria unilateral",
    diagnosticoComplemento: "Coxartrosis primaria unilateral",
    diagnosticoCatalogo: "OTRAS COXARTROSIS PRIMARIAS",
    diagnosticoGrupo: "M16",
    diagnosticoGrupoTexto: "COXARTROSIS [ARTROSIS DE LA CADERA]",
    procedimientoCie9: "81.51",
    procedimiento: "Reemplazo total de cadera",
    procedimientoComplemento: "",
    procedimientoCatalogo: "Reemplazo total de cadera",
    prioritaria: false,
    ruta: "con_ingreso",
    protocolo: {
      laboratorios: { fecha: "2026-11-20", vence: "2027-02-20" },
      vpo: { fecha: "2026-10-12", vence: "2027-04-12" },
      vpa: { fecha: "2026-10-20", vence: "2027-01-20" },
    },
    archivos: 0,
    requiereMaterial: false,
    material: null,
    sangre: null,
    vecesSuspendida: 0,
    historial: [],
    ...c,
  };
}

describe("filtros del concentrado", () => {
  const rodilla = s({
    diagnosticoCie10: "S83.2",
    diagnosticoGrupo: "S83",
    diagnostico: "Desgarro de menisco",
  });
  const cadera = s({ medicoId: "m2", medico: "Dr. Ficticio Aranda" });
  const cadera2 = s({
    diagnosticoCie10: "M16.0",
    estado: "programada",
    fechaCirugia: "2026-12-22",
  });
  const rt = s({
    estado: "suspendida",
    incapacidad: { tipo: "RT", inicio: "2026-05-04", dias: 226, prolongada: true },
  });
  const operada = s({ estado: "operada", esperaCorre: false });
  const todas = [rodilla, cadera, cadera2, rt, operada];

  it("patología por código o por la categoría de tres caracteres", () => {
    const f = { ...FILTROS_VACIOS, patologia: "g:M16" };
    expect(todas.filter((x) => pasaFiltros(x, f, HOY))).toEqual([cadera, cadera2, rt, operada]);
    expect(
      todas.filter((x) => pasaFiltros(x, { ...FILTROS_VACIOS, patologia: "c:M16.0" }, HOY)),
    ).toEqual([cadera2]);
    // Para contar en el selector, se omite la patología.
    expect(pasaFiltros(rodilla, f, HOY, { patologia: true })).toBe(true);
  });

  it("médico, estado (sin fecha = en cola y suspendidas), RT y EG", () => {
    expect(todas.filter((x) => pasaFiltros(x, { ...FILTROS_VACIOS, medico: "m2" }, HOY))).toEqual([
      cadera,
    ]);
    expect(
      todas.filter((x) => pasaFiltros(x, { ...FILTROS_VACIOS, estado: "sin_fecha" }, HOY)),
    ).toEqual([rodilla, cadera, rt]);
    expect(todas.filter((x) => pasaFiltros(x, { ...FILTROS_VACIOS, rt: true }, HOY))).toEqual([rt]);
    expect(todas.filter((x) => pasaFiltros(x, { ...FILTROS_VACIOS, eg: true }, HOY))).toEqual([]);
    expect(filtrosActivos({ ...FILTROS_VACIOS, rt: true, patologia: "g:M16", q: "x" })).toBe(2);
  });

  it("buscador: nombre sin acentos, NSS desde 3 dígitos, diagnóstico y cirugía", () => {
    const x = s({ paciente: "Rosa Elena Chablé Uc", nss: "4208671935" });
    expect(coincideBusqueda(x, "chable")).toBe(true);
    expect(coincideBusqueda(x, "867")).toBe(true);
    expect(coincideBusqueda(x, "86")).toBe(false);
    expect(coincideBusqueda(x, "m16")).toBe(true);
    expect(coincideBusqueda(x, "cadera total")).toBe(true);
    expect(coincideBusqueda(x, "rodilla")).toBe(false);
  });

  it("vigencia por vencer: vencido o a 30 días o menos", () => {
    const vence = s({
      protocolo: {
        laboratorios: { fecha: "2026-09-28", vence: "2026-12-28" },
        vpo: { fecha: "2026-10-12", vence: "2027-04-12" },
        vpa: { fecha: "2026-10-20", vence: "2027-01-20" },
      },
    });
    expect(pasaFiltros(vence, { ...FILTROS_VACIOS, vence: true }, HOY)).toBe(true);
    expect(pasaFiltros(s(), { ...FILTROS_VACIOS, vence: true }, HOY)).toBe(false);
  });
});

describe("protocolo con las vigencias del servicio", () => {
  it("vigente, por vencer, vencido; lo que vence antes de la cirugía programada", () => {
    const p = protocoloDe(
      s({
        estado: "programada",
        fechaCirugia: "2027-01-25",
        protocolo: {
          laboratorios: { fecha: "2026-09-16", vence: "2026-12-16" },
          vpo: { fecha: "2026-10-12", vence: "2027-04-12" },
          vpa: { fecha: "2026-10-20", vence: "2027-01-20" },
        },
      }),
      HOY,
    );
    expect(p.puntos.map((x) => [x.punto, x.estado, x.antesDeLaCirugia])).toEqual([
      ["laboratorios", "vencido", false],
      ["vpo", "vigente", false],
      ["vpa", "vencido", true],
    ]);
    expect(lineaProtocolo(p, true)).toEqual({ texto: "Lab y VPA vence antes", tono: "rojo" });
    expect(p.alerta).toBe(true);
  });

  it("cerrada u operada: no aplica", () => {
    const p = protocoloDe(s({ estado: "operada" }), HOY);
    expect(p.puntos.every((x) => x.estado === "no_aplica")).toBe(true);
    expect(p.alerta).toBe(false);
    expect(lineaProtocolo(p, false).texto).toBe("No aplica");
  });

  it("la línea dice qué vence primero", () => {
    const p = protocoloDe(
      s({
        protocolo: {
          laboratorios: { fecha: "2026-10-05", vence: "2027-01-05" },
          vpo: { fecha: "2026-10-12", vence: "2027-04-12" },
          vpa: { fecha: "2026-10-20", vence: "2027-01-20" },
        },
      }),
      HOY,
    );
    expect(lineaProtocolo(p, true)).toEqual({ texto: "Lab vence 5 ene", tono: "naranja" });
    expect(lineaProtocolo(protocoloDe(s(), HOY), true)).toEqual({
      texto: "Vigente al 20 ene",
      tono: "normal",
    });
  });
});

describe("orden", () => {
  it("vivas arriba; dentro, por espera; el encabezado alterna", () => {
    const a = s({ espera: 5 });
    const b = s({ espera: 30 });
    const c = s({ estado: "cancelada", espera: 99, esperaCorre: false });
    const d = s({ estado: "operada", espera: 40, esperaCorre: false });
    expect(ordenar([a, c, d, b], { clave: "espera", dir: -1 }, "todas")).toEqual([b, a, d, c]);
    expect(ordenar([a, c, b], { clave: "espera", dir: 1 }, "cancelada")).toEqual([a, b, c]);
    expect(alternarOrden({ clave: "espera", dir: -1 }, "espera")).toEqual({
      clave: "espera",
      dir: 1,
    });
    expect(alternarOrden({ clave: "espera", dir: 1 }, "incapacidad")).toEqual({
      clave: "incapacidad",
      dir: -1,
    });
  });

  it("sugerido: RT y prolongadas, luego EG, luego sin incapacidad; prioritarias y más espera", () => {
    const sin = s({ espera: 50 });
    const eg = s({
      incapacidad: { tipo: "EG", inicio: "2026-11-01", dias: 45, prolongada: false },
    });
    const egLarga = s({
      incapacidad: { tipo: "EG", inicio: "2026-01-01", dias: 349, prolongada: true },
    });
    const rt = s({
      espera: 2,
      incapacidad: { tipo: "RT", inicio: "2026-11-01", dias: 45, prolongada: false },
    });
    expect(ordenar([sin, eg, egLarga, rt], { clave: "sugerido", dir: -1 }, "todas")).toEqual([
      egLarga,
      rt,
      eg,
      sin,
    ]);
  });
});

describe("médicos, patologías y resumen", () => {
  it("chips: «Mis solicitudes» primero aunque no tenga; apellidos; repetidos con nombre", () => {
    const l = [
      s({ medicoId: "m2", medico: "Dr. Ficticio Aranda" }),
      s({ medicoId: "m3", medico: "Dra. Ficticia Aranda" }),
      s({ medicoId: "m4", medico: "Dr. Ficticio Cervera" }),
    ];
    const chips = chipsMedicos(l, l.slice(0, 2), { id: "yo", nombre: "Dra. Jefa Ficticia" });
    expect(chips.map((c) => [c.etiqueta, c.n])).toEqual([
      ["Mis solicitudes", 0],
      ["Cervera", 0],
      ["Ficticia Aranda", 1],
      ["Ficticio Aranda", 1],
    ]);
    expect(apellidoCorto("Dra. Ficticia Benítez")).toBe("Benítez");
  });

  it("catálogo por categoría, búsqueda y nombre del filtro", () => {
    const l = [
      s(),
      s({ diagnosticoCie10: "M16.0", diagnosticoCatalogo: "COXARTROSIS PRIMARIA, BILATERAL" }),
      s({
        diagnosticoCie10: "S83.2",
        diagnosticoGrupo: "S83",
        diagnosticoCatalogo: "Desgarro de meniscos, presente",
        diagnosticoGrupoTexto: "LUXACIÓN, ESGUINCE Y TORCEDURA DE LA RODILLA",
      }),
    ];
    const cat = catalogoPatologias(l);
    expect(cat.map((g) => [g.grupo, g.codigos.map((c) => c.codigo)])).toEqual([
      ["M16", ["M16.0", "M16.1"]],
      ["S83", ["S83.2"]],
    ]);
    expect(cat[0].nombre).toBe("Coxartrosis [artrosis de la cadera]");
    expect(buscarPatologias(cat, "menisco").map((g) => g.grupo)).toEqual(["S83"]);
    expect(buscarPatologias(cat, "cadera").map((g) => g.codigos.length)).toEqual([2]);
    expect(buscarPatologias(cat, "m16.0")[0].codigos.map((c) => c.codigo)).toEqual(["M16.0"]);
    expect(nombrePatologia(cat, "c:S83.2")).toBe("S83.2 · Desgarro de meniscos, presente");
    expect(enOracion("OTRAS COXARTROSIS")).toBe("Otras coxartrosis");
  });

  it("resumen sobre el médico elegido, con las largas que aún esperan", () => {
    const l = [
      s({ espera: 25 }),
      s({ estado: "programada", esperaCorre: false, espera: 30 }),
      s({ estado: "suspendida", espera: 21 }),
      s({ medicoId: "m2", espera: 22 }),
    ];
    expect(resumen(l, null, 20)).toEqual({ enCola: 2, programadas: 1, suspendidas: 1, largas: 3 });
    expect(resumen(l, "m2", 20)).toEqual({ enCola: 1, programadas: 0, suspendidas: 0, largas: 1 });
  });
});

describe("cerradas por tramos", () => {
  it("junta sin repetir y vale lo de la primera lista", () => {
    const a = s({ estado: "cancelada" });
    const b = s();
    const c = s({ estado: "operada" });
    const unidas = unirSolicitudes([a, b], [{ ...a, estado: "en_cola" }, c]);
    expect(unidas.map((x) => x.solicitudId)).toEqual([a.solicitudId, b.solicitudId, c.solicitudId]);
    expect(unidas[0].estado).toBe("cancelada");
  });
});
