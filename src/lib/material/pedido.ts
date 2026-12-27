/**
 * El pedido de material de osteosíntesis (migraciones 1283–1286): lo que devuelve la base, el borrador
 * que edita el panel de pedir, lo que se manda a guardar y los textos de cada estado. Puro: sin red ni
 * pantallas. La base vuelve a validar todo; aquí se avisa antes con las mismas reglas.
 *
 * Hasta tres opciones, la primera obligatoria; cada una, un sistema (entra de golpe lo que viene
 * puesto; lo opcional, a un toque) o «Material a medida». De cada pieza, cuántas y sus medidas, las dos
 * opcionales: sin número se pide igual. Nadie elige proveedor.
 */
import { juntarTextos, type Choque } from "@/lib/dominio/guardado";
import { comparable, limpiarTexto } from "./claves";
import { fechaCorta } from "./contratos";
import { claveCompleta, unicaDe, type Terminaciones } from "./terminaciones";
import { rangoDeDiametro, rangoDeLongitud } from "./rangos";
import {
  clavesDeJuegoDe,
  medidaComparable,
  nombreDeRenglon,
  type ClaveDeJuego,
  type DetalleSistema,
  type FilaSistema,
  type RenglonSistema,
} from "./sistemas";
import { sugerenciasDeLlenado } from "./sugerencias";

export const OPCIONES_MAX = 3;
export const RENGLONES_PEDIDO_MAX = 80;
export const CANTIDAD_MAX = 99;
export const COMPLEMENTO_MAX = 120;
export const OBSERVACIONES_MAX = 300;
export const A_MEDIDA = "Material a medida";

// ── Lo que devuelve la base ──────────────────────────────────────────────────────────────────────
export type EstadoPedido =
  "solicitado" | "confirmado" | "sin_existencia" | "falta_pedir" | "no_requiere" | "sin_contestar";
export type EstadoOpcion = "pendiente" | "confirmada" | "sin_existencia";

/** El estado del material para una lista o un bloque: lo que pintan la insignia y la marca. */
export interface EstadoEnLista {
  estado: EstadoPedido;
  /** La opción confirmada. */
  opcion: number | null;
  nombre: string | null;
}

export interface RenglonPedido {
  tipo: "pieza" | "juego";
  clave: string | null;
  /** «.00.01»; vacío: no se eligió o la clave no lleva (1458). */
  terminacion: string;
  juegoId: string | null;
  /** Ya con su medida: «Clavillo de Kirschner liso 2.0 mm». */
  nombre: string;
  medida: string | null;
  cantidad: number | null;
  complemento: string | null;
  /** Las claves del juego completo (vacío en una pieza). */
  claves: ClaveDeJuego[];
}

export interface RespuestaDeOpcion {
  /** Solo a la jefatura. */
  empresa: string | null;
  estado: EstadoOpcion;
  nota: string | null;
  /** No tiene ninguna pieza de esta opción. */
  sinNada: boolean;
  faltan: string[];
}

export interface OpcionPedida {
  id: string;
  orden: number;
  sistemaId: string | null;
  nombre: string;
  estado: EstadoOpcion;
  /** Quién de la jefatura la marcó a mano. */
  aMano: string | null;
  renglones: RenglonPedido[];
  respuestas: RespuestaDeOpcion[];
}

/**
 * Por qué no se puede pedir o cambiar (app.material_motivo_no_cambia, 1293). Los tres últimos: ya se pidió
 * y desde ahí solo lo cambia la jefatura.
 */
export type MotivoNoCambia = "cerrado" | "sin_nombre" | "con_fecha" | "externa" | "urgencia";
export const TEXTO_NO_CAMBIA: Record<MotivoNoCambia, string> = {
  cerrado: "Ya no admite cambios de material.",
  sin_nombre: "Elige tu nombre para elegir o cambiar el material.",
  con_fecha: "Ya tiene fecha: el material solo lo cambia la jefatura.",
  externa: "Ya se envió: el material solo lo cambia la jefatura.",
  urgencia: "Ya se pidió: solo lo cambia la jefatura.",
};
/** Por qué no se elige material desde Piso a quien ya se operó, y qué hacer si va a otra cirugía. */
export const YA_SE_OPERO =
  "Ya se operó. Si va a otra cirugía, inicia su protocolo o agrega su pendiente de material.";
const motivoDe = (v: unknown): MotivoNoCambia | null =>
  typeof v === "string" && Object.hasOwn(TEXTO_NO_CAMBIA, v) ? (v as MotivoNoCambia) : null;

/** app.pedido_material: siempre dice el estado; con pedido, sus opciones. */
export interface PedidoMaterial {
  estado: EstadoPedido;
  esJefe: boolean;
  /** La cirugía sigue viva (o el paciente, internado). */
  abierto: boolean;
  /** Es el de una cirugía ya hecha: solo se ve (1318). */
  operada: boolean;
  /** Quien mira puede pedirlo, si no hay pedido, o cambiarlo, si ya lo hay (1293). Lo decide la base. */
  puedeCambiar: boolean;
  /** Por qué no; null si puede. */
  motivoNoCambia: MotivoNoCambia | null;
  solicitudId: string | null;
  version: number | null;
  nombre: string | null;
  opcionConfirmada: number | null;
  solicitadaEn: string | null;
  solicitadaPor: string | null;
  /** Se pidió escrito (vale de Piso o antes del panel): solo se sabe su nombre. */
  enTexto: boolean;
  folio: number | null;
  /** El vale ya se imprimió. */
  impreso: boolean;
  /** La última impresión, si es de quien mira y de hace menos de 10 minutos: la puede quitar (1414). */
  impresion: string | null;
  observaciones: string | null;
  dia: string | null;
  diaAntes: string | null;
  /** Cambió de hora, turno o sala el mismo día. */
  cambioDeHora: boolean;
  sinConfirmar: boolean;
  /** Su cirugía es hoy (o todavía sin día); false si es otro día. Solo cuenta con `sinConfirmar` (1344). */
  paraHoy: boolean;
  reconfirmar: boolean;
  masDeUnMes: boolean;
  /** Se borró sola la confirmación a mano, y nadie ha vuelto a confirmar: pasó a la siguiente cirugía o cambió su día (1387). */
  vuelvePor: "cirugia" | "fecha" | null;
  /** Urgencia sin hora de quirófano con otro material agregado: puede ser de ella o de la siguiente (1387). */
  sinHora: boolean;
  opciones: OpcionPedida[];
  /** Los demás pedidos vivos del paciente, para otra cirugía (1344). Solo se ven. */
  otros: OtroPedido[];
}

