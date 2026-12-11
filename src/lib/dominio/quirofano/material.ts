/**
 * El pedido de material de osteosíntesis (Q5A; material-de-osteosintesis.md §7, quirofano-servicio.md
 * §6 bis, decisiones del jefe del 11-dic). Puro: el borrador que edita el panel, lo que se manda a
 * la base (`app.fn_pedir_material`, 1054), lo que falta y los textos.
 *
 * Reglas: hasta tres opciones (la primera obligatoria); cada una es un sistema de osteosíntesis del
 * catálogo de Material o «Material a medida» (piezas del catálogo). Nadie elige proveedor: lo pone
 * la base según la fecha de la cirugía. De cada pieza, «¿Cuántas vas a ocupar?» y el complemento
 * («5, 6 y 7 orificios»), los dos vacíos de inicio; los juegos completos van sin campos. Las piezas
 * opcionales del sistema (complementos) llegan apagadas. «Observaciones», una sola y corta.
 */
import type { EstadoMaterial } from "./tipos";

export const OPCIONES_MAX = 3;
export const RENGLONES_MAX = 60;
export const CANTIDAD_MAX = 99;
export const COMPLEMENTO_MAX = 120;
export const OBSERVACIONES_MAX = 300;
export const A_MEDIDA = "Material a medida";

export const NOMBRE_OPCION = ["Primera opción", "Segunda opción", "Tercera opción"] as const;
export const NOMBRE_OPCION_CORTO = ["1ª", "2ª", "3ª"] as const;

// ── Lo que llega del catálogo de Material (1032, 1034, 1022) ─────────────────

/** Un sistema en la lista (`app.sistemas_material`). */
export interface SistemaResumen {
  id: string;
  nombre: string;
  region: string;
  para: string | null;
  piezas: number;
  juegos: number;
  cie9Prefijos: readonly string[];
}

export type RenglonSistema =
  | {
      tipo: "pieza";
      clave: string;
      nombre: string;
      tipoClave?: string | null;
      principal: boolean;
      /** Opcional en el sistema: llega apagada al pedir. */
      opcional: boolean;
    }
  | {
      tipo: "juego";
      juegoId: string;
      nombre: string;
      claves: readonly { clave: string; nombre: string }[];
      opcional: boolean;
    };

/** Un sistema con sus renglones (`app.sistema_material`). */
export interface SistemaDetalle {
  id: string;
  nombre: string;
  region: string;
  renglones: readonly RenglonSistema[];
}

/** Una clave del buscador (`app.buscar_claves_material`). */
export interface ClaveResumen {
  clave: string;
  nombre: string;
  descripcion: string;
  tipo?: string | null;
}

// ── El borrador del panel ────────────────────────────────────────────────────

export type RenglonPedido =
  | {
      tipo: "pieza";
      clave: string;
      nombre: string;
      tipoClave?: string | null;
      /** Va en el pedido. */
      prendida: boolean;
      /** Venía como opcional en el sistema (por eso empieza apagada). */
      opcional: boolean;
      cantidad: number | null;
      complemento: string;
    }
  | {
      tipo: "juego";
      juegoId: string;
      nombre: string;
      claves: readonly { clave: string; nombre: string }[];
      prendida: boolean;
      opcional: boolean;
    };

export interface OpcionPedido {
  /** null = «Material a medida». */
  sistemaId: string | null;
  nombre: string;
  renglones: RenglonPedido[];
}

export interface PedidoBorrador {
  opciones: OpcionPedido[];
  observaciones: string;
}

export const pedidoVacio = (): PedidoBorrador => ({ opciones: [], observaciones: "" });

/** La opción que sale de escoger un sistema: lo principal prendido, lo opcional apagado. */
export function opcionDeSistema(s: SistemaDetalle): OpcionPedido {
  return {
    sistemaId: s.id,
    nombre: s.nombre,
    renglones: s.renglones.map((r) =>
      r.tipo === "pieza"
        ? {
            tipo: "pieza",
            clave: r.clave,
            nombre: r.nombre,
            tipoClave: r.tipoClave ?? null,
            prendida: !r.opcional,
            opcional: r.opcional,
            cantidad: null,
            complemento: "",
          }
        : {
            tipo: "juego",
            juegoId: r.juegoId,
            nombre: r.nombre,
            claves: r.claves,
            prendida: !r.opcional,
            opcional: r.opcional,
          },
    ),
  };
}

export const opcionAMedida = (): OpcionPedido => ({
  sistemaId: null,
  nombre: A_MEDIDA,
  renglones: [],
});

