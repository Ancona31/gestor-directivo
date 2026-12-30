/**
 * La cama y dónde espera, como se veían al abrir (1419): lo que mandan sus guardados para no pisar lo que otra persona
 * cambió, y cómo se dice cada valor en la tarjeta de choque. Puro.
 */
import type { Choque, Visto } from "@/lib/dominio/guardado";
import { ETIQUETA_ESTADO } from "./etiquetas";
import { textoEsperaCama } from "./espera";
import type { LugarEspera } from "./espera";
import type { DecisionTomada } from "./hilo";
import type { EstadoEstancia, ResultadoValoracion, ValorActualizacion } from "./tipos";

/** La cama es un solo dato: cuál, y si es de otro servicio. */
export interface CamaVista {
  cama: string | null;
  ajena: boolean;
}
export type LoVistoDeCama = Visto<{ cama: CamaVista }>;

export interface EsperaVista {
  donde: { lugar: LugarEspera; detalle: string | null };
  /** Instante, tal cual lo dio la base. */
  desde: string;
}
export type LoVistoDeEspera = Visto<EsperaVista>;

/** El estado que guarda la base (no el que se ve) con su motivo: un solo dato. */
export interface EstadoVisto {
  estado: EstadoEstancia;
  motivo: string | null;
}
export type LoVistoDeEstado = Visto<{ estado: EstadoVisto }>;

/** El motivo que se corrige en «Actualizar hoy», como lo dice la base; null si no había (1431). */
export type LoVistoDeMotivo = Visto<{ motivo: string | null }>;

export interface GraveVisto {
  grave: boolean;
  motivo: string | null;
}
export type LoVistoDeGrave = Visto<{ grave: GraveVisto }>;

/**
 * Lo que comparan «¿Va a requerir cirugía?» e «Iniciar protocolo» (1474). null: sin contestar. `estado`: el que guarda la base,
 * porque al entrar al protocolo se quita.
 */
export interface CirugiaYMaterialVistos {
  cirugia: boolean | null;
  material: boolean | null;
  estado: EstadoVisto;
}
export type LoVistoDeCirugiaYMaterial = Visto<CirugiaYMaterialVistos>;

/** Como lo compara la base: la pregunta abierta es «sin contestar» y un pendiente de material abierto ya es un «Sí». */
export function cirugiaYMaterialVistos(f: {
  requiere_protocolo?: boolean | null;
  estado: EstadoEstancia;
  estado_motivo?: string | null;
  pendientes: readonly { tipo: string }[];
  /** «¿Requiere material?» de la estancia. */
  material: boolean | null;
}): CirugiaYMaterialVistos {
  const abierto = (t: string) => f.pendientes.some((x) => x.tipo === t);
  return {
    cirugia: abierto("preguntar_cirugia") ? null : f.requiere_protocolo === true,
    material: abierto("material_osteosintesis") ? true : f.material,
    estado: { estado: f.estado, motivo: f.estado_motivo ?? null },
  };
}

type Objeto = Record<string, unknown>;
const objeto = (x: unknown): Objeto => (x && typeof x === "object" ? (x as Objeto) : {});
const texto = (x: unknown): string | null => (typeof x === "string" && x.trim() ? x : null);

/** «S7», «MI-4 · Medicina interna», «Sin cama · Medicina interna», «Espera cama». */
export function textoCamaVista(valor: unknown): string {
  const v = objeto(valor);
  const cama = texto(v.cama);
  if (v.ajena !== true) return cama ?? "Espera cama";
  return `${cama ?? "Sin cama"} · ${texto(v.servicio) ?? "otro servicio"}`;
}

/** Cómo se escribe cada dato de estos guardados en la tarjeta de choque. */
export function escribirDatoDeCama(dato: string, valor: unknown): string {
  if (dato === "cama") return textoCamaVista(valor);
  // Quien le prestó la cama en «Liberar y usar» ya tiene otra.
  if (dato === "cama_de_fuera") return `Quien la tenía: ${textoCamaVista(valor)}`;
  if (dato === "espera" || dato === "donde") {
    const v = objeto(valor);
    return textoEsperaCama({
      lugar: (texto(v.lugar) ?? "urgencias") as LugarEspera,
      detalle: texto(v.detalle),
    });
  }
  if (dato === "estado") {
    const v = objeto(valor);
    const estado = ETIQUETA_ESTADO[texto(v.estado) as EstadoEstancia] ?? "Otro estado";
    return [estado, texto(v.motivo)].filter(Boolean).join(" · ");
  }
  if (dato === "grave") {
    const v = objeto(valor);
    return v.grave === true
      ? ["Grave", texto(v.motivo)].filter(Boolean).join(": ")
      : "No está grave";
  }
  if (dato === "cirugia")
    return typeof valor !== "boolean"
      ? "Cirugía sin contestar"
      : valor
        ? "Sí requiere cirugía"
        : "No requiere cirugía";
  if (dato === "material")
    return typeof valor !== "boolean"
      ? "Material sin contestar"
      : valor
        ? "Sí requiere material"
        : "No requiere material";
  if (dato === "tratante") return `Médico tratante: ${texto(valor) ?? "sin asignar"}`;
  return texto(valor) ?? "";
}

