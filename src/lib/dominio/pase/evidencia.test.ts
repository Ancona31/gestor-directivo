import { describe, expect, it } from "vitest";
import type { Adjunto } from "@/lib/dominio/censo";
import { ZONA_HORARIA } from "@/lib/dominio/fechas";
import type { SerieConFotos, VueltaConFotos } from "@/lib/dominio/evolucion-fotos";
import {
  cuadrosDeEvidencia,
  esNuevo,
  evidenciaDelPase,
  tiraDeEvidencia,
  TOPE_MINIATURAS,
  type DatosEvidencia,
} from "./evidencia";

// Datos ficticios. Mérida es UTC−6: 15:12Z = 09:12 de pared; el día de guardia empieza a las 07:00.
const adjunto = (id: string, subido: string, o: Partial<Adjunto> = {}): Adjunto => ({
  id,
  archivo_id: `ar-${id}`,
  estancia_id: "e1",
  tipo: "estudio",
  modalidad: "rx",
  descripcion: null,
  titulo: null,
  fecha: subido.slice(0, 10),
  paginas: 1,
  mime: "image/jpeg",
  bytes: 300_000,
  subido_en: subido,
  creado_en: subido,
  version: 1,
  creado_por: { id: "p1", nombre: "Prueba Dos" },
  anulado_en: null,
  anulado_motivo: null,
  pendiente_id: null,
  pendiente_tipo: null,
  bateria_id: null,
  ...o,
});

const vuelta = (n: number, dia: string, o: Partial<VueltaConFotos> = {}): VueltaConFotos => ({
  numero: n,
  dia,
  dia_n: n,
  desde: `${dia}T13:00:00Z`,
  hasta: `${dia}T13:00:00Z`,
  resultado: "hecha",
  motivo: null,
  cerrada_en: `${dia}T15:12:00Z`,
  pendiente_id: `c${n}`,
  por: null,
  nota: null,
  fotos: [],
  ...o,
});

const curacion = (n: number, subido: string) =>
  adjunto(`cur${n}`, subido, {
    tipo: "documento",
    modalidad: null,
    mime: "application/pdf",
    titulo: "Curación",
    pendiente_tipo: "curacion" as never,
  });

const serie = (o: Partial<SerieConFotos> = {}): SerieConFotos => ({
  id: "s1",
  nombre: "Curación de herida",
  tipo: "curacion",
  frecuencia: "diario",
  exige_foto: true,
  estado: "activa",
  creada_en: "2026-12-06T15:00:00Z",
  pendientes: ["c1", "c2", "c3"],
  vueltas: [
    vuelta(1, "2026-12-06", { fotos: [curacion(1, "2026-12-06T15:30:00Z")] }),
    vuelta(2, "2026-12-07", { fotos: [curacion(2, "2026-12-07T15:05:00Z")] }),
    // Hoy, aún sin foto: «falta la de hoy».
    vuelta(3, "2026-12-08", { resultado: null, cerrada_en: null }),
  ],
  ...o,
});

const reloj = { hoy: "2026-12-08", zona: ZONA_HORARIA };
const evolucion = (series: SerieConFotos[]) => ({
  ahora: "2026-12-08T15:00:00Z",
  hoy: reloj.hoy,
  zona: ZONA_HORARIA,
  series,
});

// El último pase empezó ayer a las 08:00 (14:00Z) con otra persona.
const ULTIMO = {
  desde: "2026-12-07T14:00:00Z",
  de_pase: true,
  dia: "2026-12-07",
  por: "Dra. Seis",
};

const lesionVieja = adjunto("lesion1", "2026-12-03T04:00:00Z", { pendiente_tipo: "rx_lesion" });
const lesion = adjunto("lesion2", "2026-12-04T04:40:00Z", { pendiente_tipo: "rx_lesion" });
const control1 = adjunto("control1", "2026-12-05T23:00:00Z", { pendiente_tipo: "rx_control" });
const control2 = adjunto("control2", "2026-12-06T00:30:00Z", { pendiente_tipo: "rx_control" });
const ecg = adjunto("ecg", "2026-12-08T13:30:00Z", {
  tipo: "documento",
  modalidad: null,
  mime: "application/pdf",
  titulo: "Electrocardiograma",
  pendiente_tipo: "ecg",
});
const tele = adjunto("tele", "2026-12-07T17:20:00Z", { pendiente_tipo: "rx_torax" });
const hojaLab = adjunto("lab", "2026-12-07T22:45:00Z", {
  tipo: "documento",
  modalidad: null,
  bateria_id: "b1",
});
const antesDelPase = adjunto("tac", "2026-12-07T12:00:00Z", { modalidad: "tac" });

