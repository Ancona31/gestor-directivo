import { describe, expect, it } from "vitest";
import { ZONA_HORARIA } from "@/lib/dominio/fechas";
import type { Adjunto, RenglonHistorial } from "@/lib/dominio/censo";
import {
  armarHistorialPase,
  cuentasPorFiltro,
  etiquetaDia,
  filtrarHistorial,
  leerPaginaHistorial,
  numeroDeDia,
  tipoDeRenglon,
  unirPaginas,
  type EntradaCruda,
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

describe("lo que se hizo y se deshizo", () => {
  const deshecho = (r: Partial<RenglonHistorial>) =>
    armarHistorialPase(
      [
        {
          clase: "pendiente",
          clave: "p:r",
          en: en("2026-12-09", "10:00"),
          renglon: renglon({
            se_deshizo: { por: { id: "u1", nombre: "Dra. Prueba" }, en: en("2026-12-09", "10:02") },
            ...r,
          }),
        },
      ],
      {
        ingresoEn: en("2026-12-08", "08:00"),
        zona: ZONA,
        hoy: "2026-12-09",
        ultimoPase: en("2026-12-09", "08:00"),
      },
    )[0].entradas[0];
  it("lo dice, apagado, sin resultado y sin contar como nuevo", () => {
    expect(deshecho({})).toMatchObject({
      detalle: "Se hizo y se deshizo",
      noAplica: true,
      fuera: false,
      fotos: 0,
    });
    expect(deshecho({}).nuevo).toBeUndefined();
    expect(deshecho({ estado: "cancelado", cierre_decision: "no_aplica" }).detalle).toBe(
      "Se marcó «No aplica» y se deshizo",
    );
  });
});

const toma = (id: string, tomado: string, valores: Record<string, number>): EntradaCruda => ({
  clase: "toma",
  clave: `l:${id}`,
  en: tomado,
  toma: id,
  por: "Dr. Prueba Captura",
  fijos: [
    {
      id: `f-${id}`,
      bateria_id: id,
      tomado_en: tomado,
      con_hora: true,
      contexto: null,
      secuencia: 1,
      valores,
      pcr_unidad: null,
      anulado_en: null,
      anulado_motivo: null,
    },
  ],
  otros: [],
});

const pend = (r: RenglonHistorial): EntradaCruda => ({
  clase: "pendiente",
  clave: `p:${r.id}`,
  en: r.cerrado_en ?? "",
  renglon: r,
});

// Lo que devuelve app.historial_de_estancia (1001), ya sin lo abierto ni lo anulado.
const crudas: EntradaCruda[] = [
  pend(
    renglon({
      id: "curacion",
      creado_por: { id: "u3", nombre: "Dr. Prueba Pidió" },
    }),
  ),
  pend(
    renglon({
      id: "na",
      estado: "cancelado",
      cierre_decision: "no_aplica",
      cierre_nota: "Se difirió",
      cerrado_en: en("2026-12-10", "13:00"),
    }),
  ),
  pend(
    renglon({ id: "vpo", tipo: "vpo", descripcion: null, cerrado_en: en("2026-12-08", "17:00") }),
  ),
  {
    clase: "adjunto",
    clave: "a:suelto",
    en: en("2026-12-10", "09:00"),
    adjunto: adjunto({ id: "suelto" }),
  },
  toma("b1", en("2026-12-08", "06:00"), { hb: 9.1, glucosa: 110 }),
  {
    clase: "cirugia",
    clave: "q:c1",
    en: en("2026-12-09", "15:00"),
    texto: "Hemiartroplastia",
    cirujano: "Dr. Prueba Cirujano",
    por: "Dr. Prueba Cirujano",
  },
  {
    clase: "valoracion",
    clave: "v:v1",
    en: en("2026-12-11", "08:00"),
    tipo: "vpa",
    resultado: "no_apto",
    nota: "Hb baja",
    por: "Dra. Prueba",
  },
  {
    clase: "movimiento",
    clave: "m:ingreso",
    en: en("2026-12-07", "22:00"),
    que: "ingreso",
    cama: "301",
  },
  {
    clase: "movimiento",
    clave: "m:estado:1",
    en: en("2026-12-08", "19:00"),
    que: "estado",
    estado: "programado",
    manual: true,
  },
  {
    clase: "movimiento",
    clave: "m:egreso",
    en: en("2026-12-11", "10:00"),
    que: "egreso",
    tipo: "alta",
  },
  { clase: "desconocida", clave: "x:1", en: en("2026-12-11", "10:00") },
];

const armar = (ultimoPase: string | null = null) =>
  armarHistorialPase(crudas, {
    ingresoEn: en("2026-12-07", "22:00"),
    zona: ZONA,
    hoy: "2026-12-11",
    config: null,
    ultimoPase,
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

  it("traduce cada clase: pendiente con quién lo pidió, estudio, toma, valoración, cirugía", () => {
    const todas = armar().flatMap((d) => d.entradas);
    const claves = todas.map((e) => e.clave);
    expect(claves).toContain("a:suelto");
    expect(claves).toContain("q:c1");
    expect(claves).not.toContain("x:1");
    expect(todas.find((e) => e.clave === "p:curacion")).toMatchObject({
      tipo: "pend",
      por: "Dra. Prueba",
      pidio: "Dr. Prueba Pidió",
    });
    expect(todas.find((e) => e.clave === "v:v1")).toMatchObject({
      tipo: "val",
      titulo: "VPA",
      fuera: true,
      detalle: "No apto · Hb baja",
    });
    expect(todas.find((e) => e.clave === "q:c1")).toMatchObject({
      tipo: "qx",
      titulo: "Cirugía: Hemiartroplastia",
      detalle: "Operó Dr. Prueba Cirujano",
    });
  });

  it("la suspensión dice su motivo en palabras, no la clave (1475)", () => {
    const de = (causa: string, detalle: string | null = null) =>
      armarHistorialPase(
        [
          {
            clase: "suspension",
            clave: "s:1",
            en: en("2026-12-10"),
            causa,
            detalle,
            texto: "Clavo",
          },
        ],
        {
          ingresoEn: en("2026-12-07"),
          zona: ZONA,
          hoy: "2026-12-11",
          config: null,
          ultimoPase: null,
        },
      ).flatMap((d) => d.entradas)[0].detalle;
    expect(de("egreso_traslado")).toMatch(/traslado a otra unidad/);
    expect(de("egreso_otra", "Se va a su pueblo")).toMatch(/· Se va a su pueblo$/);
    expect(de("falta_insumos")).not.toContain("_");
    expect(de("clave_que_no_existe")).toBe("clave_que_no_existe");
  });

  it("la que canceló el egreso se lee cancelada, no suspendida (1529)", () => {
    const de = (tipo: string, texto: string | null = "Clavo") =>
      armarHistorialPase(
        [
          {
            clase: "suspension",
            clave: "s:1",
            en: en("2026-12-10"),
            tipo,
            causa: "egreso_no_quiere",
            detalle: null,
            texto,
          },
        ],
        {
          ingresoEn: en("2026-12-07"),
          zona: ZONA,
          hoy: "2026-12-11",
          config: null,
          ultimoPase: null,
        },
      ).flatMap((d) => d.entradas)[0].titulo;
    expect(de("cancelada")).toBe("Se canceló: Clavo");
    expect(de("suspendida")).toBe("Se suspendió: Clavo");
    expect(de("cancelada", null)).toBe("Cirugía cancelada");
  });

  it("dice «no aplica» apagado y los movimientos", () => {
    const todas = armar().flatMap((d) => d.entradas);
    expect(todas.find((e) => e.clave === "p:na")).toMatchObject({
      noAplica: true,
      detalle: "No aplica · Se difirió",
    });
    const movs = todas.filter((e) => e.tipo === "mov").map((e) => e.titulo);
    expect(movs).toEqual(["Egreso: Alta", "Pasa a Programado", "Ingreso a piso"]);
    expect(todas.find((e) => e.clave === "m:ingreso")?.detalle).toContain("Cama 301");
  });

  it("marca la toma con valores fuera de rango y quién la capturó", () => {
    const t = armar()
      .flatMap((d) => d.entradas)
      .find((e) => e.toma);
    expect(t?.fuera).toBe(true);
    expect(t?.por).toBe("Dr. Prueba Captura");
    expect(t?.toma?.valores.map((v) => v.nombre)).toContain("Hemoglobina");
  });

  it("marca lo nuevo desde el último pase", () => {
    const nuevas = armar(en("2026-12-10", "12:00"))
      .flatMap((d) => d.entradas)
      .filter((e) => e.nuevo)
      .map((e) => e.clave);
    expect(nuevas.sort()).toEqual(["m:egreso", "p:na", "v:v1"]);
    expect(armar().some((d) => d.entradas.some((e) => e.nuevo))).toBe(false);
  });

  it("filtra por tipo y cuenta cada filtro", () => {
    const dias = armar();
    const c = cuentasPorFiltro(dias);
    expect(c.todo).toBe(dias.reduce((n, d) => n + d.entradas.length, 0));
    expect(c.val).toBe(2);
    expect(c.qx).toBe(4);
    const val = filtrarHistorial(dias, "val");
    expect(val.flatMap((d) => d.entradas.map((e) => e.clave))).toEqual(["v:v1", "p:vpo"]);
  });

  it("lee la página de la base y junta páginas sin repetir ni saltar", () => {
    const p = leerPaginaHistorial({
      entradas: [
        { clase: "movimiento", clave: "m:ingreso", en: "2026-12-07T10:00:00Z" },
        { nada: 1 },
      ],
      siguiente: "2026-12-07T10:00:00Z",
      ingreso_en: "2026-12-07T10:00:00Z",
      ultimo_pase: { desde: "2026-12-08T10:00:00Z" },
    });
    expect(p.entradas).toHaveLength(1);
    expect(p).toMatchObject({
      siguiente: "2026-12-07T10:00:00Z",
      ultimoPase: "2026-12-08T10:00:00Z",
    });
    expect(leerPaginaHistorial(null)).toMatchObject({ entradas: [], siguiente: null });
    const e = (clave: string, h: number): EntradaCruda => ({
      clase: "movimiento",
      clave,
      en: new Date(Date.UTC(2026, 11, 10, h)).toISOString(),
    });
    const primera = [e("c", 9), e("b", 8)];
    const segunda = [e("a", 7)];
    const juntas = unirPaginas(primera, segunda, { primera: false });
    expect(juntas.map((x) => x.clave)).toEqual(["c", "b", "a"]);
    // La relectura de la primera página (llegó «d» y «b» cambió) sustituye lo suyo y deja lo viejo.
    const relectura = unirPaginas(juntas, [e("d", 10), e("c", 9), e("b", 8)], { primera: true });
    expect(relectura.map((x) => x.clave)).toEqual(["d", "c", "b", "a"]);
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
