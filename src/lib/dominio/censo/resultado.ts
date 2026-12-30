/**
 * Resultado de un pendiente completado (t1, 0630; docs/especificacion/origen/resultados-en-completados.md).
 * Regla única: todo pendiente completado muestra su resultado ahí mismo, sin salir. Ángel (6 dic):
 * «en Hb posquirúrgica debe salir el valor capturado… parte del pase de visita es corroborar que los
 * pendientes previos se hayan hecho».
 *
 * Lo que guarda la base (`app.resultado_de_pendiente`) llega en cada renglón del historial, en «Lo
 * último» del pase y en «Pendientes de hoy». Aquí se decide qué se dice en el renglón (corto) y qué
 * en el detalle. Puro y probado.
 */
import type { TipoPendiente } from "./tipos";
import { textoMaterialGuardado, type MaterialGuardado } from "./material";
import {
  cuentasDesdeBase,
  llegadaDesdeBase,
  type CuentaDonadores,
  type LlegadaDonadores,
} from "./donadores";
import { estadoRenglon, type HistorialPendientes, type RenglonHistorial } from "./historial";

export type ClaveValorLab = "hb" | "tp" | "plaquetas" | "glucosa" | "tsh";

export interface ValorResultado {
  clave: ClaveValorLab;
  valor: number;
  /** Fuera de rango según la configuración del servicio (la base lo calcula). */
  fuera: boolean;
  /** La glucosa en alerta (0711, amarillo): arriba del normal sin pasar del corte de no operable. */
  alerta?: boolean;
  /** Se anuló después (corregido): no cuenta. */
  anulado: boolean;
}

export interface OtroResultado {
  nombre: string;
  valor: string;
  unidad: string | null;
  anulado: boolean;
}

export interface LabsResultado {
  bateria_id: string;
  tomado_en: string;
  con_hora: boolean;
  contexto: string | null;
  valores: ValorResultado[];
  otros: OtroResultado[];
}

export interface ValoracionResultado {
  tipo: "vpo" | "vpa";
  resultado: "apto" | "no_apto" | "apto_con_recomendaciones";
  riesgo: string | null;
  nota: string | null;
  fecha: string | null;
  anulada: boolean;
}

export interface ResultadoPendiente {
  /**
   * Cómo quedó ligado: por id (desde 0630), por la misma captura que lo cerró o, en lo cerrado
   * antes de 0630, por la captura más cercana (se dice en el detalle).
   */
  ligado: "id" | "misma_captura" | "aproximado" | null;
  labs: LabsResultado[];
  valoraciones: ValoracionResultado[];
  solicitud: { modo: "impresa" | "sin_imprimir"; folio: number | null; desde: string } | null;
  actualizacion: { texto: string; en: string } | null;
  /** El material elegido con que se cumplió (1295): su folio y, si se imprimió, cuándo. */
  material: MaterialGuardado | null;
  /** Era confirmar que llegó el material (1295). */
  llegada: boolean;
  /** Cuántos paquetes de donadores iban al completarlo y lo que se fue diciendo (1501). */
  donadores: (LlegadaDonadores & { cuentas: CuentaDonadores[] }) | null;
  /** Fotos vivas ligadas (para las listas que no traen las fotos: pase, pendientes de hoy). */
  fotos: number;
  /** La nota con que se cerró (para las listas que no la traen). */
  nota: string | null;
  /**
   * Lo que se agregó después de cerrarlo (g1, 0671; hoy solo el laboratorio especial): el texto del
   * reporte, quién y cuándo. No reescribe el cierre.
   */
  agregados: AgregadoResultado[];
  /** Es la vuelta de una serie (0599; la base lo dice desde 0672). */
  serie: boolean;
  /**
   * Es un «otro» que nació de lo que pidió una valoración («Actualizar indicaciones: …» o el texto
   * libre «Otro»; la base lo dice desde 0691).
   */
  deValoracion: boolean;
}

export interface AgregadoResultado {
  texto: string;
  en: string;
  por: { id: string; nombre: string } | null;
}

export interface UltimoPase {
  /** Desde cuándo cuenta el bloque. */
  desde: string;
  /** Hubo un «Visto en pase de visita» en un día anterior (si no, desde ayer 07:00). */
  de_pase: boolean;
  /** Día de guardia de ese pase (AAAA-MM-DD). */
  dia: string | null;
  /** Quién lo marcó primero ese día. */
  por: string | null;
}

