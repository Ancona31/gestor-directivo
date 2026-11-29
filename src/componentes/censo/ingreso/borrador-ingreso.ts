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
      claves: { ingreso: nuevaClave(), hbpq: nuevaClave(), vpo: nuevaClave(), vpa: nuevaClave() },
    },
  });
  return id;
}

export const olvidarBorrador = (espacio: string, id: string) => quitarBorrador(espacio, id);
