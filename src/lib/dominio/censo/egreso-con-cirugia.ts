/**
 * Egresar a un paciente con cirugía programada (docs/especificacion/egresar-con-cirugia.md, 1590): la alerta dice el día y pide el
 * motivo; el motivo dice qué egreso es. Aquí, lo que no depende de la pantalla: qué se pregunta, qué se manda y qué se dice de lo
 * que quedó. Las reglas son de la base (Quirófano, 1424). Puro.
 */
import { fechaLarga } from "../quirofano/dia";
import type { TipoEgreso } from "./tipos";
import {
  AHORA_EGRESO,
  DESPUES,
  egresaDeVerdad,
  medioSugerido,
  OTRA,
  planEgreso,
  salePeseAlPrioritario,
  type ContextoEgreso,
  type MotivoSinCirugia,
  type PlanEgreso,
  type Respuestas,
} from "./salidas";

/** Una cirugía abierta de quien se va a egresar (`app.egreso_cirugias`). Sin fecha: por programar. */
export interface CirugiaDelEgreso {
  id: string;
  que: string;
  sala: string | null;
  /** AAAA-MM-DD */
  fecha: string | null;
  /** HH:MM, del hospital. */
  hora: string | null;
  esHoy: boolean;
  /** Ya pasó su hora y nadie la ha cerrado: pudo operarse. */
  porCerrar: boolean;
  /** De urgencia y sin lugar en la programación. */
  urgencia?: boolean;
  material: { que: string; confirmado: boolean } | null;
}

/** Lo que se veía de cada una al confirmar: si cambió, la base no guarda. */
export type CirugiaVista = Pick<CirugiaDelEgreso, "id" | "sala" | "fecha" | "hora"> &
  Partial<Pick<CirugiaDelEgreso, "material">>;

export interface CirugiaQuitada {
  que: string;
  sala: string | null;
  fecha: string | null;
  hora: string | null;
  material: { que: string; cancelado: boolean } | null;
}

export interface CirugiaDeRegreso {
  que: string;
  sala: string | null;
  fecha: string | null;
  hora: string | null;
  resultado: "en_su_lugar" | "por_programar" | "sin_cambio";
  /** Por qué no recuperó su lugar (ocupado, no_cabe, cerrado, ya_paso…). */
  motivo: string | null;
  /** La frase de la base. */
  texto: string;
  material: { que: string; igual: boolean } | null;
}

// ── Motivos ────────────────────────────────────────────────────────────────────
export type MotivoDelEgreso =
  | "no_quiere"
  | "alta_voluntaria"
  | "no_necesita"
  | "traslado"
  | "defuncion"
  | "cambio_servicio"
  | "otra";

/** «Otra causa» abre la segunda pregunta. */
export const OTRA_CAUSA = "otra_causa";
/** La causa se escribe (o pasa a otro servicio). */
export const LARGO_CAUSA_EGRESO = 300;

export const ETIQUETA_MOTIVO_EGRESO: Record<MotivoDelEgreso, string> = {
  no_quiere: "Ya no se quiere operar",
  alta_voluntaria: "Alta voluntaria",
  no_necesita: "Ya no necesita cirugía",
  traslado: "Traslado a otra unidad",
  defuncion: "Defunción",
  cambio_servicio: "Pasa a otro servicio",
  otra: "Otra causa",
};

const EGRESO_DE: Record<MotivoDelEgreso, TipoEgreso> = {
  no_quiere: "alta",
  alta_voluntaria: "alta_voluntaria",
  no_necesita: "alta",
  traslado: "traslado",
  defuncion: "defuncion",
  cambio_servicio: "cambio_servicio",
  otra: "alta",
};

/** Por qué se va sin operarse, para cerrar su protocolo si sigue abierto (0421): sale del mismo motivo. */
const SIN_CIRUGIA_DE: Partial<Record<MotivoDelEgreso, MotivoSinCirugia>> = {
  no_quiere: "no_quiere",
  no_necesita: "manejo_conservador",
  otra: "otra_causa",
};

/** Las opciones de la alerta. Con un prioritario del jefe abierto, solo los egresos que no esperan (0602). */
export function motivosDeLaAlerta(
  conPrioritario: boolean,
  marcado?: string | null,
): { valor: string; titulo: string }[] {
  const todos = [
    ...(["no_quiere", "alta_voluntaria", "no_necesita", "traslado", "defuncion"] as const).map(
      (m) => ({ valor: m as string, titulo: ETIQUETA_MOTIVO_EGRESO[m] }),
    ),
    { valor: OTRA_CAUSA, titulo: ETIQUETA_MOTIVO_EGRESO.otra },
  ].filter((o) => !conPrioritario || salePeseAlPrioritario(o.valor));
  // Lo que ya se había elegido en otra pantalla («Alta voluntaria» del menú «Más») sale primero.
  const primero = marcado === "cambio_servicio" ? OTRA_CAUSA : marcado;
  return [...todos.filter((o) => o.valor === primero), ...todos.filter((o) => o.valor !== primero)];
}

