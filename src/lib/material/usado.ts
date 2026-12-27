/**
 * El material usado en una cirugía (migraciones 1287–1288): lo que devuelve la base, lo que se va
 * anotando y lo que falta. Puro. Lo fino va aquí y no en el pedido: de cada tornillo, clavo o clavillo
 * su longitud, y de cada placa sus orificios (sin lado), escritos a mano, y cuántas de cada medida.
 * Incompleto se guarda; una medida fuera de lo que dice el catálogo avisa y no detiene.
 */
import type { Choque } from "@/lib/dominio/guardado";
import type { ChoqueEscrito } from "./pedido";
import { medidaComparable } from "./sistemas";
import {
  claveCompleta,
  faltaTerminacion,
  terminacionesDe,
  unicaDe,
  type Terminaciones,
} from "./terminaciones";

export type PideMedida = "mm" | "orificios";
export interface MedidaUsada {
  valor: number;
  cantidad: number;
}

export interface PiezaParaUsar {
  clave: string;
  /** «.00.01»; vacío: no se dice o la clave no lleva (1422). */
  terminacion: string;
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
  /** Las que trae el contrato de cada clave el día de la cirugía. */
  terminaciones: Terminaciones;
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
  terminacion: texto(p.terminacion),
  nombre: texto(p.nombre),
  medida: textoONulo(p.medida),
  pide: p.pide === "mm" || p.pide === "orificios" ? p.pide : null,
  min: numeroONulo(p.min),
  max: numeroONulo(p.max),
});

/** Con la terminación que trae su contrato, si es una sola. */
export const conUnica = <P extends PiezaParaUsar>(p: P, t: Terminaciones): P =>
  p.terminacion ? p : { ...p, terminacion: unicaDe(t, p.clave) };

export function materialUsadoDe(v: unknown): MaterialUsadoVista {
  const u = (typeof v === "object" && v !== null ? v : {}) as Record<string, unknown>;
  const terminaciones = terminacionesDe(u.terminaciones);
  const sinDecir = new Set(
    objetos(u.renglones)
      .filter((r) => !r.terminacion)
      .map((r) => r.clave),
  );
  return {
    terminaciones,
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
      // Pedida sin terminación: la única que trae su contrato, salvo que ya se anotó sin ella.
      piezas: objetos(o.piezas).map((p) => ({
        ...(sinDecir.has(p.clave) ? piezaDe(p) : conUnica(piezaDe(p), terminaciones)),
        pedida: numeroONulo(p.pedida),
        juego: textoONulo(p.juego),
      })),
    })),
  };
}

const llave = (p: Pick<PiezaParaUsar, "clave" | "terminacion" | "medida">) =>
  `${claveCompleta(p)}|${medidaComparable(p.medida)}`;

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

/** La que se propone: la confirmada o la única. */
const opcionPropuesta = (v: MaterialUsadoVista): OpcionUsable | undefined =>
  v.opciones.find((x) => x.confirmada) ?? (v.opciones.length === 1 ? v.opciones[0] : undefined);

/**
 * Lo registrado encima de su opción; sin registro, la propuesta. Si el pedido cambió después de anotarlo
 * (se anuló el cierre y la jefatura pidió otra cosa), su opción ya no existe y la base no la acepta: se
 * propone la de ahora y lo anotado se conserva.
 */
export function borradorDeUsado(v: MaterialUsadoVista): BorradorUsado {
  if (v.version === null) {
    const o = opcionPropuesta(v);
    return { opcionId: o?.id ?? null, noSeUso: false, piezas: piezasDeOpcion(o) };
  }
  const opcion =
    v.opciones.find((x) => x.id === v.opcionId) ?? (v.opcionId ? opcionPropuesta(v) : undefined);
  const piezas = piezasDeOpcion(opcion);
  const anotadas = v.renglones.map((r) => ({ ...r, uid: llave(r) }));
  for (const r of anotadas) {
    const ya = suLugar(piezas, r, anotadas);
    if (ya) anotarEn(ya, r);
    else piezas.push({ ...r, usada: true, pedida: null, juego: null });
  }
  return { opcionId: opcion?.id ?? null, noSeUso: v.noSeUso, piezas };
}

const mismaPieza = (a: PiezaParaUsar, b: PiezaParaUsar) =>
  a.clave === b.clave && medidaComparable(a.medida) === medidaComparable(b.medida);
type Anotada = PiezaRegistrada & { uid: string };
/** Dónde va lo anotado entre las piezas de una opción: la igual o, si ya se dijo su terminación, la que se pidió sin ella. */
const suLugar = (piezas: PiezaUsada[], x: Anotada, todas: readonly Anotada[]) =>
  piezas.find((p) => p.uid === x.uid) ??
  piezas.find(
    (p) =>
      !p.usada && !p.terminacion && mismaPieza(p, x) && !todas.some((otra) => otra.uid === p.uid),
  );
