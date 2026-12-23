/**
 * El material usado en una cirugía (migraciones 1287–1288): lo que devuelve la base, lo que se va
 * anotando y lo que falta. Puro. Lo fino va aquí y no en el pedido: de cada tornillo, clavo o clavillo
 * su longitud, y de cada placa sus orificios (sin lado), escritos a mano, y cuántas de cada medida.
 * Incompleto se guarda; una medida fuera de lo que dice el catálogo avisa y no detiene.
 */
import { medidaComparable } from "./sistemas";

export type PideMedida = "mm" | "orificios";
export interface MedidaUsada {
  valor: number;
  cantidad: number;
}

export interface PiezaParaUsar {
  clave: string;
  nombre: string;
  medida: string | null;
  /** Qué se anota; null = solo cuántas. */
  pide: PideMedida | null;
  /** Rango del catálogo; null = no lo dice. */
  min: number | null;
  max: number | null;
}

export interface PiezaUsada extends PiezaParaUsar {
  uid: string;
  usada: boolean;
  /** Cuántas se pidieron (null = sin número o no se pidió). */
  pedida: number | null;
  juego: string | null;
  cantidad: number | null;
  medidas: MedidaUsada[];
}

/** Una pieza ya anotada, con sus medidas. */
export type PiezaRegistrada = PiezaParaUsar & { cantidad: number | null; medidas: MedidaUsada[] };

export interface OpcionUsable {
  id: string;
  orden: number;
  nombre: string;
  confirmada: boolean;
  piezas: (PiezaParaUsar & { pedida: number | null; juego: string | null })[];
}

export interface MaterialUsadoVista {
  cirugiaId: string;
  paciente: string;
  operada: boolean;
  /** null: todavía no se registra nada. */
  version: number | null;
  opcionId: string | null;
  noSeUso: boolean;
  registradoPor: string | null;
  registradoEn: string | null;
  falta: string[];
  renglones: PiezaRegistrada[];
  opciones: OpcionUsable[];
}

export interface BorradorUsado {
  /** null: no se ha dicho cuál (o no hubo pedido). */
  opcionId: string | null;
  noSeUso: boolean;
  piezas: PiezaUsada[];
}

const texto = (v: unknown): string => (typeof v === "string" ? v : "");
const textoONulo = (v: unknown): string | null => (typeof v === "string" && v ? v : null);
const numeroONulo = (v: unknown): number | null =>
  typeof v === "number" && Number.isFinite(v) ? v : null;
const objetos = (v: unknown): Record<string, unknown>[] =>
  Array.isArray(v)
    ? v.filter((x): x is Record<string, unknown> => typeof x === "object" && x !== null)
    : [];

const piezaDe = (p: Record<string, unknown>): PiezaParaUsar => ({
  clave: texto(p.clave),
  nombre: texto(p.nombre),
  medida: textoONulo(p.medida),
  pide: p.pide === "mm" || p.pide === "orificios" ? p.pide : null,
  min: numeroONulo(p.min),
  max: numeroONulo(p.max),
});

export function materialUsadoDe(v: unknown): MaterialUsadoVista {
  const u = (typeof v === "object" && v !== null ? v : {}) as Record<string, unknown>;
  return {
    cirugiaId: texto(u.cirugia_id),
    paciente: texto(u.paciente),
    operada: u.operada === true,
    version: numeroONulo(u.version),
    opcionId: textoONulo(u.opcion_id),
    noSeUso: u.no_se_uso === true,
    registradoPor: textoONulo(u.registrado_por),
    registradoEn: textoONulo(u.registrado_en),
    falta: Array.isArray(u.falta) ? u.falta.map(texto).filter(Boolean) : [],
    renglones: objetos(u.renglones).map((r) => ({
      ...piezaDe(r),
      cantidad: numeroONulo(r.cantidad),
      medidas: objetos(r.medidas).map((m) => ({
        valor: numeroONulo(m.valor) ?? 0,
        cantidad: numeroONulo(m.cantidad) ?? 1,
      })),
    })),
    opciones: objetos(u.opciones).map((o) => ({
      id: texto(o.id),
      orden: numeroONulo(o.orden) ?? 1,
      nombre: texto(o.nombre),
      confirmada: o.confirmada === true,
      piezas: objetos(o.piezas).map((p) => ({
        ...piezaDe(p),
        pedida: numeroONulo(p.pedida),
        juego: textoONulo(p.juego),
      })),
    })),
  };
}

