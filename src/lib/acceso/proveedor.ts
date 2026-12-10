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

/**
 * Estado por persona que da app.proveedores_del_servicio() (0820 agrega «Código anulado»), con su
 * texto y tono: los MISMOS que el personal (textoEstado de accesos-jefatura.ts; regla del jefe del
 * 10 dic: todos los usuarios entran igual).
 */
export const ESTADOS_PROVEEDOR = {
  activo: { texto: "Activo", tono: "verde" },
  falta_pin: { texto: "Falta crear PIN", tono: "amarillo" },
  codigo_vencido: { texto: "Código vencido", tono: "naranja" },
  codigo_anulado: { texto: "Código anulado: mándale otro", tono: "rojo" },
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

/** Una empresa proveedora que ya existe en el servicio (para sugerirla al escribir). */
export interface EmpresaProveedora {
  nombre: string;
  /** La `referencia` de Quirófano de esa empresa, si alguno de sus proveedores la tiene. */
  referencia: string | null;
}

function normal(texto: string): string {
  return texto
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

/**
 * Las empresas distintas de una lista de proveedores (sin acentos, mayúsculas ni puntuación de
 * más), en orden alfabético; de cada una, la primera referencia de Quirófano que aparezca.
 */
export function empresasDe(
  proveedores: readonly { empresa: string; referencia: string | null }[],
): EmpresaProveedora[] {
  const porClave = new Map<string, EmpresaProveedora>();
  for (const p of proveedores) {
    const nombre = p.empresa.replace(/\s+/g, " ").trim();
    const clave = normal(nombre);
    if (!clave) continue;
    const ya = porClave.get(clave);
    if (!ya) porClave.set(clave, { nombre, referencia: p.referencia ?? null });
    else if (!ya.referencia && p.referencia) ya.referencia = p.referencia;
  }
  return [...porClave.values()].sort((a, b) => a.nombre.localeCompare(b.nombre, "es"));
}

/**
 * Las que se sugieren al escribir (maqueta 9B: «Si ya existe, elígela de la lista que aparece al
 * escribir»): desde la primera letra, las que contienen cada palabra escrita; nunca la que ya quedó
 * escrita igual. Hasta `maximo`.
 */
export function empresasParaSugerir(
  empresas: readonly EmpresaProveedora[],
  texto: string,
  maximo = 5,
): EmpresaProveedora[] {
  const q = normal(texto);
  if (!q) return [];
  const palabras = q.split(" ");
  return empresas
    .filter((e) => {
      const n = normal(e.nombre);
      return n !== q && palabras.every((p) => n.includes(p));
    })
    .slice(0, maximo);
}

/**
 * La empresa que queda al guardar: si lo escrito es una que ya existe (sin acentos, mayúsculas ni
 * puntuación de más), con SU nombre y su referencia; si no, lo escrito y sin referencia.
 */
export function empresaElegida(
  empresas: readonly EmpresaProveedora[],
  texto: string,
): EmpresaProveedora {
  const nombre = texto.replace(/\s+/g, " ").trim();
  const q = normal(nombre);
  return (q && empresas.find((e) => normal(e.nombre) === q)) || { nombre, referencia: null };
}