/** Agrega una pieza suelta (prendida); si ya estaba, solo la prende. */
export function agregarPieza(o: OpcionPedido, c: ClaveResumen): OpcionPedido {
  if (o.renglones.some((r) => r.tipo === "pieza" && r.clave === c.clave))
    return {
      ...o,
      renglones: o.renglones.map((r) =>
        r.tipo === "pieza" && r.clave === c.clave ? { ...r, prendida: true } : r,
      ),
    };
  if (o.renglones.length >= RENGLONES_MAX) return o;
  return {
    ...o,
    renglones: [
      ...o.renglones,
      {
        tipo: "pieza",
        clave: c.clave,
        nombre: c.nombre,
        tipoClave: c.tipo ?? null,
        prendida: true,
        opcional: false,
        cantidad: null,
        complemento: "",
      },
    ],
  };
}

export const claveDeRenglon = (r: RenglonPedido) => (r.tipo === "pieza" ? r.clave : r.juegoId);

export function cambiarRenglon(
  o: OpcionPedido,
  clave: string,
  cambio: (r: RenglonPedido) => RenglonPedido,
): OpcionPedido {
  return { ...o, renglones: o.renglones.map((r) => (claveDeRenglon(r) === clave ? cambio(r) : r)) };
}

/** «¿Cuántas vas a ocupar?»: entero 1–99 o vacío. */
export function cantidadDeTexto(t: string): number | null {
  const d = t.replace(/\D/g, "").slice(0, 2);
  if (!d) return null;
  const n = Number(d);
  return n >= 1 && n <= CANTIDAD_MAX ? n : null;
}

export const piezasPrendidas = (o: OpcionPedido) => o.renglones.filter((r) => r.prendida).length;

/** Lo que falta para guardar, en llano. */
export function faltasPedido(p: PedidoBorrador): string[] {
  const f: string[] = [];
  if (!p.opciones.length) f.push("Elige al menos la primera opción");
  p.opciones.forEach((o, i) => {
    if (!piezasPrendidas(o)) f.push(`${NOMBRE_OPCION[i]}: elige al menos una pieza`);
  });
  if (p.observaciones.trim().length > OBSERVACIONES_MAX)
    f.push(`Las observaciones caben en ${OBSERVACIONES_MAX} letras`);
  return f;
}

/** Lo que va a `fn_pedir_material` (p_opciones y p_observaciones). Solo lo prendido. */
export interface CargaPedido {
  opciones: {
    sistema_id: string | null;
    renglones: (
      | { tipo: "pieza"; clave: string; cantidad: number | null; complemento: string | null }
      | { tipo: "juego"; juego_id: string }
    )[];
  }[];
  observaciones: string | null;
}

export function cargaPedido(p: PedidoBorrador): CargaPedido {
  return {
    opciones: p.opciones.slice(0, OPCIONES_MAX).map((o) => ({
      sistema_id: o.sistemaId,
      renglones: o.renglones
        .filter((r) => r.prendida)
        .map((r) =>
          r.tipo === "pieza"
            ? {
                tipo: "pieza" as const,
                clave: r.clave,
                cantidad: r.cantidad,
                complemento:
                  r.complemento.replace(/\s+/g, " ").trim().slice(0, COMPLEMENTO_MAX) || null,
              }
            : { tipo: "juego" as const, juego_id: r.juegoId },
        ),
    })),
    observaciones: p.observaciones.replace(/\s+/g, " ").trim() || null,
  };
}

/** «DHS» o «DHS · 2 opciones». */
export function resumenPedido(p: PedidoBorrador): string {
  if (!p.opciones.length) return "";
  const n = p.opciones.length;
  return n === 1 ? p.opciones[0].nombre : `${p.opciones[0].nombre} · ${n} opciones`;
}

/** Sistemas sugeridos por la operación planeada (prefijos CIE-9 del sistema), primero. */
export function ordenarSugeridos(
  sistemas: readonly SistemaResumen[],
  cie9: string | null | undefined,
): { sugeridos: SistemaResumen[]; demas: SistemaResumen[] } {
  const c = (cie9 ?? "").trim();
  if (!c) return { sugeridos: [], demas: [...sistemas] };
  const sugeridos: SistemaResumen[] = [];
  const demas: SistemaResumen[] = [];
  for (const s of sistemas)
    (s.cie9Prefijos.some((p) => c.startsWith(p)) ? sugeridos : demas).push(s);
  return { sugeridos, demas };
}

// ── El pedido guardado (`app.pedido_material`) ───────────────────────────────

export type EstadoOpcion = "pendiente" | "confirmada" | "sin_existencia";

export interface PedidoGuardado {
  solicitudId: string;
  version: number;
  estado: EstadoMaterial;
  nombre: string;
  opcionConfirmada: number | null;
  observaciones: string | null;
  solicitadaEn: string | null;
  solicitadaPor: string | null;
  fecha: string | null;
  /** Solicitud de antes (solo nombre, sin opciones). */
  legado: boolean;
  opciones: {
    id: string;
    orden: number;
    sistemaId: string | null;
    nombre: string;
    estado: EstadoOpcion;
    renglones: (
      | {
          tipo: "pieza";
          clave: string;
          nombre: string;
          cantidad: number | null;
          complemento: string | null;
        }
      | { tipo: "juego"; juegoId: string; nombre: string }
    )[];
    /** Solo jefatura. */
    proveedores?: { empresa: string; estado: EstadoOpcion }[];
    sinProveedor?: boolean;
  }[];
}