/** Cómo quedó lo impreso de la solicitud, tras imprimirla o quitar una impresión. */
export type Impresion = Pick<PedidoMaterial, "impreso" | "impresion">;

/** Otro pedido vivo del mismo paciente, aparte del principal. */
export type OtroPedido = Pick<
  PedidoMaterial,
  | "estado"
  | "nombre"
  | "opcionConfirmada"
  | "solicitadaPor"
  | "folio"
  | "impreso"
  | "observaciones"
  | "dia"
  | "diaAntes"
  | "vuelvePor"
  | "opciones"
> & { solicitudId: string };

const texto = (v: unknown): string => (typeof v === "string" ? v : "");
const textoONulo = (v: unknown): string | null => (typeof v === "string" && v ? v : null);
const numeroONulo = (v: unknown): number | null =>
  typeof v === "number" && Number.isFinite(v) ? v : null;
const objetos = (v: unknown): Record<string, unknown>[] =>
  Array.isArray(v)
    ? v.filter((x): x is Record<string, unknown> => typeof x === "object" && x !== null)
    : [];
const ESTADOS: readonly EstadoPedido[] = [
  "solicitado",
  "confirmado",
  "sin_existencia",
  "falta_pedir",
  "no_requiere",
  "sin_contestar",
];
/** Lo que la ficha dice de «¿Requiere material?»: lo que se manda como visto al contestar (1341). */
export const requiereSegun = (estado: EstadoPedido): boolean | null =>
  estado === "sin_contestar" ? null : estado !== "no_requiere";
export const estadoDe = (v: unknown): EstadoPedido =>
  ESTADOS.find((e) => e === v) ?? "sin_contestar";
const estadoOpcionDe = (v: unknown): EstadoOpcion =>
  v === "confirmada" || v === "sin_existencia" ? v : "pendiente";

const vuelvePorDe = (v: unknown): PedidoMaterial["vuelvePor"] =>
  v === "cirugia" || v === "fecha" ? v : null;

export function renglonesPedidosDe(v: unknown): RenglonPedido[] {
  return objetos(v).map((r) => ({
    tipo: r.tipo === "juego" ? "juego" : "pieza",
    clave: textoONulo(r.clave),
    terminacion: texto(r.terminacion),
    juegoId: textoONulo(r.juego_id),
    nombre: texto(r.nombre),
    medida: textoONulo(r.medida),
    cantidad: numeroONulo(r.cantidad),
    complemento: textoONulo(r.complemento),
    claves: clavesDeJuegoDe(objetos(r.claves).map((k) => ({ ...k, nombre_corto: k.nombre }))),
  }));
}

const opcionesDe = (v: unknown): OpcionPedida[] =>
  objetos(v).map((o) => ({
    id: texto(o.id),
    orden: numeroONulo(o.orden) ?? 1,
    sistemaId: textoONulo(o.sistema_id),
    nombre: texto(o.nombre),
    estado: estadoOpcionDe(o.estado),
    aMano: textoONulo(o.a_mano),
    renglones: renglonesPedidosDe(o.renglones),
    respuestas: objetos(o.respuestas).map((r) => ({
      empresa: textoONulo(r.empresa),
      estado: estadoOpcionDe(r.estado),
      nota: textoONulo(r.nota),
      sinNada: r.completa === true,
      faltan: Array.isArray(r.faltan) ? r.faltan.map(texto).filter(Boolean) : [],
    })),
  }));

export function pedidoDe(v: unknown): PedidoMaterial {
  const p = (typeof v === "object" && v !== null ? v : {}) as Record<string, unknown>;
  return {
    estado: estadoDe(p.estado),
    esJefe: p.es_jefe === true,
    abierto: p.abierto === true,
    operada: p.operada === true,
    puedeCambiar: p.puede_cambiar === true,
    motivoNoCambia: motivoDe(p.motivo_no_cambia),
    solicitudId: textoONulo(p.solicitud_id),
    version: numeroONulo(p.version),
    nombre: textoONulo(p.nombre),
    opcionConfirmada: numeroONulo(p.opcion_confirmada),
    solicitadaEn: textoONulo(p.solicitada_en),
    solicitadaPor: textoONulo(p.solicitada_por),
    enTexto: p.en_texto === true,
    folio: numeroONulo(p.folio),
    impreso: textoONulo(p.impreso_en) !== null,
    impresion: textoONulo(p.impresion),
    observaciones: textoONulo(p.observaciones),
    dia: textoONulo(p.dia),
    diaAntes: textoONulo(p.dia_antes),
    cambioDeHora: textoONulo(p.inicio_antes) !== null,
    sinConfirmar: p.sin_confirmar === true,
    paraHoy: p.para_hoy !== false,
    reconfirmar: p.reconfirmar === true,
    masDeUnMes: p.mas_de_un_mes === true,
    vuelvePor: vuelvePorDe(p.vuelve_por),
    sinHora: p.sin_hora === true,
    opciones: opcionesDe(p.opciones),
    otros: objetos(p.otros).map((o) => ({
      solicitudId: texto(o.solicitud_id),
      estado: estadoDe(o.estado),
      nombre: textoONulo(o.nombre),
      opcionConfirmada: numeroONulo(o.opcion_confirmada),
      solicitadaPor: textoONulo(o.solicitada_por),
      folio: numeroONulo(o.folio),
      impreso: textoONulo(o.impreso_en) !== null,
      observaciones: textoONulo(o.observaciones),
      dia: textoONulo(o.dia),
      diaAntes: textoONulo(o.dia_antes),
      vuelvePor: vuelvePorDe(o.vuelve_por),
      opciones: opcionesDe(o.opciones),
    })),
  };
}

// ── Textos del estado ────────────────────────────────────────────────────────────────────────────
export const NOMBRE_ESTADO: Record<EstadoPedido, string> = {
  solicitado: "Solicitado",
  confirmado: "Confirmado",
  sin_existencia: "Sin existencia",
  falta_pedir: "Falta elegir el material",
  no_requiere: "No requiere",
  sin_contestar: "Sin contestar",
};

/** «Confirmado · opción 2: DCS»; con la primera, solo «Confirmado». */
export function textoDeEstado(
  estado: EstadoPedido,
  opcion: number | null = null,
  nombre: string | null = null,
): string {
  if (estado !== "confirmado" || !opcion || opcion < 2) return NOMBRE_ESTADO[estado];
  return `Confirmado · opción ${opcion}${nombre ? `: ${nombre}` : ""}`;
}

