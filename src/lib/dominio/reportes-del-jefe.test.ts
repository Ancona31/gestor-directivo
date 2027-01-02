import { describe, expect, it } from "vitest";
import {
  armarReportes,
  fechasDelReporte,
  mesDeLaDireccion,
  mesVecino,
  queLoDetiene,
  type DeExterna,
  type EnPiso,
  type Hecha,
  type ReportesCrudo,
  type Suspendida,
} from "./reportes-del-jefe";

const HOY = "2026-12-30";
const AHORA = new Date("2026-12-30T18:00:00Z");
const dx = (texto: string) => ({ texto, lado: null });
let n = 0;
const quien = () => ({
  id: `id-${++n}`,
  paciente: `Paciente Ficticio ${n}`,
  nss: "0000000014",
  edad: 71,
});
const enPiso = (x: Partial<EnPiso> = {}): EnPiso => ({
  ...quien(),
  cama: "12",
  diagnostico: dx("Fractura de cadera"),
  ingreso: "2026-12-12",
  dias: 18,
  medico: "Dra. Ficticia",
  prolongada: true,
  espera: false,
  estado: "en_evolucion",
  estado_motivo: null,
  prealta_hasta: null,
  demorada: false,
  con_servicio: null,
  fecha_cirugia: null,
  pendientes: [],
  ...x,
});
const deExterna = (x: Partial<DeExterna> = {}): DeExterna => ({
  ...quien(),
  diagnostico: dx("Gonartrosis"),
  procedimiento: "Prótesis de rodilla",
  espera_desde: "2026-11-20",
  internado: false,
  urgencia: false,
  cama: null,
  vencidos: [],
  material: null,
  suspendida: null,
  estudios_faltan: [],
  incapacidad_dias: null,
  ...x,
});
const hecha = (x: Partial<Hecha> = {}): Hecha => ({
  ...quien(),
  fecha: "2026-12-29",
  diagnostico: dx("Fractura de tobillo"),
  procedimiento: "Osteosíntesis",
  cirujano: "Dr. Ficticio",
  sala: "Sala 1",
  turno: "matutino",
  urgencia: false,
  ...x,
});
const suspendida = (x: Partial<Suspendida> = {}): Suspendida => ({
  ...quien(),
  fecha: "2026-12-29",
  procedimiento: "Osteosíntesis",
  cirujano: "Dr. Ficticio",
  causa: "falta_tiempo",
  causa_texto: "Falta de tiempo quirúrgico",
  que_falta: null,
  estudios_faltan: null,
  cancelada: false,
  nueva_fecha: null,
  ...x,
});
const armar = (x: Partial<ReportesCrudo>) =>
  armarReportes(
    {
      hoy: HOY,
      mes: "2026-12-01",
      prolongada_dias: 7,
      servicio: "Servicio de prueba",
      piso: [],
      externa: [],
      hechas: [],
      suspendidas: [],
      ...x,
    },
    AHORA,
  ).reportes;
const textos = (r: { renglones: { celdas: { texto: string }[] }[] }, i = 0) =>
  r.renglones[i].celdas.map((c) => c.texto);

