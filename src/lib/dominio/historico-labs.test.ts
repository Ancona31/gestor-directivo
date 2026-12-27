import { describe, expect, it } from "vitest";
import { ZONA_HORARIA } from "./fechas";
import {
  CONFIG_LABS_FABRICA,
  armarHistorico,
  claveDeNombre,
  convertirPcr,
  cortesRebasados,
  diasDelEje,
  dominioDe,
  escalaY,
  estadoValor,
  fechaToma,
  formatoValor,
  limitesGlucosaDe,
  marcasEje,
  nivelValor,
  normalizarConfigLabs,
  tendencia,
  tendenciaEnFila,
  textoEstado,
  textoRango,
  textoRangoTabla,
  ultimoLab,
  unidadReconocida,
  type HistoricoCrudo,
} from "./historico-labs";

const cfg = CONFIG_LABS_FABRICA;

describe("cómo se marca un valor (decisiones del 9 dic)", () => {
  it("Hb: de 10 para arriba está bien; abajo, anemia; abajo de 8, anemia severa", () => {
    expect(estadoValor("hb", 9.5, cfg)).toBe(-1);
    expect(estadoValor("hb", 10.5, cfg)).toBe(0);
    expect(estadoValor("hb", 10, cfg)).toBe(0);
    expect(estadoValor("hb", 17.8, cfg)).toBe(0);
    expect(textoEstado("hb", 9.5, cfg)).toBe("Anemia");
    expect(textoEstado("hb", 7.6, cfg)).toBe("Anemia severa");
    expect(cortesRebasados("hb", 7.6, cfg).map((c) => c.etiqueta)).toEqual([
      "Anemia 10",
      "Anemia severa 8",
    ]);
  });
  it("glucosa en tres bandas (Ángel, 9 dic): 60–125 normal, hasta 190 alerta, rojo fuera", () => {
    const nivel = (v: number) => nivelValor("glucosa", v, cfg);
    expect([59, 60, 86, 125, 126, 150, 190, 191].map(nivel)).toEqual([
      "rojo",
      "normal",
      "normal",
      "normal",
      "alerta",
      "alerta",
      "alerta",
      "rojo",
    ]);
    expect(textoEstado("glucosa", 59, cfg)).toBe("Hipoglucemia");
    expect(textoEstado("glucosa", 86, cfg)).toBe("Dentro del normal");
    expect(textoEstado("glucosa", 150, cfg)).toBe("Alerta");
    expect(textoEstado("glucosa", 195, cfg)).toBe("Descontrol metabólico");
    expect(estadoValor("glucosa", 86, cfg)).toBe(0);
    expect(estadoValor("glucosa", 150, cfg)).toBe(1);
    expect(estadoValor("glucosa", 59, cfg)).toBe(-1);
    expect(cortesRebasados("glucosa", 190, cfg)).toEqual([]);
    expect(cortesRebasados("glucosa", 191, cfg).map((c) => c.clave)).toEqual([
      "glucosa_no_operable",
    ]);
    expect(textoRango("glucosa", cfg)).toBe("60–125");
    expect(textoRangoTabla("glucosa", cfg)).toBe("60–125 · alerta hasta 190");
    expect(textoRangoTabla("creatinina", cfg)).toBe("0.7–1.3");
    // Solo la glucosa tiene banda de alerta: lo demás fuera del normal es rojo.
    expect(nivelValor("creatinina", 1.4, cfg)).toBe("rojo");
    expect(nivelValor("hb", 9.5, cfg)).toBe("rojo");
    expect(nivelValor("hb", 10.5, cfg)).toBe("normal");
  });
  it("glucosa: el corte de no operable del jefe mueve el amarillo y el rojo a la vez", () => {
    const c = normalizarConfigLabs({
      rangos: { glucosa: { min: 70, max: 140 } },
      cortes: { glucosa_no_operable: 250 },
    });
    expect(limitesGlucosaDe(c)).toEqual({ min: 70, max: 140, noOperable: 250 });
    expect(nivelValor("glucosa", 200, c)).toBe("alerta");
    expect(nivelValor("glucosa", 251, c)).toBe("rojo");
    // Un normal que llegara a pasar del corte no se usa: vale el de fábrica recortado al corte.
    const mal = normalizarConfigLabs({
      rangos: { glucosa: { min: 70, max: 220 } },
      cortes: { glucosa_no_operable: 200 },
    });
    expect(mal.rangos.glucosa).toEqual({ min: 60, max: 125 });
    const bajo = normalizarConfigLabs({ cortes: { glucosa_no_operable: 110 } });
    expect(bajo.rangos.glucosa).toEqual({ min: 60, max: 110 });
  });
  it("rangos de fábrica en texto", () => {
    expect(textoRango("hb", cfg)).toBe("10 o más");
    expect(textoRango("pcr", cfg)).toBe("hasta 5");
    expect(textoRango("plaquetas", cfg)).toBe("150–400");
    expect(textoRango("tsh", cfg)).toBe("0.4–4.5");
  });
  it("tendencia", () => {
    expect(tendencia(10.6, 10.2)).toBe("sube");
    expect(tendencia(131, 146)).toBe("baja");
    expect(tendencia(1, 1)).toBe("igual");
    expect(tendencia(1, null)).toBeNull();
  });
});

