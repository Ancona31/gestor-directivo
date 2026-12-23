/**
 * Borrador del embudo de ingreso (sessionStorage, por persona; ver `borradores.ts`). Tras
 * confirmar se conserva unos minutos marcado `confirmado` (oculto de la lista): si se anula el
 * ingreso con "Deshacer", vuelve al embudo con claves nuevas para corregirlo sin teclear de nuevo.
 */
import {
  guardarBorrador,
  leerBorradores,
  quitarBorrador,
  type Borrador,
  type EstadoFlujo,
} from "@/componentes/ui";
import type { ClavesIngreso } from "@/app/(personal)/censo/ingresar/acciones";
import type { DatosEmbudoIngreso } from "./flujo-ingreso";
import {
  bateriaEnBlanco,
  esRenglonClasico,
  RENGLONES_FIJOS,
  type FijoBateria,
} from "@/lib/dominio/censo";

export const VERSION_BORRADOR = 1;
/** Lo que dura el plazo de anular en la base (anular_ingreso_min). */
export const PLAZO_ANULAR_MS = 15 * 60_000;

export interface ContenidoBorrador {
  d: DatosEmbudoIngreso;
  flujo: EstadoFlujo;
  claves: ClavesIngreso;
  hechos: string[];
  /** Estancia creada: el borrador ya se ingresó y solo vuelve si se anula. */
  confirmado?: string;
}

/**
 * Borradores de antes del complemento diagnóstico (30-nov): el texto libre del diagnóstico y su
 * "detalle" opcional pasan al complemento, y un diagnóstico sin código deja el código para después.
 */
export function datosDeBorrador(dato: DatosEmbudoIngreso): DatosEmbudoIngreso {
  const d = sinFotosDeEstudio(conValoracionesEnEstudios(conBateria(dato)));
  const viejo = d as DatosEmbudoIngreso & {
    dxDetalle?: string;
    dx: (Omit<NonNullable<DatosEmbudoIngreso["dx"]>, "cie10"> & { cie10: string | null }) | null;
  };
  if (typeof viejo.complemento === "string" && (!viejo.dx || viejo.dx.cie10)) return d;
  const libre = viejo.dx && !viejo.dx.cie10 ? viejo.dx.texto : "";
  const { dxDetalle, ...resto } = viejo;
  return {
    ...resto,
    dx: viejo.dx?.cie10 ? { ...viejo.dx, cie10: viejo.dx.cie10 } : null,
    complemento:
      typeof viejo.complemento === "string"
        ? viejo.complemento
        : [libre, dxDetalle?.trim()].filter(Boolean).join(" · "),
  };
}

/**
 * Las fotos del estudio de imagen nunca se guardan en el borrador (1129): al retomar, lo que se
 * había decidido con fotos vuelve a preguntarse (se toman otra vez). Sin estudio y no aplica se
 * conservan. Borradores de antes: la imagen de la lesión marcada en «¿Qué estudios ya tiene?»
 * (rx, tac, rm) ya no cuenta y se quita.
 */
function sinFotosDeEstudio(d: DatosEmbudoIngreso): DatosEmbudoIngreso {
  const fuera = (e: DatosEmbudoIngreso["estudioLesion"] | undefined) =>
    !e || e.decision === "fotos" ? null : e;
  const estudios = d.estudios?.filter((x) => !["rx", "tac", "rm"].includes(x)) ?? null;
  const igual =
    (d.estudios?.length ?? 0) === (estudios?.length ?? 0) &&
    d.estudioLesion === fuera(d.estudioLesion) &&
    d.estudioResultado === fuera(d.estudioResultado);
  if (igual) return d;
  return {
    ...d,
    estudios: d.estudios && d.estudios.length > 0 && estudios?.length === 0 ? null : estudios,
    estudioLesion: fuera(d.estudioLesion),
    estudioResultado: fuera(d.estudioResultado),
  };
}

/**
 * Borradores de antes de 0598: «¿Ya tiene valoraciones?» (valModo) desaparece; la valoración con
 * resultado pasa a su casilla de «¿Qué estudios ya tiene?» (sin casilla nacería pendiente).
 */
function conValoracionesEnEstudios(d: DatosEmbudoIngreso): DatosEmbudoIngreso {
  const viejo = d as DatosEmbudoIngreso & { valModo?: "pedir" | "capt" | null };
  if (viejo.valModo === undefined) return d;
  const { valModo, ...resto } = viejo;
  const capt = valModo === "capt";
  const estudios = [...(resto.estudios ?? [])];
  for (const k of ["vpo", "vpa"] as const)
    if (capt && resto[k] && !estudios.includes(k)) estudios.push(k);
  return {
    ...resto,
    estudios: resto.estudios === null && estudios.length === 0 ? null : estudios,
    vpo: capt ? resto.vpo : null,
    vpa: capt ? resto.vpa : null,
  };
}

/**
 * Borradores de antes de la batería (30-nov): los valores tecleados pasan a la batería SIN fecha
 * (la elige quien captura al retomar; nunca se asume) y la Hb posquirúrgica, a su renglón.
 */
function conBateria(d: DatosEmbudoIngreso): DatosEmbudoIngreso {
  if (d.bateria) return d;
  const b = bateriaEnBlanco();
  for (const k of Object.keys(RENGLONES_FIJOS) as FijoBateria[]) {
    if (!esRenglonClasico(k)) continue;
    const v = d.labs?.[k];
    if (typeof v === "number") b.valores[k] = String(v);
  }
  if (d.via === "posquirurgico" && typeof d.hbpq === "number") b.valores.hb = String(d.hbpq);
  return { ...d, bateria: b, hbpq: d.hbpq === "pedir" ? "pedir" : null };
}

export const espacioIngreso = (personalId: string | null) =>
  `ingreso:${personalId ?? "sin-nombre"}`;

export function borradoresVisibles(espacio: string): Borrador<ContenidoBorrador>[] {
  return leerBorradores<ContenidoBorrador>(espacio, VERSION_BORRADOR).filter(
    (b) => !b.datos?.confirmado,
  );
}

/** Tras confirmar: queda oculto, solo para "Deshacer", hasta que venza el plazo. */
export function marcarConfirmado(
  espacio: string,
  b: Borrador<ContenidoBorrador>,
  estanciaId: string,
) {
  guardarBorrador<ContenidoBorrador>(espacio, {
    ...b,
    datos: { ...b.datos, confirmado: estanciaId },
    caduca: Date.now() + PLAZO_ANULAR_MS,
  });
}

/**
 * Tras anular: el borrador vuelve a la lista con claves nuevas (la clave del ingreso anulado ya
 * no sirve: repetirla devolvería el registro anulado). Devuelve su id, o null si ya no estaba.
 */
export function reabrirTrasAnular(
  espacio: string,
  id: string,
  nuevaClave: () => string,
): string | null {
  const b = leerBorradores<ContenidoBorrador>(espacio, VERSION_BORRADOR).find((x) => x.id === id);
  if (!b) return null;
  guardarBorrador<ContenidoBorrador>(espacio, {
    ...b,
    caduca: undefined,
    datos: {
      ...b.datos,
      confirmado: undefined,
      hechos: [],
      claves: {
        ingreso: nuevaClave(),
        bateria: nuevaClave(),
        hbpq: nuevaClave(),
        vpo: nuevaClave(),
        vpa: nuevaClave(),
      },
    },
  });
  return id;
}

export const olvidarBorrador = (espacio: string, id: string) => quitarBorrador(espacio, id);