const anotarEn = (p: PiezaUsada, { uid, terminacion, cantidad, medidas }: Anotada) =>
  Object.assign(p, { uid, terminacion, usada: true, cantidad, medidas });

/**
 * Cambiar de opción conserva lo ya anotado de las piezas que comparten, aunque sea con otra terminación, y lo agregado a
 * mano.
 */
export function elegirOpcion(b: BorradorUsado, o: OpcionUsable): BorradorUsado {
  const piezas = piezasDeOpcion(o);
  const anotadas = b.piezas.filter((x) => x.usada);
  for (const x of anotadas) {
    const ya = suLugar(piezas, x, anotadas);
    if (ya) anotarEn(ya, x);
    else if ((x.pedida === null && x.juego === null) || piezas.some((p) => mismaPieza(p, x)))
      piezas.push({ ...x, pedida: null, juego: null });
  }
  return { opcionId: o.id, noSeUso: false, piezas };
}

/**
 * El pedido cambió con la hoja abierta y la opción elegida ya no existe: propone la de ahora (la que ya se
 * anotó, la confirmada o la única) con todas las piezas marcadas. null: la suya sigue en el pedido.
 */
export function conOpcionVigente(
  v: MaterialUsadoVista,
  b: BorradorUsado,
): { borrador: BorradorUsado; opcion: OpcionUsable | null } | null {
  if (b.opcionId === null || v.opciones.some((o) => o.id === b.opcionId)) return null;
  const opcion = v.opciones.find((o) => o.id === v.opcionId) ?? opcionPropuesta(v) ?? null;
  // Las de la opción anterior pasan a ser piezas sueltas: se usaron igual.
  const sueltas = b.piezas.filter((p) => p.usada).map((p) => ({ ...p, pedida: null, juego: null }));
  const borrador = opcion
    ? elegirOpcion({ ...b, piezas: sueltas }, opcion)
    : { ...b, opcionId: null, piezas: sueltas };
  return { borrador, opcion };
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

/** La pieza del catálogo que se va a agregar: con su única terminación o, si la sola ya está, con la que falte. */
export function paraAgregar<P extends PiezaParaUsar>(b: BorradorUsado, p: P, t: Terminaciones): P {
  const x = conUnica(p, t);
  const usada = (y: P) => b.piezas.some((z) => z.usada && z.uid === llave(y));
  if (!usada(x)) return x;
  return (
    (t[p.clave] ?? []).map(({ terminacion }) => ({ ...p, terminacion })).find((y) => !usada(y)) ?? x
  );
}

/** ¿Ya no se agrega otra vez? Falta decir cuál es esta, o ya están todas las que trae el contrato. */
export const yaAgregada = (b: BorradorUsado, p: PiezaUsada, t: Terminaciones): boolean => {
  const suyas = t[p.clave] ?? [];
  return (
    !p.medida &&
    (faltaTerminacion(suyas, p.terminacion) ||
      b.piezas.filter((x) => x.clave === p.clave).length >= Math.max(1, suyas.length))
  );
};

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

/** Cuál se usó. Si esa ya está anotada, no cambia. */
export function elegirTerminacion(
  b: BorradorUsado,
  id: string,
  terminacion: string,
): BorradorUsado {
  const p = b.piezas.find((x) => x.uid === id);
  const k = p && llave({ ...p, terminacion });
  if (!p || !k || b.piezas.some((x) => x.uid === k)) return b;
  return {
    ...b,
    piezas: b.piezas.map((x) => (x.uid === id ? { ...x, terminacion, uid: k } : x)),
  };
}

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
export function faltaDeUsado(b: BorradorUsado, t: Terminaciones = {}): string[] {
  if (!seDijo(b)) return ["qué material se usó"];
  return [
    ...usadas(b)
      .filter((p) => p.pide && !p.medidas.length)
      .map((p) => `${p.pide === "mm" ? "longitud" : "orificios"} de ${p.nombre}`),
    ...usadas(b)
      .filter((p) => faltaTerminacion(t[p.clave] ?? [], p.terminacion))
      .map((p) => `terminación de ${p.nombre}`),
  ];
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
                ...(p.terminacion ? { terminacion: p.terminacion } : {}),
                medida: p.medida,
                medidas: p.medidas.map((m) => ({ valor: m.valor, cantidad: m.cantidad })),
              }
            : {
                clave: p.clave,
                ...(p.terminacion ? { terminacion: p.terminacion } : {}),
                medida: p.medida,
                cantidad: p.cantidad ?? 1,
              },
        ),
  };
}
export type CargaUsado = ReturnType<typeof cargaDeUsado>;

// ── Dos personas a la vez (1387) ─────────────────────────────────────────────────────────────────
/** Lo anotado al abrir: la opción, «No se usó» (null: nada todavía) y cada pieza por su clave y medida. */
export type UsadoVisto = Record<string, unknown> & {
  opcion: string | null;
  no_se_uso: boolean | null;
};
type Anotado = Pick<PiezaRegistrada, "pide" | "cantidad" | "medidas">;
const loAnotado = (r: Anotado) =>
  r.pide
    ? {
        medidas: [...r.medidas]
          .sort((a, b) => a.valor - b.valor)
          .map(({ valor, cantidad }) => ({ valor, cantidad })),
      }
    : { cantidad: r.cantidad };

