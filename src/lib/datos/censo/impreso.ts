/**
 * Del censo del día (lo mismo que ve la pantalla, con la RLS de quien lo pide) al contrato del
 * censo impreso (`DatosCenso`, src/lib/pdf/plantillas/censo-datos.ts). Puro: la ruta del PDF
 * lee, esto traduce y la plantilla pinta.
 *
 * Reglas del impreso (especificación §15 y referencia del impreso):
 * - TODO el servicio, sin importar los filtros de la pantalla, ordenado por cama (como el censo en
 *   papel); los que no tienen cama al final, por antigüedad de ingreso. La plantilla los agrupa
 *   (graves, en piso, en cama de otro servicio, en espera de cama) conservando este orden.
 * - Diagnóstico `CÓDIGO - Complemento` (formatoDiagnostico), con el lado si el texto no lo dice.
 * - Fuera de la unidad con la marca única de la pantalla (`textoFuera`).
 * - "Programar cirugía" dice si está listo (y lo que lo detiene sin sacarlo) o qué le falta.
 * - Anexo al final: las recomendaciones escritas de listos y programados (entrega 1).
 */
import type { PacienteDelCenso, CensoDelDia } from "./lectura";
import { ETIQUETA_PENDIENTE } from "@/lib/dominio/censo/etiquetas";
import { formatoProcedimiento } from "@/lib/dominio/censo/diagnostico";
import {
  avisosDelIngreso,
  faltanDelIngreso,
  TRATANTE_POR_ELEGIR,
} from "@/lib/dominio/censo/por-completar";
import {
  estadoProgramar,
  leyendasDeListo,
  recomendacionesDeFila,
} from "@/lib/dominio/censo/recomendaciones";
import { abreviaturaEspera, detalleEspera, lugarDe } from "@/lib/dominio/censo/espera";
import { fueraSinCama, textoFuera } from "@/lib/dominio/censo/fuera";
import { camaAjena } from "@/lib/dominio/censo/reglas";
import { medicoCorto, nombresCortosMedicos } from "@/lib/dominio/censo/medicos";
import { fechaEnZona, fechaMerida } from "@/lib/dominio/fechas";
import { MEMBRETE_CENSO_FABRICA, type MembreteCenso } from "@/lib/pdf/membrete-censo";
import type {
  CirugiaDiaPrevio,
  DatosCenso,
  EstudioImagen,
  MedicionLab,
  PacienteCenso,
  RecomendacionCenso,
  TipoSangre,
  ValoracionCenso,
} from "@/lib/pdf/plantillas/censo-datos";
import type { GuardiaEn } from "@/lib/datos/guardias";
import { labsNoBasicos } from "@/lib/dominio/censo";
import type { ConfigLabs } from "@/lib/dominio/historico-labs";
import type { MedicionLab as MedicionVigente, ValoracionVigente } from "@/lib/dominio/censo";

export interface ContextoImpreso {
  /** Nombre de la unidad médica (RLS: solo la de la sesión); null si no se pudo leer. */
  unidad: string | null;
  guardia: GuardiaEn | null;
  /** Instante de generación. */
  ahora: Date;
  /** Leyenda en cada hoja ("DATOS DE PRUEBA"). */
  leyenda?: string | null;
  /**
   * false: los pacientes ya vienen en el orden de la pantalla («Mi vista» ordenada por una
   * columna); por omisión, por cama como el censo en papel.
   */
  ordenarPorCama?: boolean;
  /** «Viendo 8 de 30 pacientes · filtros: …» si el impreso no es todo el piso (punto 18). */
  filtro?: string | null;
  /** «Mi vista» cuando no es la oficial; null en la oficial. */
  vista?: string | null;
  /** Nombres cortos de los médicos, calculados con TODO el censo (no solo lo filtrado). */
  medicos?: ReadonlyMap<string, string>;
  /** Color de la cabecera (#RRGGBB); por omisión, el del membrete de fábrica. */
  colorCabecera?: string;
  /**
   * Identidad de la unidad (0390): renglones de la institución, delegación, unidad, servicio y
   * logos ya listos para el PDF. Sin ella, el membrete neutro de fábrica.
   */
  identidad?: Pick<
    MembreteCenso,
    "titulos" | "organo" | "unidad" | "servicio" | "imagenIzquierda" | "imagenDerecha"
  > | null;
}

