/**
 * «Iniciar protocolo quirúrgico» (0510; docs/especificacion/origen/iniciar-protocolo-y-material.md).
 *
 * «Iniciar protocolo quirúrgico ya despliega VPO, tele de tórax, radiografía de la lesión, etcétera.
 * Y hay cosas que a lo mejor ya no se ocupan, como radiografía de la lesión, o ya tiene.» (Ángel)
 *
 * La base arma la propuesta (`app.fn_protocolo_propuesto`): cada renglón con lo que ya tiene el
 * paciente. Aquí solo se lee: etiquetas, leyendas («ya tiene · ayer 21:52»), si la acción se llama
 * «Iniciar» o «Volver a pedir» y qué decir al terminar. Puro.
 */
import { instanteDePared } from "../corte-guardia";
import { diaYHora } from "./egresos-hoy";
import { ETIQUETA_RESULTADO_VALORACION } from "./etiquetas";
import type { EstadoEstancia, ResultadoValoracion } from "./tipos";

/** Los renglones, en el orden de la pantalla (los de `app.protocolo_renglones()`). */
export const RENGLONES_PROTOCOLO = [
  "labs_prequirurgicos",
  "ecg",
  "rx_torax",
  "rx_lesion",
  "vpo",
  "vpa",
  "tomar_tsh",
  "material_osteosintesis",
] as const;
export type RenglonTipo = (typeof RENGLONES_PROTOCOLO)[number];

/**
 * abierto: ya pedido (no se duplica) · ya_tiene: vigente o hecho · vencido: laboratorios vencidos ·
 * falta · no_la_pide: la VPO que la regla no pide (edad y sin crónicas; la VPA la pide siempre, 0598) ·
 * opcional: el material.
 */
export type EstadoRenglon =
  "abierto" | "ya_tiene" | "vencido" | "falta" | "no_la_pide" | "opcional";

export interface RenglonProtocolo {
  tipo: RenglonTipo;
  estado: EstadoRenglon;
  /** Marcado por defecto (lo que falta o venció; la VPA siempre y la VPO si la regla la pide). */
  marcado: boolean;
  /** ISO (o fecha AAAA-MM-DD de la valoración): desde cuándo lo tiene o lo pidió. */
  desde: string | null;
  /** Valoración vigente (resultado), laboratorios vencidos o la edad de la regla. */
  resultado: ResultadoValoracion | null;
  vencidos: string[];
  edadRegla: number | null;
  pendienteId: string | null;
}

export interface ProtocoloPropuesto {
  estanciaId: string;
  enProtocolo: boolean;
  estado: EstadoEstancia;
  operado: boolean;
  renglones: RenglonProtocolo[];
}

export const ETIQUETA_RENGLON: Record<RenglonTipo, string> = {
  labs_prequirurgicos: "Laboratorios prequirúrgicos",
  ecg: "Electrocardiograma",
  rx_torax: "Tele de tórax",
  rx_lesion: "Radiografía de la lesión",
  vpo: "Valoración preoperatoria (VPO)",
  vpa: "Valoración preanestésica (VPA)",
  tomar_tsh: "TSH",
  material_osteosintesis: "Elegir material de osteosíntesis",
};

const LAB: Record<string, string> = {
  hb: "Hb",
  tp: "TP",
  plaquetas: "plaquetas",
  glucosa: "glucosa",
  tsh: "TSH",
};

/** Estados en los que el paciente ya va por la salida: «Iniciar» lo regresa al tramo prequirúrgico. */
const DE_SALIDA: readonly EstadoEstancia[] = [
  "en_evolucion",
  "prealta",
  "listo_para_alta",
  "alta_demorada",
];

/** «Iniciar protocolo quirúrgico» o, si ya está en protocolo, «Volver a pedir el protocolo». */
export function accionProtocolo(f: {
  requiere_protocolo?: boolean | null;
  estado: EstadoEstancia;
}): "iniciar" | "volver" {
  return f.requiere_protocolo === false || DE_SALIDA.includes(f.estado) ? "iniciar" : "volver";
}

export const TITULO_ACCION_PROTOCOLO = {
  iniciar: "Iniciar protocolo quirúrgico",
  volver: "Volver a pedir el protocolo",
} as const;

/**
 * La acción va a la vista (no solo en «Más») cuando el paciente está en evolución, sin operarse y
 * sin nada del protocolo abierto: es el caso del infectado que no mejora con antibiótico. El
 * operado en evolución (reintervención) y quien va de salida la tienen en «Más».
 */
export function iniciarProtocoloALaVista(f: {
  requiere_protocolo?: boolean | null;
  estado: EstadoEstancia;
  cirugia?: { estado: string } | null;
  pendientes: readonly { tipo: string }[];
}): boolean {
  return (
    f.estado === "en_evolucion" &&
    f.cirugia?.estado !== "realizada" &&
    !f.pendientes.some((p) => RENGLONES_PROTOCOLO.includes(p.tipo as RenglonTipo))
  );
}