export function textoDePedido(
  p: Pick<PedidoMaterial, "estado" | "opcionConfirmada" | "opciones">,
): string {
  const o = p.opciones.find((x) => x.orden === p.opcionConfirmada);
  return textoDeEstado(p.estado, p.opcionConfirmada, o?.nombre ?? null);
}

/** Lo que conviene saber del momento del pedido (o null). `aviso` va en naranja. */
export function notaDePedido(p: PedidoMaterial): { texto: string; aviso: boolean } | null {
  // Ya se operó: nadie tiene nada que confirmar.
  if (p.operada) return null;
  // Si su día ya pasó tampoco hay nada que confirmar, y no se dice que es hoy.
  if (p.estado === "solicitado" && p.sinConfirmar)
    return p.paraHoy
      ? { texto: "Es para hoy: no se pide confirmación. Vale el papel.", aviso: false }
      : null;
  if (p.reconfirmar && p.diaAntes)
    return p.dia
      ? {
          texto: `Cambió de día (era ${fechaCorta(p.diaAntes)}): el proveedor confirma otra vez.`,
          aviso: true,
        }
      : p.vuelvePor === "fecha"
        ? null // Ya lo dice `porQueDe`.
        : { texto: "Se quedó sin fecha: se confirma otra vez cuando la tenga.", aviso: false };
  if (p.cambioDeHora && p.estado === "confirmado")
    return { texto: "Cambió de hora el mismo día: sigue confirmado.", aviso: false };
  if (p.masDeUnMes && p.estado === "solicitado")
    return { texto: "Le aparece al proveedor cuando falte un mes.", aviso: false };
  return null;
}

/** Por qué está así el pedido, en pocas palabras. Lo decide la base (1387). */
export function porQueDe(
  p: Pick<PedidoMaterial, "vuelvePor" | "dia" | "diaAntes"> &
    Partial<Pick<PedidoMaterial, "sinHora" | "operada">>,
): string[] {
  if (p.operada) return [];
  const fecha = !p.dia ? "se quedó sin fecha" : p.diaAntes ? "cambió la fecha" : "ya tiene fecha";
  return [
    ...(p.sinHora ? ["Falta la hora de quirófano: no se sabe de cuál cirugía es."] : []),
    ...(p.vuelvePor
      ? [`Vuelve a Solicitado: ${p.vuelvePor === "cirugia" ? "cambió de cirugía" : fecha}.`]
      : []),
  ];
}

// ── El borrador del panel ────────────────────────────────────────────────────────────────────────
export interface PiezaBorrador {
  uid: string;
  tipo: "pieza" | "juego";
  clave: string | null;
  /** null: no se ha elegido (si su contrato trae una sola, es esa); vacío: ya se pidió sin decirla. */
  terminacion: string | null;
  juegoId: string | null;
  nombre: string;
  medida: string | null;
  tipoClave: string | null;
  /** Del catálogo nacional: de ahí sale el diámetro (vacía si no se ha leído). */
  descripcion: string;
  claves: ClaveDeJuego[];
  /** Va en el pedido. */
  puesta: boolean;
  /** Opcional en su sistema: sale en «También tiene». */
  opcional: boolean;
  cantidad: number | null;
  complemento: string;
}

export interface OpcionBorrador {
  uid: string;
  /** null: «Material a medida». */
  sistemaId: string | null;
  nombre: string;
  piezas: PiezaBorrador[];
}

export interface PedidoBorrador {
  opciones: OpcionBorrador[];
  observaciones: string;
}

let consecutivo = 0;
const uid = () => `p${++consecutivo}`;

export const pedidoVacio = (): PedidoBorrador => ({ opciones: [], observaciones: "" });

const deSistema = (r: RenglonSistema): PiezaBorrador => ({
  uid: uid(),
  tipo: r.tipo,
  clave: r.tipo === "pieza" ? r.clave : null,
  terminacion: null,
  juegoId: r.tipo === "juego" ? r.juegoId : null,
  nombre: nombreDeRenglon(r),
  medida: r.tipo === "pieza" ? r.medida : null,
  tipoClave: r.tipo === "pieza" ? r.tipoClave : null,
  descripcion: r.tipo === "pieza" ? r.descripcion : "",
  claves: r.tipo === "juego" ? r.claves : [],
  puesta: !r.opcional,
  opcional: r.opcional,
  cantidad: null,
  complemento: "",
});

/** Elegir un sistema: entra de golpe lo que viene puesto; lo opcional queda a un toque. */
export function opcionDeSistema(s: DetalleSistema): OpcionBorrador {
  return {
    uid: uid(),
    sistemaId: s.id,
    nombre: s.nombre,
    // Una clave que el catálogo nacional excluyó ya no se ofrece sola.
    piezas: s.renglones.filter((r) => r.tipo === "juego" || !r.excluida).map(deSistema),
  };
}

export const opcionAMedida = (): OpcionBorrador => ({
  uid: uid(),
  sistemaId: null,
  nombre: A_MEDIDA,
  piezas: [],
});

const llaveBase = (r: Pick<PiezaBorrador, "tipo" | "clave" | "juegoId" | "medida">): string =>
  r.tipo === "juego" ? `j:${r.juegoId}` : `p:${r.clave}|${medidaComparable(r.medida)}`;

/** Para cambiar un pedido: lo que se pidió, puesto. */
export function borradorDePedido(p: PedidoMaterial | null): PedidoBorrador {
  if (!p) return pedidoVacio();
  return {
    observaciones: p.observaciones ?? "",
    opciones: p.opciones.map((o) => ({
      uid: uid(),
      sistemaId: o.sistemaId,
      nombre: o.nombre,
      piezas: o.renglones.map((r) => ({
        uid: uid(),
        tipo: r.tipo,
        clave: r.clave,
        terminacion: r.terminacion,
        juegoId: r.juegoId,
        nombre: r.nombre,
        medida: r.medida,
        tipoClave: null,
        descripcion: "",
        claves: r.claves,
        puesta: true,
        opcional: false,
        cantidad: r.cantidad,
        complemento: r.complemento ?? "",
      })),
    })),
  };
}

/** Al cambiar un pedido: ofrece también lo que su sistema tiene y no se pidió. */
export function completarConSistema(o: OpcionBorrador, s: DetalleSistema): OpcionBorrador {
  const suyas = s.renglones.map(deSistema);
  const porLlave = new Map(suyas.map((x) => [llaveBase(x), x]));
  const ya = new Set(o.piezas.map(llaveBase));
  return {
    ...o,
    piezas: [
      ...o.piezas.map((x) => {
        const d = porLlave.get(llaveBase(x));
        return d ? { ...x, tipoClave: d.tipoClave, descripcion: d.descripcion } : x;
      }),
      ...suyas
        .filter((x) => !ya.has(llaveBase(x)))
        .map((x) => ({ ...x, puesta: false, opcional: true })),
    ],
  };
}