export const usadoVisto = (v: MaterialUsadoVista): UsadoVisto => ({
  ...Object.fromEntries(v.renglones.map((r) => [llave(r), loAnotado(r)])),
  opcion: v.opcionId,
  no_se_uso: v.version === null ? null : v.noSeUso,
});

/** «Dejar lo de ahora»: el borrador toma lo de la otra persona solo donde chocó; lo demás sigue como se escribió. */
export function dejarLoDeAhora(
  v: MaterialUsadoVista,
  b: BorradorUsado,
  choque: Choque,
): BorradorUsado {
  if (choque.tipo === "egresado") return b;
  const de = new Map(choque.datos.map((d) => [d.dato, d.ahora]));
  if (de.get("no_se_uso") === true) return noSeUso();
  // Se quería «No se usó», pero ya hay piezas: se parte de lo que se veía.
  const queda = b.noSeUso ? borradorDeUsado({ ...v, noSeUso: false }) : b;
  const conocidas = [...v.opciones.flatMap((o) => o.piezas), ...v.renglones];
  let piezas = queda.piezas;
  for (const [dato, ahora] of de) {
    if (dato === "opcion" || dato === "no_se_uso") continue;
    const [completa] = dato.split("|");
    const r = piezaDe({
      clave: completa.slice(0, 12),
      terminacion: completa.slice(12),
      nombre: completa,
    });
    const suya = conocidas.find((p) => llave(p) === dato) ?? r;
    const x = (typeof ahora === "object" && ahora !== null ? ahora : null) as Record<
      string,
      unknown
    > | null;
    const puesta = {
      usada: x !== null,
      cantidad: numeroONulo(x?.cantidad),
      medidas: objetos(x?.medidas).map((m) => ({
        valor: numeroONulo(m.valor) ?? 0,
        cantidad: numeroONulo(m.cantidad) ?? 1,
      })),
    };
    piezas = piezas.some((p) => p.uid === dato)
      ? piezas.map((p) => (p.uid === dato ? { ...p, ...puesta } : p))
      : x
        ? [...piezas, { ...suya, uid: dato, pedida: null, juego: null, ...puesta }]
        : piezas;
  }
  return {
    noSeUso: false,
    opcionId: de.has("opcion") ? textoONulo(de.get("opcion")) : queda.opcionId,
    piezas,
  };
}

/** Lo que otra persona anotó antes en la misma pieza (o en la opción), y lo que se quería guardar. */
export function choqueDeUsado(
  v: MaterialUsadoVista,
  b: BorradorUsado,
  choque: Choque,
): ChoqueEscrito {
  const conocidas = new Map<string, PiezaParaUsar>(
    [...v.opciones.flatMap((o) => o.piezas), ...v.renglones, ...b.piezas].map((p) => [llave(p), p]),
  );
  const decir = (dato: string, x: unknown): string => {
    if (dato === "no_se_uso") return x === true ? "No se usó" : "Sí se usó material";
    if (dato === "opcion") {
      const o = v.opciones.find((y) => y.id === x);
      return o ? `Opción ${o.orden}: ${o.nombre}` : x ? "Otra opción" : "Sin opción";
    }
    const p = conocidas.get(dato);
    const y = (typeof x === "object" && x !== null ? x : null) as Record<string, unknown> | null;
    const medidas = objetos(y?.medidas)
      .map((m) => `${m.valor} ${p ? unidadCorta(p) : ""} ×${m.cantidad}`)
      .join(", ");
    const cuanto = !y
      ? "no se usó"
      : "medidas" in y
        ? medidas || "falta la medida"
        : `×${numeroONulo(y.cantidad) ?? 1}`;
    const nombre = p && [p.nombre, p.terminacion].filter(Boolean).join(" ");
    return `${nombre ?? dato.split("|")[0]}: ${cuanto}`;
  };
  const mio = (dato: string): string => {
    if (dato === "no_se_uso") return decir(dato, b.noSeUso);
    if (dato === "opcion") return decir(dato, b.noSeUso ? null : b.opcionId);
    const p = b.noSeUso ? undefined : b.piezas.find((x) => x.uid === dato && x.usada);
    return decir(dato, p ? loAnotado(p) : null);
  };
  const datos = choque.tipo === "egresado" ? [] : choque.datos;
  return {
    titulo: "Ya lo anotaron",
    choque:
      choque.tipo === "egresado"
        ? choque
        : { ...choque, datos: datos.map((d) => ({ ...d, ahora: decir(d.dato, d.ahora) })) },
    tuyo: datos.map((d) => mio(d.dato)).join("\n"),
    textoDejar: "Dejar lo de ahora",
    textoPoner: "Poner lo mío",
    junto: null,
  };
}