describe("PCR y «otros» reconocidos (espejo de 0710)", () => {
  it("1 mg/dL = 10 mg/L", () => {
    expect(convertirPcr(9.8, "mg/dL", "mg/L")).toBe(98);
    expect(convertirPcr(61, "mg/L", "mg/dL")).toBe(6.1);
    expect(convertirPcr(5, "mg/L", "mg/L")).toBe(5);
  });
  it("nombres", () => {
    expect(claveDeNombre("PCR")).toBe("pcr");
    expect(claveDeNombre(" Proteína  C reactiva ")).toBe("pcr");
    expect(claveDeNombre("PCR ultrasensible")).toBeNull();
    expect(claveDeNombre("Creatinina sérica")).toBe("creatinina");
    expect(claveDeNombre("TTPa")).toBe("ttpa");
    expect(claveDeNombre("TTP")).toBe("ttpa");
    expect(claveDeNombre("PCT")).toBe("procalcitonina");
    expect(claveDeNombre("NT-proBNP")).toBeNull();
  });
  it("unidades", () => {
    expect(unidadReconocida("pcr", "mg/dl")).toBe("mg/dL");
    expect(unidadReconocida("pcr", null)).toBeNull();
    expect(unidadReconocida("creatinina", "")).toBe("mg/dL");
    expect(unidadReconocida("creatinina", "µmol/L")).toBeNull();
    expect(unidadReconocida("procalcitonina", "ng/mL")).toBe("ng/mL");
  });
});

describe("configuración", () => {
  it("lo malformado vale lo de fábrica", () => {
    const c = normalizarConfigLabs({
      rangos: { glucosa: { min: 200, max: 100 }, creatinina: { min: 0.5, max: 1.1 } },
      pase: ["hb", "hb", "tp", "glucosa", "pcr"],
      pcr_unidad: "g/L",
    });
    expect(c.rangos.glucosa).toEqual({ min: 60, max: 125 });
    expect(c.rangos.creatinina).toEqual({ min: 0.5, max: 1.1 });
    expect(c.pase).toEqual(["hb", "tp", "plaquetas", "glucosa", "creatinina"]);
    expect(c.pcrUnidad).toBe("mg/L");
  });
  it("PCR en mg/dL: su rango de fábrica", () => {
    const c = normalizarConfigLabs({ pcr_unidad: "mg/dL" });
    expect(c.rangos.pcr).toEqual({ min: null, max: 0.5 });
    expect(formatoValor("pcr", 0.48, c)).toBe("0.48");
  });
});