export interface PiezaDelBuscador {
  clave: string;
  nombreCorto: string;
  tipo?: string | null;
  descripcion?: string;
}

/** Agrega del catálogo; si ya estaba quitada, la vuelve a poner en su lugar. */
export function agregarPieza(o: OpcionBorrador, c: PiezaDelBuscador): OpcionBorrador {
  const quitada = o.piezas.find((x) => x.tipo === "pieza" && x.clave === c.clave && !x.puesta);
  if (quitada) return cambiarPieza(o, quitada.uid, { puesta: true });
  if (o.piezas.length >= RENGLONES_PEDIDO_MAX) return o;
  return {
    ...o,
    piezas: [
      ...o.piezas,
      {
        uid: uid(),
        tipo: "pieza",
        clave: c.clave,
        terminacion: null,
        juegoId: null,
        nombre: c.nombreCorto,
        medida: null,
        tipoClave: c.tipo ?? null,
        descripcion: c.descripcion ?? "",
        claves: [],
        puesta: true,
        opcional: false,
        cantidad: null,
        complemento: "",
      },
    ],
  };
}

export type CambioDePieza = Partial<
  Pick<PiezaBorrador, "puesta" | "cantidad" | "complemento" | "terminacion">
>;

export const cambiarPieza = (
  o: OpcionBorrador,
  id: string,
  cambio: CambioDePieza,
): OpcionBorrador => ({
  ...o,
  piezas: o.piezas.map((x) => (x.uid === id ? { ...x, ...cambio } : x)),
});

/**
 * Qué se puede escribir en las medidas de una pieza: lo de su tipo, afinado con lo que ya se sabe (con
 * el calibre fijo, el largo; en tornillos y pernos, el largo que dice el catálogo).
 */
export function sugerenciasDePieza(x: PiezaBorrador): string[] {
  if (x.tipo === "juego") return [];
  if (x.medida && /clavillo|alambre|aguja|kirschner/i.test(`${x.tipoClave} ${x.nombre}`))
    return ["largo 150 mm", "largo 230 mm"];
  const largo = rangoDeLongitud(x.descripcion);
  if (largo && largo.max > largo.min && /^(tornillo|perno)/i.test(x.nombre))
    return ["todas las medidas", `largo ${largo.min} a ${largo.max} mm`];
  return sugerenciasDeLlenado(x.tipoClave, x.nombre);
}

/** La misma clave otra vez, con otra medida u otra terminación, justo debajo. */
export function otraMedida(o: OpcionBorrador, id: string): { opcion: OpcionBorrador; uid: string } {
  const i = o.piezas.findIndex((x) => x.uid === id);
  if (i < 0) return { opcion: o, uid: id };
  const nueva = { ...o.piezas[i], uid: uid(), terminacion: null, cantidad: null, complemento: "" };
  return { opcion: { ...o, piezas: o.piezas.toSpliced(i + 1, 0, nueva) }, uid: nueva.uid };
}

export const puestas = (o: OpcionBorrador): PiezaBorrador[] => o.piezas.filter((x) => x.puesta);

/** Pone la terminación de las piezas nuevas cuyo contrato trae una sola. Lo ya pedido no cambia. */
export const conSuTerminacion = (p: PedidoBorrador, t: Terminaciones): PedidoBorrador => ({
  ...p,
  opciones: p.opciones.map((o) => ({
    ...o,
    piezas: o.piezas.map((x) =>
      x.terminacion === null && unicaDe(t, x.clave)
        ? { ...x, terminacion: unicaDe(t, x.clave) }
        : x,
    ),
  })),
});

/** Dos renglones iguales (misma clave, terminación, medida y complemento) no caben en una opción. */
export function piezaRepetida(o: OpcionBorrador): PiezaBorrador | null {
  const vistas = new Set<string>();
  for (const x of puestas(o)) {
    const k = `${llaveBase(x)}|${x.terminacion ?? ""}|${medidaComparable(x.complemento)}`;
    if (vistas.has(k)) return x;
    vistas.add(k);
  }
  return null;
}

/** Lo que impide pedir, en llano; null = listo. */
export function faltaParaPedir(p: PedidoBorrador, eligiendo = false): string | null {
  if (!p.opciones.length || eligiendo) return "Elige el sistema";
  if (p.opciones.some((o) => !puestas(o).length)) return "Deja al menos una pieza en cada opción";
  for (const o of p.opciones) {
    const x = piezaRepetida(o);
    if (x) return `${x.nombre} está dos veces: ponle otra medida`;
  }
  return null;
}

/** p_opciones y p_observaciones de app.fn_pedir_material. */
export interface CargaPedido {
  opciones: {
    sistema_id: string | null;
    renglones: (
      | {
          tipo: "pieza";
          clave: string;
          terminacion?: string;
          medida: string | null;
          cantidad: number | null;
          complemento: string | null;
        }
      | { tipo: "juego"; juego_id: string }
    )[];
  }[];
  observaciones: string | null;
}

export function cargaDePedido(p: PedidoBorrador): CargaPedido {
  return {
    opciones: p.opciones.slice(0, OPCIONES_MAX).map((o) => ({
      sistema_id: o.sistemaId,
      renglones: puestas(o).map((x) =>
        x.tipo === "juego"
          ? { tipo: "juego" as const, juego_id: x.juegoId ?? "" }
          : {
              tipo: "pieza" as const,
              clave: x.clave ?? "",
              ...(x.terminacion ? { terminacion: x.terminacion } : {}),
              medida: x.medida,
              cantidad: x.cantidad,
              complemento: limpiarTexto(x.complemento).slice(0, COMPLEMENTO_MAX) || null,
            },
      ),
    })),
    observaciones: limpiarTexto(p.observaciones).slice(0, OBSERVACIONES_MAX) || null,
  };
}

// ── Lo que se armó en un formulario, contra el pedido que ya hay ──────────────────────────────────
/** Una opción como la compara la base (app.material_firma_opcion): sin importar el orden de las piezas. */
const firmaDeOpcion = (
  sistema: string | null,
  renglones: readonly {
    tipo: "pieza" | "juego";
    base: string | null;
    medida?: string | null;
    cantidad?: number | null;
    complemento?: string | null;
  }[],
): string =>
  JSON.stringify([
    sistema,
    renglones
      .map((r) =>
        JSON.stringify([
          r.tipo,
          r.base,
          medidaComparable(r.medida ?? null),
          r.cantidad ?? null,
          medidaComparable(r.complemento ?? null),
        ]),
      )
      .sort(),
  ]);