/** «hoy 07:10», «ayer 21:52», «03/12» (la valoración trae solo fecha). */
export function cuandoRenglon(desde: string, ahora: Date, zona?: string | null): string {
  if (/^\d{4}-\d{2}-\d{2}$/.test(desde)) {
    // Solo fecha: ya es el día de la unidad.
    const hoy = diaYHora(ahora.toISOString(), ahora, zona).split(" ")[0];
    const d = diaYHora(instanteDePared(desde, "12:00", zona).toISOString(), ahora, zona);
    return d.split(" ")[0] === hoy ? "hoy" : d.split(" ")[0];
  }
  return diaYHora(desde, ahora, zona);
}

/** La leyenda bajo cada renglón: qué tiene y desde cuándo, o por qué está (des)marcado. */
export function leyendaRenglon(r: RenglonProtocolo, ahora: Date, zona?: string | null): string {
  const cuando = r.desde ? ` · ${cuandoRenglon(r.desde, ahora, zona)}` : "";
  switch (r.estado) {
    case "abierto":
      return `Ya pedido${cuando} · no se duplica`;
    case "ya_tiene":
      return r.resultado
        ? `Ya tiene: ${ETIQUETA_RESULTADO_VALORACION[r.resultado].toLowerCase()}${cuando}`
        : `Ya tiene${cuando}`;
    case "vencido":
      return `Vencidos: ${r.vencidos.map((k) => LAB[k] ?? k).join(", ")}${cuando}`;
    case "falta":
      return "Falta";
    case "no_la_pide":
      return r.edadRegla
        ? `La regla no la pide (${r.edadRegla} años o menos, sin crónicas anotadas)`
        : "La regla no la pide";
    case "opcional":
      return "Opcional · se elige en su pendiente";
  }
}

/** Lo que va marcado al abrir la pantalla. */
export function marcadosDe(p: ProtocoloPropuesto): Set<RenglonTipo> {
  return new Set(p.renglones.filter((r) => r.marcado && r.estado !== "abierto").map((r) => r.tipo));
}

/** Lo que se va a pedir con lo marcado (lo ya pedido nunca cuenta). */
export function porPedir(p: ProtocoloPropuesto, marcados: ReadonlySet<RenglonTipo>): RenglonTipo[] {
  return p.renglones
    .filter((r) => r.estado !== "abierto" && marcados.has(r.tipo))
    .map((r) => r.tipo);
}

/** El botón: «Iniciar protocolo · 5» o «Volver a pedir · 2». */
export function textoBotonProtocolo(accion: "iniciar" | "volver", n: number): string {
  const base = accion === "iniciar" ? "Iniciar protocolo" : "Volver a pedir";
  return n > 0 ? `${base} · ${n}` : base;
}

/** Lo que dice la barra «Sigue» al terminar. */
export function hechoProtocolo(
  accion: "iniciar" | "volver",
  pedidos: readonly string[],
  nombre: string,
): { titulo: string; detalle: string } {
  const n = pedidos.length;
  const lista = pedidos
    .map((t) => ETIQUETA_RENGLON[t as RenglonTipo] ?? t)
    .map((t, i) => (i === 0 ? t : t.charAt(0).toLowerCase() + t.slice(1)));
  return {
    titulo:
      accion === "iniciar"
        ? "Protocolo quirúrgico iniciado"
        : n > 0
          ? "Protocolo pedido de nuevo"
          : "Ya estaba todo pedido",
    detalle:
      n > 0
        ? `${nombre} · ${n === 1 ? "1 pendiente" : `${n} pendientes`}: ${lista.join(", ")}`
        : `${nombre} · no se duplicó nada`,
  };
}

/** De la respuesta de la base (jsonb) a la forma de la app. */
export function propuestaDesdeBase(x: unknown): ProtocoloPropuesto {
  const o = (x ?? {}) as Record<string, unknown>;
  const renglones = Array.isArray(o.renglones) ? (o.renglones as Record<string, unknown>[]) : [];
  return {
    estanciaId: String(o.estancia_id ?? ""),
    enProtocolo: o.en_protocolo === true,
    estado: o.estado as EstadoEstancia,
    operado: o.operado === true,
    renglones: renglones
      .filter((r): r is Record<string, unknown> & { tipo: RenglonTipo } =>
        RENGLONES_PROTOCOLO.includes(r.tipo as RenglonTipo),
      )
      .map((r) => {
        const d = r.detalle;
        const det =
          d && typeof d === "object" && !Array.isArray(d) ? (d as Record<string, unknown>) : {};
        const res = det.resultado;
        return {
          tipo: r.tipo,
          estado: r.estado as EstadoRenglon,
          marcado: r.marcado === true,
          desde: typeof r.desde === "string" ? r.desde : null,
          resultado:
            res === "apto" || res === "no_apto" || res === "apto_con_recomendaciones" ? res : null,
          vencidos: Array.isArray(d) ? d.map(String) : [],
          edadRegla:
            det.edad != null && Number.isFinite(Number(det.edad)) ? Number(det.edad) : null,
          pendienteId: typeof r.pendiente_id === "string" ? r.pendiente_id : null,
        };
      }),
  };
}