/** Las respuestas de la alerta: `qx` (el motivo), `qx_otra` (cuál otra causa) y `qx_causa` (escrita). */
export function motivoElegido(a: Respuestas): MotivoDelEgreso | null {
  if (!a.qx) return null;
  if (a.qx === OTRA_CAUSA) return (a.qx_otra as MotivoDelEgreso | undefined) ?? null;
  return a.qx as MotivoDelEgreso;
}

export const causaEscrita = (a: Respuestas) =>
  motivoElegido(a) === "otra" ? a.qx_causa?.trim() || undefined : undefined;

/** «Ya no se quiere operar», o la causa que se escribió. */
export function textoMotivo(a: Respuestas): string {
  const m = motivoElegido(a);
  return m ? (causaEscrita(a) ?? ETIQUETA_MOTIVO_EGRESO[m]) : "";
}

/**
 * Las mismas respuestas del egreso de siempre, con lo que el motivo ya contestó: qué egreso es, por qué se va sin operarse y,
 * mientras no se cambie, cómo se va (lo que ya se había dicho, o lo sugerido).
 */
export function conElMotivo(
  a: Respuestas,
  c: Pick<ContextoEgreso, "ambulanciaSugerida" | "ambulanciaPedida" | "yaSeFue">,
): Respuestas {
  const m = motivoElegido(a);
  if (!m) return a;
  const tipo = EGRESO_DE[m];
  const sinMedio = tipo === "defuncion" || tipo === "cambio_servicio";
  return {
    ...a,
    tipo,
    hora: a.hora ?? AHORA_EGRESO,
    sin_cirugia: SIN_CIRUGIA_DE[m],
    medio: sinMedio ? undefined : (a.medio ?? medioSugerido(c)),
  };
}

/** Lo que se manda de la cirugía con el egreso. Sin motivo si no tenía: solo lo que se veía. */
export interface CirugiaDelPlan {
  motivo?: MotivoDelEgreso;
  detalle?: string;
  vistas: readonly CirugiaVista[];
  /** Qué motivo guardado se veía (su `en`), o null si ninguno. */
  previsto?: string | null;
}

/** El motivo que ya se había dicho cuando la ambulancia todavía no estaba (`app.cirugias_para_egreso`). */
export interface MotivoPrevisto {
  motivo: MotivoDelEgreso;
  detalle: string | null;
  /** La unidad a la que va, si es traslado. */
  destino: string | null;
  /** Cuál: si otra persona lo cambia, la base no guarda. */
  en: string;
  /** Su cirugía sigue como cuando se dijo; si no, se vuelve a preguntar. */
  igual: boolean;
}

export const textoPrevisto = (m: MotivoPrevisto) => m.detalle ?? ETIQUETA_MOTIVO_EGRESO[m.motivo];

/** Lo ya contestado al irse el paciente: no se vuelve a preguntar. Null si hay que preguntar. */
export function respuestasPrevistas(
  m: MotivoPrevisto | null | undefined,
  c: Pick<ContextoEgreso, "tipoInicial" | "unidadesDestino">,
): Respuestas | null {
  // «Alta voluntaria» del menú «Más», con otro motivo guardado: manda lo que se acaba de tocar.
  if (!m?.igual || (c.tipoInicial && c.tipoInicial !== m.motivo)) return null;
  const unidades = c.unidadesDestino ?? [];
  return {
    ...(m.motivo === "otra"
      ? { qx: OTRA_CAUSA, qx_otra: "otra", qx_causa: m.detalle ?? undefined }
      : { qx: m.motivo }),
    medio: "ambulancia",
    ...(m.motivo !== "traslado"
      ? {}
      : !m.destino
        ? { ud: DESPUES }
        : !unidades.length || unidades.includes(m.destino)
          ? { ud: m.destino }
          : { ud: OTRA, ud_txt: m.destino }),
  };
}

/** Su cirugía cambió después de guardar el motivo. */
export const avisoDelPrevisto = (m: MotivoPrevisto, tiene: boolean) => ({
  titulo: tiene ? "Su cirugía cambió" : "Ya no tiene cirugía programada",
  detalle: `Cambió después de anotar el motivo del egreso: ${textoPrevisto(m)}.${tiene ? " Revísala y elige el motivo." : ""}`,
});