/** La cama que hay ahora, si el choque es de la cama. */
export function camaDelChoque(c: Choque): (CamaVista & { servicio: string | null }) | null {
  if (c.tipo === "egresado") return null;
  const d = c.datos.find((x) => x.dato === "cama");
  if (!d) return null;
  const v = objeto(d.ahora);
  return { cama: texto(v.cama), ajena: v.ajena === true, servicio: texto(v.servicio) };
}

/** Lo que llega del navegador: solo la forma que conoce la base. null si no sirve. */
export function camaVistaValida(x: unknown): { cama: CamaVista } | null {
  const v = objeto(objeto(x).cama);
  if (typeof v.ajena !== "boolean") return null;
  if (v.cama !== null && (typeof v.cama !== "string" || v.cama.length > 20)) return null;
  return { cama: { cama: v.cama, ajena: v.ajena } };
}

const motivoValido = (x: unknown): x is string | null =>
  x === null || (typeof x === "string" && x.length <= 300);

export function estadoVistoValido(x: unknown): { estado: EstadoVisto } | null {
  const v = objeto(objeto(x).estado);
  if (typeof v.estado !== "string" || !(v.estado in ETIQUETA_ESTADO) || !motivoValido(v.motivo))
    return null;
  return { estado: { estado: v.estado as EstadoEstancia, motivo: v.motivo } };
}

const siNoONada = (x: unknown): x is boolean | null => x === null || typeof x === "boolean";

export function cirugiaYMaterialVistosValidos(x: unknown): CirugiaYMaterialVistos | null {
  const o = objeto(x);
  const e = estadoVistoValido(o);
  if (!e || !siNoONada(o.cirugia) || !siNoONada(o.material)) return null;
  return { cirugia: o.cirugia, material: o.material, estado: e.estado };
}

export function graveVistoValido(x: unknown): { grave: GraveVisto } | null {
  const v = objeto(objeto(x).grave);
  if (typeof v.grave !== "boolean" || !motivoValido(v.motivo)) return null;
  return { grave: { grave: v.grave, motivo: v.motivo } };
}

export function esperaVistaValida(x: unknown): EsperaVista | null {
  const o = objeto(x);
  const d = objeto(o.donde);
  if (typeof d.lugar !== "string" || !["urgencias", "recuperacion", "otro"].includes(d.lugar))
    return null;
  if (d.detalle !== null && (typeof d.detalle !== "string" || d.detalle.length > 60)) return null;
  if (typeof o.desde !== "string" || Number.isNaN(Date.parse(o.desde))) return null;
  return { donde: { lugar: d.lugar as LugarEspera, detalle: d.detalle }, desde: o.desde };
}

/** Cómo está el paciente en un momento: con qué se comparan los embudos que la base no compara. */
export interface Vigente {
  cama: CamaVista;
  estado: EstadoVisto;
  grave: GraveVisto;
  /** Si requiere cirugía y material, como en `CirugiaYMaterialVistos`. Un borrador de la versión anterior no los trae. */
  cirugia?: boolean | null;
  material?: boolean | null;
  /** Sus ids, los abiertos. */
  pendientes: readonly string[];
  /** La última actualización diaria. */
  hoy: { id: string; valor: ValorActualizacion | null; texto: string | null } | null;
  /** Lo último que contestaron de la valoración que se está contestando. */
  valoracion: { id: string; quien: string; respuesta: string; motivo: string | null } | null;
  /** Lo que se decide de sus valoraciones, la última decidida al final. Solo se lee al contestar una. */
  decisiones: readonly DecisionVista[] | null;
  /** Lo que se captura en «Completar protocolo»; solo ahí se lee. */
  vpo?: ValoracionVista | null;
  vpa?: ValoracionVista | null;
  labs?: LaboratoriosVistos;
  estudios?: readonly EstudioAbierto[];
}
export interface DecisionVista {
  id: string;
  tipo: "vpo" | "vpa";
  /** null: sin decidir. «jefe»: se le pasó a la jefatura. */
  decision: DecisionTomada | "jefe" | null;
}
export type ValoracionVista = { id: string; resultado: ResultadoValoracion; nota: string | null };
export interface LaboratoriosVistos {
  /** Lo último de cada uno, y de qué toma. */
  valores: Partial<Record<"hb" | "tp" | "plaquetas" | "glucosa" | "tsh", LaboratorioVisto>>;
  /** Su pendiente: null si no está abierto. */
  pedido: "por_pedir" | "pedidos" | null;
}
type LaboratorioVisto = { id: string; valor: number };
/** El estudio que sigue pendiente. `pedido`: ya se pidió y falta que esté; un borrador de antes no lo dice. */
export type EstudioAbierto = {
  id: string;
  tipo: "ecg" | "rx_lesion" | "rx_torax";
  pedido?: boolean;
};

