import { createElement } from "react";
import type { ClienteSupabase } from "@/lib/datos/cookies";
import { unidadImpresa } from "@/lib/dominio/identidad";
import {
  archivoImpreso,
  hojaDelDiaDeLaBase,
  hojasQuirurgicasDeLaBase,
} from "@/lib/dominio/quirofano/publicacion";
import { COLOR_CABECERA_CENSO } from "@/lib/pdf/plantillas/censo-estilos";
import {
  MEMBRETE_QUIROFANO_FABRICA,
  PlantillaHojaDelDia,
  PlantillaHojasQuirurgicas,
  type MembreteQuirofano,
} from "@/lib/pdf/plantillas/quirofano/hojas";
import { PlantillaActaColegiada } from "@/lib/pdf/plantillas/quirofano/acta";
import { renderizarPDF } from "@/lib/pdf/renderizar";
import { leerActa } from "@/lib/datos/quirofano/colegiada-directorio";
import { contarHojasPDF, LEYENDA_IMPRESO } from "../censo-impreso";
import { leerIdentidad, logosParaImprimir } from "../identidad";
import { identidadParaActa } from "../privilegiado/logos-colegiada";

/**
 * Impresos de Quirófano (Q3A; plan técnico §4.2), con el cliente de quien los pide. La puerta y el
 * contenido los pone la base (0931): el servicio y la unidad salen de la sesión; los ids que llegan
 * se buscan dentro de ellos. Cada impreso queda en `impresos_quirofano` y en la bitácora de
 * lecturas (lo hace la misma función de la base). Sin caché.
 *
 *  - Hoja del día: todo el servicio.
 *  - Hojas quirúrgicas: todas las del día (o varias a la vez), jefe o suplente; imprimir o
 *    reimprimir la de UNA cirugía, todo el servicio con su nombre (0966; 0972: también la primera
 *    vez). Cada hoja lleva el QR de su cirugía
 *    (`<origen>/q/<código>`, el mismo en cada reimpresión y al reprogramar) y el código de barras de
 *    su folio.
 *
 * FRONTERA: hojas en papel que se entregan en mano a la jefatura de anestesia. Nada se envía a
 * ningún sistema.
 */
export class ErrorImpresoQuirofano extends Error {
  constructor(
    readonly estado: 400 | 401 | 403 | 404 | 409 | 500,
    mensaje: string,
  ) {
    super(mensaje);
    this.name = "ErrorImpresoQuirofano";
  }
}

export interface ImpresoQuirofano {
  pdf: Buffer;
  archivo: string;
  hojas: number;
}

function errorDeBase(e: { code?: string; message?: string; hint?: string }): ErrorImpresoQuirofano {
  if (e.code === "42501")
    return new ErrorImpresoQuirofano(
      403,
      e.message && (e.hint === "jefatura" || e.hint === "sin_nombre")
        ? e.message
        : "Tu sesión no tiene acceso al quirófano de este servicio.",
    );
  if (e.code === "P0002")
    return new ErrorImpresoQuirofano(
      404,
      "Esa cirugía ya no está programada ese día. Vuelve a cargar.",
    );
  if (e.code === "22023") return new ErrorImpresoQuirofano(400, "Revisa el día.");
  return new ErrorImpresoQuirofano(500, "No se pudo generar la hoja. Vuelve a intentarlo.");
}

/** Identidad de la unidad y logos a color (Jefatura › Identidad); si falla, neutro. */
async function membrete(cliente: ClienteSupabase, servicio: string): Promise<MembreteQuirofano> {
  const [identidad, zona] = await Promise.all([
    leerIdentidad(cliente).catch(() => null),
    cliente
      .schema("app")
      .rpc("tablero_servicio", { p_desde: "2000-01-01", p_hasta: "2000-01-01" })
      .then(
        ({ data }) => (data as { zona?: string } | null)?.zona ?? null,
        () => null,
      ),
  ]);
  const logos = identidad
    ? await logosParaImprimir(cliente, identidad, false).catch(() => ({
        logo: null,
        logoSecundario: null,
      }))
    : { logo: null, logoSecundario: null };
  return {
    ...MEMBRETE_QUIROFANO_FABRICA,
    instituciones: identidad?.instituciones ?? [],
    unidad: identidad ? unidadImpresa(identidad) : MEMBRETE_QUIROFANO_FABRICA.unidad,
    servicio: servicio || identidad?.servicio || MEMBRETE_QUIROFANO_FABRICA.servicio,
    logo: logos.logo,
    logoSecundario: logos.logoSecundario,
    color: COLOR_CABECERA_CENSO,
    leyenda: LEYENDA_IMPRESO,
    zona,
  };
}

