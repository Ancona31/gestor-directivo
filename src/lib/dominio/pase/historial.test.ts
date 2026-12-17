import { describe, expect, it } from "vitest";
import { ZONA_HORARIA } from "@/lib/dominio/fechas";
import type { Adjunto, RenglonHistorial } from "@/lib/dominio/censo";
import type { HistoricoCrudo } from "@/lib/dominio/historico-labs";
import {
  armarHistorialPase,
  cuentasPorFiltro,
  etiquetaDia,
  filtrarHistorial,
  numeroDeDia,
  tipoDeRenglon,
  type DatosHistorialPase,
} from "./historial";

const ZONA = ZONA_HORARIA;
// 12:00 en Mérida = 18:00 Z.
const en = (dia: string, hora = "12:00") => {
  const [h, m] = hora.split(":").map(Number);
  return new Date(Date.parse(`${dia}T00:00:00Z`) + ((h + 6) * 60 + m) * 60_000).toISOString();
};

function renglon(cambios: Partial<RenglonHistorial>): RenglonHistorial {
  return {
    id: "r",
    tipo: "otro",
    descripcion: "Curación",
    estado: "resuelto",
    origen: "manual",
    cierre_decision: "hecho",
    cierre_nota: null,
    creado_en: en("2026-12-08", "08:00"),
    cerrado_en: en("2026-12-09", "10:00"),
    cerrado_por: { id: "u1", nombre: "Dra. Prueba" },
    fotos: [],
    ...cambios,
  };
}

function adjunto(cambios: Partial<Adjunto>): Adjunto {
  return {
    id: "a",
    archivo_id: "f",
    estancia_id: "e",
    tipo: "estudio",
    modalidad: "rx",
    descripcion: "Rx de cadera",
    titulo: null,
    fecha: null,
    paginas: null,
    mime: "image/jpeg",
    bytes: 1000,
    subido_en: en("2026-12-10", "09:00"),
    creado_en: en("2026-12-10", "09:00"),
    version: 1,
    creado_por: { id: "u2", nombre: "Dr. Prueba Dos" },
    anulado_en: null,
    anulado_motivo: null,
    ...cambios,
  };
}

const labs: HistoricoCrudo = {
  estancia_id: "e",
  ingreso_en: en("2026-12-07", "22:00"),
  egreso_en: null,
  zona: ZONA,
  config: null,
  fijos: [
    {
      id: "f1",
      bateria_id: "b1",
      tomado_en: en("2026-12-08", "06:00"),
      con_hora: true,
      contexto: null,
      secuencia: 1,
      valores: { hb: 9.1, glucosa: 110 },
      pcr_unidad: null,
      anulado_en: null,
      anulado_motivo: null,
    },
    {
      id: "f2",
      bateria_id: "b2",
      tomado_en: en("2026-12-11", "06:00"),
      con_hora: true,
      contexto: null,
      secuencia: 1,
      valores: { hb: 11.2 },
      pcr_unidad: null,
      anulado_en: null,
      anulado_motivo: null,
    },
  ],
  otros: [],
  cirugias: [{ id: "c1", en: en("2026-12-09", "15:00"), texto: "Hemiartroplastia" }],
};

const datos: DatosHistorialPase = {
  historial: {
    protocolo: [
      renglon({ id: "abierto", estado: "abierto", cerrado_en: null, cierre_decision: null }),
      renglon({
        id: "anulado",
        estado: "cancelado",
        cierre_decision: "anulado",
        cerrado_en: en("2026-12-09", "11:00"),
      }),
    ],
    otros: [
      renglon({ id: "curacion" }),
      renglon({
        id: "na",
        estado: "cancelado",
        cierre_decision: "no_aplica",
        cierre_nota: "Se difirió",
        cerrado_en: en("2026-12-10", "13:00"),
      }),
      renglon({ id: "vpo", tipo: "vpo", descripcion: null, cerrado_en: en("2026-12-08", "17:00") }),
      // La batería b2 ya es el resultado de este pendiente: no se repite como toma suelta.
      renglon({
        id: "labs",
        tipo: "labs_tomados",
        descripcion: null,
        cerrado_en: en("2026-12-11", "07:00"),
        resultado: { labs: [{ bateria_id: "b2", tomado_en: en("2026-12-11", "06:00") }] },
      }),
    ],
  },
  adjuntos: [
    adjunto({ id: "suelto" }),
    adjunto({ id: "ligado", pendiente_id: "vpo" }),
    adjunto({ id: "anulado", anulado_en: en("2026-12-10", "10:00") }),
  ],
  labs,
  estados: [
    { estado: "recien_ingresado", desde: en("2026-12-07", "22:00"), motivo: null, manual: false },
    { estado: "programado", desde: en("2026-12-08", "19:00"), motivo: null, manual: true },
  ],
};