/** De eso, lo que enseña un embudo: va con su guardado, y la base no guarda si otra persona cambió algo (1459). */
export type LoVistoDelEmbudo = Visto<Partial<Vigente>>;

/** Los nombres que puede traer: los de `Vigente` que la base compara. */
const COMPARA: readonly (keyof Vigente)[] = [
  "cama",
  "estado",
  "pendientes",
  "hoy",
  "valoracion",
  "vpo",
  "vpa",
  "labs",
  "estudios",
];
const soloId = (x: unknown): { id: string } | null => {
  const id = texto(objeto(x).id);
  return id ? { id } : null;
};
const LABORATORIOS = ["hb", "tp", "plaquetas", "glucosa", "tsh"] as const;
function labsVistos(x: unknown): Record<string, unknown> | undefined {
  const o = objeto(x);
  const { valores } = o;
  if (!valores || typeof valores !== "object") return undefined;
  const pedido = o.pedido === "por_pedir" || o.pedido === "pedidos" ? o.pedido : null;
  return {
    valores: Object.fromEntries(
      LABORATORIOS.flatMap((k) => {
        const v = soloId((valores as Objeto)[k]);
        return v ? [[k, v]] : [];
      }),
    ),
    pedido,
  };
}
const estudiosVistos = (x: readonly unknown[]) =>
  x.flatMap((y) => {
    const v = soloId(y);
    const { pedido } = objeto(y);
    return v ? [{ ...v, ...(typeof pedido === "boolean" && { pedido }) }] : [];
  });

/**
 * Lo que llega del navegador, con la forma que conoce la base; undefined si no viene nada (una versión anterior): se guarda sin
 * comparar. De la actualización y de la respuesta basta cuál es.
 */
export function vistoDelEmbudoValido(x: unknown): Record<string, unknown> | undefined {
  const o = objeto(x);
  const v: Record<string, unknown> = {};
  for (const d of COMPARA) {
    if (o[d] === undefined) continue;
    if (d === "cama") Object.assign(v, camaVistaValida(o));
    else if (d === "estado") Object.assign(v, estadoVistoValido(o));
    else if (d === "pendientes") {
      if (Array.isArray(o[d])) v[d] = o[d].filter((p) => typeof p === "string");
    } else if (d === "labs") {
      const labs = labsVistos(o[d]);
      if (labs) v[d] = labs;
    } else if (d === "estudios") {
      if (Array.isArray(o[d])) v[d] = estudiosVistos(o[d]);
    } else v[d] = soloId(o[d]);
  }
  return Object.keys(v).length ? v : undefined;
}

/** ¿No se guardó porque cambió algo de lo que enseña el embudo? El motivo corregido y el egreso se dicen aparte. */
export const cambioLoVisto = (c: Choque | null | undefined): boolean =>
  c?.tipo === "cambio" &&
  c.datos.some((d) => ([...COMPARA, "decisiones"] as readonly string[]).includes(d.dato));

/** Lo que se guardó con el borrador; null si no trae todo (uno de antes). */
export function vigenteValido(x: unknown): Vigente | null {
  const o = objeto(x);
  const cama = camaVistaValida(x)?.cama;
  const estado = estadoVistoValido(x)?.estado;
  const grave = graveVistoValido(x)?.grave;
  if (!cama || !estado || !grave || !Array.isArray(o.pendientes)) return null;
  if (o.hoy === undefined || o.valoracion === undefined) return null;
  return {
    cama,
    estado,
    grave,
    ...(siNoONada(o.cirugia) ? { cirugia: o.cirugia } : {}),
    ...(siNoONada(o.material) ? { material: o.material } : {}),
    pendientes: o.pendientes.filter((p) => typeof p === "string"),
    hoy: o.hoy as Vigente["hoy"],
    valoracion: o.valoracion as Vigente["valoracion"],
    decisiones: (o.decisiones ?? null) as Vigente["decisiones"],
    ...(o.labs !== undefined && {
      vpo: o.vpo as Vigente["vpo"],
      vpa: o.vpa as Vigente["vpa"],
      labs: o.labs as Vigente["labs"],
      estudios: o.estudios as Vigente["estudios"],
    }),
  };
}