const llave = (p: Pick<PiezaParaUsar, "clave" | "medida">) =>
  `${p.clave}|${medidaComparable(p.medida)}`;

/** Las piezas de una opción para palomear, sin repetir clave y medida. */
function piezasDeOpcion(o: OpcionUsable | undefined): PiezaUsada[] {
  const vistas = new Set<string>();
  return (o?.piezas ?? []).flatMap((p) => {
    const k = llave(p);
    if (vistas.has(k)) return [];
    vistas.add(k);
    return [{ ...p, uid: k, usada: false, cantidad: p.pide ? null : p.pedida, medidas: [] }];
  });
}

/** Lo registrado encima de su opción; sin registro, la confirmada (o la única). */
export function borradorDeUsado(v: MaterialUsadoVista): BorradorUsado {
  if (v.version === null) {
    const o =
      v.opciones.find((x) => x.confirmada) ?? (v.opciones.length === 1 ? v.opciones[0] : undefined);
    return { opcionId: o?.id ?? null, noSeUso: false, piezas: piezasDeOpcion(o) };
  }
  const piezas = piezasDeOpcion(v.opciones.find((x) => x.id === v.opcionId));
  for (const r of v.renglones) {
    const ya = piezas.find((p) => p.uid === llave(r));
    if (ya) Object.assign(ya, { usada: true, cantidad: r.cantidad, medidas: r.medidas });
    else piezas.push({ ...r, uid: llave(r), usada: true, pedida: null, juego: null });
  }
  return { opcionId: v.opcionId, noSeUso: v.noSeUso, piezas };
}

/** Cambiar de opción conserva lo ya anotado de las piezas que comparten y lo agregado a mano. */
export function elegirOpcion(b: BorradorUsado, o: OpcionUsable): BorradorUsado {
  const piezas = piezasDeOpcion(o);
  for (const x of b.piezas) {
    if (!x.usada) continue;
    const ya = piezas.find((p) => p.uid === x.uid);
    if (ya) Object.assign(ya, { usada: true, cantidad: x.cantidad, medidas: x.medidas });
    else if (x.pedida === null && x.juego === null) piezas.push(x);
  }
  return { opcionId: o.id, noSeUso: false, piezas };
}

export const noSeUso = (): BorradorUsado => ({ opcionId: null, noSeUso: true, piezas: [] });

export function agregarUsada(b: BorradorUsado, p: PiezaParaUsar): BorradorUsado {
  const k = llave(p);
  if (b.piezas.some((x) => x.uid === k)) return cambiarUsada(b, k, { usada: true });
  return {
    ...b,
    noSeUso: false,
    piezas: [
      ...b.piezas,
      {
        ...p,
        uid: k,
        usada: true,
        pedida: null,
        juego: null,
        cantidad: p.pide ? null : 1,
        medidas: [],
      },
    ],
  };
}

export const cambiarUsada = (
  b: BorradorUsado,
  id: string,
  cambio: Partial<Pick<PiezaUsada, "usada" | "cantidad" | "medidas">>,
): BorradorUsado => ({
  ...b,
  piezas: b.piezas.map((x) => {
    if (x.uid !== id) return x;
    const y = { ...x, ...cambio };
    // Palomear algo que no lleva medida: al menos una.
    return !y.pide && y.usada && !y.cantidad ? { ...y, cantidad: 1 } : y;
  }),
});