const COMORBILIDAD: Record<string, string> = {
  hipertension: "HAS",
  diabetes: "DM2",
  tiroides: "Tiroides",
  cardiopatia: "Cardiopatía",
};

const SANGRE = new Set(["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"]);
const IMAGEN = new Set<EstudioImagen>(["radiografia", "tac", "rm"]);

/** Compara camas como las lee una persona: "2" < "10" < "10-B"; sin cama al final. */
export function compararCamas(a: string | null, b: string | null): number {
  if (a === b) return 0;
  if (a === null) return 1;
  if (b === null) return -1;
  return a.localeCompare(b, "es", { numeric: true, sensitivity: "base" });
}

/** El orden del impreso: por cama; sin cama, del ingreso más antiguo al más nuevo. */
export function ordenarPorCama<T extends Pick<PacienteDelCenso, "cama" | "ingreso_en">>(
  filas: readonly T[],
): T[] {
  return [...filas].sort(
    (a, b) => compararCamas(a.cama, b.cama) || Date.parse(a.ingreso_en) - Date.parse(b.ingreso_en),
  );
}

/**
 * AAAA-MM-DD del calendario de la unidad para lo que la plantilla imprime como fecha: unos campos
 * llegan como fecha (valoraciones) y otros como instante (traslado a otra unidad, timestamptz).
 */
export function diaDe(valor: string | null | undefined): string | null {
  if (!valor) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(valor)) return valor;
  const t = new Date(valor);
  return Number.isNaN(t.getTime()) ? null : fechaMerida(t);
}

function lab(m: MedicionVigente | null | undefined, zona?: string | null): MedicionLab | null {
  return m ? { valor: m.valor, fecha: fechaEnZona(new Date(m.tomado_en), zona) } : null;
}

/**
 * La glucosa con su banda (0711), con la configuración del servicio: la misma alerta que pinta la
 * pantalla (`alertasLab`). Solo la glucosa lleva nivel; los demás siguen con sus cortes de siempre.
 */
function glucosa(p: PacienteDelCenso, zona?: string | null): MedicionLab | null {
  const m = lab(p.labs.glucosa, zona);
  if (!m) return null;
  const a = p.alertasLab.find((x) => x.estudio === "glucosa");
  const nivel = !a
    ? "normal"
    : a.nivel === "amarillo"
      ? "alerta"
      : a.clave === "hipoglucemia"
        ? "baja"
        : "alta";
  return { ...m, nivel };
}

function valoracion(v: ValoracionVigente | null | undefined): ValoracionCenso | null {
  return v ? { resultado: v.resultado, fecha: diaDe(v.fecha), riesgo: v.riesgo } : null;
}

/**
 * "Programar cirugía (listo)" · "Programar cirugía (listo · Espera material · 3 d)" ·
 * "Programar cirugía (completar protocolo: VPA · Labs vencidos)".
 */
export function textoProgramar(p: PacienteDelCenso, ahora: Date = new Date()): string | null {
  const g = p.programar;
  if (!g) return null;
  const { condicion, falta } = estadoProgramar(g);
  if (condicion === "listo")
    return `Programar cirugía (${["listo", ...leyendasDeListo(g, ahora.toISOString())].join(" · ")})`;
  return falta.length
    ? `Programar cirugía (completar protocolo: ${falta.join(" · ")})`
    : "Programar cirugía (completar protocolo)";
}

/**
 * Renglón del anexo de recomendaciones: solo quien está listo para programar o ya tiene fecha, y
 * tiene al menos una valoración «Apto con recomendaciones».
 */
