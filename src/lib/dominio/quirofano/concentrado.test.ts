import { describe, expect, it } from "vitest";
import {
  FILTROS_VACIOS,
  OPCIONES_PROTOCOLO,
  alternarOrden,
  buscarPatologias,
  catalogoPatologias,
  coincideBusqueda,
  enOracion,
  filtrosActivos,
  lineaProtocolo,
  nombrePatologia,
  opcionesMedico,
  ordenar,
  pasaFiltros,
  protocoloDe,
  resumen,
  unirSolicitudes,
  type FiltroProtocolo,
  type SolicitudServicio,
  type MedicoDeBase,
  type OpcionMedico,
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
    telefonos: [],
    observaciones: "",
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
    prioritariaEn: null,
    ruta: "con_ingreso",
    estudios: null,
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

  it("protocolo: por vencer es a 30 días o menos", () => {
    const vence = s({
      protocolo: {
        laboratorios: { fecha: "2026-09-28", vence: "2026-12-28" },
        vpo: { fecha: "2026-10-12", vence: "2027-04-12" },
        vpa: { fecha: "2026-10-20", vence: "2027-01-20" },
      },
    });
    const de = (x: SolicitudServicio) =>
      OPCIONES_PROTOCOLO.map((o) => o.valor).filter((protocolo) =>
        pasaFiltros(x, { ...FILTROS_VACIOS, protocolo }, HOY),
      );
    expect(de(vence)).toEqual(["por_vencer"]);
    expect(de(s())).toEqual([]);
    expect(filtrosActivos({ ...FILTROS_VACIOS, protocolo: "vencido" })).toBe(1);
    // Con otro filtro puesto se puede contar sin el del protocolo.
    expect(
      pasaFiltros(s(), { ...FILTROS_VACIOS, protocolo: "vencido" }, HOY, { protocolo: true }),
    ).toBe(true);
    expect(de({ ...vence, estado: "operada" })).toEqual([]);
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
    expect(lineaProtocolo(p, s())).toEqual({ texto: "Lab y VPA vence antes", tono: "rojo" });
  });

  it("cerrada u operada: no aplica", () => {
    const p = protocoloDe(s({ estado: "operada" }), HOY);
    expect(p.puntos.every((x) => x.estado === "no_aplica")).toBe(true);
    expect(lineaProtocolo(p, s({ estado: "operada" })).texto).toBe("No aplica");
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
    expect(lineaProtocolo(p, s())).toEqual({ texto: "Lab vence 5 ene", tono: "naranja" });
    expect(lineaProtocolo(protocoloDe(s(), HOY), s())).toEqual({
      texto: "Vigente al 20 ene",
      tono: "normal",
    });
  });
});