// ── Lectura (defensiva: lo mal formado se descarta, nunca falla) ────────────────
type Crudo = Record<string, unknown>;
const objeto = (x: unknown): Crudo | null =>
  x && typeof x === "object" && !Array.isArray(x) ? (x as Crudo) : null;
const lista = (x: unknown): Crudo[] =>
  Array.isArray(x) ? x.filter((y): y is Crudo => !!objeto(y)) : [];
const texto = (x: unknown): string | null => (typeof x === "string" && x ? x : null);
const CLAVES: readonly ClaveValorLab[] = ["hb", "tp", "plaquetas", "glucosa", "tsh"];

export function leerResultado(crudo: unknown): ResultadoPendiente | null {
  const c = objeto(crudo);
  if (!c) return null;
  const labs = lista(c.labs).flatMap((b): LabsResultado[] => {
    const id = texto(b.bateria_id);
    const tomado = texto(b.tomado_en);
    if (!id || !tomado) return [];
    return [
      {
        bateria_id: id,
        tomado_en: tomado,
        con_hora: b.con_hora === true,
        contexto: texto(b.contexto),
        valores: lista(b.valores).flatMap((v): ValorResultado[] =>
          CLAVES.includes(v.clave as ClaveValorLab) && typeof v.valor === "number"
            ? [
                {
                  clave: v.clave as ClaveValorLab,
                  valor: v.valor,
                  fuera: v.fuera === true,
                  ...(v.alerta === true && v.fuera !== true ? { alerta: true } : {}),
                  anulado: v.anulado === true,
                },
              ]
            : [],
        ),
        otros: lista(b.otros).flatMap((o): OtroResultado[] => {
          const nombre = texto(o.nombre);
          const valor = texto(o.valor);
          return nombre && valor
            ? [{ nombre, valor, unidad: texto(o.unidad), anulado: o.anulado === true }]
            : [];
        }),
      },
    ];
  });
  const valoraciones = lista(c.valoraciones).flatMap((v): ValoracionResultado[] =>
    (v.tipo === "vpo" || v.tipo === "vpa") &&
    (v.resultado === "apto" ||
      v.resultado === "no_apto" ||
      v.resultado === "apto_con_recomendaciones")
      ? [
          {
            tipo: v.tipo,
            resultado: v.resultado,
            riesgo: texto(v.riesgo),
            nota: texto(v.nota),
            fecha: texto(v.fecha),
            anulada: v.anulada === true,
          },
        ]
      : [],
  );
  const s = objeto(c.solicitud);
  const a = objeto(c.actualizacion);
  const m = objeto(c.material);
  const donadores = llegadaDesdeBase(c.donadores);
  return {
    ligado:
      c.ligado === "id" || c.ligado === "misma_captura" || c.ligado === "aproximado"
        ? c.ligado
        : null,
    labs,
    valoraciones,
    solicitud:
      s && (s.modo === "impresa" || s.modo === "sin_imprimir") && texto(s.desde)
        ? {
            modo: s.modo,
            folio: typeof s.folio === "number" ? s.folio : null,
            desde: texto(s.desde)!,
          }
        : null,
    actualizacion:
      a && texto(a.texto) && texto(a.en) ? { texto: texto(a.texto)!, en: texto(a.en)! } : null,
    material:
      m && typeof m.folio === "number"
        ? { folio: m.folio, impresoEn: texto(m.impreso_en), impresion: texto(m.impresion) }
        : null,
    fotos: typeof c.fotos === "number" && c.fotos > 0 ? Math.floor(c.fotos) : 0,
    nota: texto(c.nota),
    agregados: lista(c.agregados).flatMap((g): AgregadoResultado[] => {
      const t = texto(g.texto);
      const en = texto(g.en);
      const por = objeto(g.por);
      return t && en
        ? [
            {
              texto: t,
              en,
              por:
                por && texto(por.id) && texto(por.nombre)
                  ? { id: texto(por.id)!, nombre: texto(por.nombre)! }
                  : null,
            },
          ]
        : [];
    }),
    llegada: c.llegada === true,
    donadores: donadores
      ? { ...donadores, cuentas: cuentasDesdeBase(objeto(c.donadores)?.cuentas) }
      : null,
    serie: c.serie === true,
    deValoracion: c.de_valoracion === true,
  };
}

