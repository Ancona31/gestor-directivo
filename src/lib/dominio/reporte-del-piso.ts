/**
 * Reporte del piso (Ángel, 5 dic; docs/especificacion/origen/reporte-del-piso.md): la hoja para
 * la gestión de camas y las juntas de gobierno. «Sin nombres, puras camas»: aquí no entra ningún
 * nombre de paciente, de médico tratante ni de residente; solo cifras y camas.
 *
 * Una sola fuente con el tablero: las cifras que el tablero ya muestra (pacientes a cargo, carga
 * real, sobreocupación, camas propias, esperan cama, graves, listos para programar, valoraciones
 * detenidas) salen de `armarTablero` y `valoracionesDetenidas` con las MISMAS lecturas
 * (app.hoy_en_el_piso y app.censo_del_dia); papel y pantalla dan los mismos números. Lo demás sale
 * de su fuente canónica, sin definiciones nuevas:
 *  - altas proyectadas para hoy: «Por egresar» de Hoy en el piso (listo para alta, o prealta cuyo
 *    día tentativo ya llegó: el alta iniciada de 0530/0550 pone ahí su fecha);
 *  - de alta que siguen ocupando cama: «Altas detenidas» (alta demorada) con su causa;
 *  - esperan envío a otra unidad: un pendiente abierto de envío a otra unidad (los dos tipos que
 *    lo piden: «Traslado a otra unidad», antes envío a tercer nivel, y «Envío a otra unidad», 0401).
 *    Ángel, 6 dic: «esperan traslado» se leía también como «esperan ambulancia para irse de alta»;
 *    se rotula «Esperan envío a otra unidad» y cuenta solo eso;
 *  - quirúrgico: estado «Completar protocolo», pendientes VPO/VPA abiertos, el hilo de la valoración
 *    (0462–0469), material de osteosíntesis (0510 y la detención «material», 0451), «Listos para
 *    programar» (la regla de Resumen de piso) y la cirugía con fecha;
 *  - estancia: los días de estancia del censo contra el umbral del servicio (estancia prolongada) y
 *    la estancia promedio de los internados (Ángel, 6 dic);
 *  - pendientes que se repiten: las series vivas con su vuelta sin hacer en su último periodo, por
 *    cama (0599; Ángel, 6 dic: «omisiones en el reporte impreso del piso: sí, con camas»).
 * El movimiento de ayer (altas, altas voluntarias aparte, defunciones) y las omisiones de las
 * series los da app.reporte_del_piso (0596, 0602) con el día de guardia del servicio (07:00 a
 * 07:00 en la zona de su unidad: «hoy» es el día de guardia). Puro: lo prueba vitest.
 */
import type { CensoCrudo, FilaCenso, HoyEnElPisoCrudo } from "./censo/fila";
import { normalizarConfig } from "./censo/config";
import { lugarDe } from "./censo/espera";
import { causaDeDemora } from "./censo/demora";
import { estadoVisible } from "./censo/reglas";
import { valoracionesDetenidas, valoracionesDetenidasConMotivo } from "./censo/valoraciones-jefe";
import type { NodoHilo } from "./censo/hilo";
import { listosParaProgramar, tieneFechaQuirurgica } from "./hoy/programacion";
import { armarTablero, type Tablero } from "./tablero";

// ── Lo que devuelve app.reporte_del_piso (0596) ────────────────────────────────
export interface EgresosDelDia {
  fecha: string;
  desde: string;
  hasta: string;
  /** Altas (sin las voluntarias, que van aparte desde 0602). */
  altas: number;
  altas_voluntarias: number;
  defunciones: number;
  traslados: number;
  cambio_servicio: number;
}