/** «36 36 40» → dos de 36 y una de 40, sumadas a lo que ya había. Lo que no es número se ignora. */
export function sumarMedidas(
  medidas: readonly MedidaUsada[],
  escrito: string,
  pide: PideMedida,
): MedidaUsada[] {
  const m = new Map(medidas.map((x) => [x.valor, x.cantidad]));
  for (const t of escrito.match(/\d+(?:[.,]\d+)?/g) ?? []) {
    const n = Math.round(Number(t.replace(",", ".")) * 10) / 10;
    if (!(n > 0) || n > 2000 || (pide === "orificios" && !Number.isInteger(n))) continue;
    m.set(n, Math.min(99, (m.get(n) ?? 0) + 1));
  }
  return [...m].map(([valor, cantidad]) => ({ valor, cantidad })).sort((a, b) => a.valor - b.valor);
}

/** cantidad 0 la quita. */
export const cambiarMedida = (
  medidas: readonly MedidaUsada[],
  valor: number,
  cantidad: number,
): MedidaUsada[] =>
  medidas.flatMap((m) =>
    m.valor !== valor ? [m] : cantidad > 0 ? [{ valor, cantidad: Math.min(99, cantidad) }] : [],
  );

export const totalUsadas = (p: PiezaUsada): number =>
  p.pide ? p.medidas.reduce((n, m) => n + m.cantidad, 0) : (p.cantidad ?? 0);

export const unidadCorta = (p: Pick<PiezaParaUsar, "pide">) => (p.pide === "mm" ? "mm" : "orif.");

export const fueraDeRango = (p: PiezaParaUsar, valor: number): boolean =>
  p.min !== null && p.max !== null && (valor < p.min || valor > p.max);

/** «120 mm: en el catálogo va de 10 a 110. Revisa, o déjalo así.» */
export function avisoFueraDeRango(p: PiezaUsada): string | null {
  const f = p.medidas.filter((m) => fueraDeRango(p, m.valor)).map((m) => m.valor);
  if (!f.length) return null;
  const u = p.pide === "mm" ? "mm" : "orificios";
  return `${f.join(", ")} ${u}: en el catálogo va de ${p.min} a ${p.max}. Revisa, o déjalo así.`;
}

const usadas = (b: BorradorUsado) => b.piezas.filter((p) => p.usada);

/** Hay algo que guardar. */
export const seDijo = (b: BorradorUsado): boolean => b.noSeUso || usadas(b).length > 0;

/** Lo que falta, igual que lo dice la base: «longitud de Tornillo cortical 3.5». */
export function faltaDeUsado(b: BorradorUsado): string[] {
  if (!seDijo(b)) return ["qué material se usó"];
  return usadas(b)
    .filter((p) => p.pide && !p.medidas.length)
    .map((p) => `${p.pide === "mm" ? "longitud" : "orificios"} de ${p.nombre}`);
}

/** «Longitud de Clavillo…, orificios de Placa…». */
export function textoDeFalta(falta: readonly string[]): string {
  const t = falta.join(", ");
  return t ? t[0].toLocaleUpperCase("es-MX") + t.slice(1) : "";
}

/** «36 mm ×2, 40 mm ×1»; vacío si no lleva medida o le falta. */
export const textoDeUsada = (r: PiezaRegistrada): string =>
  r.medidas.map((m) => `${m.valor} ${unidadCorta(r)} ×${m.cantidad}`).join(", ");

/** p_datos de app.fn_guardar_material_usado. */
export function cargaDeUsado(b: BorradorUsado) {
  return {
    opcion_id: b.noSeUso ? null : b.opcionId,
    no_se_uso: b.noSeUso,
    renglones: b.noSeUso
      ? []
      : usadas(b).map((p) =>
          p.pide
            ? {
                clave: p.clave,
                medida: p.medida,
                medidas: p.medidas.map((m) => ({ valor: m.valor, cantidad: m.cantidad })),
              }
            : { clave: p.clave, medida: p.medida, cantidad: p.cantidad ?? 1 },
        ),
  };
}
export type CargaUsado = ReturnType<typeof cargaDeUsado>;
