import { createElement } from "react";
import type { ClienteSupabase } from "@/lib/datos/cookies";
import { leerZonaDeLaUnidad } from "@/lib/datos/censo/zona";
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
import { conAnexoSemanal } from "@/lib/dominio/quirofano/mesa/acta";
import { PlantillaActaConAnexo } from "@/lib/pdf/plantillas/quirofano/acta-con-anexo";
import { PlantillaActaMesa } from "@/lib/pdf/plantillas/quirofano/acta-mesa";
import { PlantillaProgramacionOficial } from "@/lib/pdf/plantillas/quirofano/programacion-oficial";
import { leerPapelOficial } from "@/lib/datos/quirofano/mesa/oficial";
import { archivoOficial } from "@/lib/dominio/quirofano/mesa/oficial";
import { renderizarPDF } from "@/lib/pdf/renderizar";
import { leerActa } from "@/lib/datos/quirofano/colegiada-directorio";
import { leerComprobante } from "@/lib/datos/quirofano/comprobante";
import { PlantillaComprobante } from "@/lib/pdf/plantillas/quirofano/comprobante";
import { direccionParaElPaciente } from "../atencion";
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

/** Identidad de la unidad y logos a color (Jefatura › Identidad); si falla, neutro. Sin la hora del hospital no se imprime. */
async function membrete(cliente: ClienteSupabase, servicio: string): Promise<MembreteQuirofano> {
  const [identidad, zona] = await Promise.all([
    leerIdentidad(cliente).catch(() => null),
    leerZonaDeLaUnidad(cliente),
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

/**
 * El comprobante que se lleva el paciente (1491): quien mandó la solicitud y la jefatura, mientras la cirugía siga pendiente (lo
 * decide la base). Si el servicio aún no tiene dirección para el paciente, sale sin código; si no se pudo leer, no sale: el
 * paciente se llevaría un papel con el que no puede revisar su fecha.
 */
export async function generarComprobante(
  cliente: ClienteSupabase,
  solicitud: string,
  origen: string,
): Promise<ImpresoQuirofano> {
  const r = await leerComprobante(cliente, solicitud);
  if (!r.ok) {
    const [estado, mensaje] = FALLO_COMPROBANTE[r.codigo];
    throw new ErrorImpresoQuirofano(estado, mensaje);
  }
  const [m, urlPaciente] = await Promise.all([
    membrete(cliente, r.comprobante.servicio),
    direccionParaElPaciente(cliente, origen),
  ]);
  const pdf = await renderizarPDF(
    createElement(PlantillaComprobante, { comprobante: r.comprobante, membrete: m, urlPaciente }),
  );
  return { pdf, archivo: "comprobante-de-cirugia.pdf", hojas: contarHojasPDF(pdf) };
}

const FALLO_COMPROBANTE = {
  sin_permiso: [403, "Solo quien mandó la solicitud o la jefatura imprimen su comprobante."],
  no_encontrado: [404, "Esa solicitud ya no está. Vuelve a cargar."],
  ya_no_pendiente: [409, "Esta cirugía ya no está pendiente: no lleva comprobante."],
  fallo: [500, "No se pudo generar el comprobante. Vuelve a intentarlo."],
} as const;

// ── El pedido de la ruta `api/quirofano/pdf` (listas cerradas) ──
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const FECHA = /^\d{4}-\d{2}-\d{2}$/;
export const TIPOS_IMPRESO_QUIROFANO = [
  "hoja_dia",
  "hoja_quirurgica",
  "paquete_urgencia",
  "acta",
  "programacion_oficial",
  "comprobante",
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
  | { tipo: "acta"; acta: string }
  /** Programación oficial (1246) de uno o varios días, o una versión de un día; solo moderadores. */
  | { tipo: "programacion_oficial"; dias: string[]; version: number | null; ver: boolean }
  /** 1491: el comprobante que se lleva el paciente al solicitarse su cirugía. */
  | { tipo: "comprobante"; solicitud: string };

export function normalizarPedidoQuirofano(cuerpo: unknown): PedidoImpresoQuirofano | null {
  if (!cuerpo || typeof cuerpo !== "object" || Array.isArray(cuerpo)) return null;
  const c = cuerpo as Record<string, unknown>;
  if (!(TIPOS_IMPRESO_QUIROFANO as readonly unknown[]).includes(c.tipo)) return null;
  if (c.tipo === "acta") {
    if (typeof c.acta !== "string" || !UUID.test(c.acta)) return null;
    return { tipo: "acta", acta: c.acta };
  }
  if (c.tipo === "comprobante") {
    if (typeof c.solicitud !== "string" || !UUID.test(c.solicitud)) return null;
    return { tipo: "comprobante", solicitud: c.solicitud };
  }
  if (c.tipo === "programacion_oficial") {
    const dias = Array.isArray(c.dias)
      ? c.dias
      : typeof c.dias === "string"
        ? c.dias.split(",")
        : [];
    if (!dias.length || dias.length > 20) return null;
    if (!dias.every((x): x is string => typeof x === "string" && FECHA.test(x))) return null;
    const version = c.version == null || c.version === "" ? null : Number(c.version);
    if (version !== null && (!Number.isInteger(version) || version < 1 || dias.length > 1))
      return null;
    return {
      tipo: "programacion_oficial",
      dias: [...new Set(dias)].sort(),
      version,
      ver: c.ver === true || c.ver === "1",
    };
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
 * (o al generar el anexo), impreso con la estética del censo. Solo lo imprimen los moderadores (P4;
 * lo decide la base, app.acta_colegiada, que anota la lectura como «exportar»). Desde la mesa (1175),
 * el acta nueva (`contenido.mesa`) sale con su plantilla propia, y desde 1257 (versión 2) termina en
 * firmas y lleva su anexo semanal; las guardadas antes, como siempre. La identidad y los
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
      ? new ErrorImpresoQuirofano(403, "Solo los moderadores imprimen el acta.")
      : new ErrorImpresoQuirofano(404, "Esa acta ya no está.");
  // El encabezado trae la zona desde la 0992; si faltara, la de la sesión.
  const zona = acta.encabezado.zona ?? (await leerZonaDeLaUnidad(cliente));
  const m = await membreteColegiada(cliente, acta.encabezado.unidad, zona);
  const pdf = await renderizarPDF(
    acta.mesa
      ? createElement(conAnexoSemanal(acta.mesa) ? PlantillaActaConAnexo : PlantillaActaMesa, {
          acta: acta.mesa,
          numero: acta.numero,
          generadaEn: acta.generadaEn,
          membrete: m,
        })
      : createElement(PlantillaActaColegiada, { acta, membrete: m }),
  );
  const archivo = `${acta.tipo === "anexo" ? "anexo-acta" : "acta-colegiada"}-${acta.numero.replace(/[^0-9A-Za-z-]+/g, "-")}.pdf`;
  return { pdf, archivo, hojas: contarHojasPDF(pdf) };
}

/**
 * La identidad de la UNIDAD (la del anfitrión, que pone su jefe), sea quien sea el que imprime lo
 * de la colegiada: el moderador sin jefatura la hereda (E4G, 1002). Solo lectura.
 */
async function membreteColegiada(
  cliente: ClienteSupabase,
  unidad: string | null,
  zona: string,
): Promise<MembreteQuirofano> {
  const deLaUnidad = await identidadParaActa(cliente).catch(() => null);
  const identidad = deLaUnidad?.identidad ?? null;
  const logos = deLaUnidad ?? { logo: null, logoSecundario: null };
  return {
    ...MEMBRETE_QUIROFANO_FABRICA,
    instituciones: identidad?.instituciones ?? [],
    unidad: unidad || (identidad ? unidadImpresa(identidad) : MEMBRETE_QUIROFANO_FABRICA.unidad),
    servicio: "Quirófano · Colegiada",
    logo: logos.logo,
    logoSecundario: logos.logoSecundario,
    color: COLOR_CABECERA_CENSO,
    leyenda: LEYENDA_IMPRESO,
    zona,
  };
}

/**
 * Programación oficial en papel (1246): solo moderadores (lo decide `app.fn_mesa_papel_oficial`; si
 * no, 403). Lo liberado sale de su copia —la misma versión, las mismas hojas, siempre— y lo demás
 * dice «Borrador». `ver` es la vista previa de la pantalla; sin él queda anotado como impreso.
 */
export async function generarProgramacionOficial(
  cliente: ClienteSupabase,
  pedido: { dias: string[]; version: number | null; ver: boolean },
): Promise<ImpresoQuirofano> {
  const r = await leerPapelOficial(cliente, pedido);
  if (!r.ok) {
    if (r.codigo === "sin_permiso")
      throw new ErrorImpresoQuirofano(
        403,
        "Solo los moderadores imprimen la programación oficial.",
      );
    if (r.codigo === "no_existe")
      throw new ErrorImpresoQuirofano(404, "Esa versión no existe. Vuelve a cargar.");
    if (r.codigo === "datos") throw new ErrorImpresoQuirofano(400, "Revisa los días.");
    throw new ErrorImpresoQuirofano(
      500,
      "No se pudo generar la programación. Vuelve a intentarlo.",
    );
  }
  const pdf = await renderizarPDF(
    createElement(PlantillaProgramacionOficial, { papel: r.papel, leyenda: LEYENDA_IMPRESO }),
  );
  return {
    pdf,
    archivo: archivoOficial(pedido.dias, pedido.version),
    hojas: contarHojasPDF(pdf),
  };
}
