/**
 * Candado contra el doble trabajo (0591; Ángel, 4 dic): cuando otra persona ya cerró un pendiente
 * (o ya cumplió su primer tiempo), la base rechaza el toque con `hint` `ya_cerrado` o
 * `ya_avanzado` y, en `detail`, un JSON `{ya, por: {id, nombre, tipo, grado}, en}`. Aquí se arma
 * el aviso corto y amable: «Ya lo cerró Dra. Cámara · hace 2 min», «Ya la imprimió R2 Tun ·
 * hace un momento». Sin zona horaria: solo cuánto pasó.
 *
 * Puro.
 */
import { PISTA_YA_AVANZADO, PISTA_YA_CERRADO } from "@/lib/dominio/pistas";
import { nombreCorto } from "./solicitud";

export type YaHecho = "cerrado" | "avanzado";

export interface DetalleYaHecho {
  ya: "cerrado" | "no_aplica" | "anulado" | "impresa" | "sin_imprimir";
  por: { nombre: string; tipo: string | null; grado: string | null } | null;
  en: string | null;
}

const YA = new Set(["cerrado", "no_aplica", "anulado", "impresa", "sin_imprimir"]);

/** El `hint` de la base, si es un rechazo por doble trabajo. */
export function yaHechoDeHint(hint: string | null | undefined): YaHecho | null {
  return hint === PISTA_YA_CERRADO ? "cerrado" : hint === PISTA_YA_AVANZADO ? "avanzado" : null;
}

/** El `detail` de la base (texto JSON); null si no se entiende. */
export function leerDetalleYaHecho(detalle: string | null | undefined): DetalleYaHecho | null {
  if (!detalle) return null;
  let x: unknown;
  try {
    x = JSON.parse(detalle);
  } catch {
    return null;
  }
  if (!x || typeof x !== "object" || Array.isArray(x)) return null;
  const o = x as Record<string, unknown>;
  if (typeof o.ya !== "string" || !YA.has(o.ya)) return null;
  const p =
    o.por && typeof o.por === "object" && !Array.isArray(o.por)
      ? (o.por as Record<string, unknown>)
      : null;
  const por =
    p && typeof p.nombre === "string" && p.nombre.trim()
      ? {
          nombre: p.nombre.trim(),
          tipo: typeof p.tipo === "string" ? p.tipo : null,
          grado: typeof p.grado === "string" ? p.grado : null,
        }
      : null;
  return {
    ya: o.ya as DetalleYaHecho["ya"],
    por,
    en: typeof o.en === "string" && !Number.isNaN(Date.parse(o.en)) ? o.en : null,
  };
}

/** «hace un momento», «hace 2 min», «hace 3 h», «hace 2 días». */
export function haceCuantoYa(en: string, ahora: number = Date.now()): string {
  const s = Math.max(0, (ahora - Date.parse(en)) / 1000);
  if (s < 60) return "hace un momento";
  if (s < 3600) return `hace ${Math.floor(s / 60)} min`;
  if (s < 86400) return `hace ${Math.floor(s / 3600)} h`;
  const d = Math.floor(s / 86400);
  return `hace ${d} ${d === 1 ? "día" : "días"}`;
}

/** Quién, corto: «R2 Tun» (residente con grado) o «Dra. Cámara». */
export function quienCorto(por: NonNullable<DetalleYaHecho["por"]>): string {
  const corto = nombreCorto(por.nombre);
  return por.tipo === "residente" && por.grado ? `${por.grado} ${corto}` : corto;
}

/** El aviso: «Ya lo cerró Dra. Cámara · hace 2 min». */
export function mensajeYaHecho(d: DetalleYaHecho, ahora: number = Date.now()): string {
  const q = d.por ? quienCorto(d.por) : null;
  const texto = {
    cerrado: q ? `Ya lo cerró ${q}` : "Ya se cerró",
    no_aplica: q ? `Ya lo cerró ${q}: no aplica` : "Ya se cerró: no aplica",
    anulado: q ? `Ya lo anuló ${q}` : "Ya se anuló",
    impresa: q ? `Ya la imprimió ${q}` : "Ya se imprimió la solicitud",
    sin_imprimir: q ? `Ya la entregó ${q}` : "Ya se entregó la solicitud",
  }[d.ya];
  return d.en ? `${texto} · ${haceCuantoYa(d.en, ahora)}` : texto;
}