export interface MovimientoCrudo {
  /** Día de guardia de hoy (AAAA-MM-DD, 07:00 a 07:00 en la zona de la unidad). */
  dia: string;
  zona_horaria: string | null;
  generado_en: string;
  ayer: EgresosDelDia;
  hoy: EgresosDelDia;
  /**
   * Las series vivas de los pacientes en el censo (0602): sus omisiones en total y las seguidas al
   * final (las de su último periodo). Sin nombres: la cama la pone el censo.
   */
  series?: SerieDelReporte[];
  firma: { nombre: string; suplente: boolean };
}

export interface SerieDelReporte {
  estancia_id: string;
  omisiones: number;
  seguidas: number;
}

// ── El reporte ─────────────────────────────────────────────────────────────────
/** Una cama de la hoja, con un detalle opcional (motivo o días). */
export interface CamaReporte {
  cama: string;
  detalle?: string | null;
}

export interface RenglonReporte {
  clave: string;
  concepto: string;
  /** La cifra («+2» en el balance). */
  cifra: string;
  /** Las camas, o un texto en su lugar. */
  camas: CamaReporte[];
  texto?: string | null;
  /** Pide atención: en rojo (lo único en rojo de la hoja). */
  alerta?: boolean;
  /** Renglón de total (fondo tenue, concepto en verde). */
  total?: boolean;
}

export interface SeccionReporte {
  clave: "ocupacion" | "movimiento" | "quirurgico" | "estancia" | "series";
  titulo: string;
  /** A la derecha del rótulo. */
  nota?: string | null;
  /** Cuatro cifras en columnas (Movimiento). */
  columnas?: { clave: string; concepto: string; cifra: number }[];
  renglones: RenglonReporte[];
}

export interface CifraReporte {
  clave: "a-cargo" | "carga-real" | "sobreocupacion" | "graves";
  rotulo: string;
  valor: string;
  /** «%» pequeño junto al valor. */
  unidad?: string;
  detalle: string;
  alerta: boolean;
}

export interface TramoBarra {
  clave: "propias" | "otros" | "urgencias" | "otro-lugar" | "libres";
  n: number;
  texto: string;
}

export interface ReporteDelPiso {
  /** Instante del corte (ISO). */
  corte: string;
  zona: string | null;
  /** Día de guardia de hoy. */
  dia: string;
  cifras: CifraReporte[];
  /** null sin camas censables (no hay capacidad que marcar). */
  barra: { tramos: TramoBarra[]; capacidad: number; total: number; sobre: number } | null;
  secciones: SeccionReporte[];
  firma: { nombre: string; cargo: string };
}

/** Lo que entra: las lecturas del tablero, el hilo de cada pendiente y el movimiento (0596). */
export interface EntradaReporte {
  hoy: HoyEnElPisoCrudo;
  censo: CensoCrudo;
  hilos: ReadonlyMap<string, NodoHilo>;
  movimiento: MovimientoCrudo;
  servicio: string;
}

const SIN_CAMA = "sin cama";

/** «espera cama» para quien la espera; «sin cama» si no tiene ni espera. */
export function camaDe(f: Pick<FilaCenso, "cama" | "espera_cama">): string {
  return f.cama ?? (f.espera_cama ? "espera cama" : SIN_CAMA);
}

/** Orden natural de camas (104 antes de 1010; los que no tienen cama, al final). */
export function ordenCamas<T extends { cama: string }>(xs: readonly T[]): T[] {
  const sinNumero = (c: string) => (/\d/.test(c) ? 0 : 1);
  return [...xs].sort(
    (a, b) =>
      sinNumero(a.cama) - sinNumero(b.cama) ||
      a.cama.localeCompare(b.cama, "es", { numeric: true, sensitivity: "base" }),
  );
}

const camas = (fs: readonly Pick<FilaCenso, "cama" | "espera_cama">[]): CamaReporte[] =>
  ordenCamas(fs.map((f) => ({ cama: camaDe(f) })));