export async function generarHojaDelDia(
  cliente: ClienteSupabase,
  fecha: string,
  clave: string | null,
): Promise<ImpresoQuirofano> {
  const { data, error } = await cliente
    .schema("app")
    .rpc("fn_emitir_hoja_del_dia", { p_fecha: fecha, p_clave: clave ?? undefined });
  if (error || !data) throw errorDeBase(error ?? {});
  const hoja = hojaDelDiaDeLaBase(data);
  const m = await membrete(cliente, hoja.servicio);
  const pdf = await renderizarPDF(createElement(PlantillaHojaDelDia, { hoja, membrete: m }));
  return { pdf, archivo: archivoImpreso("hoja_dia", hoja.fecha), hojas: contarHojasPDF(pdf) };
}

export async function generarHojasQuirurgicas(
  cliente: ClienteSupabase,
  fecha: string,
  programaciones: string[] | null,
  clave: string | null,
  origen: string,
): Promise<ImpresoQuirofano> {
  const { data, error } = await cliente.schema("app").rpc("fn_emitir_hojas_quirurgicas", {
    p_fecha: fecha,
    p_programaciones: programaciones ?? undefined,
    p_clave: clave ?? undefined,
  });
  if (error || !data) throw errorDeBase(error ?? {});
  return pdfHojasQuirurgicas(cliente, data, origen);
}

/**
 * Imprimir (o reimprimir) la hoja quirúrgica de UNA cirugía por su id (ficha de Piso): la base busca
 * su programación viva en el servicio de la sesión. Todo el servicio con su nombre, también la
 * primera vez (0972).
 */
export async function generarHojaDeCirugia(
  cliente: ClienteSupabase,
  cirugia: string,
  origen: string,
): Promise<ImpresoQuirofano> {
  const { data, error } = await cliente
    .schema("app")
    .rpc("fn_reimprimir_hoja_quirurgica", { p_cirugia: cirugia });
  if (error || !data) throw errorDeBase(error ?? {});
  return pdfHojasQuirurgicas(cliente, data, origen);
}

async function pdfHojasQuirurgicas(
  cliente: ClienteSupabase,
  data: unknown,
  origen: string,
): Promise<ImpresoQuirofano> {
  const hojas = hojasQuirurgicasDeLaBase(data);
  if (!hojas.hojas.length)
    throw new ErrorImpresoQuirofano(409, "No hay cirugías programadas ese día.");
  const m = await membrete(cliente, hojas.servicio);
  const pdf = await renderizarPDF(
    createElement(PlantillaHojasQuirurgicas, { hojas, membrete: m, origen }),
  );
  return {
    pdf,
    archivo: archivoImpreso("hoja_quirurgica", hojas.fecha),
    hojas: contarHojasPDF(pdf),
  };
}

// ── El pedido de la ruta `api/quirofano/pdf` (listas cerradas) ──
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const FECHA = /^\d{4}-\d{2}-\d{2}$/;
export const TIPOS_IMPRESO_QUIROFANO = [
  "hoja_dia",
  "hoja_quirurgica",
  "paquete_urgencia",
  "acta",
] as const;
export type TipoImpresoQuirofano = (typeof TIPOS_IMPRESO_QUIROFANO)[number];

/**
 * Lo que pide `api/quirofano/pdf`: la hoja del día o las hojas quirúrgicas de una fecha, o el
 * paquete de una urgencia (I4: Q3C lo servía por su propia ruta; ahora es un tipo más, un solo
 * patrón, `no-store`).
 */
export type PedidoImpresoQuirofano =
  | {
      tipo: "hoja_dia" | "hoja_quirurgica";
      fecha: string;
      programaciones: string[] | null;
      clave: string | null;
    }
  | { tipo: "paquete_urgencia"; cirugia: string }
  /** `{ tipo: "hoja_quirurgica", cirugia }`: reimprimir la hoja de una cirugía (0966). */
  | { tipo: "hoja_de_cirugia"; cirugia: string }
  /** E4C: el acta o un anexo de la colegiada, tal como se guardó (su id). */
  | { tipo: "acta"; acta: string };