export function recomendacionImpresa(p: PacienteDelCenso): RecomendacionCenso | null {
  const listo = p.programar ? estadoProgramar(p.programar).condicion === "listo" : false;
  const qx = p.cirugia?.estado === "programada" ? textoCirugia(p) : null;
  if (!listo && !qx) return null;
  const r = recomendacionesDeFila(p);
  if (!r.length) return null;
  return {
    id: p.estancia_id,
    cama: p.cama,
    paciente: p.paciente.nombre,
    situacion: qx ?? "Listo para programar",
    lineas: r.map((x) => `${x.titulo} · ${x.dia}: ${x.texto ?? "sin texto capturado"}`),
  };
}

/** "Operado 30/11: Hemiartroplastia…" o "Qx 02/12: …"; null sin cirugía vigente. */
export function textoCirugia(p: PacienteDelCenso): string | null {
  const c = p.cirugia;
  if (!c) return null;
  const dia = (iso: string | null | undefined) =>
    iso ? fechaMerida(new Date(iso)).slice(5).split("-").reverse().join("/") : null;
  // Con su código (1137), como el diagnóstico.
  const que = formatoProcedimiento({ cie9: c.procedimiento_cie9, texto: c.procedimiento }) || null;
  if (c.estado === "realizada") {
    const cuando = dia(c.entrada_quirofano ?? c.salida_quirofano);
    return [cuando ? `Operado ${cuando}` : "Operado", que].filter(Boolean).join(": ");
  }
  if (c.estado === "programada" || c.estado === "en_cola") {
    const fecha = diaDe(c.fecha_programada);
    const cuando = fecha ? fecha.slice(5).split("-").reverse().join("/") : null;
    return [cuando ? `Qx ${cuando}` : "Qx por fechar", que].filter(Boolean).join(": ");
  }
  return null;
}

/** Orden fijo por tipo (el del catálogo: protocolo primero), para que las filas se lean igual. */
const ORDEN_TIPO = new Map(Object.keys(ETIQUETA_PENDIENTE).map((t, i) => [t, i]));

/**
 * Pendientes abiertos legibles, del más antiguo al más nuevo y, si nacieron juntos, en el orden
 * del catálogo; el de programar dice si está listo o qué le falta.
 */
function pendientes(p: PacienteDelCenso, ahora: Date, soloPrioritarios = false): string[] {
  const programar = textoProgramar(p, ahora);
  return (
    p.pendientes
      .map((x, i) => ({
        prioritario: Boolean(x.prioritario),
        x,
        texto: x.tipo === "programar_cirugia" && programar ? programar : p.pendientesTexto[i],
      }))
      // Los prioritarios del jefe se quedan en su lugar (la celda los marca sin cambiar su texto
      // ni su alto); `soloPrioritarios` da cuáles son.
      .filter((y) => !soloPrioritarios || y.prioritario)
      .sort(
        (a, b) =>
          Date.parse(a.x.nacio_en ?? a.x.creado_en) - Date.parse(b.x.nacio_en ?? b.x.creado_en) ||
          (ORDEN_TIPO.get(a.x.tipo) ?? 99) - (ORDEN_TIPO.get(b.x.tipo) ?? 99),
      )
      .map((y) => y.texto)
  );
}