export const loVistoDe = (cs: readonly CirugiaDelEgreso[]): CirugiaVista[] =>
  cs.map(({ id, sala, fecha, hora, material }) => ({ id, sala, fecha, hora, material }));

export function planConCirugia(
  a: Respuestas,
  c: ContextoEgreso,
  cirugias: readonly CirugiaDelEgreso[],
  previsto: MotivoPrevisto | null = null,
): PlanEgreso & { cirugia: CirugiaDelPlan } {
  return {
    ...planEgreso(conElMotivo(a, c), c),
    cirugia: {
      motivo: motivoElegido(a) ?? undefined,
      detalle: causaEscrita(a),
      vistas: loVistoDe(cirugias),
      previsto: previsto?.en ?? null,
    },
  };
}

// ── Lo que se dice ─────────────────────────────────────────────────────────────
const lugar = (c: { sala: string | null; hora: string | null }) =>
  [c.sala, c.hora].filter(Boolean).join(", ");

/** La que da nombre a la alerta: la primera con la hora pasada, o la primera con fecha. */
export const cirugiaPrincipal = <T extends { porCerrar: boolean }>(cs: readonly T[]): T | null =>
  cs.find((c) => c.porCerrar) ?? cs[0] ?? null;

export function tituloDeLaAlerta(c: CirugiaDelEgreso): string {
  if (!c.fecha)
    return c.porCerrar ? "Tiene una cirugía sin cerrar" : "Tiene una cirugía por programar";
  if (c.porCerrar) {
    const dia = c.esHoy ? "hoy" : `el ${fechaLarga(c.fecha)}`;
    return `Su cirugía era ${dia}${c.hora ? ` a las ${c.hora}` : ""} y no se ha cerrado`;
  }
  if (c.esHoy) return `Su cirugía es hoy${c.hora ? ` a las ${c.hora}` : ""}`;
  return `Está programado para el ${fechaLarga(c.fecha)}`;
}

/** «Paciente · 08:00, Sala 2» (hoy, la hora ya va en el título) y, si tiene más de una, cuáles son las otras. */
export function detalleDeLaAlerta(
  paciente: string,
  c: CirugiaDelEgreso,
  todas: readonly CirugiaDelEgreso[] = [],
): string {
  const donde = !c.fecha
    ? c.que
    : c.esHoy || c.porCerrar
      ? c.sala
      : [c.hora, c.sala].filter(Boolean).join(", ");
  const otras = todas.filter((x) => x.id !== c.id);
  const mas = otras.length
    ? `También: ${otras
        .map((x) => `${x.que}${x.fecha ? `, ${fechaLarga(x.fecha)}` : ", por programar"}`)
        .join("; ")}`
    : null;
  return [paciente, donde, mas].filter(Boolean).join(" · ");
}

/** La programaron o la quitaron mientras se egresaba: se dice, y se vuelve a contestar. */
export const avisoCirugiaCambio = (tiene: boolean) => ({
  titulo: tiene ? "Otra persona acaba de programar su cirugía" : "Ya no tiene cirugía programada",
  detalle: tiene
    ? "No se guardó nada. Elige el motivo del egreso."
    : "Cambió mientras lo egresabas. No se guardó nada: vuelve a contestar.",
});

// ── Lo que se tenía enfrente al contestar ──────────────────────────────────────
/** Lo que la alerta y la hoja enseñan de su cirugía. Va en el borrador, para comparar al volver. */
export interface LoVistoDeSuCirugia {
  cirugias: Pick<CirugiaDelEgreso, "id" | "que" | "sala" | "fecha" | "hora" | "material">[];
  /** El motivo ya anotado, si esperaba la ambulancia. */
  motivo: Pick<MotivoPrevisto, "motivo" | "detalle" | "destino"> | null;
}

export const loVistoDeSuCirugia = (
  cs: readonly CirugiaDelEgreso[],
  previsto: MotivoPrevisto | null,
): LoVistoDeSuCirugia => ({
  cirugias: cs
    .map(({ id, que, sala, fecha, hora, material }) => ({ id, que, sala, fecha, hora, material }))
    .sort((x, y) => (x.id < y.id ? -1 : 1)),
  motivo: previsto && {
    motivo: previsto.motivo,
    detalle: previsto.detalle,
    destino: previsto.destino,
  },
});