export function leerUltimoPase(crudo: unknown): UltimoPase | null {
  const c = objeto(crudo);
  const desde = texto(c?.desde);
  if (!c || !desde) return null;
  return { desde, de_pase: c.de_pase === true, dia: texto(c.dia), por: texto(c.por) };
}

// ── Qué se dice ────────────────────────────────────────────────────────────────
const ETIQUETA_VALOR: Record<ClaveValorLab, { etiqueta: string; unidad: string }> = {
  hb: { etiqueta: "Hb", unidad: "g/dL" },
  tp: { etiqueta: "TP", unidad: "s" },
  plaquetas: { etiqueta: "Plaq", unidad: "/µL" },
  glucosa: { etiqueta: "Glu", unidad: "mg/dL" },
  tsh: { etiqueta: "TSH", unidad: "mUI/L" },
};

/** «Hb 10.2 g/dL», «Plaq 120,000 /µL», «TP 13 s». */
export function textoValor(v: Pick<ValorResultado, "clave" | "valor">): string {
  const e = ETIQUETA_VALOR[v.clave];
  const n =
    v.clave === "plaquetas"
      ? Math.round(v.valor).toLocaleString("en-US")
      : v.valor.toLocaleString("en-US", { maximumFractionDigits: v.clave === "tsh" ? 3 : 1 });
  return `${e.etiqueta} ${n} ${e.unidad}`;
}

export function textoOtro(o: Pick<OtroResultado, "nombre" | "valor" | "unidad">): string {
  return [o.nombre, o.valor, o.unidad].filter(Boolean).join(" ");
}

const RESULTADO_VALORACION: Record<ValoracionResultado["resultado"], string> = {
  apto: "Apto",
  no_apto: "No apto",
  apto_con_recomendaciones: "Apto con recomendaciones",
};

export function textoValoracion(v: ValoracionResultado): string {
  return [`${v.tipo.toUpperCase()}: ${RESULTADO_VALORACION[v.resultado]}`, v.riesgo]
    .filter(Boolean)
    .join(" · ");
}

/**
 * Lo que se pidió de un pendiente de laboratorio: la Hb posquirúrgica, solo la Hb; «Tomar TSH», solo
 * la TSH. null = todo lo capturado en esa toma (batería, actualizar, prequirúrgicos).
 */
export function valoresPedidos(tipo: TipoPendiente): readonly ClaveValorLab[] | null {
  if (tipo === "hb_posquirurgica") return ["hb"];
  if (tipo === "tomar_tsh") return ["tsh"];
  return null;
}

/**
 * Tipos cuyo cierre trae (o debería traer) algo que corroborar: si se cierran sin nada, el renglón
 * dice «Completado sin resultado capturado» (en naranja). Los demás (hoja quirúrgica, consentimiento,
 * material, programar cirugía, las preguntas del ingreso…) se cumplen con el cierre mismo: ahí no se
 * dice nada de más.
 *
 * La curación NO está (g1; decisión del jefe, 6 dic, noche): «Curación cerrada sin foto dice solo
 * "Hecho"»: la foto es opcional y la curación no tiene resultado que capturar. Vale para la suelta y
 * para las vueltas de una serie (las que piden foto no se cierran sin ella, 0599). El naranja queda
 * para lo que sí debía traer dato: laboratorios, valoraciones, laboratorio especial sin resultado…
 * Las vueltas de una serie de «otro» y «transfundir» tampoco (h1; decisión del jefe, 6 dic: «quita
 * el completado sin resultado capturado donde no tenga sentido»): cerradas sin foto ni nota dicen
 * solo «Hecho», como la curación. Lo que se repite es la tarea misma (curar, transfundir, revisar
 * algo cada turno), no algo que traiga dato. El pendiente SUELTO de esos tipos conserva el aviso.
 * Las demás series (Hb posquirúrgica, Rx de control, laboratorio especial, interconsulta…) sí
 * esperan dato y lo conservan.
 * Tampoco el «otro» suelto que nació de lo que pidió una valoración (m1; decisión del jefe, 8 dic:
 * «el aviso naranja quitalo»): «Actualizar indicaciones: …» y lo que el valorador pidió con texto
 * libre («Otro»). Se cumplen con hacerlo; no traen dato que capturar. Los demás «otro» sueltos
 * conservan el aviso.
 *
 * Este es el único lugar que lo decide: toda lista de completados pasa por `resumenResultado`
 * (con `esperaResultado`).
 */
