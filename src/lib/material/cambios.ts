/**
 * El aviso de cambio de proveedor para la jefatura (migración 1052, app.cambios_proveedor_material):
 * «N claves cambian de proveedor desde <fecha>» y, al tocar, qué claves y de quién a quién. Sin
 * pedidos (eso es de Quirófano) ni precios. Lógica pura: sin red, sin React.
 */
import { fechaCorta, plural } from "./contratos";

export interface ClaveDeCambio {
  clave: string;
  nombreCorto: string;
}

export interface CambioProveedor {
  /** Desde ese día (AAAA-MM-DD). */
  desde: string;
  /** Hasta ese día, sin incluirlo; null = sin fin. */
  hasta: string | null;
  anteriorId: string | null;
  /** Quién la traía; null = nadie. */
  anterior: string | null;
  nuevaId: string | null;
  /** Quién la trae; null = nadie. */
  nueva: string | null;
  claves: ClaveDeCambio[];
  motivo: string;
  creadoEn: string;
  quien: string | null;
}

export interface CambiosDeUnDia {
  desde: string;
  /** Claves distintas que cambian ese día. */
  claves: number;
  cambios: CambioProveedor[];
}

const texto = (v: unknown): string => (typeof v === "string" ? v : "");
const textoONulo = (v: unknown): string | null => (typeof v === "string" && v ? v : null);

export function cambioProveedorDe(f: Record<string, unknown>): CambioProveedor {
  const claves = Array.isArray(f.claves)
    ? f.claves
        .filter((x): x is Record<string, unknown> => typeof x === "object" && x !== null)
        .map((x) => ({
          clave: texto(x.clave),
          nombreCorto: texto(x.nombre_corto) || texto(x.clave),
        }))
    : [];
  return {
    desde: texto(f.vigente_desde),
    hasta: textoONulo(f.vigente_hasta),
    anteriorId: textoONulo(f.empresa_anterior),
    anterior: textoONulo(f.anterior),
    nuevaId: textoONulo(f.empresa_nueva),
    nueva: textoONulo(f.nueva),
    claves,
    motivo: texto(f.motivo),
    creadoEn: texto(f.creado_en),
    quien: textoONulo(f.quien),
  };
}

/** Los cambios juntos por el día en que empiezan, del más cercano al más lejano. */
export function cambiosPorDia(cambios: readonly CambioProveedor[]): CambiosDeUnDia[] {
  const dias = new Map<string, CambioProveedor[]>();
  for (const c of cambios) {
    if (!c.desde || c.claves.length === 0) continue;
    dias.set(c.desde, [...(dias.get(c.desde) ?? []), c]);
  }
  return [...dias.entries()]
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([desde, lista]) => ({
      desde,
      claves: new Set(lista.flatMap((c) => c.claves.map((k) => k.clave))).size,
      cambios: lista,
    }));
}

/** «Desde hoy», «desde el 1 ene 2027». */
export function desdeCuando(desde: string, hoy: string): string {
  return desde === hoy ? "desde hoy" : `desde el ${fechaCorta(desde)}`;
}

/** «3 claves cambian de proveedor desde el 1 ene 2027». */
export function tituloDelDia(d: CambiosDeUnDia, hoy: string): string {
  return `${plural(d.claves, "clave cambia", "claves cambian")} de proveedor ${desdeCuando(d.desde, hoy)}`;
}

/** «Ortomédica → Traumasur», «Nadie → Traumasur», «Ortomédica → nadie». */
export function deQuienAQuien(c: CambioProveedor): string {
  return `${c.anterior ?? "Nadie"} → ${c.nueva ?? "nadie"}`;
}

/** «Hasta el 20 ene 2027» (el último día incluido), o null si no tiene fin. */
export function hastaCuando(c: CambioProveedor): string | null {
  if (!c.hasta) return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(c.hasta);
  if (!m) return null;
  const ultimo = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]) - 1))
    .toISOString()
    .slice(0, 10);
  return `hasta el ${fechaCorta(ultimo)}`;
}