/** Lo que devuelve la base, en tipos de la app (tolerante: lo que no cuadra, fuera). */
export function leerPedido(d: unknown): PedidoGuardado | null {
  if (!d || typeof d !== "object") return null;
  const x = d as Record<string, unknown>;
  if (typeof x.solicitud_id !== "string") return null;
  const opciones = Array.isArray(x.opciones) ? (x.opciones as Record<string, unknown>[]) : [];
  return {
    solicitudId: x.solicitud_id,
    version: Number(x.version) || 0,
    estado: (x.estado as EstadoMaterial) ?? "solicitado",
    nombre: String(x.nombre ?? ""),
    opcionConfirmada: typeof x.opcion_confirmada === "number" ? x.opcion_confirmada : null,
    observaciones: typeof x.observaciones === "string" ? x.observaciones : null,
    solicitadaEn: typeof x.solicitada_en === "string" ? x.solicitada_en : null,
    solicitadaPor: typeof x.solicitada_por === "string" ? x.solicitada_por : null,
    fecha: typeof x.fecha === "string" ? x.fecha : null,
    legado: x.legado === true,
    opciones: opciones.map((o) => ({
      id: String(o.id),
      orden: Number(o.orden),
      sistemaId: typeof o.sistema_id === "string" ? o.sistema_id : null,
      nombre: String(o.nombre ?? ""),
      estado: (o.estado as EstadoOpcion) ?? "pendiente",
      renglones: (Array.isArray(o.renglones) ? (o.renglones as Record<string, unknown>[]) : []).map(
        (r) =>
          r.tipo === "juego"
            ? {
                tipo: "juego" as const,
                juegoId: String(r.juego_id),
                nombre: String(r.nombre ?? ""),
              }
            : {
                tipo: "pieza" as const,
                clave: String(r.clave),
                nombre: String(r.nombre ?? ""),
                cantidad: typeof r.cantidad === "number" ? r.cantidad : null,
                complemento: typeof r.complemento === "string" ? r.complemento : null,
              },
      ),
      ...(Array.isArray(o.proveedores)
        ? {
            proveedores: (o.proveedores as { empresa: string; estado: EstadoOpcion }[]).map(
              (p) => ({
                empresa: String(p.empresa),
                estado: p.estado,
              }),
            ),
            sinProveedor: o.sin_proveedor === true,
          }
        : {}),
    })),
  };
}

/** El borrador para editar un pedido ya guardado (todo lo pedido, prendido). */
export function borradorDePedido(p: PedidoGuardado | null): PedidoBorrador {
  if (!p || p.legado) return pedidoVacio();
  return {
    observaciones: p.observaciones ?? "",
    opciones: p.opciones.map((o) => ({
      sistemaId: o.sistemaId,
      nombre: o.nombre,
      renglones: o.renglones.map((r) =>
        r.tipo === "pieza"
          ? {
              tipo: "pieza" as const,
              clave: r.clave,
              nombre: r.nombre,
              prendida: true,
              opcional: false,
              cantidad: r.cantidad,
              complemento: r.complemento ?? "",
            }
          : {
              tipo: "juego" as const,
              juegoId: r.juegoId,
              nombre: r.nombre,
              claves: [],
              prendida: true,
              opcional: false,
            },
      ),
    })),
  };
}

/** «Confirmado · opción 2: DCS», «Solicitado», «Sin existencia». */
export function textoEstadoPedido(
  p: Pick<PedidoGuardado, "estado" | "opcionConfirmada" | "opciones">,
): string {
  if (p.estado === "confirmado") {
    if (p.opcionConfirmada && p.opcionConfirmada > 1) {
      const o = p.opciones.find((x) => x.orden === p.opcionConfirmada);
      return `Confirmado · opción ${p.opcionConfirmada}${o ? `: ${o.nombre}` : ""}`;
    }
    return "Confirmado";
  }
  return p.estado === "sin_existencia" ? "Sin existencia" : "Solicitado";
}

export const ETIQUETA_OPCION: Record<EstadoOpcion, string> = {
  pendiente: "Por confirmar",
  confirmada: "Confirmada",
  sin_existencia: "Sin existencia",
};

/** Línea corta de una pieza pedida: «2 · 4 orificios», «Juego completo», «—». */
export function detalleRenglon(r: PedidoGuardado["opciones"][number]["renglones"][number]): string {
  if (r.tipo === "juego") return "Juego completo";
  const partes = [r.cantidad ? String(r.cantidad) : null, r.complemento].filter(Boolean);
  return partes.length ? partes.join(" · ") : "Sin cantidad";
}
