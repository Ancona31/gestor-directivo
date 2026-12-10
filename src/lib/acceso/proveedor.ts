// Reglas puras del proveedor de material en la app (0818–0819; plan técnico de Acceso §9.2). Sin red
// ni dependencias de Node: las usan el proxy, las páginas, los componentes de cliente y las pruebas.
import { RUTA_BIENVENIDA, RUTA_DESBLOQUEAR, RUTA_MI_ACCESO } from "./rutas-acceso";

/**
 * La pantalla del proveedor (RUTA_PROVEEDOR del contrato con Quirófano, §9.2). Acceso deja aquí el
 * saludo, su empresa, «Mi acceso» y el hueco `[data-reservado-quirofano]` donde Quirófano pondrá
 * las solicitudes de material.
 */
export const RUTA_PROVEEDOR = "/proveedor";

/**
 * Lo único que abre una sesión de proveedor (ámbito 'proveedor'): su pantalla, «Mi acceso», crear
 * su PIN en el primer ingreso y desbloquear su teléfono. Ninguna pantalla de Piso, de la colegiada
 * ni de la jefatura.
 */
export const RUTAS_DEL_PROVEEDOR = [
  RUTA_PROVEEDOR,
  RUTA_MI_ACCESO,
  RUTA_BIENVENIDA,
  RUTA_DESBLOQUEAR,
] as const;

function bajo(ruta: string, base: string): boolean {
  return ruta === base || ruta.startsWith(`${base}/`);
}

export function esRutaProveedor(ruta: string): boolean {
  return bajo(ruta, RUTA_PROVEEDOR);
}

export function esRutaDelProveedor(ruta: string): boolean {
  return RUTAS_DEL_PROVEEDOR.some((base) => bajo(ruta, base));
}

/** Lo que el proxy sabe de una sesión de proveedor (app.fn_estado_sesion). */
export interface SesionProveedor {
  estado: "vigente" | "bloqueada" | "requiere_pin" | "cerrada";
  tienePin6: boolean;
}

/**
 * A dónde va una sesión de proveedor que pide `ruta` (null: se queda). Bloqueada o tras 30 días
 * sin entrar: solo /desbloquear. Sin PIN de 6 (primer ingreso con el código de su hoja): solo
 * /bienvenida. Cualquier otra pantalla que no sea suya (Piso, la colegiada, la jefatura): a
 * /proveedor.
 */
export function destinoDelProveedor(ruta: string, s: SesionProveedor): string | null {
  if (s.estado === "bloqueada" || s.estado === "requiere_pin")
    return bajo(ruta, RUTA_DESBLOQUEAR)
      ? null
      : `${RUTA_DESBLOQUEAR}?siguiente=${encodeURIComponent(RUTA_PROVEEDOR)}`;
  if (!s.tienePin6) return bajo(ruta, RUTA_BIENVENIDA) ? null : RUTA_BIENVENIDA;
  return esRutaDelProveedor(ruta) ? null : RUTA_PROVEEDOR;
}

/** «Proveedor · Implantes del Sur» (Mi acceso y la búsqueda de la entrada). */
export function etiquetaProveedor(empresa: string | null | undefined): string {
  return ["Proveedor", empresa?.trim() || null].filter(Boolean).join(" · ");
}

/** Estado por persona que da app.proveedores_del_servicio(), con su texto y tono. */
export const ESTADOS_PROVEEDOR = {
  activo: { texto: "Activo", tono: "verde" },
  falta_pin: { texto: "Falta crear PIN", tono: "naranja" },
  codigo_vencido: { texto: "Código vencido", tono: "rojo" },
  pin_apagado: { texto: "PIN apagado", tono: "rojo" },
  baja: { texto: "Dado de baja", tono: "gris" },
} as const;
export type EstadoProveedor = keyof typeof ESTADOS_PROVEEDOR;

export function comoEstadoProveedor(valor: string): EstadoProveedor {
  return valor in ESTADOS_PROVEEDOR ? (valor as EstadoProveedor) : "activo";
}

/** Largo de la empresa (lo mismo que acepta la base). */
export const MAXIMO_EMPRESA = 120;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** ¿Es una `referencia` de Quirófano válida (uuid)? */
export function esReferencia(valor: unknown): valor is string {
  return typeof valor === "string" && UUID.test(valor);
}