export function pacienteImpreso(
  p: PacienteDelCenso,
  ahora: Date,
  medicos: ReadonlyMap<string, string> = new Map(),
  configLabs?: ConfigLabs,
  /** La de la unidad: el día de cada toma. */
  zona?: string | null,
): PacienteCenso {
  const ajena = camaAjena(p);
  return {
    id: p.estancia_id,
    cama: p.cama,
    camaAjena: ajena,
    nss: p.paciente.nss_completo ?? p.paciente.nss,
    agregado: p.paciente.agregado,
    nombre: p.paciente.nombre,
    edad: p.paciente.edad,
    sexo: p.paciente.sexo,
    viaIngreso: p.via_ingreso,
    otroServicio: ajena ? (p.manejo_conjunto?.servicio ?? p.via_ingreso_detalle ?? null) : null,
    tipoSangre: SANGRE.has(p.paciente.tipo_sangre ?? "")
      ? (p.paciente.tipo_sangre as TipoSangre)
      : null,
    estudiosImagen: p.estudios_imagen.filter((x): x is EstudioImagen =>
      IMAGEN.has(x as EstudioImagen),
    ),
    ingreso: fechaMerida(new Date(p.ingreso_en)),
    diasEstancia: p.dias_estancia,
    diagnostico: {
      texto: p.diagnostico.texto ?? "",
      cie10: p.diagnostico.cie10,
      lado: p.diagnostico.lado ?? null,
      descripcion: p.diagnostico.descripcion,
      comorbilidades: [
        ...p.comorbilidades.filter((c) => c !== "otra").map((c) => COMORBILIDAD[c] ?? c),
        ...(p.comorbilidad_otra?.trim() ? [p.comorbilidad_otra.trim()] : []),
      ],
    },
    // Por apellido, como en la pantalla («Dra. Cámara»; con el segundo si se repite el paterno).
    medicoTratante:
      medicoCorto(medicos, p.medico_tratante?.nombre) ??
      (faltanDelIngreso(p).includes("tratante") ? TRATANTE_POR_ELEGIR : null),
    porCompletar: avisosDelIngreso(faltanDelIngreso(p)),
    estado: p.estadoEfectivo,
    estadoMotivo: p.estado_motivo,
    fechaCirugia: p.estadoEfectivo === "programado" ? diaDe(p.cirugia?.fecha_programada) : null,
    cirugia: textoCirugia(p),
    recienIngresado: p.recienIngresado,
    grave: p.grave,
    graveMotivo: p.grave_motivo,
    fuera: p.fuera ? textoFuera(p.fuera, ahora, fueraSinCama(p)) : null,
    // 0191: fuera y sin cama porque se liberó: la que tenía (dato histórico).
    camaLiberada: fueraSinCama(p) ? (p.fuera?.cama_liberada ?? null) : null,
    // 0193, 0410: espera cama: "URG" / "REC" (o lo escrito en «otro»), el detalle y las horas de
    // espera al generar.
    espera: p.espera_cama
      ? {
          lugar: abreviaturaEspera(p.espera_cama),
          detalle: lugarDe(p.espera_cama) === "otro" ? null : detalleEspera(p.espera_cama) || null,
          horas: Math.max(
            0,
            Math.floor((new Date(ahora).getTime() - Date.parse(p.espera_cama.desde)) / 3_600_000),
          ),
          ...(p.espera_cama.aproximada ? { aproximada: true } : {}),
        }
      : null,
    alergias: p.paciente.alergias,
    sinAlergiasConocidas: p.paciente.sin_alergias_conocidas,
    anticoagulante: p.anticoagulante ? (p.anticoagulante_detalle ?? "") : null,
    pendientes: pendientes(p, ahora),
    prioritarios: pendientes(p, ahora, true),
    laboratorios: {
      hb: lab(p.labs.hb, zona),
      tp: lab(p.labs.tp, zona),
      plaquetas: lab(p.labs.plaquetas, zona),
      glucosa: glucosa(p, zona),
      tsh: lab(p.labs.tsh, zona),
    },
    otrosLaboratorios: labsNoBasicos(p, configLabs).map((x) => ({
      texto: x.texto,
      fecha: fechaEnZona(new Date(x.tomadoEn), zona),
      fuera: x.fuera,
    })),
    vpo: valoracion(p.valoraciones.vpo),
    vpa: valoracion(p.valoraciones.vpa),
    tercerNivel: p.envio_tercer_nivel
      ? { fecha: diaDe(p.envio_tercer_nivel.fecha), folio: p.envio_tercer_nivel.folio }
      : null,
  };
}

