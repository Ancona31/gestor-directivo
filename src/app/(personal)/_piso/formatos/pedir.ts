"use client";

import { liberarHojas, type HojaDibujada } from "@/componentes/impresion/pdf";

/** Resolución del papel en escritorio (ver HojaSolicitud): 300 ppp sin pasar del límite de lienzo de Safari. */
export const PAPEL = { ppp: 300, maxLado: 4400 } as const;
export const SIN_CONEXION = "Revisa la conexión y vuelve a intentarlo.";

export class NoSeGenero extends Error {
  constructor(
    mensaje: string,
    readonly estado: number,
  ) {
    super(mensaje);
  }
}

/** Lo que se dice de un PDF que no se pudo pedir. */
export const porQueNoSeGenero = (e: unknown, sino: string) =>
  e instanceof TypeError ? SIN_CONEXION : e instanceof Error ? e.message : sino;

export interface VariasHojas {
  blob: Blob;
  nombre: string;
  /** Las hojas registradas, en el orden del PDF. */
  hojas: { hojaId: string; pendienteId: string; folio: number | null }[];
}

/**
 * Un PDF con varias solicitudes: las que faltan (`pendientes`, cada una con su clave) o las que ya tienen
 * su hoja con folio (`hojas`, que se vuelven a mandar sin registrar nada).
 */
export async function pedirVarias(
  cuerpo: { pendientes: { pendienteId: string; clave: string }[] } | { hojas: string[] },
): Promise<VariasHojas> {
  const r = await fetch("/api/formatos/todas", {
    method: "POST",
    cache: "no-store",
    credentials: "same-origin",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(cuerpo),
  });
  if (!r.ok) {
    const t = r.headers.get("Content-Type")?.startsWith("text/plain")
      ? (await r.text()).slice(0, 200)
      : "";
    throw new NoSeGenero(t || "No se pudieron generar las solicitudes.", r.status);
  }
  const lista = (cabecera: string) =>
    (r.headers.get(cabecera) ?? "").split(",").filter((x) => x !== "");
  const pendientes = lista("X-Formatos-Pendientes");
  const folios = lista("X-Formatos-Folios");
  return {
    blob: await r.blob(),
    nombre:
      /filename="([^"]+)"/.exec(r.headers.get("Content-Disposition") ?? "")?.[1] ??
      "solicitudes.pdf",
    hojas: lista("X-Formatos-Emitidos").map((hojaId, i) => ({
      hojaId,
      pendienteId: pendientes[i] ?? "",
      folio: Number(folios[i]) || null,
    })),
  };
}

/** El PDF de una impresión y sus hojas ya dibujadas: se guarda por si hay que abrirla otra vez. */
export interface Papel {
  blob: Blob;
  nombre: string;
  dibujadas: readonly HojaDibujada[] | null;
}

/** El último papel que salió, solo en memoria: uno a la vez, y el anterior se suelta. */
export function guardaPapel() {
  let actual: (Papel & { de: string; url: string }) | null = null;
  const soltar = () => {
    if (!actual) return;
    const { url, dibujadas } = actual;
    actual = null;
    // Puede haber una pestaña abriéndolo: se le da un momento.
    window.setTimeout(() => {
      URL.revokeObjectURL(url);
      if (dibujadas) liberarHojas(dibujadas);
    }, 60_000);
  };
  const llave = (hojas: readonly { hojaId: string }[]) => hojas.map((x) => x.hojaId).join();
  return {
    soltar,
    poner(hojas: readonly { hojaId: string }[], p: Papel) {
      if (actual?.blob === p.blob) {
        actual.de = llave(hojas);
        actual.dibujadas = p.dibujadas ?? actual.dibujadas;
        return actual;
      }
      soltar();
      actual = { ...p, de: llave(hojas), url: URL.createObjectURL(p.blob) };
      return actual;
    },
    /** El de exactamente esas hojas, en ese orden. */
    de: (hojas: readonly { hojaId: string }[]) => (actual?.de === llave(hojas) ? actual : null),
  };
}