/** Qué tiene distinto el pedido que hay de lo que se mandó; null: es lo mismo, y ya quedó. */
export function diferenciaConLoMandado(
  p: Pick<PedidoMaterial, "opciones" | "observaciones">,
  carga: CargaPedido,
): "opciones" | "observaciones" | null {
  const hay = p.opciones.map((o) =>
    firmaDeOpcion(
      o.sistemaId,
      o.renglones.map((r) => ({ ...r, base: r.tipo === "juego" ? r.juegoId : claveCompleta(r) })),
    ),
  );
  const mandado = carga.opciones.map((o) =>
    firmaDeOpcion(
      o.sistema_id,
      o.renglones.map((r) =>
        r.tipo === "juego" ? { tipo: r.tipo, base: r.juego_id } : { ...r, base: claveCompleta(r) },
      ),
    ),
  );
  if (JSON.stringify(hay) !== JSON.stringify(mandado)) return "opciones";
  return limpiarTexto(p.observaciones ?? "") === limpiarTexto(carga.observaciones ?? "")
    ? null
    : "observaciones";
}

/**
 * Lo que se dice cuando la cirugía ya tiene otro pedido. Se lee tras «su material quedó solo como «DHS»», que es lo que
 * enseñan la urgencia y la solicitud externa ante un error; por eso empieza con «Después». No dice que lo mío nunca llegó:
 * pudo guardarse, perderse la respuesta y cambiarlo la jefatura.
 */
export function textoDeOtroPedido(
  p: Pick<PedidoMaterial, "nombre" | "solicitadaPor" | "observaciones" | "puedeCambiar">,
  que: "opciones" | "observaciones",
): string {
  const quien = p.solicitadaPor ?? "otra persona";
  const cambiarlo = p.puedeCambiar
    ? "Si hace falta, cámbialo en la cirugía."
    : "Si hace falta, lo cambia la jefatura.";
  // Quién escribió las observaciones no se sabe: `solicitadaPor` es de quien eligió el material.
  return que === "opciones"
    ? `Después, ${quien} dejó otro pedido para esta cirugía${p.nombre ? ` («${p.nombre}»)` : ""} y es el que vale. El que armaste aquí no está guardado. ${cambiarlo}`
    : `Después quedó el pedido con el material que elegiste, pero ${
        p.observaciones ? `con otras observaciones: «${p.observaciones}»` : "sin observaciones"
      }. Las tuyas no están guardadas. ${cambiarlo}`;
}

// ── «Guardar como sistema» (solo jefatura) ───────────────────────────────────────────────────────
/** El diámetro escrito en el campo («2.0» en un clavillo de 1.0 a 2.5) es lo que define la pieza. */
function medidaQueDefine(x: PiezaBorrador): string | null {
  if (x.medida) return x.medida;
  const m = /^\s*(\d+(?:[.,]\d+)?)\s*(?:mm)?\s*$/.exec(x.complemento);
  const r = rangoDeDiametro(x.descripcion);
  if (!m || !r || r.max <= r.min) return null;
  const n = m[1].replace(",", ".");
  return Number(n) >= r.min && Number(n) <= r.max ? `${n} mm` : null;
}

export type RenglonParaSistema =
  | { clave: string; medida?: string | null; opcional?: boolean }
  | { juegoId: string; opcional?: boolean };

/** Lo puesto queda «viene puesto»; lo demás, opcional. Sin cantidades ni complementos. */
export function comoSistema(o: OpcionBorrador): RenglonParaSistema[] {
  const vistas = new Set<string>();
  return o.piezas.flatMap((x): RenglonParaSistema[] => {
    const medida = medidaQueDefine(x);
    const llave = llaveBase({ ...x, medida });
    if (vistas.has(llave)) return [];
    vistas.add(llave);
    return x.tipo === "juego"
      ? [{ juegoId: x.juegoId ?? "", opcional: !x.puesta }]
      : [{ clave: x.clave ?? "", medida, opcional: !x.puesta }];
  });
}

/** ¿Lo armado difiere de su sistema? Entonces la jefatura puede guardarlo como otro. */
export function ajustada(o: OpcionBorrador): boolean {
  if (!puestas(o).length) return false;
  if (!o.sistemaId) return true;
  return o.piezas.some((x) => x.puesta === x.opcional);
}

// ── Elegir sistema ───────────────────────────────────────────────────────────────────────────────
/**
 * Los sugeridos para la operación (prefijos CIE-9 del sistema), primero los que nombran el hueso o la
 * palabra del diagnóstico y la operación.
 */
export function sugeridosPara(
  sistemas: readonly FilaSistema[],
  cie9: string | null | undefined,
  contexto = "",
): FilaSistema[] {
  const c = (cie9 ?? "").trim();
  if (!c) return [];
  const palabras = comparable(contexto)
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length > 4);
  const puntos = (s: FilaSistema) => {
    const t = comparable(`${s.nombre} ${s.para ?? ""} ${s.region}`);
    return palabras.reduce((n, w) => n + (t.includes(w) ? 1 : 0), 0);
  };
  return sistemas
    .filter((s) => s.activo && s.cie9Prefijos.some((p) => c.startsWith(p)))
    .map((s, i) => ({ s, i, n: puntos(s) }))
    .sort((a, b) => b.n - a.n || a.i - b.i)
    .map((x) => x.s);
}

