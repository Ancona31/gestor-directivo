import { describe, expect, it } from "vitest";
import type { Adjunto } from "./censo";
import { ZONA_HORARIA } from "./fechas";
import {
  cuadrosDeFotos,
  cuadrosDeSerie,
  diaRelativo,
  espacioDeAdjuntos,
  fechaDeDia,
  parInicial,
  resumenDeSerie,
  serieDePendiente,
  soloFotos,
  type SerieConFotos,
  type VueltaConFotos,
} from "./evolucion-fotos";

// Datos ficticios. Mérida es UTC−6: 15:12Z = 09:12 de pared.
const foto = (id: string, subido: string, por = "Daniela Chan Pech"): Adjunto => ({
  id,
  archivo_id: `ar-${id}`,
  estancia_id: "e1",
  tipo: "documento",
  modalidad: null,
  descripcion: null,
  titulo: "Curación de herida",
  fecha: subido.slice(0, 10),
  paginas: 1,
  mime: "application/pdf",
  bytes: 350_000,
  subido_en: subido,
  creado_en: subido,
  version: 1,
  creado_por: { id: "p1", nombre: por },
  anulado_en: null,
  anulado_motivo: null,
});

const vuelta = (n: number, dia: string, extra: Partial<VueltaConFotos> = {}): VueltaConFotos => ({
  numero: n,
  dia,
  dia_n: n,
  desde: `${dia}T13:00:00Z`,
  hasta: `${dia}T13:00:00Z`,
  resultado: "hecha",
  motivo: null,
  cerrada_en: `${dia}T15:12:00Z`,
  pendiente_id: `p${n}`,
  por: { id: "r2", nombre: "Daniela Chan Pech", grado: "R2" },
  nota: null,
  fotos: [],
  ...extra,
});

const serie: SerieConFotos = {
  id: "s1",
  nombre: "Curación de herida",
  tipo: "curacion",
  frecuencia: "diario",
  exige_foto: true,
  estado: "activa",
  creada_en: "2026-12-04T15:00:00Z",
  pendientes: ["p1", "p2", "p3", "p4", "p0"],
  vueltas: [
    vuelta(1, "2026-12-04", { fotos: [foto("a", "2026-12-04T16:40:00Z")], nota: "Eritema" }),
    vuelta(2, "2026-12-05", { resultado: "no_realizada", motivo: "quirofano", por: null }),
    vuelta(3, "2026-12-06", {
      fotos: [foto("b", "2026-12-06T15:12:00Z"), foto("c", "2026-12-06T15:20:00Z")],
      nota: "Bordes afrontados",
    }),
    vuelta(4, "2026-12-07", { resultado: "cancelada", motivo: "en_pausa", por: null }),
    vuelta(5, "2026-12-08", { resultado: null, cerrada_en: null, por: null }),
  ],
};
const reloj = { hoy: "2026-12-08", zona: ZONA_HORARIA };

describe("fechas del día de guardia", () => {
  it("«6 dic», «hoy», «ayer»", () => {
    expect(fechaDeDia("2026-12-06")).toBe("6 dic");
    expect(diaRelativo("2026-12-08", "2026-12-08")).toBe("hoy");
    expect(diaRelativo("2026-12-07", "2026-12-08")).toBe("ayer");
    expect(diaRelativo("2026-11-30", "2026-12-01")).toBe("ayer");
    expect(diaRelativo("2026-12-05", "2026-12-08")).toBe("5 dic");
  });
});

describe("cuadrosDeSerie", () => {
  const c = cuadrosDeSerie(serie, reloj);
  it("en orden, con «Día N · fecha» y los días sin foto como hueco", () => {
    expect(c.map((x) => `${x.clase}:${x.titulo}`)).toEqual([
      "foto:Día 1 · 4 dic",
      "hueco:Día 2 · 5 dic",
      "foto:Día 3 · 6 dic",
      "foto:Día 3 · 6 dic",
      // La vuelta cancelada por la pausa no es un día; la vigente sin foto es «Falta».
      "hueco:Día 5 · 8 dic",
    ]);
    const hueco = c[1];
    expect(hueco.clase === "hueco" && hueco.etiqueta).toBe("Sin foto");
    expect(hueco.clase === "hueco" && hueco.motivo).toBe("No se hizo · estaba en quirófano");
    const falta = c[4];
    expect(falta.clase === "hueco" && falta.etiqueta).toBe("Falta");
    expect(falta.clase === "hueco" && falta.vigente).toBe(true);
    expect(falta.abajo).toBe("hoy");
  });
  it("quién, hora (zona de la unidad) y la nota de la vuelta", () => {
    const f = soloFotos(c);
    expect(f[1].quien).toBe("09:12 · R2 Daniela Chan Pech");
    expect(f[1].nota).toBe("Bordes afrontados");
    expect(f[1].opcion).toBe("Día 3 · 6 dic · 1");
    // La misma foto en otra zona dice otra hora.
    expect(
      soloFotos(cuadrosDeSerie(serie, { ...reloj, zona: "America/Hermosillo" }))[1].quien,
    ).toBe("08:12 · R2 Daniela Chan Pech");
  });
  it("comparar arranca en la primera contra la última", () => {
    const par = parInicial(c);
    expect(par?.map((x) => x.clave)).toEqual(["a", "c"]);
    expect(parInicial(c.slice(0, 2))).toBeNull();
  });
});