export const TIPOS_QUE_ESPERAN_RESULTADO: ReadonlySet<TipoPendiente> = new Set<TipoPendiente>([
  "labs_prequirurgicos",
  "labs_tomados",
  "actualizar_labs",
  "hb_posquirurgica",
  "tomar_tsh",
  "lab_especial",
  "rx_lesion",
  "rx_torax",
  "rx_control",
  "ecg",
  "estudio_gabinete",
  "vpo",
  "vpa",
  "transfundir",
  "interconsulta",
  "otra_unidad",
  "otro",
]);

/** Tipos cuya vuelta de serie se cumple con el cierre mismo (h1): ver arriba. */
const TIPOS_HECHO_EN_SERIE: ReadonlySet<TipoPendiente> = new Set<TipoPendiente>([
  "otro",
  "transfundir",
]);

/** Si un pendiente cerrado sin nada debe decir «Completado sin resultado capturado». */
export function esperaResultado(
  tipo: TipoPendiente,
  serie: boolean,
  /** Nació de lo que pidió una valoración (m1, 0691). */
  deValoracion = false,
): boolean {
  if (!TIPOS_QUE_ESPERAN_RESULTADO.has(tipo)) return false;
  if (serie && TIPOS_HECHO_EN_SERIE.has(tipo)) return false;
  if (deValoracion && tipo === "otro") return false;
  return true;
}

/** Notas de cierre que pone la base y no dicen nada que corroborar. */
const NOTAS_GENERICAS = [/^resultados capturados/i, /^valoración capturada/i];

/**
 * La nota de cierre que se enseña: con el material elegido, la que pone la base («Material solicitado
 * · vale …») sobra; lo dice el resultado. Los donadores completados antes de contarlos ya dicen
 * «confirmados, sin número»: queda solo lo que se escribió.
 */
export function notaDelCierre(nota: string | null | undefined, resultado: unknown): string | null {
  const n = nota?.trim() || null;
  if (n && leerResultado(resultado)?.donadores?.sinNumero)
    return n.replace(/^ya están los donadores(\s*·\s*|$)/i, "") || null;
  return n && /^material (solicitado|guardado)/i.test(n) && leerResultado(resultado)?.material
    ? null
    : n;
}

/** Pieza de texto del resultado; `rojo`: fuera de rango; `alerta`: la glucosa en amarillo (0711). */
export interface PiezaResultado {
  texto: string;
  rojo?: boolean;
  alerta?: boolean;
}

export interface ResumenResultado {
  /**
   * `resultado`: hay algo que mostrar; `sin_resultado`: se esperaba y no hay; `ninguno`: el cierre
   * es el resultado (no se agrega nada), o no está hecho (anulado, no aplica: ya lo dice su motivo).
   */
  clase: "resultado" | "sin_resultado" | "ninguno";
  piezas: PiezaResultado[];
  /** Fotos vivas ligadas al pendiente. */
  fotos: number;
  /** Lo cerrado antes de 0630 ligado por la captura más cercana (no por id). */
  aproximado: boolean;
}

export const SIN_RESULTADO = "Completado sin resultado capturado";

type ConResultado = Pick<RenglonHistorial, "tipo" | "estado" | "cierre_decision"> & {
  /** La nota de cierre si la lista la trae; si no (undefined), la de `resultado.nota`. */
  cierre_nota?: string | null;
  /** Las fotos, si la lista las trae (historial); si no, cuenta la de `resultado.fotos`. */
  fotos?: RenglonHistorial["fotos"];
  resultado?: unknown;
};

/** Las piezas de laboratorio del renglón: lo pedido, sin lo anulado; los fuera de rango en rojo. */
export function piezasDeLabs(
  tipo: TipoPendiente,
  labs: readonly LabsResultado[],
): PiezaResultado[] {
  const pedidos = valoresPedidos(tipo);
  const piezas: PiezaResultado[] = [];
  for (const b of labs) {
    for (const v of b.valores)
      if (!v.anulado && (!pedidos || pedidos.includes(v.clave)))
        piezas.push({
          texto: textoValor(v),
          rojo: v.fuera,
          ...(v.alerta && !v.fuera ? { alerta: true } : {}),
        });
    if (!pedidos) for (const o of b.otros) if (!o.anulado) piezas.push({ texto: textoOtro(o) });
  }
  return piezas;
}

