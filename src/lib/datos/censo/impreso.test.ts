import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createElement } from "react";
import { describe, expect, it } from "vitest";
import type { ClienteSupabase } from "@/lib/datos/cookies";
import type { CensoCrudo, FilaCenso, OcupacionCruda } from "@/lib/dominio/censo";
import { AHORA, filaPrueba, horasAntes } from "@/lib/dominio/censo/fixtura.test-util";
import { marcaDePie } from "@/lib/marca";
import { contextoVista, SIN_FILTROS_RAPIDOS } from "@/lib/dominio/censo/vista";
import { enOrdenDePantalla, ErrorImpreso, generarCensoImpreso } from "@/lib/servidor/censo-impreso";
import { PlantillaCenso } from "@/lib/pdf/plantillas/censo";
import { renderizarPDF } from "@/lib/pdf/renderizar";
import {
  compararCamas,
  datosDelImpreso,
  diaDe,
  ordenarPorCama,
  pacienteImpreso,
  textoGuardia,
} from "./impreso";
import { armarCenso } from "./lectura";

/** Texto del PDF con pdftotext (poppler-utils: en el CI se instala en el trabajo de pruebas). */
function textoPDF(pdf: Buffer): string[] {
  const dir = mkdtempSync(join(tmpdir(), "censo-impreso-"));
  try {
    const archivo = join(dir, "censo.pdf");
    writeFileSync(archivo, pdf);
    const texto = execFileSync("pdftotext", ["-layout", archivo, "-"], { encoding: "utf8" });
    return texto.split("\f").filter((h) => h.trim().length > 0);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

/** Primera hoja a 50 ppp en RGB (pdftoppm, formato PPM P6). */
function primeraHojaEnPixeles(pdf: Buffer) {
  const dir = mkdtempSync(join(tmpdir(), "censo-impreso-"));
  try {
    const archivo = join(dir, "censo.pdf");
    writeFileSync(archivo, pdf);
    const ppm = execFileSync("pdftoppm", ["-r", "50", "-f", "1", "-l", "1", archivo]);
    const cabecera = /^P6\s+(\d+)\s+(\d+)\s+255\s/.exec(ppm.subarray(0, 40).toString("latin1"));
    if (!cabecera) throw new Error("PPM inesperado");
    return {
      ancho: Number(cabecera[1]),
      alto: Number(cabecera[2]),
      pixeles: ppm.subarray(cabecera[0].length),
    };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

const SERVICIO = { id: "00000000-0000-4000-8000-00000000000a", nombre: "Ortopedia Prueba" };

function crudo(pacientes: FilaCenso[], ocupacion: Partial<OcupacionCruda> = {}): CensoCrudo {
  return {
    fecha_bitacora: "2026-11-29",
    desde: "2026-11-29T13:00:00Z",
    hasta: "2026-11-30T13:00:00Z",
    generado_en: AHORA.toISOString(),
    servicio: SERVICIO,
    config: {},
    ocupacion: {
      estancias_activas: pacientes.length,
      en_cama_ajena: 0,
      camas_censables: 30,
      porcentaje: null,
      ...ocupacion,
    },
    contadores_base: { ingresos: 3, egresos: 1, cirugias_realizadas: 1 },
    pacientes,
    egresos_del_dia: [],
    cirugias_dia_previo: [
      {
        cirugia_id: "cx-1",
        estancia_id: "e-3",
        paciente: "Paciente Prueba 03",
        cama: "2",
        estancia_activa: true,
        estado_paciente: "en_evolucion",
        planeada: "Osteosíntesis de radio distal",
        fue_la_planeada: true,
        realizada: null,
        cirujano: "Dr. Prueba Dos",
        sangrado_ml: 50,
        sangrado: "minimo",
        paciente_estable: true,
        entrada_quirofano: horasAntes(26),
        salida_quirofano: horasAntes(25),
        salida: null,
      },
    ],
  };
}

const fila = (n: number, cambios: Partial<FilaCenso> = {}): FilaCenso => {
  const base = filaPrueba();
  return filaPrueba({
    estancia_id: `e-${n}`,
    paciente: {
      ...base.paciente,
      id: `p-${n}`,
      nombre: `Paciente Prueba ${String(n).padStart(2, "0")}`,
      nss: `99000000${String(n).padStart(2, "0")}`,
      nss_completo: null,
    },
    ...cambios,
  });
};

/** Un censo variado: camas fuera de orden, sin cama, cama de otro servicio, grave, fuera… */
function censoVariado() {
  return armarCenso(
    crudo(
      [
        fila(1, {
          cama: "10",
          envio_tercer_nivel: { fecha: "2026-11-29T18:00:00+00:00", folio: "F-1" },
        }),
        fila(2, { cama: null, ingreso_en: horasAntes(5) }),
        fila(3, {
          cama: "2",
          diagnostico: {
            cie10: "s52.5",
            descripcion: "Fractura de radio",
            texto: "Fractura de radio distal",
            lado: "izquierdo",
          },
          comorbilidades: ["hipertension", "otra"],
          comorbilidad_otra: "EPOC",
          fuera: {
            id: "s-1",
            destino: "HGZ 1",
            motivo: "estudio",
            motivo_texto: null,
            salio_en: horasAntes(2),
            creado_en: horasAntes(2),
            cierre: null,
            cerrada_en: null,
            cierre_registrado_en: null,
            creado_por: null,
            cerrada_por: null,
          },
          cirugia: {
            id: "cx-1",
            estado: "realizada",
            entrada_quirofano: horasAntes(26),
            salida_quirofano: horasAntes(25),
            sangrado_ml: 50,
            procedimiento: "Osteosíntesis de radio distal",
            salida: null,
          },
        }),
        fila(4, {
          cama: "305-B",
          cama_ajena: true,
          via_ingreso: "otro_servicio",
          manejo_conjunto: {
            id: "mc-4",
            motivo: null,
            servicio: "Medicina interna",
            origen: "pasa",
            desde: horasAntes(40),
          },
        }),
        fila(5, { cama: "1", grave: true, grave_motivo: "Choque hipovolémico" }),
        fila(6, {
          cama: "3",
          pendientes: [
            {
              id: "pd-6",
              tipo: "programar_cirugia",
              descripcion: null,
              origen: "regla",
              datos: {},
              creado_en: horasAntes(10),
              anterior_id: null,
            },
            {
              id: "pd-7",
              tipo: "curacion",
              descripcion: null,
              origen: "manual",
              datos: {},
              creado_en: horasAntes(3),
              anterior_id: null,
            },
          ],
          programar: {
            pendiente_id: "pd-6",
            desde: horasAntes(10),
            condicion: "le_falta",
            motivos: [],
            ahora: { cumple: false, motivos: ["Laboratorios vencidos"] },
            listo_desde: null,
            le_falta_desde: horasAntes(9),
            detenciones: [],
          },
        }),
      ],
      {
        // Lo que da la base para estas filas (app.ocupacion_servicio, 0243): una ajena, una esperando.
        en_cama_ajena: 1,
        en_espera_cama: 1,
      },
    ),
    AHORA,
  );
}

describe("orden del impreso", () => {
  it("camas como las lee una persona; sin cama al final, por antigüedad", () => {
    expect(["10", "2", null, "1", "10-B", "3"].sort(compararCamas)).toEqual([
      "1",
      "2",
      "3",
      "10",
      "10-B",
      null,
    ]);
    const filas = ordenarPorCama([
      { cama: null, ingreso_en: horasAntes(1) },
      { cama: "12", ingreso_en: horasAntes(9) },
      { cama: null, ingreso_en: horasAntes(8) },
      { cama: "4", ingreso_en: horasAntes(2) },
    ]);
    expect(filas.map((f) => f.cama ?? f.ingreso_en)).toEqual([
      "4",
      "12",
      horasAntes(8),
      horasAntes(1),
    ]);
  });
});

describe("fechas del impreso", () => {
  it("fecha tal cual; instante (timestamptz) al día de la unidad; basura, null", () => {
    expect(diaDe("2026-11-28")).toBe("2026-11-28");
    expect(diaDe("2026-11-29T03:00:00+00:00")).toBe("2026-11-28");
    expect(diaDe("2026-11-29T18:00:00+00:00")).toBe("2026-11-29");
    expect(diaDe("no")).toBeNull();
    expect(diaDe(null)).toBeNull();
  });
});

describe("mapeo del censo al impreso", () => {
  const datos = datosDelImpreso(censoVariado(), {
    unidad: "Hospital Prueba",
    guardia: null,
    ahora: AHORA,
    leyenda: "DATOS DE PRUEBA",
  });
  const por = (id: string) => datos.pacientes.find((p) => p.id === id)!;

  it("lleva la hora del hospital del censo", () => {
    const de = (zonaHoraria: string | null) =>
      datosDelImpreso(
        { ...censoVariado(), zonaHoraria },
        { unidad: null, guardia: null, ahora: AHORA },
      ).zona;
    expect(de("America/Tijuana")).toBe("America/Tijuana");
    expect(de(null)).toBeNull();
  });

  it("todo el servicio, ordenado por cama, con encabezado de la sesión", () => {
    expect(datos.pacientes.map((p) => p.cama)).toEqual(["1", "2", "3", "10", "305-B", null]);
    expect(datos.membrete.unidad).toBe("Hospital Prueba");
    expect(datos.membrete.servicio).toBe("Ortopedia Prueba");
    expect(datos.fechaBitacora).toBe("2026-11-29");
    expect(datos.contadores).toMatchObject({
      hospitalizados: 6,
      enCamaAjena: 1,
      enEsperaDeCama: 1,
      graves: 1,
      ingresos: 3,
      egresos: 1,
      camas: 30,
    });
  });

  it("diagnóstico CÓDIGO - Complemento, comorbilidades legibles, fuera y cirugía", () => {
    const p = por("e-3");
    expect(p.diagnostico).toMatchObject({
      cie10: "s52.5",
      texto: "Fractura de radio distal",
      lado: "izquierdo",
    });
    expect(p.diagnostico.comorbilidades).toEqual(["HAS", "EPOC"]);
    expect(p.fuera).toMatch(/^Fuera · Estudio en HGZ 1 · desde \d{2}:\d{2}$/);
    expect(p.cirugia).toBe("Operado 28/11: Osteosíntesis de radio distal");
    expect(p.nss).toBe("9900000003");
    expect(p.ingreso).toBe("2026-11-28");
  });

  it("los estudios que no son básicos también van en la hoja (pedido 98)", () => {
    const p = {
      ...censoVariado().pacientes[0],
      labs_personalizados: {
        total: 1,
        ultimos: [
          { id: "x", nombre: "proBNP", valor: "1450", unidad: "pg/mL", tomado_en: horasAntes(1) },
        ],
      } as never,
    };
    expect(pacienteImpreso(p, AHORA).otrosLaboratorios).toMatchObject([
      { texto: "proBNP 1450 pg/mL", fuera: false },
    ]);
  });

  it("ingreso por completar: «Lado por confirmar» y «Tratante por elegir», también en la hoja", async () => {
    const censo = censoVariado();
    const p = {
      ...censo.pacientes[0],
      medico_tratante: null,
      faltan_ingreso: ["lado", "alergias", "tratante"] as const,
    };
    expect(pacienteImpreso(p, AHORA)).toMatchObject({
      medicoTratante: "Tratante por elegir",
      porCompletar: ["Lado por confirmar", "Tratante por elegir"],
    });
    // Sin tratante por otra razón, la celda sigue vacía como siempre.
    expect(pacienteImpreso({ ...p, faltan_ingreso: undefined }, AHORA)).toMatchObject({
      medicoTratante: null,
      porCompletar: [],
    });
    const hoja = datosDelImpreso(
      { ...censo, pacientes: [p] },
      { unidad: null, guardia: null, ahora: AHORA },
    );
    const texto = textoPDF(await renderizarPDF(createElement(PlantillaCenso, { datos: hoja })))
      .join(" ")
      .replace(/\s+/g, " ");
    expect(texto).toContain("Lado por confirmar.");
    expect(texto).toMatch(/Tratante por .*elegir/);
  });

  it("traslado a otra unidad con instante: se imprime su día", () => {
    expect(por("e-1").tercerNivel).toEqual({ fecha: "2026-11-29", folio: "F-1" });
  });

  it("cama de otro servicio con su servicio; sin cama queda sin espera (aún no hay dato)", () => {
    expect(por("e-4")).toMatchObject({
      camaAjena: true,
      otroServicio: "Medicina interna",
      cama: "305-B",
    });
    expect(por("e-2")).toMatchObject({ cama: null, camaAjena: false, espera: null });
  });

  it("esperando cama (0193) y fuera sin cama (0191): la celda de la cama lo dice", () => {
    const salida = {
      id: "s-9",
      destino: "HGZ 1",
      motivo: "estudio" as const,
      motivo_texto: null,
      salio_en: horasAntes(2),
      creado_en: horasAntes(2),
      cierre: null,
      cerrada_en: null,
      cierre_registrado_en: null,
      creado_por: null,
      cerrada_por: null,
      cama_liberada: "104",
    };
    const d = datosDelImpreso(
      armarCenso(
        crudo([
          fila(1, {
            cama: null,
            espera_cama: {
              id: "x",
              lugar: "urgencias",
              detalle: "Pasillo 1",
              desde: horasAntes(19),
            },
          }),
          fila(2, {
            cama: null,
            espera_cama: {
              id: "y",
              lugar: "recuperacion",
              detalle: null,
              desde: horasAntes(3),
              aproximada: true,
            },
          }),
          fila(3, { cama: null, fuera: salida }),
        ]),
        AHORA,
      ),
      { unidad: "Hospital Prueba", guardia: null, ahora: AHORA, leyenda: "DATOS DE PRUEBA" },
    );
    const de = (id: string) => d.pacientes.find((p) => p.id === id)!;
    expect(de("e-1").espera).toEqual({ lugar: "URG", detalle: "Pasillo 1", horas: 19 });
    // Llegada desconocida (0195): desde el ingreso, marcada aproximada ("~3 h" en la hoja).
    // Recuperación (0410): «REC». Llegada desconocida (0195): marcada aproximada ("~3 h").
    expect(de("e-2").espera).toEqual({ lugar: "REC", detalle: null, horas: 3, aproximada: true });
    expect(de("e-3")).toMatchObject({ espera: null, camaLiberada: "104" });
    expect(de("e-3").fuera).toMatch(/ · sin cama$/);
  });

  it("pendientes legibles; Programar cirugía dice qué le falta", () => {
    expect(por("e-6").pendientes).toEqual([
      "Programar cirugía (completar protocolo: Laboratorios vencidos)",
      "Curación",
    ]);
  });

  it("anexo: recomendaciones escritas de listos y programados, tal cual", () => {
    const vpa = {
      valoracion_id: "v",
      resultado: "apto_con_recomendaciones" as const,
      fecha: "2026-11-28",
      riesgo: null,
      nota: "Reservar 2 paquetes globulares",
    };
    const prog = {
      pendiente_id: "pp",
      desde: horasAntes(10),
      condicion: "listo" as const,
      motivos: [],
      ahora: { cumple: true, motivos: [] },
      listo_desde: null,
      le_falta_desde: null,
      detenciones: [],
    };
    const d = datosDelImpreso(
      armarCenso(
        crudo([
          filaPrueba({
            estancia_id: "r-1",
            cama: "7",
            programar: prog,
            valoraciones: { vpo: null, vpa },
          }),
          // Le falta algo: no va al anexo aunque tenga recomendaciones.
          filaPrueba({
            estancia_id: "r-2",
            cama: "8",
            programar: { ...prog, condicion: "le_falta" },
            valoraciones: { vpo: null, vpa },
          }),
          // Listo sin recomendaciones: tampoco.
          filaPrueba({ estancia_id: "r-3", cama: "9", programar: prog }),
        ]),
        AHORA,
      ),
      { unidad: null, guardia: null, ahora: AHORA },
    );
    expect(d.recomendaciones).toEqual([
      {
        id: "r-1",
        cama: "7",
        paciente: expect.any(String),
        situacion: "Listo para programar",
        lineas: ["VPA · Anestesiología · 28 nov: Reservar 2 paquetes globulares"],
      },
    ]);
  });

  it("prioritario del jefe (0380): aparte y primero, sin cambiar la rejilla; «del jefe» como uno más", () => {
    const pend = (id: string, tipo: "ecg" | "curacion", h: number) => ({
      id,
      tipo,
      descripcion: null,
      origen: "manual" as const,
      datos: {},
      creado_en: horasAntes(h),
      anterior_id: null,
    });
    const base = fila(1, { pendientes: [pend("x-a", "ecg", 5), pend("x-b", "curacion", 3)] });
    const b = base.pendientes[1];
    const prioritario = {
      id: "r1",
      pendienteId: b.id,
      estanciaId: base.estancia_id,
      cama: base.cama,
      paciente: base.paciente.nombre,
      tipo: b.tipo,
      descripcion: b.descripcion,
      datos: {},
      delJefe: false,
      nota: null,
      marcadaEn: horasAntes(1),
      marcadaPor: null,
      ronda: 1,
      para: null,
      paraMi: false,
      loTiene: null,
      loTengo: false,
      noSePudo: null,
      puedoActuar: false,
    };
    const d = datosDelImpreso(
      armarCenso(crudo([base]), AHORA, new Map(), new Map([[b.id, prioritario]])),
      { unidad: "Hospital Prueba", guardia: null, ahora: AHORA, leyenda: "DATOS DE PRUEBA" },
    );
    const p = d.pacientes[0];
    // El prioritario se queda en su lugar (i1: la celda lo marca sin cambiar el alto de la fila).
    expect(p.prioritarios).toHaveLength(1);
    expect(p.pendientes).toHaveLength(base.pendientes.length);
    expect(p.pendientes).toContain(p.prioritarios![0]);
  });

  it("guardia en una línea", () => {
    expect(textoGuardia(null)).toBeNull();
    expect(
      textoGuardia({
        instante: AHORA.toISOString(),
        configurada: true,
        actual: {
          dia: "2026-11-29",
          desde: "",
          hasta: "",
          guardia: { id: "g", nombre: "Guardia A", origen: "rotacion" },
          cubren: [
            { id: "r1", nombre: "Res. Uno", grado: "R2" },
            { id: "r2", nombre: "Res. Dos", grado: null },
          ],
          faltan: [{ id: "r3", nombre: "Res. Tres", grado: "R1", motivo: "vacaciones", hasta: "" }],
        },
        relevo: {} as never,
        entrega: null,
      }),
    ).toBe("Guardia A · Res. Uno (R2), Res. Dos · falta: Res. Tres");
  });
});

/** Cliente falso con lo que lee el impreso: censo, unidad, guardia y la bitácora de lecturas. */
function clienteFalso(
  censo: CensoCrudo,
  opciones: {
    errorCenso?: { code: string; message: string };
    errorBitacora?: boolean;
    /** Lo que devuelve app.fn_impreso_censo (0360): el estilo de la jefatura. */
    impreso?: unknown;
  } = {},
) {
  const rpcs: { nombre: string; args: Record<string, unknown> }[] = [];
  const cliente = {
    schema: () => ({
      rpc: async (nombre: string, args: Record<string, unknown> = {}) => {
        rpcs.push({ nombre, args });
        if (nombre === "censo_del_dia")
          return opciones.errorCenso
            ? { data: null, error: opciones.errorCenso }
            : { data: censo, error: null };
        if (nombre === "fn_impreso_censo") return { data: opciones.impreso ?? null, error: null };
        if (nombre === "registrar_lectura")
          return { data: null, error: opciones.errorBitacora ? { message: "falló" } : null };
        return { data: null, error: null }; // guardia_en: sin rotación
      },
    }),
    from: () => ({ select: async () => ({ data: [{ nombre: "Hospital Prueba" }], error: null }) }),
  } as unknown as ClienteSupabase;
  return { cliente, rpcs };
}

/** 45 pacientes con textos largos de verdad (varios renglones por fila). */
function censoGrande(): CensoCrudo {
  const filas = Array.from({ length: 45 }, (_, i) =>
    fila(i + 1, {
      cama: i % 9 === 8 ? null : String(100 + i),
      grave: i % 15 === 0,
      grave_motivo: i % 15 === 0 ? "Inestabilidad hemodinámica" : null,
      diagnostico: {
        cie10: "S72.0",
        descripcion: null,
        texto:
          "Fractura de cuello femoral izquierdo con desplazamiento, Garden IV, en paciente con osteoporosis",
      },
      comorbilidades: ["hipertension", "diabetes"],
      labs: {
        hb: {
          valor: 9.4,
          tomado_en: horasAntes(20),
          contexto: "prequirurgico",
          laboratorio_id: "l",
        },
        tp: {
          valor: 13.1,
          tomado_en: horasAntes(20),
          contexto: "prequirurgico",
          laboratorio_id: "l",
        },
        plaquetas: {
          valor: 210000,
          tomado_en: horasAntes(20),
          contexto: "prequirurgico",
          laboratorio_id: "l",
        },
        glucosa: {
          valor: 240,
          tomado_en: horasAntes(44),
          contexto: "control",
          laboratorio_id: "l",
        },
        tsh: null,
      },
      pendientes: [
        {
          id: `a${i}`,
          tipo: "ecg",
          descripcion: null,
          origen: "regla",
          datos: {},
          creado_en: horasAntes(5),
          anterior_id: null,
        },
        {
          id: `b${i}`,
          tipo: "otro",
          descripcion: "Valoración por medicina interna por descontrol glucémico",
          origen: "manual",
          datos: {},
          creado_en: horasAntes(5),
          anterior_id: null,
        },
      ],
    }),
  );
  return crudo(filas);
}

describe("generar el censo impreso (servidor)", () => {
  it("lee con la sesión, registra la exportación del servicio y dibuja; 45 pacientes en varias hojas", async () => {
    const { cliente, rpcs } = clienteFalso(censoGrande());
    const r = await generarCensoImpreso(cliente, undefined, AHORA);

    expect(rpcs.map((x) => x.nombre).sort()).toEqual([
      "altas_iniciadas_vigentes",
      "antecedentes_sin_contestar",
      "asignaciones_de_pendientes",
      "censo_del_dia",
      "demoras_de_alta",
      "donadores_de_pacientes",
      "estado_entrega",
      "fn_identidad",
      "fn_impreso_censo",
      "guardia_en",
      "hilos_de_valoracion",
      "ingresos_por_completar",
      "prioritarios",
      "registrar_lectura",
      "solicitudes_de_pendientes",
    ]);
    // Sin parámetros de servicio: la base lo toma de la sesión.
    expect(rpcs.find((x) => x.nombre === "censo_del_dia")!.args).toEqual({});
    expect(rpcs.find((x) => x.nombre === "registrar_lectura")!.args).toEqual({
      objeto_tipo: "censo_impreso",
      objeto_id: SERVICIO.id,
      accion: "exportar",
    });
    expect(r.archivo).toBe("censo-2026-11-29.pdf");
    expect(r.pacientes).toBe(45);
    expect(r.total).toBe(45);
    // Sin opciones en el pedido ni estilo de la jefatura: el de fábrica.
    expect(r.opciones).toEqual({
      estilo: "barra",
      color: "color",
      tamano: "compacto",
      papel: "carta",
      columnas: "pantalla",
      filtros: true,
      anexoRecomendaciones: true,
      filas: "grupos",
    });

    const hojas = textoPDF(r.pdf);
    expect(hojas.length).toBeGreaterThanOrEqual(2);
    expect(r.hojas).toBe(hojas.length);
    hojas.forEach((h, i) => {
      expect(h).toContain(`Hoja ${i + 1} de ${hojas.length}`);
      expect(h).toContain(marcaDePie());
    });
    const todo = hojas.join("\n");
    for (let n = 1; n <= 45; n++)
      expect(todo).toContain(`Paciente Prueba ${String(n).padStart(2, "0")}`);
    expect(todo).toContain("S72.0 - Fractura de cuello femoral izquierdo");
    expect(todo).toContain("Hospital Prueba");
    expect(todo).toContain("Ortopedia Prueba");
    expect(todo).toMatch(/Esperando cama · 5/);
    expect(todo).toContain("Graves · 3");
    expect(todo).toContain("DATOS DE PRUEBA");
    // Cada paciente aparece una sola vez: ninguna fila se parte ni se repite entre hojas.
    expect(todo.match(/Paciente Prueba 01\b/g)).toHaveLength(1);
  }, 60_000);

  it("imprime lo que está en pantalla: con filtros, la leyenda «Viendo N de M» y solo esas filas", async () => {
    const { cliente } = clienteFalso(censoGrande());
    // «Mi vista» con un filtro de columna (texto) y sin la columna de valoraciones.
    const r = await generarCensoImpreso(cliente, undefined, AHORA, {
      pestana: "mi_vista",
      rapidos: { busqueda: "", segmento: "todos", estado: null, medico: null },
      vista: {
        ocultas: ["valoraciones"],
        filtros: { nombre: { tipo: "texto", texto: "Prueba 07" } },
        ordenFilas: { clave: "dias", direccion: "desc" },
      },
    });
    expect(r.pacientes).toBe(1);
    const todo = textoPDF(r.pdf).join("\n");
    expect(todo).toContain("Mi vista");
    expect(todo).toContain("Viendo 1 de 45 pacientes");
    expect(todo).toContain("Nombre contiene «Prueba 07»");
    expect(todo).toContain("Paciente Prueba 07");
    expect(todo).not.toContain("Paciente Prueba 08");
    expect(todo).not.toContain("Valoraciones");

    // La oficial con una búsqueda: también lo dice; sin filtros no hay leyenda.
    const oficial = await generarCensoImpreso(
      clienteFalso(censoGrande()).cliente,
      undefined,
      AHORA,
      {
        pestana: "oficial",
        rapidos: { busqueda: "Prueba 1", segmento: "todos", estado: null, medico: null },
        vista: { filtros: { nombre: { tipo: "texto", texto: "no aplica en la oficial" } } },
      },
    );
    expect(oficial.pacientes).toBe(10);
    expect(textoPDF(oficial.pdf).join("\n")).toContain("Viendo 10 de 45 pacientes");
    const completo = await generarCensoImpreso(
      clienteFalso(censoGrande()).cliente,
      undefined,
      AHORA,
    );
    expect(textoPDF(completo.pdf).join("\n")).not.toContain("Viendo");
  }, 60_000);

  it("«Mis pacientes» con quien imprime (de la sesión) y sin las columnas colapsadas (2 dic)", async () => {
    const crudoMio = censoGrande();
    for (const f of crudoMio.pacientes.slice(0, 3))
      f.medico_tratante = { id: "yo", nombre: "Dra. Ana Cámara Ruiz" };
    const pedida = {
      pestana: "oficial",
      rapidos: { busqueda: "", segmento: "todos", estado: null, medico: null, mios: true },
      colapsadas: ["diagnostico"],
    };
    const r = await generarCensoImpreso(
      clienteFalso(crudoMio).cliente,
      undefined,
      AHORA,
      pedida,
      "yo",
    );
    expect(r.pacientes).toBe(3);
    const todo = textoPDF(r.pdf).join("\n");
    expect(todo).toContain("Viendo 3 de 45 pacientes");
    expect(todo).toContain("mis pacientes");
    // El diagnóstico estaba colapsado en pantalla: no sale en el papel.
    expect(todo).not.toContain("Garden IV");
    // Sin quien imprime (no viaja en el pedido), «Mis pacientes» no quita a nadie.
    const sinYo = await generarCensoImpreso(
      clienteFalso(crudoMio).cliente,
      undefined,
      AHORA,
      pedida,
    );
    expect(sinYo.pacientes).toBe(45);
  }, 60_000);

  /**
   * El costo de dibujar 45 pacientes, medido en TIEMPO DE CPU de este proceso, no en reloj de
   * pared: con la máquina cargada (otros procesos, otros trabajadores de vitest) el reloj de pared
   * crece con la espera en la cola del sistema y la prueba fallaba sin que el impreso fuera más
   * lento (10.3 s de pared con carga 15–35 en 4 núcleos; 12/12 en verde sola). El tiempo de CPU
   * solo cuenta lo que el impreso trabaja: si alguien lo vuelve 4× más caro (objetivo < 2 s en
   * local), falla igual con o sin carga. La primera corrida calienta fuentes y módulos y no cuenta.
   */
  it("dibujar 45 pacientes cuesta menos de 8 s de CPU (sin depender de la carga de la máquina)", async () => {
    const { cliente } = clienteFalso(censoGrande());
    await generarCensoImpreso(cliente, undefined, AHORA);
    const pared = performance.now();
    const cpu = process.cpuUsage();
    const r = await generarCensoImpreso(clienteFalso(censoGrande()).cliente, undefined, AHORA);
    const usado = process.cpuUsage(cpu);
    const msCpu = (usado.user + usado.system) / 1000;
    const msPared = performance.now() - pared;
    expect(r.pacientes).toBe(45);
    // Lo medido, para el reporte (no es aserción): la pared incluye la espera por la carga.
    console.info(
      `impreso 45 pacientes: ${Math.round(msCpu)} ms de CPU, ${Math.round(msPared)} ms de pared`,
    );
    expect(msCpu).toBeLessThan(8_000);
  }, 120_000);

  it("«Tinta» en escala de grises: ninguna tinta de color y sin bandas oscuras", async () => {
    const { cliente } = clienteFalso(
      crudo([
        fila(1, { estado: "listo_para_alta", grave: true, grave_motivo: "Sangrado activo" }),
        fila(2, { cama: "2", estado: "programado" }),
      ]),
    );
    const r = await generarCensoImpreso(cliente, undefined, AHORA, {
      pestana: "oficial",
      opciones: { estilo: "tinta", color: "grises" },
    });
    expect(textoPDF(r.pdf).join("")).toContain("Listo para alta");
    const { ancho, alto, pixeles } = primeraHojaEnPixeles(r.pdf);
    let color = 0;
    let oscuros = 0;
    for (let i = 0; i < ancho * alto * 3; i += 3) {
      const [rr, g, b] = [pixeles[i], pixeles[i + 1], pixeles[i + 2]];
      if (Math.max(rr, g, b) - Math.min(rr, g, b) > 24) color++;
      if (rr + g + b < 3 * 128) oscuros++;
    }
    expect(color).toBe(0);
    // Solo texto y rejilla fina: muy lejos de una banda o fila rellena.
    expect(oscuros / (ancho * alto)).toBeLessThan(0.06);
  }, 30_000);

  it("opciones del modal: el estilo de la jefatura de fábrica, listas cerradas y «sin filtros»", async () => {
    const jefatura = {
      servicio: { estilo: "banda", color: "grises", tamano: "normal" },
      mio: null,
      editable: true,
      jefe: false,
    };
    // GET (sin cuerpo): con lo que fijó el jefe.
    const get = await generarCensoImpreso(
      clienteFalso(censoGrande(), { impreso: jefatura }).cliente,
      undefined,
      AHORA,
    );
    expect(get.opciones).toMatchObject({ estilo: "banda", color: "grises", tamano: "normal" });
    // Lo desconocido vale lo de la jefatura; nada del pedido elige servicio ni pacientes.
    const raro = await generarCensoImpreso(
      clienteFalso(censoGrande(), { impreso: jefatura }).cliente,
      undefined,
      AHORA,
      {
        pestana: "oficial",
        rapidos: { busqueda: "Prueba 1", segmento: "todos", estado: null, medico: null },
        opciones: { estilo: "neón", tamano: "grande", columnas: "menos", servicio_id: "otro" },
      },
    );
    expect(raro.opciones).toEqual({
      estilo: "banda",
      color: "grises",
      tamano: "grande",
      papel: "carta",
      columnas: "menos",
      filtros: true,
      anexoRecomendaciones: true,
      filas: "grupos",
    });
    expect(raro.pacientes).toBe(10);
    expect(raro.total).toBe(45);
    const texto = textoPDF(raro.pdf).join("\n");
    expect(texto).toContain("Viendo 10 de 45 pacientes");
    // «Menos»: sin NSS ni valoraciones en el papel.
    expect(texto).not.toContain("Valoraciones");
    // «Sin filtros»: todos, sin leyenda de filtro.
    const todos = await generarCensoImpreso(clienteFalso(censoGrande()).cliente, undefined, AHORA, {
      pestana: "oficial",
      rapidos: { busqueda: "Prueba 1", segmento: "todos", estado: null, medico: null },
      opciones: { filtros: false },
    });
    expect(todos.pacientes).toBe(45);
    expect(textoPDF(todos.pdf).join("\n")).not.toContain("Viendo");
  }, 90_000);

  it("si la base niega el permiso, 403 sin PDF; si no se puede registrar, tampoco hay PDF", async () => {
    const sinPermiso = clienteFalso(crudo([]), { errorCenso: { code: "42501", message: "no" } });
    await expect(generarCensoImpreso(sinPermiso.cliente, undefined, AHORA)).rejects.toMatchObject({
      estado: 403,
    });
    expect(sinPermiso.rpcs.some((x) => x.nombre === "registrar_lectura")).toBe(false);

    const sinBitacora = clienteFalso(crudo([fila(1)]), { errorBitacora: true });
    const e = await generarCensoImpreso(sinBitacora.cliente, undefined, AHORA).catch((x) => x);
    expect(e).toBeInstanceOf(ErrorImpreso);
    expect(e.estado).toBe(500);
  }, 30_000);
});

// ── Filas: «como en pantalla» o «por grupos» (decisión del 3 dic, punto 3) ─────────────────

/** El censo grande con días de estancia variados (para ordenar por días). */
function censoGrandeConDias(): CensoCrudo {
  const c = censoGrande();
  return {
    ...c,
    pacientes: c.pacientes.map((f, i) => ({
      ...f,
      dias_estancia: (i * 7) % 13,
      // Los sin cama esperan cama desde horas distintas (no en el orden de la lista).
      espera_cama: f.cama
        ? null
        : {
            id: `w${i}`,
            lugar: "urgencias" as const,
            detalle: null,
            desde: horasAntes(((i * 5) % 11) + 1),
          },
    })),
  };
}

/** Los «Paciente Prueba NN» del PDF en el orden en que salen (una vez cada uno). */
function nombresEnOrden(pdf: Buffer): string[] {
  // Hasta la tabla de cirugías del día previo (lleva nombres de pacientes).
  return (
    textoPDF(pdf)
      .map((h) => h.split(/Cirugías realizadas/)[0])
      .join("\n")
      .match(/Paciente Prueba \d{2}\b/g) ?? []
  );
}

/** Los números de la columna «#» del PDF, hoja por hoja, de arriba abajo (pdftotext -bbox). */
function numerosDeFila(pdf: Buffer): number[] {
  const dir = mkdtempSync(join(tmpdir(), "censo-impreso-"));
  try {
    const archivo = join(dir, "censo.pdf");
    writeFileSync(archivo, pdf);
    const html = execFileSync("pdftotext", ["-bbox", archivo, "-"], { encoding: "utf8" });
    return html
      .split("<page ")
      .slice(1)
      .flatMap((pag) => {
        const palabras = [
          ...pag.matchAll(
            /<word xMin="([\d.]+)" yMin="([\d.]+)" xMax="([\d.]+)" yMax="[\d.]+">([^<]*)<\/word>/g,
          ),
        ].map((m) => ({ x0: Number(m[1]), y: Number(m[2]), x1: Number(m[3]), t: m[4] }));
        // El «#» del encabezado de la tabla: en el renglón de «Cama».
        const cama = palabras.find((w) => w.t === "Cama");
        const gato = palabras.find((w) => w.t === "#" && cama && Math.abs(w.y - cama.y) < 3);
        if (!gato) return [];
        // La tabla de cirugías del día previo, abajo (la cabecera también dice «Cirugías»).
        const fin = palabras.find((w) => w.t === "Cirugías" && w.y > gato.y)?.y ?? Infinity;
        return palabras
          .filter(
            (w) =>
              w.y > gato.y &&
              w.y < fin &&
              /^\d+$/.test(w.t) &&
              w.x0 < gato.x1 + 6 &&
              w.x1 > gato.x0 - 8,
          )
          .sort((a, b) => a.y - b.y)
          .map((w) => Number(w.t));
      });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

/** Lo que la pantalla muestra, con las mismas funciones (aplicarPresentacion y su orden). */
function ordenDePantalla(
  crudoCenso: CensoCrudo,
  rapidos: typeof SIN_FILTROS_RAPIDOS,
  filtros: Parameters<typeof enOrdenDePantalla>[2],
  orden: Parameters<typeof enOrdenDePantalla>[3],
): string[] {
  const pacientes = armarCenso(crudoCenso, AHORA).pacientes;
  return enOrdenDePantalla(pacientes, rapidos, filtros, orden, contextoVista(pacientes)).map(
    (p) => p.paciente.nombre,
  );
}

describe("filas del impreso: como en pantalla o por grupos (3 dic, punto 3)", () => {
  const rapidos = { busqueda: "", segmento: "todos", estado: null, medico: null } as const;
  for (const orden of [
    { clave: "cama", direccion: "asc" },
    { clave: "dias", direccion: "desc" },
    { clave: "nombre", direccion: "asc" },
  ] as const)
    it(`«Mi vista» por ${orden.clave} ${orden.direccion}: una sola lista en el orden de la pantalla`, async () => {
      const c = censoGrandeConDias();
      const r = await generarCensoImpreso(clienteFalso(c).cliente, undefined, AHORA, {
        pestana: "mi_vista",
        rapidos,
        vista: { ordenFilas: orden },
      });
      // Sin elección: en «Mi vista» abre como en pantalla.
      expect(r.opciones.filas).toBe("pantalla");
      const todo = textoPDF(r.pdf).join("\n");
      expect(todo).not.toMatch(/Graves ·|En piso ·|Esperando cama ·|A cargo, en cama de otro/);
      expect(todo).toContain(
        `Por ${orden.clave === "dias" ? "días (descendente)" : orden.clave} · 45`,
      );
      expect(nombresEnOrden(r.pdf)).toEqual(
        ordenDePantalla(c, { ...SIN_FILTROS_RAPIDOS, ...rapidos }, {}, orden),
      );
    }, 60_000);

  it("numerada de corrido y la fila grave conserva su marca (cama invertida, «GRAVE:»)", async () => {
    const c = censoGrandeConDias();
    const r = await generarCensoImpreso(clienteFalso(c).cliente, undefined, AHORA, {
      pestana: "mi_vista",
      rapidos,
      // Con la columna «#» (apagada de fábrica) a la vista.
      vista: { ordenFilas: { clave: "cama", direccion: "asc" }, ocultas: [] },
      opciones: { estilo: "barra", filas: "pantalla" },
    });
    const todo = textoPDF(r.pdf).join("\n");
    // Los graves (pacientes 01, 16 y 31) salen donde los pone el orden, con su motivo.
    expect(todo.match(/GRAVE: Inestabilidad hemodinámica/g)).toHaveLength(3);
    expect(todo).toContain("Graves");
    // La columna «#» numera de corrido 1..45, de arriba abajo y de hoja en hoja.
    expect(numerosDeFila(r.pdf)).toEqual(Array.from({ length: 45 }, (_, k) => k + 1));
    expect(nombresEnOrden(r.pdf)).toEqual(
      ordenDePantalla(
        c,
        { ...SIN_FILTROS_RAPIDOS, ...rapidos },
        {},
        {
          clave: "cama",
          direccion: "asc",
        },
      ),
    );
  }, 60_000);

  it("con filtro: «Viendo N de M» y el orden de la pantalla; «En espera de cama» por tiempo de espera", async () => {
    const c = censoGrandeConDias();
    const filtros = { nombre: { tipo: "texto", texto: "Prueba 1" } } as const;
    const r = await generarCensoImpreso(clienteFalso(c).cliente, undefined, AHORA, {
      pestana: "mi_vista",
      rapidos,
      vista: { filtros, ordenFilas: { clave: "dias", direccion: "desc" } },
    });
    expect(r.pacientes).toBe(10);
    expect(textoPDF(r.pdf).join("\n")).toContain("Viendo 10 de 45 pacientes");
    expect(nombresEnOrden(r.pdf)).toEqual(
      ordenDePantalla(c, { ...SIN_FILTROS_RAPIDOS, ...rapidos }, filtros, {
        clave: "dias",
        direccion: "desc",
      }),
    );
    // El filtro rápido «En espera de cama» sin orden propio: quien lleva más tiempo, primero.
    const espera = { ...rapidos, estado: "espera" } as const;
    const e = await generarCensoImpreso(clienteFalso(c).cliente, undefined, AHORA, {
      pestana: "mi_vista",
      rapidos: espera,
      vista: { ordenFilas: null },
    });
    expect(e.pacientes).toBeGreaterThan(0);
    expect(textoPDF(e.pdf).join("\n")).toContain(`Como en pantalla · ${e.pacientes}`);
    expect(nombresEnOrden(e.pdf)).toEqual(
      ordenDePantalla(c, { ...SIN_FILTROS_RAPIDOS, ...espera }, {}, null),
    );
  }, 60_000);

  it("«Por grupos» conserva los grupos (Mi vista y Oficial); la oficial abre por grupos", async () => {
    const c = censoGrandeConDias();
    const grupos = await generarCensoImpreso(clienteFalso(c).cliente, undefined, AHORA, {
      pestana: "mi_vista",
      rapidos,
      vista: { ordenFilas: { clave: "cama", direccion: "asc" } },
      opciones: { filas: "grupos" },
    });
    expect(grupos.opciones.filas).toBe("grupos");
    const t = textoPDF(grupos.pdf).join("\n");
    expect(t).toContain("Graves · 3");
    expect(t).toMatch(/Esperando cama · 5/);
    const oficial = await generarCensoImpreso(clienteFalso(c).cliente, undefined, AHORA, {
      pestana: "oficial",
      rapidos,
    });
    expect(oficial.opciones.filas).toBe("grupos");
    expect(textoPDF(oficial.pdf).join("\n")).toContain("Graves · 3");
    // La oficial «como en pantalla»: la tabla abre por estado (graves primero).
    const oficialPantalla = await generarCensoImpreso(clienteFalso(c).cliente, undefined, AHORA, {
      pestana: "oficial",
      rapidos,
      opciones: { filas: "pantalla" },
    });
    expect(textoPDF(oficialPantalla.pdf).join("\n")).toContain("Por estado · 45");
    expect(nombresEnOrden(oficialPantalla.pdf)).toEqual(
      ordenDePantalla(
        c,
        { ...SIN_FILTROS_RAPIDOS, ...rapidos },
        {},
        {
          clave: "estado",
          direccion: "asc",
        },
      ),
    );
    // Lo último de la persona en esa pestaña manda sobre lo de la pestaña.
    const recordado = await generarCensoImpreso(
      clienteFalso(c, { impreso: { filas: { oficial: "pantalla" } } }).cliente,
      undefined,
      AHORA,
      { pestana: "oficial", rapidos },
    );
    expect(recordado.opciones.filas).toBe("pantalla");
    // Valores inventados: lo de la pestaña.
    const raro = await generarCensoImpreso(clienteFalso(c).cliente, undefined, AHORA, {
      pestana: "mi_vista",
      rapidos,
      vista: { ordenFilas: null },
      opciones: { filas: "todas" },
    });
    expect(raro.opciones.filas).toBe("pantalla");
  }, 120_000);
});

describe("costura l1 × k1 × j1: espera cama con el protocolo incompleto", () => {
  it("«Completar protocolo» (con la marca «Recién ingresado», 0580), en su grupo «Esperando cama» y al final por cama", async () => {
    const c = crudo([
      fila(1, {
        cama: "101",
        ingreso_en: horasAntes(2),
        estado_desde: horasAntes(2),
      }),
      fila(2, {
        cama: null,
        ingreso_en: horasAntes(14),
        estado_desde: horasAntes(14),
        espera_cama: { id: "w", lugar: "urgencias", detalle: "Camilla 4", desde: horasAntes(14) },
      }),
      fila(3, { cama: "102", ingreso_en: horasAntes(13), estado_desde: horasAntes(13) }),
    ]);
    const d = datosDelImpreso(armarCenso(c, AHORA), {
      unidad: "Hospital Prueba",
      guardia: null,
      ahora: AHORA,
      leyenda: "DATOS DE PRUEBA",
    });
    const de = (id: string) => d.pacientes.find((p) => p.id === id)!;
    // El estado guardado «recién ingresado» se muestra como «Completar protocolo»; lo reciente lo
    // dice la marca (hasta las 07:00 del día de guardia siguiente).
    expect(de("e-1").estado).toBe("en_protocolo");
    expect(de("e-1").recienIngresado).toBe(true);
    expect(de("e-2").estado).toBe("en_protocolo");
    expect(de("e-2").espera).toEqual({ lugar: "URG", detalle: "Camilla 4", horas: 14 });
    expect(de("e-3").estado).toBe("en_protocolo");

    // Por grupos: el paciente que espera cama sigue en «Esperando cama», con su estado nuevo.
    const grupos = await generarCensoImpreso(clienteFalso(c).cliente, undefined, AHORA, {
      pestana: "oficial",
      rapidos: SIN_FILTROS_RAPIDOS,
      opciones: { filas: "grupos" },
    });
    const texto = textoPDF(grupos.pdf).join("\n");
    // Del título del grupo a la tabla de cirugías: solo ese grupo (la celda parte renglón).
    const enGrupo = texto.slice(
      texto.indexOf("Esperando cama · 1"),
      texto.indexOf("Cirugías realizadas"),
    );
    expect(texto).toContain("En piso · 2");
    expect(enGrupo).toContain("Paciente Prueba 02");
    expect(enGrupo).toMatch(/Completar[\s\S]*protocolo/);
    expect(texto).toMatch(/Recién[\s\S]*ingresado/);

    // Como en pantalla, «Mi vista» por cama (asc y desc): quien espera cama, siempre al final.
    for (const direccion of ["asc", "desc"] as const) {
      const r = await generarCensoImpreso(clienteFalso(c).cliente, undefined, AHORA, {
        pestana: "mi_vista",
        rapidos: SIN_FILTROS_RAPIDOS,
        vista: { ordenFilas: { clave: "cama", direccion } },
        opciones: { filas: "pantalla" },
      });
      const t = textoPDF(r.pdf).join("\n");
      const orden = ["01", "02", "03"]
        .map((n) => ({ n, en: t.indexOf(`Paciente Prueba ${n}`) }))
        .sort((a, b) => a.en - b.en)
        .map((x) => x.n);
      expect(orden).toEqual(direccion === "asc" ? ["01", "03", "02"] : ["03", "01", "02"]);
      expect(t).not.toContain("Esperando cama ·");
    }
  }, 60_000);
});