/** Palabras que no dicen de qué hueso se trata: solo desempatan. */
const SIN_LUGAR = new Set(
  (
    "fractura fracturas luxacion lesion trauma expuesta cerrada abierta conminuta transversa inestable " +
    "derecha derecho izquierda izquierdo bilateral lateral medial anterior posterior superior inferior " +
    "proximal distal diafisis diafisaria metafisaria epifisis tercio medio extremo hueso huesos parte partes " +
    "trazo requiere estable compresion " +
    "osteosintesis reduccion fijacion fijador externo rafi placa placas clavo clavos tornillo tornillos " +
    "canulado canulados clavillo clavillos alambre banda tension cerclaje bloqueo bloqueada expansivo " +
    "protesis artrosis artritis artrodesis retiro material operado postoperado control danos"
  ).split(" "),
);
const VACIAS = new Set(
  "del las los una uno con sin por para que otra otro otras otros mas esta este".split(" "),
);
const palabrasDe = (t: string): string[] => [
  ...new Set(
    comparable(t)
      // Como lo dicen el catálogo de diagnósticos y las notas, a como lo dicen los sistemas.
      .replace(/\bfemoral/g, "femur")
      .replace(/\bhumeral/g, "humero")
      .replace(/\b(epifisis|extremo|extremidad|parte) inferior\b/g, "distal")
      .replace(/\b(epifisis|extremo|extremidad|parte) superior\b/g, "proximal")
      .replace(/\bperone distal\b/g, "perone distal maleolo")
      .split(/[^a-z0-9]+/)
      .filter((w) => w.length > 2 && !/^\d/.test(w) && !VACIAS.has(w)),
  ),
];
/** Llevan prefijo: «transtrocantérica» e «intertrocantérica», «bimaleolar» y «maléolo». */
const RAICES = ["trocanter", "maleol", "condil"];
/** «tibia» y «tibial», «clavícula» y «clavicular»: la misma raíz. */
const mismaRaiz = (a: string, b: string): boolean => {
  if (a === b || RAICES.some((r) => a.includes(r) && b.includes(r))) return true;
  const [corta, larga] = a.length < b.length ? [a, b] : [b, a];
  return corta.length > 4 && larga.startsWith(corta.slice(0, 6));
};

/**
 * Sin código de operación (lo común en Piso): los sistemas cuyo hueso o uso («para», región o nombre)
 * nombra el diagnóstico, primero los que más se le parecen. Un diagnóstico que no dice dónde no
 * sugiere nada.
 */
export function sugeridosPorDiagnostico(
  sistemas: readonly FilaSistema[],
  contexto: string,
): FilaSistema[] {
  const palabras = palabrasDe(contexto);
  if (palabras.every((w) => SIN_LUGAR.has(w))) return [];
  return sistemas
    .filter((s) => s.activo)
    .map((s, i) => {
      const cuantas = (t: string, valen: string[]) => {
        const suyas = palabrasDe(t);
        return valen.filter((w) => suyas.some((x) => mismaRaiz(w, x))).length;
      };
      const uso = `${s.para ?? ""} ${s.region}`;
      const lugares = palabras.filter(
        (w) =>
          !SIN_LUGAR.has(w) && palabrasDe(uso).some((x) => !SIN_LUGAR.has(x) && mismaRaiz(w, x)),
      ).length;
      const n = lugares + cuantas(s.region, palabras) + cuantas(`${s.nombre} ${uso}`, palabras);
      return { s, i, lugares, n };
    })
    .filter((x) => x.lugares > 0)
    .sort((a, b) => b.n - a.n || a.i - b.i)
    .map((x) => x.s);
}

/** Busca en lo que ya se tiene (nombre, para qué y región), sin acentos. */
export function buscarEnSistemas(sistemas: readonly FilaSistema[], q: string): FilaSistema[] {
  const palabras = comparable(q).split(/\s+/).filter(Boolean);
  if (!palabras.length) return [];
  return sistemas.filter((s) => {
    const t = comparable(`${s.nombre} ${s.para ?? ""} ${s.region}`);
    return s.activo && palabras.every((w) => t.includes(w));
  });
}

// ── El vale ──────────────────────────────────────────────────────────────────────────────────────
/** «M-000005»: con su letra no se confunde con el vale de Piso, que lleva su propia cuenta. */
export const folioDeVale = (folio: number): string => `M-${String(folio).padStart(6, "0")}`;

/** app.vale_material: lo que lleva el papel. */
export interface ValeMaterial {
  folio: number;
  solicitadaEn: string;
  /** Zona horaria del hospital. */
  zona: string | null;
  solicita: {
    nombre: string;
    tipo: string | null;
    grado: string | null;
    matricula: string | null;
  } | null;
  observaciones: string | null;
  dia: string | null;
  urgencia: boolean;
  paciente: {
    nombre: string;
    nss: string | null;
    agregado: string | null;
    edad: number | null;
    sexo: string | null;
    cama: string | null;
    internado: boolean;
  };
  diagnostico: string;
  procedimiento: string;
  cie9: string | null;
  opciones: { orden: number; nombre: string; renglones: RenglonPedido[] }[];
}

export function valeDe(v: unknown): ValeMaterial | null {
  const x = (typeof v === "object" && v !== null ? v : {}) as Record<string, unknown>;
  const folio = numeroONulo(x.folio);
  if (folio === null) return null;
  const [quien] = objetos([x.solicita]);
  return {
    folio,
    solicitadaEn: texto(x.solicitada_en),
    zona: textoONulo(x.zona),
    solicita: quien
      ? {
          nombre: texto(quien.nombre),
          tipo: textoONulo(quien.tipo),
          grado: textoONulo(quien.grado),
          matricula: textoONulo(quien.matricula),
        }
      : null,
    observaciones: textoONulo(x.observaciones),
    dia: textoONulo(x.dia),
    urgencia: x.urgencia === true,
    paciente: {
      nombre: texto(x.paciente),
      nss: textoONulo(x.nss),
      agregado: textoONulo(x.agregado),
      edad: numeroONulo(x.edad),
      sexo: textoONulo(x.sexo),
      cama: textoONulo(x.cama),
      internado: x.internado === true,
    },
    diagnostico: texto(x.diagnostico),
    procedimiento: texto(x.procedimiento),
    cie9: textoONulo(x.cie9),
    opciones: objetos(x.opciones).map((o) => ({
      orden: numeroONulo(o.orden) ?? 1,
      nombre: texto(o.nombre),
      renglones: renglonesPedidosDe(o.renglones),
    })),
  };
}

// ── «Qué pedidos cambian» antes de aplicar un contrato (1286) ────────────────────────────────────
export interface PedidoQueCambia {
  solicitudId: string;
  paciente: string;
  dia: string | null;
  nombre: string;
  estado: EstadoPedido;
  despues: EstadoPedido;
  piezas: { clave: string; nombre: string; de: string | null; a: string | null }[];
}

export function pedidosQueCambianDe(v: unknown): PedidoQueCambia[] {
  return objetos(v).map((p) => ({
    solicitudId: texto(p.solicitud_id),
    paciente: texto(p.paciente),
    dia: textoONulo(p.dia),
    nombre: texto(p.nombre),
    estado: estadoDe(p.estado),
    despues: estadoDe(p.despues),
    piezas: objetos(p.piezas).map((k) => ({
      clave: texto(k.clave),
      nombre: texto(k.nombre),
      de: textoONulo(k.de),
      a: textoONulo(k.a),
    })),
  }));
}