describe("resumenDeSerie", () => {
  it("renglón único de completados y línea de la ficha", () => {
    const r = resumenDeSerie(serie, reloj);
    expect(r.titulo).toBe("Curación de herida · diaria");
    expect(r.detalle).toBe("2 de 3 días con foto · última 6 dic 09:20");
    expect(r.lineaFicha).toBe("3 fotos · falta la de hoy");
    expect(r.fotos).toHaveLength(3);
  });
  it("«ayer» con el día de guardia: la foto de las 03:00 es del día anterior", () => {
    // 2026-12-08 09:00Z = 03:00 de pared en Mérida → día de guardia 7 dic → «ayer» si hoy es 8.
    const s: SerieConFotos = {
      ...serie,
      vueltas: [vuelta(1, "2026-12-07", { fotos: [foto("z", "2026-12-08T09:00:00Z")] })],
    };
    expect(resumenDeSerie(s, reloj).detalle).toBe("1 de 1 días con foto · última ayer 03:00");
  });
  it("sin falta cuando la vigente ya tiene foto o la serie no pide foto", () => {
    const conFoto: SerieConFotos = {
      ...serie,
      vueltas: [
        vuelta(1, "2026-12-08", { resultado: null, fotos: [foto("h", "2026-12-08T15:00:00Z")] }),
      ],
    };
    expect(resumenDeSerie(conFoto, reloj).lineaFicha).toBe("1 foto");
    expect(resumenDeSerie({ ...serie, exige_foto: false }, reloj).faltaHoy).toBe(false);
  });
  it("encuentra la serie de un pendiente", () => {
    const ev = { ahora: "", hoy: reloj.hoy, zona: reloj.zona, series: [serie] };
    expect(serieDePendiente(ev, "p0")?.id).toBe("s1");
    expect(serieDePendiente(ev, "otro")).toBeNull();
  });
});

describe("cuadrosDeFotos (pendiente suelto)", () => {
  it("en orden de toma, sin anuladas, con su nota", () => {
    const anulada = { ...foto("x", "2026-12-05T15:00:00Z"), anulado_en: "2026-12-05T16:00:00Z" };
    const c = cuadrosDeFotos(
      [foto("b", "2026-12-06T15:12:00Z"), foto("a", "2026-12-04T16:40:00Z"), anulada],
      reloj,
      "ECG en ritmo sinusal",
    );
    expect(c.map((x) => x.clave)).toEqual(["a", "b"]);
    expect(c[1].titulo).toBe("6 dic · 09:12");
    expect(c[1].arriba).toBe("Foto 2");
    expect(c[0].nota).toBe("ECG en ritmo sinusal");
  });
  it("una sola foto: su fecha y hora", () => {
    const [c] = cuadrosDeFotos([foto("a", "2026-12-08T15:00:00Z")], reloj);
    expect(c.arriba).toBe("8 dic");
    expect(c.abajo).toBe("09:00");
    expect(c.relativo).toBe("hoy");
  });
});

describe("espacioDeAdjuntos", () => {
  const KB = 1024;
  it("14 de 150 y 5.2 de 60 MB: alcanza para unas 130", () => {
    const cada = Array.from({ length: 14 }, () => Math.round((5.2 * 1024 * KB) / 14));
    const e = espacioDeAdjuntos({ bytesDeCadaUno: cada, maxArchivos: 150, maxMb: 60 });
    expect(e.textoArchivos).toBe("14 de 150 archivos");
    expect(e.textoMb).toBe("5.2 de 60 MB");
    expect(e.textoAlcanza).toBe("alcanza para unas 130 fotos más");
    expect(e.bajo).toBe(false);
    expect(e.aviso).toBeNull();
  });
  it("141 de 150: quedan 9 fotos (aviso anticipado)", () => {
    const e = espacioDeAdjuntos({
      bytesDeCadaUno: Array.from({ length: 141 }, () => 370 * KB),
      maxArchivos: 150,
      maxMb: 60,
    });
    expect(e.alcanza).toBe(9);
    expect(e.bajo).toBe(true);
    expect(e.aviso).toBe("Quedan 9 fotos");
  });
  it("por MB: el 10 % que queda avisa aunque sobren archivos", () => {
    const e = espacioDeAdjuntos({
      bytesDeCadaUno: Array.from({ length: 20 }, () => 2.8 * 1024 * KB),
      maxArchivos: 150,
      maxMb: 60,
    });
    expect(e.bajo).toBe(true);
    expect(e.alcanza).toBe(1);
    expect(e.aviso).toBe("Queda 1 foto");
  });
  it("sin adjuntos usa 400 KB por foto; lleno no deja ninguna", () => {
    expect(espacioDeAdjuntos({ bytesDeCadaUno: [], maxArchivos: 150, maxMb: 60 }).alcanza).toBe(
      150,
    );
    const lleno = espacioDeAdjuntos({
      bytesDeCadaUno: Array.from({ length: 150 }, () => KB),
      maxArchivos: 150,
      maxMb: 60,
    });
    expect(lleno.lleno).toBe(true);
    expect(lleno.aviso).toBe("Ya no hay espacio");
  });
});