function cirugiaPrevia(c: CensoDelDia["cirugiasDiaPrevio"][number]): CirugiaDiaPrevio {
  return {
    id: c.cirugia_id,
    cama: c.cama,
    paciente: c.paciente,
    // Con su código (1137), como el diagnóstico.
    planeada: c.planeada
      ? formatoProcedimiento({ cie9: c.planeada_cie9, texto: c.planeada })
      : c.realizada
        ? formatoProcedimiento({ cie9: c.realizada_cie9, texto: c.realizada })
        : "Sin registrar",
    fueLaPlaneada: c.fue_la_planeada ?? c.realizada === null,
    realizada: c.realizada
      ? formatoProcedimiento({ cie9: c.realizada_cie9, texto: c.realizada })
      : c.realizada,
    cirujano: c.cirujano ?? null,
    sangradoMl: c.sangrado_ml,
    // El modelo aún no guarda complicaciones ni material: la columna no se imprime.
    complicaciones: null,
    material: null,
    salida: c.salida?.salida ?? null,
    salidaMotivo: c.salida?.motivo ?? null,
  };
}

/** "Guardia A · Res. Uno (R2), Res. Dos (R1) · falta: Res. Tres (vacaciones)"; null sin rol. */
export function textoGuardia(g: GuardiaEn | null): string | null {
  const a = g?.actual;
  if (!a?.guardia) return null;
  const nombres = a.cubren.map((c) => (c.grado ? `${c.nombre} (${c.grado})` : c.nombre));
  const faltan = a.faltan.map((f) => f.nombre);
  return [
    a.guardia.nombre,
    nombres.length ? nombres.join(", ") : "nadie la cubre",
    faltan.length ? `falta: ${faltan.join(", ")}` : null,
  ]
    .filter(Boolean)
    .join(" · ");
}

export function datosDelImpreso(censo: CensoDelDia, ctx: ContextoImpreso): DatosCenso {
  const c = censo.contadores;
  const medicos =
    ctx.medicos ?? nombresCortosMedicos(censo.pacientes.map((p) => p.medico_tratante?.nombre));
  const lista = ctx.ordenarPorCama === false ? censo.pacientes : ordenarPorCama(censo.pacientes);
  return {
    membrete: {
      ...MEMBRETE_CENSO_FABRICA,
      ...(ctx.colorCabecera ? { colorBanda: ctx.colorCabecera } : {}),
      unidad: ctx.unidad,
      servicio: censo.servicio?.nombre ?? null,
      ...(ctx.identidad ?? {}),
    },
    fechaBitacora: censo.fechaBitacora,
    contadores: {
      hospitalizados: c.hospitalizados,
      enCamaAjena: c.enCamaAjena,
      enEsperaDeCama: c.enEsperaDeCama,
      graves: c.graves,
      ingresos: c.ingresos,
      egresos: c.egresos,
      pendientesDeEgresar: c.pendientesDeEgresar,
      estanciaProlongada: c.estanciaProlongada.numero,
      cirugiasRealizadas: c.cirugiasRealizadas,
      camas: c.ocupacion.camas,
      camasPropiasOcupadas: c.ocupacion.ocupadas,
    },
    pacientes: lista.map((p) =>
      pacienteImpreso(p, ctx.ahora, medicos, censo.configLabs, censo.zonaHoraria),
    ),
    cirugiasDiaPrevio: censo.cirugiasDiaPrevio.map(cirugiaPrevia),
    recomendaciones: lista
      .map(recomendacionImpresa)
      .filter((x): x is RecomendacionCenso => x !== null),
    leyenda: ctx.leyenda ?? null,
    filtro: ctx.filtro ?? null,
    vista: ctx.vista ?? null,
    guardia: textoGuardia(ctx.guardia),
    generadoEn: ctx.ahora,
    zona: censo.zonaHoraria,
  };
}