const plural = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`;

/** Horas enteras entre dos instantes. */
function horas(desde: string, hasta: string): number {
  return Math.max(0, Math.floor((Date.parse(hasta) - Date.parse(desde)) / 3_600_000));
}

/** «31 h» hasta 47 h; después «3 días» (como la espera de cama de la pantalla). */
export function textoHoras(h: number): string {
  return h < 48 ? `${h} h` : `${Math.floor(h / 24)} días`;
}

/** Un decimal, sin «.0». */
export function unDecimal(x: number): string {
  const r = Math.round(x * 10) / 10;
  return Number.isInteger(r) ? String(r) : r.toFixed(1);
}

/** «+2», «0», «−3» (signo menos tipográfico). */
export function conSigno(n: number): string {
  return n > 0 ? `+${n}` : n < 0 ? `−${Math.abs(n)}` : "0";
}

const ENVIO_A_OTRA_UNIDAD = new Set(["envio_tercer_nivel", "otra_unidad"]);

/** ¿Espera envío a otra unidad? (un pendiente abierto de envío a otra unidad; 0602). */
export function esperaEnvio(f: Pick<FilaCenso, "pendientes">): boolean {
  return f.pendientes.some((x) => ENVIO_A_OTRA_UNIDAD.has(x.tipo));
}

/** ¿Espera material de osteosíntesis? (su pendiente abierto, 0510, o la detención «material»). */
export function esperaMaterial(f: Pick<FilaCenso, "pendientes" | "programar">): boolean {
  return (
    f.pendientes.some((x) => x.tipo === "material_osteosintesis") ||
    (f.programar?.detenciones ?? []).some((d) => d.motivo === "material")
  );
}

/** Rangos de estancia prolongada a partir del umbral del servicio (de fábrica, 7: 8–14 y > 14). */
export function rangosEstancia(umbral: number): { desde: number; hasta: number } {
  const u = Number.isFinite(umbral) && umbral > 0 ? Math.floor(umbral) : 7;
  return { desde: u + 1, hasta: 2 * u };
}

export function armarReporteDelPiso(e: EntradaReporte): ReporteDelPiso {
  const { hoy, censo, movimiento: mov } = e;
  // EXACTAMENTE lo que arma el tablero con las mismas lecturas.
  const t: Tablero = armarTablero(hoy, censo, [], new Map());
  const pacientes = censo.pacientes;
  const conHilo = pacientes.map((p) => ({
    estancia_id: p.estancia_id,
    cama: p.cama,
    paciente: { nombre: "" },
    pendientes: p.pendientes.map((x) => ({ id: x.id, hilo: e.hilos.get(x.id) ?? null })),
  }));
  const camaPorEstancia = new Map(pacientes.map((p) => [p.estancia_id, camaDe(p)]));
  const c = t.cargaReal;
  const aCargo = c.aCargo || t.ocupacion.total;
  const censables = c.camasPropias.censables;
  const sobre = censables !== null ? Math.max(0, aCargo - censables) : 0;

  // ── Cifras (las del tablero) ────────────────────────────────────────────────
  const graves = ordenCamas(t.graves.map((g) => ({ cama: g.cama ?? "espera cama" })));
  const cifras: CifraReporte[] = [
    {
      clave: "a-cargo",
      rotulo: "Pacientes a cargo",
      valor: String(aCargo),
      detalle:
        censables !== null
          ? plural(censables, "cama propia", "camas propias")
          : "sin camas censables registradas",
      alerta: false,
    },
    {
      clave: "carga-real",
      rotulo: "Carga real",
      valor: c.porcentaje !== null ? String(c.porcentaje) : "—",
      unidad: c.porcentaje !== null ? " %" : undefined,
      detalle:
        censables !== null
          ? `${plural(aCargo, "paciente", "pacientes")} / ${plural(censables, "cama", "camas")}`
          : "sin camas censables",
      alerta: c.porcentaje !== null && c.porcentaje > 100,
    },
    {
      clave: "sobreocupacion",
      rotulo: "Sobreocupación",
      valor: censables !== null ? String(t.ocupacion.sobreocupacion) : "—",
      unidad: censables !== null ? " %" : undefined,
      detalle:
        censables === null
          ? "sin camas censables"
          : sobre > 0
            ? `${sobre} sobre la capacidad`
            : "dentro de la capacidad",
      alerta: t.ocupacion.sobreocupacion > 0,
    },
    {
      clave: "graves",
      rotulo: "Graves",
      valor: String(graves.length),
      detalle: graves.length
        ? `${graves.length === 1 ? "cama" : "camas"} ${graves.map((g) => g.cama).join(" · ")}`
        : "ninguno",
      alerta: graves.length > 0,
    },
  ];

  // ── Barra de ocupación (el desglose de la carga real del tablero) ──────────
  const otroLugar = c.enRecuperacion + c.enOtroLugar;
  const barra =
    censables !== null && censables > 0
      ? {
          tramos: [
            { clave: "propias" as const, n: c.enPiso, texto: "en camas propias" },
            { clave: "otros" as const, n: c.prestadas, texto: "en otros servicios" },
            { clave: "urgencias" as const, n: c.enUrgencias, texto: "en urgencias" },
            { clave: "otro-lugar" as const, n: otroLugar, texto: "esperan en otro lugar" },
            {
              clave: "libres" as const,
              n: Math.max(0, censables - aCargo),
              texto: "camas libres",
            },
          ].filter((x) => x.n > 0),
          capacidad: censables,
          total: Math.max(aCargo, censables),
          sobre,
        }
      : null;

  // ── Ocupación ───────────────────────────────────────────────────────────────
  const enOtros = pacientes.filter((p) => p.cama && (p.cama_ajena || p.cama_censable === false));
  const urgencias = pacientes.filter(
    (p) => p.espera_cama && lugarDe(p.espera_cama) === "urgencias",
  );
  const masLarga = urgencias.length
    ? Math.max(...urgencias.map((p) => horas(p.espera_cama!.desde, hoy.generado_en)))
    : null;
  const enOtroLugar = pacientes.filter(
    (p) => p.espera_cama && lugarDe(p.espera_cama) !== "urgencias",
  );
  const conjunto = pacientes.filter((p) => p.manejo_conjunto);
  const ocupacion: SeccionReporte = {
    clave: "ocupacion",
    titulo: "Ocupación",
    renglones: [
      {
        clave: "camas-propias",
        concepto: "En camas propias",
        cifra: String(c.camasPropias.ocupadas),
        camas: [],
        texto:
          censables !== null
            ? `de ${plural(censables, "cama", "camas")}${c.camasPropias.porcentaje !== null ? ` · ${c.camasPropias.porcentaje} % ocupadas` : ""}`
            : "sin camas censables registradas",
      },
      {
        clave: "camas-de-otros",
        concepto: "En camas de otros servicios",
        cifra: String(c.prestadas),
        camas: camas(enOtros),
        texto: c.prestadas ? null : "ninguno",
      },
      {
        clave: "espera-urgencias",
        concepto: "Esperan cama en urgencias",
        cifra: String(c.enUrgencias),
        camas: [],
        texto:
          masLarga !== null && c.enUrgencias
            ? `la espera más larga: ${textoHoras(masLarga)}`
            : "nadie",
      },
      ...(otroLugar
        ? [
            {
              clave: "espera-otro-lugar",
              concepto: "Esperan cama en recuperación u otro lugar",
              cifra: String(otroLugar),
              camas: [],
              texto:
                [
                  c.enRecuperacion ? `${c.enRecuperacion} en recuperación` : null,
                  c.enOtroLugar ? `${c.enOtroLugar} en otro lugar` : null,
                ]
                  .filter(Boolean)
                  .join(" · ") || `${enOtroLugar.length}`,
            },
          ]
        : []),
      {
        clave: "manejo-conjunto",
        concepto: "En manejo conjunto con otro servicio",
        cifra: String(conjunto.length),
        camas: camas(conjunto),
        texto: conjunto.length ? null : "ninguno",
      },
    ],
  };

  // ── Movimiento ──────────────────────────────────────────────────────────────
  // La guardia anterior de Hoy en el piso (0580), la de «Ingresos nuevos» del tablero; sin ella,
  // el contador «Ingresos» del censo, que cuenta ese mismo día de guardia.
  const ingresosAyer = hoy.guardia_anterior?.ingresos.total ?? censo.contadores_base?.ingresos ?? 0;
  const proyectadas = ordenCamas(
    hoy.salidas.por_egresar.map((x) => ({ cama: x.cama ?? SIN_CAMA })),
  );
  const deAltaEnCama = ordenCamas(
    hoy.salidas.altas_detenidas.map((x) => ({
      cama: x.cama ?? SIN_CAMA,
      detalle: causaDeDemora(x.causa) ? minusculaInicial(causaDeDemora(x.causa)!) : null,
    })),
  );
  const envio = pacientes.filter(esperaEnvio);
  const porLiberar = proyectadas.length + deAltaEnCama.length;
  const balance = porLiberar - t.espera.total;
  const otrosEgresos = [
    mov.ayer.traslados ? plural(mov.ayer.traslados, "traslado", "traslados") : null,
    mov.ayer.cambio_servicio
      ? `${mov.ayer.cambio_servicio} ${mov.ayer.cambio_servicio === 1 ? "pasó" : "pasaron"} a otro servicio`
      : null,
  ].filter(Boolean);
  const movimiento: SeccionReporte = {
    clave: "movimiento",
    titulo: "Movimiento",
    nota: "días de guardia de 07:00 a 07:00",
    columnas: [
      { clave: "ingresos-ayer", concepto: "Ingresos de ayer", cifra: ingresosAyer },
      { clave: "ingresos-hoy", concepto: "Ingresos de hoy", cifra: hoy.ingresos.total },
      { clave: "altas-ayer", concepto: "Altas de ayer", cifra: mov.ayer.altas },
      // Ángel, 6 dic: las altas voluntarias, aparte de las altas (0602: «altas» ya no las cuenta).
      {
        clave: "altas-voluntarias-ayer",
        concepto: "Voluntarias de ayer",
        cifra: mov.ayer.altas_voluntarias,
      },
      { clave: "defunciones-ayer", concepto: "Defunciones de ayer", cifra: mov.ayer.defunciones },
    ],
    renglones: [
      ...(otrosEgresos.length
        ? [
            {
              clave: "otros-egresos-ayer",
              concepto: "Otros egresos de ayer",
              cifra: String(mov.ayer.traslados + mov.ayer.cambio_servicio),
              camas: [],
              texto: otrosEgresos.join(" · "),
            },
          ]
        : []),
      {
        clave: "altas-proyectadas",
        concepto: "Altas proyectadas para hoy",
        cifra: String(proyectadas.length),
        camas: proyectadas,
        texto: proyectadas.length ? null : "ninguna",
      },
      {
        clave: "de-alta-en-cama",
        concepto: "De alta que siguen ocupando cama",
        cifra: String(deAltaEnCama.length),
        camas: deAltaEnCama,
        texto: deAltaEnCama.length ? null : "ninguno",
      },
      {
        clave: "espera-envio",
        concepto: "Esperan envío a otra unidad",
        cifra: String(envio.length),
        camas: camas(envio),
        texto: envio.length ? null : "ninguno",
      },
      {
        clave: "balance",
        concepto: "Balance de camas de hoy",
        cifra: conSigno(balance),
        camas: [],
        texto: `${plural(porLiberar, "cama por liberar", "camas por liberar")} − ${t.espera.total} que ${t.espera.total === 1 ? "espera" : "esperan"} cama`,
        alerta: balance < 0,
        total: true,
      },
    ],
  };

  // ── Quirúrgico ──────────────────────────────────────────────────────────────
  const protocolo = pacientes.filter((p) => estadoVisible(p.estado) === "en_protocolo");
  const vpo = pacientes.filter((p) => p.pendientes.some((x) => x.tipo === "vpo"));
  const vpa = pacientes.filter((p) => p.pendientes.some((x) => x.tipo === "vpa"));
  const detenidas = valoracionesDetenidasConMotivo(conHilo);
  // La cifra, la del tablero (la misma función con la misma entrada).
  const nDetenidas = valoracionesDetenidas(conHilo).n;
  const material = pacientes.filter(esperaMaterial);
  const listos = listosParaProgramar(pacientes, hoy.generado_en);
  const programados = pacientes.filter(tieneFechaQuirurgica);
  const porProgramar = t.porProgramar.listos + t.porProgramar.lesFalta;
  const quirurgico: SeccionReporte = {
    clave: "quirurgico",
    titulo: "Quirúrgico",
    renglones: [
      renglonCamas("en-protocolo", "En protocolo", protocolo),
      renglonCamas("vpo-pendiente", "Valoración preoperatoria pendiente", vpo),
      renglonCamas("vpa-pendiente", "Valoración preanestésica pendiente", vpa),
      {
        clave: "valoraciones-detenidas",
        concepto: "Valoraciones detenidas",
        cifra: String(nDetenidas),
        camas: ordenCamas(
          detenidas.map((d) => ({
            cama: d.cama ?? camaPorEstancia.get(d.estanciaId) ?? SIN_CAMA,
            detalle: `${d.tipo.toUpperCase()}: ${d.motivo}`,
          })),
        ),
        texto: nDetenidas ? null : "ninguna",
        alerta: nDetenidas > 0,
      },
      renglonCamas("material", "Esperan material de osteosíntesis", material),
      {
        clave: "listos-programar",
        concepto: "Listos para programar",
        cifra: String(t.porProgramar.listos),
        camas: ordenCamas(
          listos.map((l) => ({ cama: l.cama ?? (l.enEspera ? "espera cama" : SIN_CAMA) })),
        ),
        texto: t.porProgramar.listos
          ? null
          : porProgramar
            ? `ninguno · ${porProgramar} por programar`
            : "ninguno",
      },
      renglonCamas("programados", "Programados", programados),
    ],
  };

  // ── Estancia prolongada ─────────────────────────────────────────────────────
  const umbral = normalizarConfig(censo.config).estancia_prolongada_dias;
  const r = rangosEstancia(umbral);
  const conDias = (fs: FilaCenso[]) =>
    ordenCamas(fs.map((f) => ({ cama: camaDe(f), detalle: String(f.dias_estancia) })));
  const media = pacientes.filter((p) => p.dias_estancia >= r.desde && p.dias_estancia <= r.hasta);
  const larga = pacientes.filter((p) => p.dias_estancia > r.hasta);
  const promedio = pacientes.length
    ? pacientes.reduce((n, p) => n + p.dias_estancia, 0) / pacientes.length
    : null;
  const estancia: SeccionReporte = {
    clave: "estancia",
    titulo: "Estancia prolongada",
    // Ángel, 6 dic: la estancia promedio, de los internados de hoy (días del censo). Va en la nota
    // para que el reporte siga cabiendo en una hoja con el piso lleno.
    nota:
      `corte del servicio: más de ${umbral} días · promedio: ` +
      (promedio !== null
        ? `${unDecimal(promedio)} días (${plural(pacientes.length, "internado", "internados")})`
        : "sin internados"),
    renglones: [
      {
        clave: "estancia-media",
        concepto: `De ${r.desde} a ${r.hasta} días`,
        cifra: String(media.length),
        camas: conDias(media),
        texto: media.length ? null : "ninguno",
      },
      {
        clave: "estancia-larga",
        concepto: `Más de ${r.hasta} días`,
        cifra: String(larga.length),
        camas: conDias(larga),
        texto: larga.length ? null : "ninguno",
        alerta: larga.length > 0,
      },
    ],
  };

  // ── Pendientes que se repiten (0599, 0602) ──────────────────────────────────
  const series = seriesDelReporte(mov.series ?? [], camaPorEstancia);
  const seccionSeries: SeccionReporte = {
    clave: "series",
    titulo: "Pendientes que se repiten",
    nota: series.vivas
      ? `${plural(series.vivas, "serie activa", "series activas")} · ${plural(series.omisiones, "omisión", "omisiones")} en total`
      : "ninguna serie activa",
    renglones: [
      {
        clave: "series-sin-hacer",
        concepto: "No se hicieron en su último periodo",
        cifra: String(series.sinHacer),
        camas: series.camas,
        texto: series.sinHacer ? null : series.vivas ? "todas al día" : "ninguna",
      },
    ],
  };

  return {
    corte: hoy.generado_en,
    zona: mov.zona_horaria ?? censo.zona_horaria ?? null,
    dia: mov.dia,
    cifras,
    barra,
    secciones: [ocupacion, movimiento, quirurgico, estancia, seccionSeries],
    firma: {
      nombre: mov.firma.nombre,
      cargo: mov.firma.suplente
        ? `Encargado de la jefatura del servicio de ${e.servicio}`
        : `Jefe del servicio de ${e.servicio}`,
    },
  };
}

/**
 * Las series vivas de los pacientes del censo: cuántas no se hicieron en su último periodo (como el
 * tablero, «Se repiten»), las omisiones en total y las camas (una vez por paciente, con «2 series»
 * o «3 seguidas» si hace falta). Las de pacientes que ya no están en el censo no cuentan.
 */
export function seriesDelReporte(
  xs: readonly SerieDelReporte[],
  camaPorEstancia: ReadonlyMap<string, string>,
): { vivas: number; omisiones: number; sinHacer: number; camas: CamaReporte[] } {
  const del = xs.filter((x) => camaPorEstancia.has(x.estancia_id));
  const porEstancia = new Map<string, { n: number; seguidas: number }>();
  for (const x of del) {
    if (!(x.seguidas > 0)) continue;
    const a = porEstancia.get(x.estancia_id) ?? { n: 0, seguidas: 0 };
    porEstancia.set(x.estancia_id, { n: a.n + 1, seguidas: Math.max(a.seguidas, x.seguidas) });
  }
  return {
    vivas: del.length,
    omisiones: del.reduce((n, x) => n + Math.max(0, x.omisiones), 0),
    sinHacer: del.filter((x) => x.seguidas > 0).length,
    camas: ordenCamas(
      [...porEstancia].map(([id, a]) => ({
        cama: camaPorEstancia.get(id)!,
        detalle:
          [a.n > 1 ? `${a.n} series` : null, a.seguidas > 1 ? `${a.seguidas} seguidas` : null]
            .filter(Boolean)
            .join(", ") || null,
      })),
    ),
  };
}

function renglonCamas(
  clave: string,
  concepto: string,
  fs: readonly Pick<FilaCenso, "cama" | "espera_cama">[],
): RenglonReporte {
  return {
    clave,
    concepto,
    cifra: String(fs.length),
    camas: camas(fs),
    texto: fs.length ? null : "ninguno",
  };
}

function minusculaInicial(t: string): string {
  return /^[A-ZÁÉÍÓÚÑ][a-záéíóúñü]/.test(t) ? t.charAt(0).toLowerCase() + t.slice(1) : t;
}

/** La cifra de un renglón o columna por su clave (para comparar con el tablero en las pruebas). */
export function cifraDe(r: ReporteDelPiso, clave: string): string | null {
  for (const c of r.cifras) if (c.clave === clave) return c.valor;
  for (const s of r.secciones) {
    for (const x of s.columnas ?? []) if (x.clave === clave) return String(x.cifra);
    for (const x of s.renglones) if (x.clave === clave) return x.cifra;
  }
  return null;
}