// ── Dos personas a la vez (1387) ─────────────────────────────────────────────────────────────────
/** El pedido como se veía al abrirlo. Una opción no cambia por dentro: basta su id. */
export interface PedidoVisto {
  opciones: { id: string }[];
  observaciones: string | null;
  confirmadas: { id: string }[];
}
export const pedidoVisto = (p: PedidoMaterial | null): PedidoVisto => ({
  opciones: (p?.opciones ?? []).map((o) => ({ id: o.id })),
  observaciones: p?.observaciones ?? null,
  confirmadas: (p?.opciones ?? [])
    .filter((o) => o.estado === "confirmada")
    .map((o) => ({ id: o.id })),
});

/** Lo marcado a mano en cada opción (por su id). */
export type MarcasVistas = Record<string, EstadoOpcion | null>;
export const marcasVistas = (p: PedidoMaterial): MarcasVistas =>
  Object.fromEntries(p.opciones.map((o) => [o.id, o.aMano ? o.estado : null]));

/** Un choque de Material, ya escrito para su tarjeta. */
export interface ChoqueEscrito {
  titulo: string;
  choque: Choque;
  tuyo: string;
  textoDejar: string;
  textoPoner: string;
  /** Los dos textos en uno, si solo chocó un texto y caben. */
  junto: string | null;
}

interface OpcionDicha {
  nombre: string;
  piezas: string[];
}
const piezaDicha = (r: {
  nombre: string;
  terminacion?: string | null;
  cantidad: number | null;
  complemento: string | null;
}): string =>
  [r.nombre, r.terminacion, r.complemento].filter(Boolean).join(" ") +
  (r.cantidad ? ` ×${r.cantidad}` : "");

/** «1. DHS con Tornillo ×4»: con el mismo sistema, solo en qué se distingue de la otra. */
function escribirOpciones(estas: OpcionDicha[], otras: OpcionDicha[]): string {
  return estas
    .map((o, i) => {
      const otra = otras[i];
      const lleva = o.piezas.filter((x) => !otra?.piezas.includes(x));
      const falta = otra?.piezas.filter((x) => !o.piezas.includes(x)) ?? [];
      const en =
        otra?.nombre !== o.nombre
          ? ""
          : lleva.length
            ? ` con ${lleva.join(", ")}`
            : falta.length
              ? ` sin ${falta.join(", ")}`
              : "";
      return `${i + 1}. ${o.nombre}${en}`;
    })
    .join("\n");
}

/** Cuántos cambios se escriben uno por uno. */
const CAMBIOS_A_LA_VISTA = 6;

interface PiezaComparable {
  nombre: string;
  terminacion?: string | null;
  complemento: string | null;
  cantidad: number | null;
}
interface OpcionComparable {
  nombre: string;
  /** Sin él (lo que contesta un choque), se busca por su nombre. */
  sistemaId?: string | null;
  piezas: PiezaComparable[];
}
const comparables = (b: PedidoBorrador): OpcionComparable[] =>
  b.opciones.map((o) => ({ nombre: o.nombre, sistemaId: o.sistemaId, piezas: puestas(o) }));

/** Lo que cambió quien lo está guardando, o lo que cambió la otra persona. */
const VERBOS = {
  mio: { mas: "agregas", menos: "quitas" },
  suyo: { mas: "se agregó", menos: "se quitó" },
};
const mayuscula = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

/**
 * «DHS · Tornillo cortical ×5, antes ×3»: solo en qué cambian unas opciones contra como se abrieron. Con `ids`, nada
 * más las que cambian de esas (las que ya se confirmaron). Vacío si no cambia nada.
 */
function cambiosDeOpciones(
  original: PedidoMaterial | null,
  nuevas: readonly OpcionComparable[],
  { ids, de = "mio" }: { ids?: readonly string[]; de?: keyof typeof VERBOS } = {},
): string {
  const verbo = VERBOS[de];
  const cuantas = (n: number | null) => (n === null ? "sin número" : `×${n}`);
  const porPieza = (l: readonly PiezaComparable[]) =>
    new Map(
      l.map((x) => {
        const complemento = limpiarTexto(x.complemento ?? "") || null;
        return [piezaDicha({ ...x, complemento, cantidad: null }), x.cantidad];
      }),
    );
  // Cada opción de antes con la suya de ahora; dos «Material a medida» van en su orden.
  const antes = original?.opciones ?? [];
  const usadas = new Set<OpcionComparable>();
  const parejas = antes.map((o) => {
    const suya = nuevas.find(
      (x) =>
        !usadas.has(x) &&
        x.nombre === o.nombre &&
        (x.sistemaId === undefined || x.sistemaId === o.sistemaId),
    );
    if (suya) usadas.add(suya);
    return suya ?? null;
  });
  const enLugar = new Set<OpcionComparable>();
  const lineas = antes.flatMap((o, i) => {
    const suya = parejas[i];
    if (!suya) {
      const otra = nuevas[i];
      const nueva = otra && !usadas.has(otra);
      if (nueva) enLugar.add(otra);
      if (ids && !ids.includes(o.id)) return [];
      return [
        nueva ? `${otra.nombre} en lugar de ${o.nombre}` : `${mayuscula(verbo.menos)} ${o.nombre}`,
      ];
    }
    if (ids && !ids.includes(o.id)) return [];
    const eran = porPieza(o.renglones);
    const son = porPieza(suya.piezas);
    return [
      ...[...son].flatMap(([pieza, n]) => {
        const era = eran.get(pieza);
        if (era === undefined) return [`${verbo.mas} ${pieza}${n === null ? "" : ` ×${n}`}`];
        return era === n ? [] : [`${pieza} ${cuantas(n)}, antes ${cuantas(era)}`];
      }),
      ...[...eran.keys()].filter((x) => !son.has(x)).map((x) => `${verbo.menos} ${x}`),
    ].map((x) => `${o.nombre} · ${x}`);
  });
  if (!ids)
    lineas.push(
      ...nuevas
        .filter((x) => !usadas.has(x) && !enLugar.has(x))
        .map((x) => `${mayuscula(verbo.mas)} ${x.nombre}`),
    );
  const resto = lineas.length - CAMBIOS_A_LA_VISTA;
  return [
    ...lineas.slice(0, CAMBIOS_A_LA_VISTA),
    ...(resto > 0 ? [`y ${resto} ${resto === 1 ? "cambio" : "cambios"} más`] : []),
  ].join("\n");
}

