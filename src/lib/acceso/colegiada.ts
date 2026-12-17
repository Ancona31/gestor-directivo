// Reglas puras de la colegiada en la app (0810; plan técnico de Acceso §8 y §5 parte L). Sin red
// ni dependencias de Node: las usan el proxy, las páginas, los componentes de cliente y las pruebas.
import { paredMerida } from "@/lib/dominio/fechas";
import { RUTA_BIENVENIDA, RUTA_DESBLOQUEAR } from "./rutas-acceso";

/**
 * La pantalla de la colegiada y de su moderador (RUTA_COLEGIADA del plan §8). Acceso deja aquí la
 * vista de la persona, la del moderador y el lugar reservado donde Quirófano pondrá su contenido.
 */
export const RUTA_COLEGIADA = "/colegiada";

/** El detalle de «Mi acceso» de la persona de la colegiada: PIN, huella y equipos (bajo /colegiada). */
export const RUTA_MI_ACCESO_COLEGIADA = `${RUTA_COLEGIADA}/mi-acceso`;

/**
 * Lo único que abre una sesión de la colegiada (ámbito 'colegiada'): su pantalla, crear su PIN en
 * el primer ingreso y desbloquear su teléfono. Ninguna pantalla de Piso (ni la jefatura).
 */
export const RUTAS_DE_LA_COLEGIADA = [RUTA_COLEGIADA, RUTA_BIENVENIDA, RUTA_DESBLOQUEAR] as const;

function bajo(ruta: string, base: string): boolean {
  return ruta === base || ruta.startsWith(`${base}/`);
}

export function esRutaColegiada(ruta: string): boolean {
  return bajo(ruta, RUTA_COLEGIADA);
}

export function esRutaDeLaColegiada(ruta: string): boolean {
  return RUTAS_DE_LA_COLEGIADA.some((base) => bajo(ruta, base));
}

/** Lo que el proxy sabe de una sesión de la colegiada (app.fn_estado_sesion). */
export interface SesionColegiada {
  estado: "vigente" | "bloqueada" | "requiere_pin" | "cerrada";
  tienePin6: boolean;
}

/**
 * A dónde va una sesión de la colegiada que pide `ruta` (null: se queda). Bloqueada o tras 30
 * días sin entrar: solo /desbloquear. Sin PIN de 6 (primer ingreso con el código de su hoja): solo
 * /bienvenida. Cualquier otra pantalla que no sea suya (todo Piso): a /colegiada.
 */
export function destinoDeLaColegiada(ruta: string, s: SesionColegiada): string | null {
  if (s.estado === "bloqueada" || s.estado === "requiere_pin")
    return bajo(ruta, RUTA_DESBLOQUEAR)
      ? null
      : `${RUTA_DESBLOQUEAR}?siguiente=${encodeURIComponent(RUTA_COLEGIADA)}`;
  if (!s.tienePin6) return bajo(ruta, RUTA_BIENVENIDA) ? null : RUTA_BIENVENIDA;
  return esRutaColegiada(ruta) ? null : RUTA_COLEGIADA;
}

/** Grupos del contrato con Quirófano (app.contexto_acceso().grupo). */
export const GRUPOS_ACCESO = [
  "medico_base",
  "residente",
  "colegiada_medico",
  "colegiada_asistente",
  "jefe",
  "suplente",
  "moderador",
  // Proveedor de material (0819): sesión de ámbito 'proveedor'; su pantalla es /proveedor.
  "proveedor",
] as const;
export type GrupoAcceso = (typeof GRUPOS_ACCESO)[number];

export const GRUPOS_COLEGIADA = ["colegiada_medico", "colegiada_asistente"] as const;
export type GrupoColegiada = (typeof GRUPOS_COLEGIADA)[number];

export function esGrupoAcceso(valor: unknown): valor is GrupoAcceso {
  return typeof valor === "string" && (GRUPOS_ACCESO as readonly string[]).includes(valor);
}

export function esDeLaColegiada(grupo: string | null | undefined): grupo is GrupoColegiada {
  return grupo === "colegiada_medico" || grupo === "colegiada_asistente";
}

/** Cómo se nombra el grupo en pantalla (maqueta J: «Colegiada · Anestesiología»). */
export const NOMBRE_GRUPO_COLEGIADA: Record<GrupoColegiada, string> = {
  colegiada_medico: "Médico",
  colegiada_asistente: "Asistente",
};

/** «Colegiada · <servicio de origen>» (maqueta J y A1); sin servicio de origen, «Colegiada». */
export function etiquetaColegiada(servicioOrigen: string | null | undefined): string {
  return ["Colegiada", servicioOrigen?.trim() || null].filter(Boolean).join(" · ");
}

/** Estado por persona que da app.personas_de_la_colegiada(), con su texto y tono (maqueta J). */
export const ESTADOS_COLEGIADA = {
  activo: { texto: "Activo", tono: "verde" },
  falta_pin: { texto: "Falta crear PIN", tono: "naranja" },
  codigo_vencido: { texto: "Código vencido", tono: "rojo" },
  codigo_anulado: { texto: "Código anulado: mándale otro", tono: "rojo" },
  pin_apagado: { texto: "PIN apagado", tono: "rojo" },
  baja: { texto: "Dado de baja", tono: "gris" },
} as const;
export type EstadoColegiada = keyof typeof ESTADOS_COLEGIADA;

export function comoEstadoColegiada(valor: string): EstadoColegiada {
  return valor in ESTADOS_COLEGIADA ? (valor as EstadoColegiada) : "activo";
}

/** Clave para comparar nombres: sin acentos, sin mayúsculas, sin títulos ni espacios de más. */
export function claveDeNombre(nombre: string): string {
  return nombre
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9ñ ]+/g, " ")
    .split(/\s+/)
    .filter((w) => w && !/^(dr|dra|enf|lic|q|qfb|mtro|mtra)$/.test(w))
    .join(" ");
}

/**
 * «Nombres, uno por renglón» (pegados de Excel, un correo o WhatsApp): sin renglones vacíos ni
 * repetidos (misma clave de nombre), con los espacios normalizados.
 */
export function renglonesDeNombres(texto: string): string[] {
  const vistos = new Set<string>();
  const fuera: string[] = [];
  for (const crudo of texto.split(/\r?\n/)) {
    const limpio = crudo.replace(/\s+/g, " ").trim();
    const clave = claveDeNombre(limpio);
    if (!limpio || !clave || vistos.has(clave)) continue;
    vistos.add(clave);
    fuera.push(limpio);
  }
  return fuera;
}

/** Máximo de personas por alta en bloque (lo mismo que acepta la base). */
export const MAXIMO_ALTA_EN_BLOQUE = 200;

const MESES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];

/** «16 dic» (hora de pared de la unidad, src/lib/dominio/fechas.ts). */
export function diaCorto(iso: string): string {
  const pared = paredMerida(new Date(iso));
  return `${Number(pared.slice(8, 10))} ${MESES[Number(pared.slice(5, 7)) - 1]}`;
}

/** «Desde el 2 dic · usado hoy 10:42» (maqueta A1 y H1, «Mis equipos»). */
export function hace(iso: string, ahora: Date): string {
  const pared = paredMerida(new Date(iso));
  const dia = pared.slice(0, 10);
  const hhmm = pared.slice(11, 16);
  if (dia === paredMerida(ahora).slice(0, 10)) return `hoy ${hhmm}`;
  if (dia === paredMerida(new Date(ahora.getTime() - 86_400_000)).slice(0, 10))
    return `ayer ${hhmm}`;
  return `el ${diaCorto(iso)}`;
}