describe("los estudios que faltan y los de Piso (1416)", () => {
  const pasa = (x: SolicitudServicio, protocolo: FiltroProtocolo) =>
    pasaFiltros(x, { ...FILTROS_VACIOS, protocolo }, HOY);
  it("lo que pidieron al suspenderla cuenta como vencido, aunque siga vigente", () => {
    const x = s({ estado: "suspendida", estudios: { faltan: ["vpa"], por: {}, piso: null } });
    const p = protocoloDe(x, HOY);
    expect(p.puntos.map((y) => [y.estado, y.falta])).toEqual([
      ["vigente", false],
      ["vigente", false],
      ["vencido", true],
    ]);
    expect(lineaProtocolo(p, x)).toEqual({ texto: "Falta VPA", tono: "rojo" });
    expect(pasa(x, "incompleto")).toBe(true);
    expect(pasa(x, "vencido")).toBe(false);
  });
  it("internado: se leen de Piso, aunque aquí estén vencidos", () => {
    const viejo = { fecha: "2026-01-01", vence: "2026-04-01" };
    const piso = { cama: "208", laboratorios: null, vpo: null, vpa: null };
    const x = s({
      protocolo: { laboratorios: viejo, vpo: viejo, vpa: viejo },
      estudios: { faltan: [], por: {}, piso },
    });
    expect(lineaProtocolo(protocoloDe(x, HOY), x)).toEqual({
      texto: "Internado · cama 208",
      tono: "normal",
    });
    expect(pasa(x, "vencido")).toBe(false);
    // En Piso no hay ninguno vigente: está incompleto. Con los tres, no.
    expect(pasa(x, "incompleto")).toBe(true);
    const tres = { cama: "208", laboratorios: HOY, vpo: HOY, vpa: HOY };
    expect(pasa({ ...x, estudios: { faltan: [], por: {}, piso: tres } }, "incompleto")).toBe(false);
    expect(pasa({ ...x, estado: "cancelada" }, "incompleto")).toBe(false);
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

  it("la que marcó la jefatura va primero en el sugerido y tiene su filtro; cerrada, ya no", () => {
    const rt = s({
      incapacidad: { tipo: "RT", inicio: "2026-12-01", dias: 15, prolongada: false },
    });
    const marcada = s({ prioritariaEn: "2026-12-16T15:00:00Z" });
    const cerrada = s({ prioritariaEn: "2026-12-10T15:00:00Z", estado: "operada" });
    const delMedico = s({ prioritaria: true });
    const todas = [rt, delMedico, cerrada, marcada];
    expect(ordenar(todas, { clave: "sugerido", dir: -1 }, "todas")).toEqual([
      marcada,
      rt,
      delMedico,
      cerrada,
    ]);
    const f = { ...FILTROS_VACIOS, prioritarias: true };
    expect(todas.filter((x) => pasaFiltros(x, f, HOY))).toEqual([marcada]);
    expect(filtrosActivos(f)).toBe(1);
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
  const medico = (id: string, nombre: string, extra: Partial<MedicoDeBase> = {}): MedicoDeBase => ({
    id,
    nombre,
    matricula: null,
    activo: true,
    ...extra,
  });
  const yo = { id: "yo" };
  const dice = (l: OpcionMedico[]) => l.map((o) => [o.etiqueta, o.n]);

  it("médicos: «Mis solicitudes» primero aunque no tenga; los activos con 0; en orden y sin título", () => {
    const l = [
      s({ medicoId: "m2", medico: "Dr. Ficticio Aranda" }),
      s({ medicoId: "m4", medico: "Dr. Ficticio Cervera" }),
    ];
    const opciones = opcionesMedico({
      medicos: [
        medico("m2", "Dr. Ficticio Aranda"),
        medico("m5", "Dra. Ángela Ficticia"),
        medico("m4", "Dr. Ficticio Cervera"),
        medico("yo", "Dra. Suplente Ficticia"),
      ],
      todas: l,
      visibles: l.slice(0, 1),
      yo,
    });
    expect(dice(opciones)).toEqual([
      ["Mis solicitudes", 0],
      ["Ángela Ficticia", 0],
      ["Ficticio Aranda", 1],
      ["Ficticio Cervera", 0],
    ]);
    expect(opciones.map((o) => o.mia)).toEqual([true, false, false, false]);
  });

  it("médicos: el de baja sale solo si mandó algo; sin la lista del servicio, los que mandaron", () => {
    const l = [s({ medicoId: "b1", medico: "Dr. Ficticio Baja" })];
    const medicos = [
      medico("b1", "Dr. Ficticio Baja", { activo: false }),
      medico("b2", "Dr. Ficticio Retirado", { activo: false }),
    ];
    const esperado = [
      ["Mis solicitudes", 0],
      ["Ficticio Baja", 1],
    ];
    expect(dice(opcionesMedico({ medicos, todas: l, visibles: l, yo }))).toEqual(esperado);
    expect(dice(opcionesMedico({ medicos: [], todas: l, visibles: l, yo }))).toEqual(esperado);
  });

  it("médicos: los del mismo nombre se distinguen por matrícula y, si no alcanza, con un número", () => {
    const opciones = opcionesMedico({
      medicos: [
        medico("a", "Dr. Ficticio Pérez", { matricula: "71000001" }),
        medico("b", "Dra. Ficticio Perez", { matricula: "71000002" }),
        medico("c", "Dr. Ficticio Pérez"),
        medico("d", "Ficticio Pérez"),
        medico("e", "Dr. Ficticio Solo", { matricula: "71000003" }),
      ],
      todas: [],
      visibles: [],
      yo,
    });
    const etiquetas = opciones.map((o) => o.etiqueta);
    expect(new Set(etiquetas).size).toBe(6);
    expect(etiquetas).toContain("Ficticio Pérez, matrícula 71000001");
    expect(etiquetas).toContain("Ficticio Perez, matrícula 71000002");
    expect(etiquetas).toContain("Ficticio Pérez, 1");
    expect(etiquetas).toContain("Ficticio Pérez, 2");
    expect(etiquetas).toContain("Ficticio Solo");
  });

  it("médicos: el elegido sigue en la lista aunque ya no salga de ningún lado, sin repetirse", () => {
    const elegido = { id: "x", nombre: "Ficticia Anterior" };
    const base = { visibles: [], yo, elegido };
    expect(dice(opcionesMedico({ ...base, medicos: [], todas: [] }))).toEqual([
      ["Mis solicitudes", 0],
      ["Ficticia Anterior", 0],
    ]);
    const con = opcionesMedico({
      ...base,
      medicos: [medico("x", "Dra. Ficticia Anterior")],
      todas: [],
    });
    expect(con).toHaveLength(2);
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