const HOY = new Date("2026-12-09T18:00:00Z");
const crudo = (extra: Partial<HistoricoCrudo> = {}): HistoricoCrudo => ({
  estancia_id: "e1",
  ingreso_en: "2026-12-01T13:00:00Z",
  egreso_en: null,
  zona: ZONA_HORARIA,
  config: { pcr_unidad: "mg/L" },
  fijos: [
    {
      id: "l1",
      bateria_id: "b1",
      tomado_en: "2026-12-03T12:10:00Z",
      con_hora: true,
      contexto: "prequirurgico",
      secuencia: 1,
      valores: { hb: 9.6, glucosa: 164 },
      pcr_unidad: null,
      anulado_en: null,
      anulado_motivo: null,
    },
    {
      id: "l2",
      bateria_id: "b2",
      tomado_en: "2026-12-07T12:20:00Z",
      con_hora: true,
      contexto: "posquirurgico",
      secuencia: 2,
      valores: { hb: 9.8, glucosa: 417 },
      pcr_unidad: null,
      anulado_en: "2026-12-07T13:00:00Z",
      anulado_motivo: "Era de otro paciente",
    },
    {
      id: "l3",
      bateria_id: "b3",
      tomado_en: "2026-12-09T12:15:00Z",
      con_hora: true,
      contexto: "posquirurgico",
      secuencia: 3,
      valores: { hb: 10.6, glucosa: 131 },
      pcr_unidad: null,
      anulado_en: null,
      anulado_motivo: null,
    },
    {
      id: "l4",
      bateria_id: "b3",
      tomado_en: "2026-12-09T12:15:00Z",
      con_hora: true,
      contexto: "posquirurgico",
      secuencia: 4,
      valores: { pcr: 61, creatinina: 1 },
      pcr_unidad: "mg/L",
      anulado_en: null,
      anulado_motivo: null,
    },
  ],
  otros: [
    {
      id: "o1",
      nombre: "Proteína C reactiva",
      valor: "11.2",
      valor_numero: 11.2,
      unidad: "mg/dL",
      tomado_en: "2026-12-03T12:10:00Z",
      bateria_id: "b1",
      secuencia: 1,
      con_hora: true,
      corregido_en: null,
      anulado_en: null,
      anulado_motivo: null,
    },
    {
      id: "o2",
      nombre: "PCR",
      valor: "15",
      valor_numero: 15,
      unidad: null,
      tomado_en: "2026-12-02T14:00:00Z",
      bateria_id: null,
      secuencia: 2,
      con_hora: true,
      corregido_en: null,
      anulado_en: null,
      anulado_motivo: null,
    },
    {
      id: "o3",
      nombre: "Albúmina",
      valor: "3.3",
      valor_numero: 3.3,
      unidad: "g/dL",
      tomado_en: "2026-12-09T12:15:00Z",
      bateria_id: "b3",
      secuencia: 3,
      con_hora: true,
      corregido_en: "2026-12-09T13:00:00Z",
      anulado_en: null,
      anulado_motivo: null,
    },
    {
      id: "o4",
      nombre: "Cultivo",
      valor: "negativo",
      valor_numero: null,
      unidad: null,
      tomado_en: "2026-12-09T12:15:00Z",
      bateria_id: "b3",
      secuencia: 4,
      con_hora: true,
      corregido_en: null,
      anulado_en: null,
      anulado_motivo: null,
    },
  ],
  cirugias: [{ id: "c1", en: "2026-12-04T16:00:00Z", texto: "RAFI de tibia" }],
  ...extra,
});