const igual = (x: unknown, y: unknown) => JSON.stringify(x) === JSON.stringify(y);
const dichaEntera = (c: LoVistoDeSuCirugia["cirugias"][number]) =>
  [c.que, c.fecha ? fechaLarga(c.fecha) : "por programar", lugar(c)].filter(Boolean).join(", ");

/** Qué cambió de lo que se tenía enfrente, y cómo está ahora. Vacío: nada. */
export function cambiosDeSuCirugia(
  antes: LoVistoDeSuCirugia,
  ahora: LoVistoDeSuCirugia,
): { dato: string; titulo: string; ahora: string }[] {
  const cuales = (x: LoVistoDeSuCirugia) =>
    x.cirugias.map(({ id, que, sala, fecha, hora }) => ({ id, que, sala, fecha, hora }));
  const material = (x: LoVistoDeSuCirugia) =>
    x.cirugias
      .filter((c) => [antes, ahora].every((y) => y.cirugias.some((o) => o.id === c.id)))
      .map((c) => c.material);
  const materiales = ahora.cirugias.flatMap((c) =>
    c.material
      ? [`${c.material.que}${c.material.confirmado ? ", confirmado por el proveedor" : ""}`]
      : [],
  );
  return [
    ...(igual(cuales(antes), cuales(ahora))
      ? []
      : [
          {
            dato: "cirugia",
            titulo: ahora.cirugias.length ? "Su cirugía cambió" : "Ya no tiene cirugía programada",
            ahora: ahora.cirugias.length
              ? `Ahora: ${ahora.cirugias.map(dichaEntera).join("; ")}`
              : "Cambió mientras lo egresabas",
          },
        ]),
    ...(igual(material(antes), material(ahora))
      ? []
      : [
          {
            dato: "material",
            titulo: "Cambió el material de su cirugía",
            ahora: `Ahora: ${materiales.join("; ") || "sin material pedido"}`,
          },
        ]),
    ...(igual(antes.motivo, ahora.motivo)
      ? []
      : [
          {
            dato: "motivo",
            titulo: "Cambió el motivo anotado de su egreso",
            ahora: `Ahora: ${ahora.motivo ? (ahora.motivo.detalle ?? ETIQUETA_MOTIVO_EGRESO[ahora.motivo.motivo]) : "ninguno"}`,
          },
        ]),
  ];
}

/** «No cambia nada: sigue programado». */
export const alCancelar = (c: CirugiaDelEgreso) =>
  c.porCerrar ? "No cambia nada" : c.fecha ? "No cambia nada: sigue programado" : "No cambia nada";

/** Un renglón de lo que se cancela, de lo que se canceló o de lo que regresó. */
export interface RenglonCirugia {
  clave: string;
  icono: "calendario" | "edificio" | "matraz";
  titulo: string;
  detalle: string;
}

const tituloCirugia = (c: { que: string; fecha: string | null }) =>
  c.fecha ? `Cirugía del ${fechaLarga(c.fecha)}` : c.que;

const renglones = <
  T extends { que: string; sala: string | null; fecha: string | null; hora: string | null },
>(
  cs: readonly T[],
  textos: (c: T) => {
    cirugia: string;
    lugar: string;
    material: { que: string; detalle: string } | null;
  },
): RenglonCirugia[] =>
  cs.flatMap((c, i) => {
    const t = textos(c);
    return [
      {
        clave: `${i}-cirugia`,
        icono: "calendario" as const,
        titulo: tituloCirugia(c),
        detalle: t.cirugia,
      },
      ...(lugar(c)
        ? [{ clave: `${i}-lugar`, icono: "edificio" as const, titulo: lugar(c), detalle: t.lugar }]
        : []),
      ...(t.material
        ? [
            {
              clave: `${i}-material`,
              icono: "matraz" as const,
              titulo: t.material.que,
              detalle: t.material.detalle,
            },
          ]
        : []),
    ];
  });

/** «Al egresar se cancela». */
export const loQueSeCancela = (cs: readonly CirugiaDelEgreso[]): RenglonCirugia[] =>
  renglones(cs, (c) => ({
    cirugia: c.fecha
      ? c.que
      : c.urgencia
        ? "De urgencia: sale de la guardia"
        : "Por programar: ya no espera fecha",
    lugar: "La sala queda libre",
    material: c.material && {
      que: c.material.que,
      detalle: `Se cancela el pedido.${c.material.confirmado ? " El proveedor ya confirmó el material." : ""}`,
    },
  }));