export function normalizarPedidoQuirofano(cuerpo: unknown): PedidoImpresoQuirofano | null {
  if (!cuerpo || typeof cuerpo !== "object" || Array.isArray(cuerpo)) return null;
  const c = cuerpo as Record<string, unknown>;
  if (!(TIPOS_IMPRESO_QUIROFANO as readonly unknown[]).includes(c.tipo)) return null;
  if (c.tipo === "acta") {
    if (typeof c.acta !== "string" || !UUID.test(c.acta)) return null;
    return { tipo: "acta", acta: c.acta };
  }
  if (c.tipo === "paquete_urgencia") {
    if (typeof c.cirugia !== "string" || !UUID.test(c.cirugia)) return null;
    return { tipo: "paquete_urgencia", cirugia: c.cirugia };
  }
  if (c.tipo === "hoja_quirurgica" && c.cirugia != null) {
    if (typeof c.cirugia !== "string" || !UUID.test(c.cirugia)) return null;
    if (c.fecha != null || c.programaciones != null) return null;
    return { tipo: "hoja_de_cirugia", cirugia: c.cirugia };
  }
  if (typeof c.fecha !== "string" || !FECHA.test(c.fecha)) return null;
  let programaciones: string[] | null = null;
  if (c.programaciones != null) {
    if (
      c.tipo !== "hoja_quirurgica" ||
      !Array.isArray(c.programaciones) ||
      !c.programaciones.length ||
      c.programaciones.length > 60 ||
      !c.programaciones.every((x) => typeof x === "string" && UUID.test(x))
    )
      return null;
    programaciones = [...new Set(c.programaciones as string[])];
  }
  const clave = typeof c.clave === "string" && UUID.test(c.clave) ? c.clave : null;
  return {
    tipo: c.tipo as "hoja_dia" | "hoja_quirurgica",
    fecha: c.fecha,
    programaciones,
    clave,
  };
}

/**
 * Acta de la colegiada o su anexo (E4C, 0992): el contenido CONGELADO que guardó la base al cerrar
 * (o al generar el anexo), impreso con la estética del censo. Quien ve la colegiada lo imprime (lo
 * decide la base, app.acta_colegiada, que anota la lectura como «exportar»). La identidad y los
 * logos salen de Jefatura › Identidad si la sesión la ve; si no (moderador sin jefatura, gente de
 * la colegiada), el nombre de la unidad del acta.
 */
export async function generarActaColegiada(
  cliente: ClienteSupabase,
  actaId: string,
): Promise<ImpresoQuirofano> {
  const acta = await leerActa(cliente, actaId, "exportar");
  if ("error" in acta)
    throw acta.error === "sin_permiso"
      ? new ErrorImpresoQuirofano(403, "Tu sesión no ve la colegiada de este hospital.")
      : new ErrorImpresoQuirofano(404, "Esa acta ya no está.");
  // La identidad de la UNIDAD (la del anfitrión, que pone su jefe), sea quien sea el que imprime
  // con derecho a ver el acta: el moderador sin jefatura la hereda (E4G, 1002). Solo lectura.
  const deLaUnidad = await identidadParaActa(cliente).catch(() => null);
  const identidad = deLaUnidad?.identidad ?? null;
  const logos = deLaUnidad ?? { logo: null, logoSecundario: null };
  const m: MembreteQuirofano = {
    ...MEMBRETE_QUIROFANO_FABRICA,
    instituciones: identidad?.instituciones ?? [],
    unidad:
      acta.encabezado.unidad ||
      (identidad ? unidadImpresa(identidad) : MEMBRETE_QUIROFANO_FABRICA.unidad),
    servicio: "Quirófano · Colegiada",
    logo: logos.logo,
    logoSecundario: logos.logoSecundario,
    color: COLOR_CABECERA_CENSO,
    leyenda: LEYENDA_IMPRESO,
    zona: acta.encabezado.zona,
  };
  const pdf = await renderizarPDF(createElement(PlantillaActaColegiada, { acta, membrete: m }));
  const archivo = `${acta.tipo === "anexo" ? "anexo-acta" : "acta-colegiada"}-${acta.numero.replace(/[^0-9A-Za-z-]+/g, "-")}.pdf`;
  return { pdf, archivo, hojas: contarHojasPDF(pdf) };
}