describe("armarHistorico", () => {
  const h = armarHistorico(crudo());
  it("tomas por batería (y lo de antes por su fecha), lo más viejo primero", () => {
    expect(h.tomas.map((t) => t.id)).toEqual(["legado:2026-12-02T14:00:00Z", "b1", "b2", "b3"]);
  });
  it("la gráfica no lleva lo anulado; la tabla sí, tachado", () => {
    expect(h.series.glucosa.map((m) => m.valor)).toEqual([164, 131]);
    const g = h.filas.find((f) => f.id === "glucosa")!;
    expect(g.celdas.b2[0]).toMatchObject({
      texto: "417",
      anulado: true,
      motivo: "Era de otro paciente",
    });
  });
  it("PCR capturada como «otro» en mg/dL: se convierte y se marca; sin unidad, solo en la tabla", () => {
    expect(h.series.pcr.map((m) => [m.valor, m.otro, m.convertido])).toEqual([
      [112, true, true],
      [61, false, false],
    ]);
    expect(h.series.pcr[0].capturado).toBe("11.2 mg/dL");
    const sinUnidad = h.filas.find((f) => f.id.startsWith("otro:pcr"))!;
    expect(sinUnidad.nombre).toBe("PCR");
    expect(sinUnidad.celdas["legado:2026-12-02T14:00:00Z"][0].texto).toBe("15");
  });
  it("los demás «otros»: gráfica simple con los números, y siempre en la tabla (corregido marcado)", () => {
    expect(h.otros.map((s) => s.nombre)).toEqual(["Albúmina"]);
    const alb = h.filas.find((f) => f.nombre === "Albúmina")!;
    expect(alb.celdas.b3[0].corregido).toBe(true);
    expect(h.filas.find((f) => f.nombre === "Cultivo")!.celdas.b3[0].texto).toBe("negativo");
  });
  it("orden de los renglones: los de clave primero", () => {
    expect(h.filas.slice(0, 4).map((f) => f.id)).toEqual(["hb", "glucosa", "creatinina", "pcr"]);
  });
  it("tendencia en la tabla salta lo anulado", () => {
    const g = h.filas.find((f) => f.id === "glucosa")!;
    expect(tendenciaEnFila(g, h.tomas, "b3")).toBe("baja");
    const hb = h.filas.find((f) => f.id === "hb")!;
    expect(tendenciaEnFila(hb, h.tomas, "b3")).toBe("sube");
  });
});

describe("eje de tiempo", () => {
  const h = armarHistorico(crudo());
  it("periodos", () => {
    const [a, b] = dominioDe("estancia", h, HOY);
    expect(new Date(a).toISOString()).toBe("2026-12-01T13:00:00.000Z");
    expect(b).toBe(HOY.getTime());
    const [c] = dominioDe("72h", h, HOY);
    expect(HOY.getTime() - c).toBe(72 * 3_600_000);
  });
  it("medianoches en la zona de la unidad", () => {
    const d = diasDelEje(Date.parse("2026-12-01T13:00:00Z"), HOY.getTime(), ZONA_HORARIA);
    expect(d.length).toBe(8);
    expect(new Date(d[0]).toISOString()).toBe("2026-12-02T06:00:00.000Z");
  });
  it("fecha de la toma", () => {
    expect(fechaToma("2026-12-04T12:00:00Z", true, ZONA_HORARIA)).toBe("4 dic 06:00");
    expect(fechaToma("2026-12-04T12:00:00Z", false, ZONA_HORARIA)).toBe("4 dic");
  });
  it("marcas y escala", () => {
    expect(marcasEje(0, 20, 4)).toEqual([0, 5, 10, 15, 20]);
    const [a, b] = escalaY([61, 112], { min: null, max: 5 }, []);
    expect(a).toBe(0);
    expect(b).toBeGreaterThan(112);
  });
});

describe("último y anterior (labs_ultimos)", () => {
  it("convierte la PCR a la unidad del servicio", () => {
    const u = ultimoLab(
      {
        pcr: [
          { valor: 61, unidad: "mg/L", tomado_en: "2026-12-09T12:00:00Z", otro: false },
          { valor: 9.8, unidad: "mg/dL", tomado_en: "2026-12-08T12:00:00Z", otro: true },
        ],
      },
      "pcr",
      cfg,
    );
    expect(u).toMatchObject({ valor: 61, anterior: 98 });
    expect(ultimoLab({}, "hb", cfg)).toBeNull();
  });
});

describe("lo anotado como texto (pedido 98)", () => {
  it("va aparte: no es una toma, y sin nada la lista queda vacía", () => {
    const texto = {
      pendiente_id: "p1",
      pedido: "Troponina",
      para: null,
      anotado_en: "2026-12-05T18:00:00Z",
      por: "Residente Prueba",
      solo_foto: false,
      partes: ["Troponina 0.8 ng/mL"],
      fotos: [],
    };
    const h = armarHistorico(crudo({ en_texto: [texto] }));
    expect(h.enTexto).toEqual([texto]);
    expect(h.tomas).toEqual(armarHistorico(crudo()).tomas);
    expect(armarHistorico(crudo()).enTexto).toEqual([]);
  });
});