/** Un envío del que no llegó respuesta: sigue como quedó, después cambió, o (null) no se guardó. */
export type EnvioAnterior = "vigente" | "cambio" | null;

export type DatoVigente = keyof Vigente;

/** El mismo contenido da el mismo texto, venga en el orden que venga. */
const enTexto = (x: unknown): string =>
  JSON.stringify(x, (_, v: unknown) =>
    v && typeof v === "object" && !Array.isArray(v)
      ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1)))
      : v,
  ) ?? "";

/** Para comparar. Los pendientes, sin su orden: marcar uno como prioritario los reacomoda y no cambia cuáles son. */
export const firmaDe = (v: Partial<Vigente>, d: DatoVigente): string =>
  enTexto(d === "pendientes" ? [...(v.pendientes ?? [])].sort() : v[d]);

/** De `datos`, los que ya no son como se vieron. */
export const loQueYaNoEsIgual = <D extends DatoVigente>(
  visto: Partial<Vigente>,
  ahora: Partial<Vigente>,
  datos: readonly D[],
): D[] => datos.filter((d) => firmaDe(visto, d) !== firmaDe(ahora, d));

/** Lo que se guarda en «Completar protocolo», y por tanto lo que se compara antes. */
export const DATOS_DEL_PROTOCOLO = ["vpo", "vpa", "labs", "estudios"] as const;
export type DatoDelProtocolo = (typeof DATOS_DEL_PROTOCOLO)[number];
export type ProtocoloVisto = Required<Pick<Vigente, DatoDelProtocolo>>;

/** Lo que se vio, como llega de quien llama; null si falta algo: así no se sabe qué se vio. */
export function protocoloVistoValido(x: unknown): ProtocoloVisto | null {
  const { vpo, vpa, labs, estudios } = objeto(x);
  const { valores } = objeto(labs);
  if (vpo === undefined || vpa === undefined || !Array.isArray(estudios)) return null;
  if (!valores || typeof valores !== "object") return null;
  return { vpo, vpa, labs, estudios } as ProtocoloVisto;
}

/** Lo que ya dejó un envío anterior de lo mismo, del que no llegó respuesta. */
export interface YaGuardado {
  /** Ids de sus valoraciones y de sus laboratorios (por sus claves). */
  valoraciones: readonly string[];
  laboratorios: readonly string[];
  /** Los pendientes que cerró, y si anotó que los laboratorios ya se tomaron. */
  pendientes: readonly string[];
  labsPedidos: boolean;
}

/** Lo que cambió otra persona desde que se vio. Lo que dejó este mismo envío no cuenta. */
export function loAjenoDelProtocolo(
  visto: ProtocoloVisto,
  ahora: ProtocoloVisto,
  mio: YaGuardado | null = null,
): DatoDelProtocolo[] {
  const cambiaron = loQueYaNoEsIgual(visto, ahora, DATOS_DEL_PROTOCOLO);
  if (!mio) return cambiaron;
  return cambiaron.filter((d) => {
    if (d === "vpo" || d === "vpa") return !mio.valoraciones.includes(ahora[d]?.id ?? "");
    if (d === "estudios") {
      const siguen = new Set(ahora.estudios.map((x) => x.id));
      const estaban = new Set(visto.estudios.map((x) => x.id));
      return (
        ahora.estudios.some((x) => !estaban.has(x.id)) ||
        visto.estudios.some((x) => !siguen.has(x.id) && !mio.pendientes.includes(x.id))
      );
    }
    const nombres = new Set([
      ...Object.keys(visto.labs.valores),
      ...Object.keys(ahora.labs.valores),
    ] as (keyof LaboratoriosVistos["valores"])[]);
    const otraToma = [...nombres].some((k) => {
      const id = ahora.labs.valores[k]?.id;
      return id !== visto.labs.valores[k]?.id && !mio.laboratorios.includes(id ?? "");
    });
    const otroPedido =
      visto.labs.pedido !== ahora.labs.pedido && !mio.laboratorios.length && !mio.labsPedidos;
    return otraToma || otroPedido;
  });
}