const s1 = serie();
const datos: DatosEvidencia = {
  adjuntos: [
    lesionVieja,
    lesion,
    control1,
    control2,
    ecg,
    tele,
    hojaLab,
    antesDelPase,
    ...s1.vueltas.flatMap((v) => v.fotos),
  ],
  evolucion: evolucion([s1]),
  ultimoPase: ULTIMO,
};

describe("evidencia reciente del pase", () => {
  it("orden: Rx de la lesión, solo la Rx de control más reciente, una por serie, lo nuevo", () => {
    const e = evidenciaDelPase(datos, reloj);
    expect(e.map((x) => x.clave)).toEqual(["lesion2", "control2", "cur2", "ecg", "lab", "tele"]);
    expect(e.map((x) => x.grupo)).toEqual(["rx", "rx", "serie", "nuevo", "nuevo", "nuevo"]);
    // La Rx de la lesión vieja no se repite; lo de antes del último pase (TAC) no entra.
    expect(e.some((x) => x.clave === "lesion1" || x.clave === "tac")).toBe(false);
  });

  it("tope de 4 a la vista y «+N»", () => {
    const { visibles, resto } = tiraDeEvidencia(evidenciaDelPase(datos, reloj));
    expect(visibles).toHaveLength(TOPE_MINIATURAS);
    expect(resto).toBe(2);
  });

  it("etiqueta corta: qué es y de cuándo (día de guardia; lo nuevo, con hora)", () => {
    const e = evidenciaDelPase(datos, reloj);
    expect(e.map((x) => [x.que, x.cuando])).toEqual([
      ["Rx lesión", "3 dic"],
      ["Rx control", "5 dic"],
      ["Curación de herida", "ayer"],
      ["ECG", "hoy 07:30"],
      ["Laboratorio", "ayer 16:45"],
      ["Tele tórax", "ayer 11:20"],
    ]);
    expect(e[0].titulo).toBe("Radiografía de la lesión · 3 dic");
  });

  it("la serie activa marca «falta la de hoy»; con la foto de hoy ya no", () => {
    const e = evidenciaDelPase(datos, reloj);
    expect(e[2].falta).toEqual({ corto: "falta hoy", largo: "Falta la de hoy" });
    expect(e[2].serie?.id).toBe("s1");
    const conHoy = serie({
      vueltas: [
        ...s1.vueltas.slice(0, 2),
        vuelta(3, "2026-12-08", { resultado: null, fotos: [curacion(3, "2026-12-08T14:00:00Z")] }),
      ],
    });
    const otra = evidenciaDelPase({ ...datos, evolucion: evolucion([conHoy]) }, reloj);
    const s = otra.find((x) => x.grupo === "serie")!;
    expect(s.clave).toBe("cur3");
    expect(s.falta).toBeNull();
    expect(s.nuevo).toBe(true);
    // Su foto nueva no se repite en «Desde el último pase».
    expect(otra.filter((x) => x.clave === "cur3")).toHaveLength(1);
  });

  it("una serie terminada no tiene miniatura; su foto nueva sale en «Desde el último pase»", () => {
    const e = evidenciaDelPase(
      { ...datos, evolucion: evolucion([serie({ estado: "terminada" })]) },
      reloj,
    );
    expect(e.some((x) => x.grupo === "serie")).toBe(false);
    expect(e.find((x) => x.clave === "cur2")?.grupo).toBe("nuevo");
  });

  it("punto de nuevo: lo subido desde el último pase de cualquiera, en cualquier grupo", () => {
    expect(esNuevo(ecg, ULTIMO)).toBe(true);
    expect(esNuevo(antesDelPase, ULTIMO)).toBe(false);
    expect(esNuevo(ecg, null)).toBe(false);
    const e = evidenciaDelPase(datos, reloj);
    expect(e.filter((x) => x.nuevo).map((x) => x.clave)).toEqual(["cur2", "ecg", "lab", "tele"]);
  });

  it("sin fotos: nada (la tarjeta queda como hoy); lo anulado no cuenta", () => {
    expect(evidenciaDelPase({ adjuntos: [], evolucion: null, ultimoPase: ULTIMO }, reloj)).toEqual(
      [],
    );
    const anulada = { ...lesion, anulado_en: "2026-12-08T10:00:00Z" };
    const e = evidenciaDelPase({ adjuntos: [anulada], evolucion: null, ultimoPase: null }, reloj);
    expect(e).toEqual([]);
  });

  it("los cuadros del visor siguen el orden de la tira, con hora y quién", () => {
    const c = cuadrosDeEvidencia(evidenciaDelPase(datos, reloj), ZONA_HORARIA);
    expect(c.map((x) => x.clave)).toEqual(["lesion2", "control2", "cur2", "ecg", "lab", "tele"]);
    expect(c[3]).toMatchObject({
      clase: "foto",
      titulo: "Electrocardiograma · hoy 07:30",
      quien: "07:30 · Prueba Dos",
    });
  });
});