/**
 * Lo que se dice junto a «Hecho … · tardó …»: los valores (los fuera de rango en rojo), la
 * valoración, la nota con que se cerró y cuántas fotos. Anulado y «No aplica» ya dicen su motivo:
 * aquí no se agrega nada.
 */
export function resumenResultado(r: ConResultado): ResumenResultado {
  const res = leerResultado(r.resultado);
  const fotos = r.fotos ? r.fotos.filter((a) => !a.anulado_en).length : (res?.fotos ?? 0);
  const e = estadoRenglon(r);
  if (e !== "hecho") return { clase: "ninguno", piezas: [], fotos, aproximado: false };
  const piezas: PiezaResultado[] = [];
  if (res) {
    piezas.push(...piezasDeLabs(r.tipo, res.labs));
    for (const v of res.valoraciones)
      if (!v.anulada) piezas.push({ texto: textoValoracion(v), rojo: v.resultado === "no_apto" });
    if (res.actualizacion) piezas.push({ texto: res.actualizacion.texto });
    if (res.material) piezas.push({ texto: textoMaterialGuardado(res.material) });
    // Cuántos llegaron ya va en su nombre («Donadores · 1 de 2»); aquí, lo que se comentó antes.
    if (res.donadores?.sinNumero) piezas.push({ texto: "Confirmados, sin número" });
    for (const d of res.donadores?.cuentas ?? [])
      if (d.llegaron === 0 && d.comentario) piezas.push({ texto: `Antes: ${d.comentario}` });
  }
  const nota = notaDelCierre(r.cierre_nota !== undefined ? r.cierre_nota : res?.nota, r.resultado);
  // La nota sale si dice algo propio (la de «Resultados capturados» es de la base) y no repite lo
  // que ya se mostró (la valoración ya dice «Apto»).
  if (nota && !NOTAS_GENERICAS.some((x) => x.test(nota))) piezas.push({ texto: nota });
  // Lo agregado después (g1, 0671): va tras el cierre, en orden.
  for (const g of res?.agregados ?? []) piezas.push({ texto: g.texto });
  // Los valores de la captura se anularon después: se dice, no se esconde.
  const anulado =
    res !== null &&
    piezas.length === 0 &&
    (res.labs.some((b) => b.valores.length + b.otros.length > 0) || res.valoraciones.length > 0);
  if (anulado) piezas.push({ texto: "El resultado capturado se anuló" });
  if (piezas.length || fotos)
    return { clase: "resultado", piezas, fotos, aproximado: res?.ligado === "aproximado" };
  return {
    clase: esperaResultado(r.tipo, res?.serie === true, res?.deValoracion === true)
      ? "sin_resultado"
      : "ninguno",
    piezas: [],
    fotos,
    aproximado: false,
  };
}

/** El resumen en una línea de texto (para «Lo último» del pase y lo impreso). */
export function textoResultado(r: ConResultado): string | null {
  const s = resumenResultado(r);
  if (s.clase === "sin_resultado") return SIN_RESULTADO;
  if (s.clase === "ninguno") return null;
  const partes = s.piezas.map((p) => p.texto);
  if (s.fotos) partes.push(s.fotos === 1 ? "1 foto" : `${s.fotos} fotos`);
  return partes.join(" · ") || null;
}

// ── «Desde el último pase» ─────────────────────────────────────────────────────
export interface DesdeElPase {
  pase: UltimoPase;
  /** Lo cerrado desde entonces (hecho, no aplica; los anulados no), del más reciente al más antiguo. */
  renglones: RenglonHistorial[];
}

/**
 * Lo que se cerró desde el pase de visita anterior (la definición es de la base,
 * `app.ultimo_pase_de`): protocolo y demás, para corroborar de un vistazo. null sin la lectura.
 */
export function desdeElUltimoPase(
  h: Pick<HistorialPendientes, "protocolo" | "otros"> & {
    ultimo_pase?: unknown;
  },
): DesdeElPase | null {
  const pase = leerUltimoPase(h.ultimo_pase);
  if (!pase) return null;
  const desde = Date.parse(pase.desde);
  const renglones = [...h.protocolo, ...h.otros]
    .filter(
      (r) =>
        r.estado !== "abierto" &&
        r.cierre_decision !== "anulado" &&
        r.cerrado_en !== null &&
        Date.parse(r.cerrado_en) >= desde,
    )
    .sort((a, b) => Date.parse(b.cerrado_en!) - Date.parse(a.cerrado_en!));
  return { pase, renglones };
}