/** «Dejar el de ahora»: toma del pedido recién leído solo lo que chocó; lo demás sigue como se escribió. */
export function dejarPedidoDeAhora(
  b: PedidoBorrador,
  original: PedidoMaterial | null,
  visto: PedidoVisto,
  nuevo: PedidoMaterial,
  choque: Choque,
): {
  borrador: PedidoBorrador;
  /** Contra qué se compara lo que se siga cambiando. */
  original: PedidoMaterial;
  visto: PedidoVisto;
  /** Queda algo suyo por guardar. */
  queda: boolean;
} {
  const choco = (d: string) => choque.tipo !== "egresado" && choque.datos.some((x) => x.dato === d);
  const opcionesDe = (x: PedidoBorrador) => JSON.stringify(cargaDePedido(x).opciones);
  const suyas =
    !choco("opciones") &&
    !choco("confirmadas") &&
    opcionesDe(b) !== opcionesDe(borradorDePedido(original));
  const suyo =
    !choco("observaciones") &&
    limpiarTexto(b.observaciones) !== limpiarTexto(original?.observaciones ?? "");
  const deAhora = borradorDePedido(nuevo);
  const vistoAhora = pedidoVisto(nuevo);
  // De lo suyo se conserva también lo visto: si alguien lo cambia mientras tanto, vuelve a avisar.
  return {
    borrador: {
      ...deAhora,
      ...(suyas ? { opciones: b.opciones } : {}),
      ...(suyo ? { observaciones: b.observaciones } : {}),
    },
    original: {
      ...nuevo,
      ...(suyas ? { opciones: original?.opciones ?? [] } : {}),
      ...(suyo ? { observaciones: original?.observaciones ?? null } : {}),
    },
    visto: {
      ...vistoAhora,
      ...(suyas ? { opciones: visto.opciones, confirmadas: visto.confirmadas } : {}),
      ...(suyo ? { observaciones: visto.observaciones } : {}),
    },
    queda: suyas || suyo,
  };
}

/** Lo que cambió en el pedido mientras se editaba (`original`: como se abrió), y lo que se quería guardar. */
export function choqueDePedido(
  b: PedidoBorrador,
  choque: Choque,
  original: PedidoMaterial | null = null,
): ChoqueEscrito {
  const base = {
    titulo: "El pedido ya cambió",
    choque,
    tuyo: "",
    textoDejar: "Dejar el de ahora",
    textoPoner: "Poner el mío",
    junto: null,
  };
  if (choque.tipo === "egresado") return base;
  const dato = (d: string) => choque.datos.find((x) => x.dato === d);
  const opciones = dato("opciones");
  const observaciones = dato("observaciones");
  const confirmadas = dato("confirmadas");
  const mias = b.opciones.map((o) => ({
    nombre: o.nombre,
    piezas: puestas(o).map((x) =>
      piezaDicha({ ...x, complemento: limpiarTexto(x.complemento) || null }),
    ),
  }));
  const suyas: OpcionComparable[] = objetos(opciones?.ahora).map((o) => ({
    nombre: texto(o.nombre),
    piezas: objetos(o.piezas).map((r) => ({
      nombre: texto(r.nombre),
      terminacion: textoONulo(r.terminacion),
      cantidad: numeroONulo(r.cantidad),
      complemento: textoONulo(r.complemento),
    })),
  }));
  const deAhora = suyas.map((o) => ({ ...o, piezas: o.piezas.map(piezaDicha) }));
  // Contra como se abrió, qué cambió cada quien. Si se abrió vacío o alguno solo cambió el orden, una contra la otra.
  const cambiaron =
    original?.opciones.length && suyas.length
      ? cambiosDeOpciones(original, suyas, { de: "suyo" })
      : "";
  const cambio = cambiaron && cambiosDeOpciones(original, comparables(b));
  const nota = (v: string) => (v ? `Observaciones: «${v}»` : "Sin observaciones");
  const mia = limpiarTexto(b.observaciones).slice(0, OBSERVACIONES_MAX);
  const suya = texto(observaciones?.ahora);
  const junto = observaciones && choque.datos.length === 1 && mia ? juntarTextos(suya, mia) : "";
  const soloConfirmadas = confirmadas !== undefined && choque.datos.length === 1;
  return {
    titulo: soloConfirmadas ? "Ya confirmaron lo que cambiaste" : base.titulo,
    choque: {
      ...choque,
      datos: [
        ...(opciones
          ? [
              {
                ...opciones,
                ahora: cambio
                  ? cambiaron
                  : escribirOpciones(deAhora, mias) || "Sin material pedido",
              },
            ]
          : []),
        ...(confirmadas
          ? [
              {
                ...confirmadas,
                ahora: `Confirmado: ${objetos(confirmadas.ahora)
                  .map((o) => texto(o.nombre))
                  .join(", ")}`,
              },
            ]
          : []),
        ...(observaciones ? [{ ...observaciones, ahora: nota(suya) }] : []),
      ],
    },
    tuyo: [
      opciones
        ? cambio || escribirOpciones(mias, deAhora)
        : confirmadas
          ? cambiosDeOpciones(original, comparables(b), {
              ids: objetos(confirmadas.ahora).map((o) => texto(o.id)),
            }) || escribirOpciones(mias, [])
          : null,
      observaciones ? nota(mia) : null,
    ]
      .filter(Boolean)
      .join("\n"),
    textoDejar: soloConfirmadas ? "Dejar lo confirmado" : base.textoDejar,
    textoPoner: soloConfirmadas ? "Cambiarlo de todos modos" : base.textoPoner,
    junto:
      junto && junto !== mia && junto !== suya && junto.length <= OBSERVACIONES_MAX ? junto : null,
  };
}

const MARCA: Record<EstadoOpcion, string> = {
  confirmada: "confirmada",
  sin_existencia: "sin existencia",
  pendiente: "sin marca",
};
/** Otra persona de la jefatura marcó antes: qué opción, cómo y cuál queda. */
export function choqueDeMarca(
  p: PedidoMaterial,
  opcionId: string,
  estado: EstadoOpcion,
  choque: Choque,
): ChoqueEscrito {
  const decir = (id: string, v: unknown) => {
    const o = p.opciones.find((x) => x.id === id);
    return `${o ? `${o.orden}. ${o.nombre}` : "Otra opción"}: ${MARCA[estadoOpcionDe(v)]}`;
  };
  return {
    titulo: "Ya lo marcaron a mano",
    choque:
      choque.tipo === "egresado"
        ? choque
        : { ...choque, datos: choque.datos.map((d) => ({ ...d, ahora: decir(d.dato, d.ahora) })) },
    tuyo: decir(opcionId, estado),
    textoDejar: "Dejar lo de ahora",
    textoPoner: "Poner lo mío",
    junto: null,
  };
}