describe("reportes del jefe", () => {
  it("cada renglón trae una celda por columna", () => {
    const r = armar({
      piso: [enPiso({ espera: true })],
      externa: [deExterna()],
      hechas: [hecha()],
      suspendidas: [suspendida()],
    });
    for (const x of Object.values(r)) {
      expect(x.cuenta).toBe(x.renglones.length);
      for (const y of x.renglones) expect(y.celdas).toHaveLength(x.columnas.length);
    }
  });

  it("sin nadie, lo dice", () => {
    const r = armar({});
    expect(Object.values(r).map((x) => x.vacio)).toEqual([
      "Nadie lleva más de 7 días en piso.",
      "Nadie espera fecha de cirugía.",
      "Sin cirugías cerradas en diciembre.",
      "Sin suspendidas en diciembre.",
    ]);
    expect(Object.values(r).every((x) => x.resumen === null)).toBe(true);
  });

  it("estancia prolongada: del que lleva más al que lleva menos, solo los que pasan el límite", () => {
    const { estancia } = armar({
      piso: [
        enPiso({ dias: 9, ingreso: "2026-12-21" }),
        enPiso({ dias: 18 }),
        enPiso({ dias: 2, prolongada: false }),
      ],
    });
    expect(estancia.que).toBe("pacientes con más de 7 días en piso");
    expect(estancia.renglones.map((x) => x.corto.numero)).toEqual(["18", "9"]);
    expect(estancia.renglones[0].celdas[1].detalle).toBe("0000 00 0014 · 71 años");
    expect(estancia.renglones[0].celdas[3].fecha).toBe("2026-12-12");
  });

  it("qué lo detiene: la cirugía, lo que falta para ella o su pendiente", () => {
    const d = (x: Partial<EnPiso>) => queLoDetiene(enPiso(x), HOY, AHORA);
    expect(d({ fecha_cirugia: HOY })).toBe("Cirugía hoy");
    expect(d({ espera: true, estado: "listo_para_programar" })).toBe(
      "Listo para programar, espera la fecha",
    );
    expect(d({ espera: true, directo: true })).toBe("Listo para programar, espera la fecha");
    expect(
      d({ espera: true, material: { requiere: true, elegido: true, estado: "pendiente" } }),
    ).toBe("Espera material de osteosíntesis");
    const faltan = ["Falta hemoglobina", "Faltan plaquetas", "Falta tele de tórax"].map(
      (texto) => ({
        clave: texto,
        texto,
      }),
    );
    expect(d({ espera: true, faltan })).toBe("Falta hemoglobina, plaquetas, tele de tórax");
    expect(d({ espera: true, faltan: [faltan[0], faltan[0]] })).toBe("Falta hemoglobina");
    expect(d({ estado: "listo_para_alta", estado_motivo: "x", demorada: true })).toBe(
      "Alta demorada",
    );
    expect(d({ estado: "alta_demorada", estado_motivo: "Sin ambulancia", demorada: true })).toBe(
      "Alta demorada: sin ambulancia",
    );
    expect(d({ con_servicio: "Medicina Interna" })).toBe("Con Medicina Interna");
  });

  it("en espera: cuenta días naturales y solo más de 20 es espera larga", () => {
    const { espera } = armar({
      externa: [
        deExterna({ espera_desde: "2026-12-10" }), // 20 exactos
        deExterna({ espera_desde: "2026-12-09", incapacidad_dias: 28 }), // 21
      ],
      piso: [enPiso({ espera: true, espera_desde: "2026-12-29", ingreso: "2026-12-20" })],
    });
    expect(espera.renglones.map((x) => x.corto.numero)).toEqual(["21", "20", "1"]);
    expect(espera.resumen).toBe("1 lleva más de 20 días naturales.");
    expect(espera.columnas[5].titulo).toBe("Días naturales");
    expect(textos(espera, 0).slice(-2)).toEqual(["Nada, lista para programar", "28 días"]);
    expect(textos(espera, 1).at(-1)).toBe("No tiene");
    expect(textos(espera, 2)[3]).toBe("Piso, cama 12");
    expect(textos(espera, 2).at(-1)).toBe("");
  });

  it("en espera: la urgencia que se suspendió sin internarse", () => {
    const { espera } = armar({ externa: [deExterna({ urgencia: true, suspendida: "Sangre" })] });
    expect(textos(espera)[3]).toBe("Urgencias");
    expect(textos(espera)[6]).toBe("Falta: sangre");
  });

  it("en espera: sin nada que falte, solo dice «lista» si se le puede dar fecha", () => {
    const falta = (x: Partial<EnPiso>) =>
      [
        textos(armar({ piso: [enPiso({ espera: true, ...x })] }).espera)[6],
        queLoDetiene(enPiso({ espera: true, ...x }), HOY, AHORA),
      ] as const;
    expect(falta({ estado: "listo_para_programar" })).toEqual([
      "Nada, lista para programar",
      "Listo para programar, espera la fecha",
    ]);
    // Suspendida y hoy en evolución, en prealta o lista para alta: su estado, como en el Censo.
    const evolucion = "En evolución: se agravó";
    expect(falta({ estado: "en_evolucion", estado_motivo: "Se agravó" })).toEqual([
      evolucion,
      evolucion,
    ]);
    expect(falta({ estado: "prealta", prealta_hasta: "2027-01-02T18:00:00Z" })).toEqual([
      "Prealta",
      "Prealta",
    ]);
  });

  it("en espera: junta estudios, vencidos, material y lo que faltó al suspenderla", () => {
    const { espera } = armar({
      externa: [
        deExterna({
          estudios_faltan: ["vpo"],
          vencidos: ["vpo", "laboratorios"],
          material: { requiere: true, elegido: false, estado: "pendiente" },
          suspendida: "Sangre",
        }),
      ],
    });
    expect(textos(espera)[6]).toMatch(
      /^Falta valoración preoperatoria, laboratorios vencidos, falta elegir el material, falta: sangre$/,
    );
  });

  it("procedimientos: separa programadas y urgencias", () => {
    const { procedimientos } = armar({ hechas: [hecha(), hecha(), hecha({ urgencia: true })] });
    expect(procedimientos.que).toBe("cirugías en diciembre");
    expect(procedimientos.resumen).toBe("2 programadas · 1 urgencia");
    expect(procedimientos.renglones[2].corto.pie).toBe("Dr. Ficticio · Urgencia");
  });

  it("suspendidas: la primera causa; dos empatadas se dicen, más no", () => {
    const de = (...causas: string[]) =>
      armar({ suspendidas: causas.map((x) => suspendida({ causa: x, causa_texto: x })) })
        .suspendidas.resumen;
    expect(de("A", "A", "B")).toBe("Primera causa: A, 2 de 3");
    expect(de("A", "B")).toBe("Primera causa: A y B, 1 de 2 cada una");
    expect(de("A", "B", "C")).toBeNull();
  });

  it("suspendidas: nueva fecha, sin fecha o cancelada", () => {
    const { suspendidas } = armar({
      suspendidas: [
        suspendida({ nueva_fecha: "2027-01-05" }),
        suspendida(),
        suspendida({ cancelada: true }),
      ],
    });
    expect(suspendidas.renglones[0].celdas[6].fecha).toBe("2027-01-05");
    expect(textos(suspendidas, 1)[6]).toBe("Sin fecha");
    expect(textos(suspendidas, 2)[6]).toBe("Cancelada");
  });

  it("el mes de la dirección y el de al lado", () => {
    expect(mesDeLaDireccion("2026-12")).toBe("2026-12-01");
    for (const x of ["2026-13", "2026-1", "1999-01", "", undefined, ["2026-12"]])
      expect(mesDeLaDireccion(x)).toBeNull();
    expect(mesVecino("2026-12-01", 1)).toBe("2027-01");
    expect(mesVecino("2027-01-01", -1)).toBe("2026-12");
    const r = { hoy: HOY, mes: "2026-11-01" };
    expect(fechasDelReporte(r, "suspendidas")).toBe("Noviembre 2026");
    expect(fechasDelReporte(r, "espera")).toBe("Al 30 de diciembre de 2026");
  });
});