const armar = () =>
  armarHistorialPase(datos, {
    ingresoEn: en("2026-12-07", "22:00"),
    zona: ZONA,
    hoy: "2026-12-11",
  });

describe("historial del pase", () => {
  it("agrupa por día, lo más reciente arriba, con el día de estancia", () => {
    const dias = armar();
    expect(dias.map((d) => d.dia)).toEqual([
      "2026-12-11",
      "2026-12-10",
      "2026-12-09",
      "2026-12-08",
      "2026-12-07",
    ]);
    expect(dias[0]).toMatchObject({ etiqueta: "Hoy", numero: 5 });
    expect(dias[1].etiqueta).toBe("Ayer");
    expect(dias.at(-1)).toMatchObject({ numero: 1, ingreso: true });
    expect(dias.find((d) => d.dia === "2026-12-09")?.cirugia).toBe(true);
  });

  it("deja fuera lo abierto, lo anulado y la foto anulada; no repite lo ligado", () => {
    const claves = armar().flatMap((d) => d.entradas.map((e) => e.clave));
    expect(claves).not.toContain("p:abierto");
    expect(claves).not.toContain("p:anulado");
    expect(claves).not.toContain("a:anulado");
    // La foto de la VPO va con su pendiente; la toma b2, con el pendiente de BH.
    expect(claves).not.toContain("a:ligado");
    expect(claves.filter((c) => c.startsWith("l:"))).toHaveLength(1);
    expect(claves).toContain("a:suelto");
    expect(claves).toContain("q:c1");
  });

  it("dice «no aplica» apagado y el movimiento del estado, sin repetir el del ingreso", () => {
    const todas = armar().flatMap((d) => d.entradas);
    expect(todas.find((e) => e.clave === "p:na")).toMatchObject({
      noAplica: true,
      detalle: "No aplica · Se difirió",
    });
    const movs = todas.filter((e) => e.tipo === "mov").map((e) => e.titulo);
    expect(movs).toEqual(["Pasa a Programado", "Ingreso a piso"]);
  });

  it("marca la toma con valores fuera de rango", () => {
    const toma = armar()
      .flatMap((d) => d.entradas)
      .find((e) => e.toma);
    expect(toma?.fuera).toBe(true);
    expect(toma?.toma?.valores.map((v) => v.nombre)).toContain("Hemoglobina");
  });

  it("filtra por tipo y cuenta cada filtro", () => {
    const dias = armar();
    const c = cuentasPorFiltro(dias);
    expect(c.todo).toBe(dias.reduce((n, d) => n + d.entradas.length, 0));
    expect(c.val).toBe(1);
    expect(c.qx).toBe(3);
    const val = filtrarHistorial(dias, "val");
    expect(val).toHaveLength(1);
    expect(val[0].entradas[0].clave).toBe("p:vpo");
  });

  it("agrupa los pendientes por tipo", () => {
    expect(tipoDeRenglon("vpa")).toBe("val");
    expect(tipoDeRenglon("rx_control")).toBe("img");
    expect(tipoDeRenglon("labs_tomados")).toBe("lab");
    expect(tipoDeRenglon("otro")).toBe("pend");
  });

  it("nombra los días y cuenta el de estancia", () => {
    expect(etiquetaDia("2026-12-11", "2026-12-11")).toBe("Hoy");
    expect(etiquetaDia("2026-12-10", "2026-12-11")).toBe("Ayer");
    expect(etiquetaDia("2026-12-09", "2026-12-11")).toBe("mié 9 dic");
    expect(numeroDeDia("2026-12-07", "2026-12-07")).toBe(1);
    expect(numeroDeDia("2026-12-11", "2026-12-07")).toBe(5);
  });
});