/** «Se canceló», con el motivo en palabras. */
export const loQueSeCancelo = (cs: readonly CirugiaQuitada[], motivo: string): RenglonCirugia[] =>
  renglones(cs, (c) => ({
    cirugia: `Cancelada: ${motivo.charAt(0).toLowerCase()}${motivo.slice(1)}`,
    lugar: "Libre para otra cirugía",
    material: c.material && {
      que: c.material.que,
      detalle: c.material.cancelado ? "Pedido cancelado" : "Su pedido no cambió",
    },
  }));

export interface LoQueRegreso {
  /** «La cirugía regresó a su lugar» o por qué no. */
  titulo: string;
  /** «Programado» o «Cirugía por programar». */
  estado: string;
  enSuLugar: boolean;
  renglones: RenglonCirugia[];
}

const TITULO_REGRESO: Record<string, string> = {
  ocupado: "Su lugar ya se ocupó",
  no_cabe: "Ya no cabe en ese turno",
  cerrado: "Ese lugar ya no está abierto para el servicio",
  ya_paso: "Su hora ya pasó",
  sin_autorizar: "Su lugar todavía no estaba autorizado",
  sin_lugar: "Sigue por programar",
  otra_persona: "Otra persona ya la cambió: se quedó como está",
};
const LUGAR_PERDIDO: Record<string, string> = {
  ocupado: "Ya tiene otra cirugía",
  no_cabe: "Ya no cabe en ese turno",
  cerrado: "Ya no está abierto para el servicio",
  ya_paso: "Su hora ya pasó",
  sin_autorizar: "Todavía no estaba autorizado",
};

/** Qué pasó con su cirugía al deshacer el egreso; null si no tenía. */
export function loQueRegreso(
  cs: readonly CirugiaDeRegreso[],
  /** ¿El proveedor ya lo había confirmado? Se sabe de lo que se veía al egresar. */
  confirmados: readonly string[] = [],
): LoQueRegreso | null {
  if (!cs.length) return null;
  // Si alguna no volvió, esa es la que hay que decir.
  const perdida = cs.find((c) => c.resultado !== "en_su_lugar");
  const material = (c: CirugiaDeRegreso) =>
    c.material && {
      que: c.material.que,
      detalle: c.material.igual
        ? `El pedido volvió igual${confirmados.includes(c.material.que) ? ": el proveedor ya lo había confirmado" : ""}`
        : "Pedido otra vez: el proveedor tiene que volver a confirmar",
    };
  const filas = cs.flatMap((c, i): RenglonCirugia[] => {
    const clave = (r: RenglonCirugia) => ({ ...r, clave: `${i}/${r.clave}` });
    if (c.resultado === "en_su_lugar")
      return renglones([c], () => ({
        cirugia: "Programada otra vez",
        lugar: "Apartada otra vez",
        material: material(c),
      })).map(clave);
    if (c.resultado === "sin_cambio")
      return [
        clave({
          clave: "cirugia",
          icono: "calendario",
          titulo: tituloCirugia(c),
          detalle: c.texto,
        }),
      ];
    const m = material(c);
    const donde = [c.sala, c.fecha ? fechaLarga(c.fecha).replace(/ de \S+$/, "") : null, c.hora]
      .filter(Boolean)
      .join(", ");
    return [
      ...(donde
        ? [
            clave({
              clave: "lugar",
              icono: "edificio",
              titulo: donde,
              detalle: LUGAR_PERDIDO[c.motivo ?? ""] ?? c.texto,
            }),
          ]
        : []),
      clave({
        clave: "cirugia",
        icono: "calendario",
        titulo: donde ? "Su cirugía quedó por programar" : c.que,
        detalle: donde ? "El jefe le da nueva fecha" : "Espera fecha",
      }),
      ...(m
        ? [clave({ clave: "material", icono: "matraz", titulo: m.que, detalle: m.detalle })]
        : []),
    ];
  });
  return {
    titulo: perdida
      ? (TITULO_REGRESO[perdida.motivo ?? ""] ?? perdida.texto)
      : cs.length > 1
        ? "Las cirugías regresaron a su lugar"
        : "La cirugía regresó a su lugar",
    estado: !perdida
      ? "Programado"
      : perdida.resultado === "sin_cambio"
        ? "En el censo"
        : "Cirugía por programar",
    enSuLugar: !perdida,
    renglones: filas,
  };
}

/** El botón que guarda. Si la ambulancia todavía no está, no se va ni se cancela nada. */
export function textoConfirmarConCirugia(plan: PlanEgreso, varias: boolean): string {
  if (!egresaDeVerdad(plan)) return "Dejar en alta demorada";
  const que = varias ? "cancelar cirugías" : "cancelar cirugía";
  return plan.tipo === "defuncion" ? `Registrar defunción y ${que}` : `Egresar y ${que}`;
}
