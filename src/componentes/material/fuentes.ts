import type { Resultado } from "@/lib/datos/material/comun";
import type { ParaElPanel } from "@/lib/datos/material/pedido";
import type { Visto } from "@/lib/dominio/guardado";
import type {
  CargaPedido,
  EstadoOpcion,
  MarcasVistas,
  PedidoVisto,
  PiezaDelBuscador,
  RenglonParaSistema,
} from "@/lib/material/pedido";
import type { DetalleSistema, FilaSistema } from "@/lib/material/sistemas";
import type {
  CargaUsado,
  MaterialUsadoVista,
  PiezaParaUsar,
  UsadoVisto,
} from "@/lib/material/usado";

/**
 * De dónde sacan sus datos los componentes de Material. Quien los usa pasa las acciones del servidor
 * (`src/app/(personal)/_material/acciones.ts` ya las trae todas).
 */
export interface FuentesDePedir {
  /**
   * Todo lo que el panel lee al abrirse, en una sola llamada: los sistemas, quién trae cada cosa ese día
   * (solo jefatura) y el detalle de los sistemas ya elegidos.
   */
  alAbrir: (que: { dia: string | null; sistemas: string[] }) => Promise<Resultado<ParaElPanel>>;
  /** Los sistemas que se pueden pedir (otra vez, tras guardar uno nuevo). */
  sistemas: () => Promise<Resultado<FilaSistema[]>>;
  /** También por sus piezas o por clave. */
  buscarSistemas: (texto: string) => Promise<Resultado<FilaSistema[]>>;
  sistema: (id: string) => Promise<Resultado<DetalleSistema>>;
  piezas: (texto: string) => Promise<Resultado<PiezaDelBuscador[]>>;
  /** Solo jefatura: guardar lo armado como sistema. */
  guardarComoSistema?: (nuevo: {
    nombre: string;
    region: string;
    renglones: RenglonParaSistema[];
  }) => Promise<Resultado<DetalleSistema>>;
}

/**
 * Guarda el pedido (en la base, o en el formulario que todavía no se envía). `clave`: una por intento;
 * `visto`: el pedido como se abrió.
 */
export type GuardarPedido = (
  carga: CargaPedido,
  version: number | null,
  clave: string,
  visto: Visto<PedidoVisto>,
) => Promise<Resultado<unknown>>;

export type MarcarOpcion = (
  opcionId: string,
  estado: EstadoOpcion,
  version: number | null,
  visto: Visto<MarcasVistas>,
  clave: string,
) => Promise<Resultado<unknown>>;

export interface FuentesDeUsado {
  /** Otra vez, por si el pedido cambió con la hoja abierta. */
  leer: () => Promise<Resultado<MaterialUsadoVista>>;
  piezas: (texto: string) => Promise<Resultado<PiezaParaUsar[]>>;
  guardar: (
    carga: CargaUsado,
    version: number | null,
    clave: string,
    visto: Visto<UsadoVisto>,
  ) => Promise<Resultado<MaterialUsadoVista>>;
}

/** Clave de un intento de guardar (uuid v4): repetirla no guarda dos veces. */
export function claveDeEnvio(): string {
  if (typeof crypto.randomUUID === "function") return crypto.randomUUID();
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = [...b].map((x) => x.toString(16).padStart(2, "0")).join("");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

export const SIN_CONEXION = () => ({
  ok: false as const,
  error: "No hubo conexión. Vuelve a intentarlo.",
});
