/**
 * Formatos imprimibles en el servidor (0391): arma el PDF real de una hoja (vista previa, emisión,
 * reimpresión o plantilla en blanco) con la sesión de QUIEN LO PIDE. Servicio, unidad y persona
 * salen de la sesión (la base los toma en app.fn_datos_formato y app.fn_emitir_formato); lo que
 * llega del pedido se normaliza contra listas cerradas y los ids (estancia, pendiente, hoja) solo
 * se buscan dentro del servicio de la sesión. Sin caché de ningún tipo.
 *
 * FRONTERA: hojas en papel que se entregan en mano. Nada se envía a ningún sistema.
 */
import { createElement } from "react";
import { SIN_COMPROBAR, TEXTO_SIN_COMPROBAR } from "@/lib/acceso/sin-comprobar";
import type { ClienteSupabase } from "@/lib/datos/cookies";
import { codigoDeSqlstate } from "@/lib/datos/errores";
import { bien, mal, malPorChoque, type Salida } from "@/lib/datos/jefatura/comun";
import { paredEnZona } from "@/lib/dominio/fechas";
import {
  ErrorContenido,
  AVISO_HOJA_QUIRURGICA,
  AVISO_VALE_DE_MATERIAL,
  conCamposFijos,
  conFirmasGuardadas,
  contenidoInicial,
  esFormato,
  esFormatoRetirado,
  seEmite,
  FICHA_FORMATO,
  folioImpreso,
  MAX_SOLICITUDES_JUNTAS,
  normalizarCatalogos,
  normalizarContenido,
  normalizarDatosFormato,
  pendienteAdmiteFormato,
  type CatalogosFormato,
  type Contenido,
  type DatosFormato,
  type Formato,
  type PendienteDeFormato,
  type PersonaFormato,
} from "@/lib/dominio/formatos";
import type { Proteccion } from "@/lib/dominio/guardado-personas";
import { CICLO_DE_SOLICITUD, type NodoHilo, type TipoPendiente } from "@/lib/dominio/censo";
import { redaccionDelHilo } from "@/lib/dominio/censo/hilo";
import { leerHilos, leerSolicitudesYHojas } from "@/lib/datos/censo/lectura";
import { leerDetalleYaHecho, mensajeYaHecho, yaHechoDeHint } from "@/lib/dominio/censo/ya-hecho";
import { unidadImpresa } from "@/lib/dominio/identidad";
import { marcaDePie } from "@/lib/marca";
import { DocumentoFormatos, type HojaFormato } from "@/lib/pdf/plantillas/formatos/hojas";
import type { IdentidadImpresa } from "@/lib/pdf/plantillas/formatos/piezas";
import { renderizarPDF } from "@/lib/pdf/renderizar";
import type { Json } from "@/tipos/bd";
import { contarHojasPDF, LEYENDA_IMPRESO } from "./censo-impreso";
import { comprobarIdentidad, logosParaImprimir } from "./identidad";

export class ErrorFormato extends Error {
  constructor(
    readonly estado: 400 | 401 | 403 | 404 | 409 | 500 | 503,
    mensaje: string,
  ) {
    super(mensaje);
    this.name = "ErrorFormato";
  }
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const uuid = (x: unknown): string | null =>
  typeof x === "string" && UUID.test(x) ? x : null;

export type ModoFormato = "vista" | "emitir" | "reimprimir_vista" | "reimprimir" | "blanco";
const MODOS: readonly ModoFormato[] = [
  "vista",
  "emitir",
  "reimprimir_vista",
  "reimprimir",
  "blanco",
];

/** Lo que pide la pantalla, ya limpio. Ningún id de servicio, unidad ni persona. */
export interface PedidoFormato {
  modo: ModoFormato;
  formato: Formato | null;
  estanciaId: string | null;
  pendienteId: string | null;
  hojaId: string | null;
  clave: string | null;
  contenido: unknown;
}

export function normalizarPedido(crudo: unknown): PedidoFormato {
  const o =
    crudo && typeof crudo === "object" && !Array.isArray(crudo)
      ? (crudo as Record<string, unknown>)
      : {};
  const modo = MODOS.find((m) => m === o.modo) ?? null;
  if (!modo) throw new ErrorFormato(400, "No se entendió qué imprimir.");
  return {
    modo,
    formato: esFormato(o.formato) ? o.formato : null,
    estanciaId: uuid(o.estanciaId),
    pendienteId: uuid(o.pendienteId),
    hojaId: uuid(o.hojaId),
    clave: uuid(o.clave),
    contenido: o.contenido ?? null,
  };
}

export interface FormatoImpreso {
  pdf: Buffer;
  archivo: string;
  hojas: number;
  folio: number | null;
  /** Fila de public.formatos_emitidos (emitir y reimprimir). */
  id: string | null;
  formato: Formato;
}

function errorDeBase(
  e: { code?: string; message?: string; hint?: string; details?: string } | null,
): ErrorFormato {
  // Otra persona ya lo cerró o ya entregó la hoja (0591): aviso con quién y cuándo.
  if (e && yaHechoDeHint(e.hint)) {
    const d = leerDetalleYaHecho(e.details);
    return new ErrorFormato(409, d ? mensajeYaHecho(d) : (e.message ?? "Ya lo hizo otra persona."));
  }
  if (e?.code === "42501")
    return new ErrorFormato(
      403,
      e.hint === "sin_nombre"
        ? "Elige tu nombre antes de imprimir."
        : "Tu sesión no puede imprimir este formato.",
    );
  if (e?.code === "P0002")
    return new ErrorFormato(404, "No se encontró el paciente o la hoja en tu servicio.");
  if (e?.code === "22023")
    return new ErrorFormato(400, "Lo capturado no es válido para este formato.");
  return new ErrorFormato(500, "No se pudo generar la hoja. Vuelve a intentarlo.");
}

export async function leerCatalogos(
  cliente: ClienteSupabase,
): Promise<CatalogosFormato & { editable: boolean; deFabrica: boolean }> {
  const { data } = await cliente.schema("app").rpc("fn_formatos_config");
  return normalizarCatalogos(data);
}

/**
 * Guarda los catálogos (null: los de fábrica). Va el formulario entero y lo que decía al abrir: la
 * base guarda solo la diferencia (1330).
 */
export async function guardarCatalogos(
  cliente: ClienteSupabase,
  crudo: unknown,
  p?: Proteccion<CatalogosFormato>,
): Promise<Salida<CatalogosFormato>> {
  const { data, error } = await cliente.schema("app").rpc("fn_configurar_formatos", {
    p_config: crudo === null ? (null as unknown as Json) : enBase(crudo),
    p_visto: p && enBase(p.visto),
    p_clave: p?.clave,
  });
  if (!error) return bien(soloCatalogos(data));
  return (
    malPorChoque(error) ??
    mal(
      codigoDeSqlstate(error.code) === "sin_permiso"
        ? "Solo el jefe cambia los catálogos."
        : "No se pudo guardar.",
    )
  );
}

function soloCatalogos(crudo: unknown): CatalogosFormato {
  const { laboratorio, prequirurgicos, riesgos, beneficios } = normalizarCatalogos(crudo);
  return { laboratorio, prequirurgicos, riesgos, beneficios };
}

/** Los catálogos limpios, para la base: solo abre marcado lo que está en la lista corta. */
function enBase(crudo: unknown) {
  const c = soloCatalogos(crudo);
  return { ...c, prequirurgicos: c.prequirurgicos.filter((x) => c.laboratorio.includes(x)) };
}

export async function leerDatosFormato(
  cliente: ClienteSupabase,
  estanciaId: string,
): Promise<DatosFormato> {
  const { data, error } = await cliente
    .schema("app")
    .rpc("fn_datos_formato", { p_estancia: estanciaId });
  if (error || !data) throw errorDeBase(error);
  return normalizarDatosFormato(data);
}

export async function identidadImpresa(cliente: ClienteSupabase): Promise<IdentidadImpresa> {
  const identidad = await comprobarIdentidad(cliente);
  if (identidad === SIN_COMPROBAR) throw new ErrorFormato(503, TEXTO_SIN_COMPROBAR);
  if (!identidad) throw new ErrorFormato(401, "Tu sesión terminó. Vuelve a entrar con tu enlace.");
  // Formatos en tinta negra: el logo siempre en escala de grises (generada aquí, no guardada).
  const logos = await logosParaImprimir(cliente, identidad, true);
  return {
    instituciones: identidad.instituciones,
    unidad: unidadImpresa(identidad),
    servicio: identidad.servicio,
    delegacion: identidad.delegacion,
    ciudad: identidad.ciudad,
    logo: logos.logo,
    logoSecundario: logos.logoSecundario,
  };
}

/** «Dr. Raúl Canul Tun, R2» para el pie. */
function quienImprime(p: PersonaFormato | null): string {
  if (!p) return "";
  const cargo =
    p.tipo === "residente"
      ? (p.grado ?? "Residente")
      : p.tipo === "jefe"
        ? "Jefe de servicio"
        : "Médico de base";
  return `${p.nombre}, ${cargo}`;
}

export function fechaHora(ahora: Date, zona: string | null): string {
  const p = paredEnZona(ahora, zona);
  return `${p.slice(8, 10)}/${p.slice(5, 7)}/${p.slice(0, 4)} ${p.slice(11, 16)}`;
}

interface FilaEmitida {
  id: string;
  formato: string;
  folio: number;
  contenido: Json;
  estancia_id: string;
  emitido_en: string;
  reimpresion_de: string | null;
  /** A nombre de quién salió (1503). */
  firma: Json | null;
  /** El directivo que autoriza la referencia (1512); nulo en los demás formatos. */
  autoriza: Json | null;
}

/**
 * Genera el PDF. `vista`: con lo capturado, sin registrar (folio pendiente). `emitir`: registra la
 * hoja (folio consecutivo del servicio) y la dibuja con su folio; el primer tiempo del pendiente se
 * cumple aparte, cuando la hoja salió (0540). `reimprimir_vista` /
 * `reimprimir`: la misma hoja con el mismo contenido y folio, marcada «Reimpresión» (registrar solo
 * en `reimprimir`). `blanco`: la plantilla para llenar a mano. Cada PDF con datos queda en la
 * bitácora de lecturas como exportación.
 */
export async function generarFormato(
  cliente: ClienteSupabase,
  pedido: PedidoFormato,
  ahora = new Date(),
): Promise<FormatoImpreso> {
  // La hoja quirúrgica de Piso se retiró (Q3A): ni nueva, ni en blanco, ni reimpresa.
  if (pedido.formato && esFormatoRetirado(pedido.formato))
    throw new ErrorFormato(409, AVISO_HOJA_QUIRURGICA);
  // El vale de material ya no se emite; reimprimir los viejos y la plantilla en blanco, sí.
  if (
    (pedido.modo === "vista" || pedido.modo === "emitir") &&
    pedido.formato &&
    !seEmite(pedido.formato)
  )
    throw new ErrorFormato(409, AVISO_VALE_DE_MATERIAL);
  if (pedido.modo === "reimprimir" && pedido.hojaId) {
    const { data } = await cliente
      .from("formatos_emitidos")
      .select("formato")
      .eq("id", pedido.hojaId)
      .maybeSingle();
    if (data && esFormato(data.formato) && esFormatoRetirado(data.formato))
      throw new ErrorFormato(409, AVISO_HOJA_QUIRURGICA);
  }
  const [identidad, catalogos] = await Promise.all([
    identidadImpresa(cliente),
    leerCatalogos(cliente).catch(() => normalizarCatalogos(null)),
  ]);
  const marca = marcaDePie();

  if (pedido.modo === "blanco") {
    const formato = pedido.formato;
    if (!formato) throw new ErrorFormato(400, "Formato desconocido.");
    const hoja: HojaFormato = {
      formato,
      datos: null,
      contenido: null,
      identidad,
      pie: { impreso: "", quien: "", folio: "" },
      blanco: true,
      marca,
    };
    return dibujar(
      [hoja],
      formato,
      catalogos,
      `${FICHA_FORMATO[formato].archivo}-en-blanco.pdf`,
      null,
      null,
    );
  }

  let formato: Formato;
  let contenido: Contenido;
  let estanciaId: string;
  let folio: number | null = null;
  let id: string | null = null;
  /** Lo que guardó la base con la hoja. */
  let firmas: Pick<FilaEmitida, "firma" | "autoriza"> | null = null;
  const reimpresion = pedido.modo === "reimprimir" || pedido.modo === "reimprimir_vista";

  if (reimpresion) {
    if (!pedido.hojaId) throw new ErrorFormato(400, "Falta la hoja a reimprimir.");
    let fila: FilaEmitida | null = null;
    if (pedido.modo === "reimprimir") {
      if (!pedido.clave) throw new ErrorFormato(400, "Falta la clave de la impresión.");
      const { data, error } = await cliente
        .schema("app")
        .rpc("fn_reimprimir_formato", { p_formato_emitido: pedido.hojaId, p_clave: pedido.clave });
      if (error || !data) throw errorDeBase(error);
      fila = data as unknown as FilaEmitida;
    } else {
      // La RLS (formatos_emitidos_leer) solo deja ver las del servicio de la sesión.
      const { data } = await cliente
        .from("formatos_emitidos")
        .select(
          "id, formato, folio, contenido, estancia_id, emitido_en, reimpresion_de, firma, autoriza",
        )
        .eq("id", pedido.hojaId)
        .maybeSingle();
      fila = (data as FilaEmitida | null) ?? null;
      if (!fila) throw new ErrorFormato(404, "No se encontró la hoja en tu servicio.");
      // La misma que va a quedar al reimprimir.
      const hoja = { p_formato_emitido: pedido.hojaId };
      const [firma, autoriza] = await Promise.all([
        cliente.schema("app").rpc("fn_firma_de_hoja", hoja),
        cliente.schema("app").rpc("fn_autoriza_de_hoja", hoja),
      ]);
      const error = firma.error ?? autoriza.error;
      if (error) throw errorDeBase(error);
      fila = { ...fila, firma: firma.data, autoriza: autoriza.data };
    }
    if (!esFormato(fila.formato)) throw new ErrorFormato(500, "Hoja con un formato desconocido.");
    if (esFormatoRetirado(fila.formato)) throw new ErrorFormato(409, AVISO_HOJA_QUIRURGICA);
    formato = fila.formato;
    contenido = normalizarContenido(formato, fila.contenido);
    estanciaId = fila.estancia_id;
    folio = fila.folio;
    id = fila.id;
    firmas = fila;
  } else {
    if (!pedido.formato) throw new ErrorFormato(400, "Formato desconocido.");
    if (!pedido.estanciaId) throw new ErrorFormato(400, "Falta el paciente.");
    formato = pedido.formato;
    estanciaId = pedido.estanciaId;
    try {
      contenido = normalizarContenido(formato, pedido.contenido);
    } catch (e) {
      if (e instanceof ErrorContenido) throw new ErrorFormato(400, e.message);
      throw e;
    }
  }

  const datos = await leerDatosFormato(cliente, estanciaId);
  // Lo fijo del paciente (diagnóstico y procedimiento proyectado; camposFijos) no se toma del
  // navegador: se pone aquí, antes de dibujar y de emitir. Lo emitido guarda el texto ya resuelto
  // (la reimpresión usa el guardado, no lo vuelve a calcular).
  if (!reimpresion) contenido = conCamposFijos(formato, contenido, datos);

  if (pedido.modo === "emitir") {
    if (!pedido.clave) throw new ErrorFormato(400, "Falta la clave de la impresión.");
    const { data, error } = await cliente.schema("app").rpc("fn_emitir_formato", {
      p_estancia: estanciaId,
      p_formato: formato,
      p_contenido: contenido as unknown as Json,
      // El pendiente es opcional: null emite desde «Formatos» de la ficha.
      p_pendiente: pedido.pendienteId as string,
      p_clave: pedido.clave,
      // La hoja queda registrada con su folio, pero el pendiente NO pasa a «recabar» hasta que la
      // hoja sale (compartida o con el diálogo de impresión abierto): app.fn_marcar_solicitud_impresa (0540).
      p_marcar_solicitud: false,
    });
    if (error || !data) throw errorDeBase(error);
    const fila = data as unknown as FilaEmitida;
    folio = fila.folio;
    id = fila.id;
    firmas = fila;
    // Reintento con la misma clave: la hoja ya registrada (mismo folio y contenido).
    if (esFormato(fila.formato)) contenido = normalizarContenido(fila.formato, fila.contenido);
  }

  // Queda en la bitácora de lecturas: quién generó el PDF del paciente, cuándo y desde dónde.
  const { error: errorBitacora } = await cliente.schema("app").rpc("registrar_lectura", {
    objeto_tipo: "formato_impreso",
    objeto_id: estanciaId,
    accion: "exportar",
  });
  if (errorBitacora)
    throw new ErrorFormato(500, "No se pudo registrar la impresión. Vuelve a intentarlo.");

  const hoja: HojaFormato = {
    formato,
    datos: conFirmasGuardadas(datos, firmas),
    contenido,
    identidad,
    pie: {
      impreso: fechaHora(ahora, datos.zona),
      quien: quienImprime(datos.quien),
      folio: folioImpreso(folio),
      reimpresion,
      vistaPrevia: pedido.modo === "vista",
      leyenda: LEYENDA_IMPRESO,
    },
    blanco: false,
    marca,
  };
  const archivo = `${FICHA_FORMATO[formato].archivo}${folio ? `-${folioImpreso(folio)}` : ""}.pdf`;
  return dibujar([hoja], formato, catalogos, archivo, folio, id);
}

async function dibujar(
  hojas: HojaFormato[],
  formato: Formato,
  catalogos: CatalogosFormato,
  archivo: string,
  folio: number | null,
  id: string | null,
): Promise<FormatoImpreso> {
  const pdf = await renderizarPDF(
    createElement(DocumentoFormatos, {
      hojas,
      titulo: FICHA_FORMATO[formato].titulo,
      catalogo: catalogos.laboratorio,
    }),
  );
  return { pdf, archivo, hojas: contarHojasPDF(pdf), folio, id, formato };
}

/**
 * El pendiente que originó una hoja, tal como lo usa la captura para marcar lo que ya implica
 * (`contenidoInicial`): con la sesión de quien llama (la RLS limita al servicio de la sesión) y solo
 * si es de ese paciente y admite ese formato. De una VPO/VPA viva, la 4-30-200 ya redactada (0462).
 */
export async function leerPendienteDeFormato(
  cliente: ClienteSupabase,
  estanciaId: string,
  pendienteId: string,
  formato: Formato,
): Promise<PendienteDeFormato | null> {
  const { data } = await cliente
    .from("pendientes")
    .select("id, tipo, descripcion, datos")
    .eq("id", pendienteId)
    .eq("estancia_id", estanciaId)
    .maybeSingle();
  if (!data || !pendienteAdmiteFormato(data.tipo, formato)) return null;
  return comoPendienteDeFormato(data, formato, async () =>
    (await leerHilos(cliente)).nodos.get(data.id),
  );
}

/** Lo mismo, con la fila ya leída. `hilo` solo se pide si la hoja se redacta con él. */
export async function comoPendienteDeFormato(
  data: { id: string; tipo: TipoPendiente; descripcion: string | null; datos: unknown },
  formato: Formato,
  hilo: () => Promise<NodoHilo | undefined> | NodoHilo | undefined,
): Promise<PendienteDeFormato> {
  const delHilo =
    ["vpo", "vpa", "interconsulta", "estudio_gabinete"].includes(data.tipo) &&
    formato === "servicios"
      ? redaccionDelHilo(
          {
            tipo: data.tipo,
            descripcion: data.descripcion,
            datos: (data.datos ?? {}) as Record<string, unknown>,
          },
          await hilo(),
        )
      : null;
  return {
    id: data.id,
    tipo: data.tipo,
    descripcion: data.descripcion,
    // Servicio y ámbito de la interconsulta, texto escrito, paquetes de donación (u2).
    datos: (data.datos ?? {}) as Record<string, unknown>,
    para: delHilo?.para,
    motivo: delHilo?.motivo,
  };
}

/** Una solicitud de «Imprimir todas»: el pendiente y la clave de su impresión (idempotente). */
export interface PedidoSolicitudJunta {
  pendienteId: string;
  clave: string;
}

export function normalizarSolicitudesJuntas(crudo: unknown): PedidoSolicitudJunta[] {
  const o =
    crudo && typeof crudo === "object" && !Array.isArray(crudo)
      ? (crudo as Record<string, unknown>)
      : {};
  const lista = Array.isArray(o.pendientes) ? o.pendientes : [];
  const vistos = new Set<string>();
  const pedidos: PedidoSolicitudJunta[] = [];
  for (const x of lista) {
    const r = x && typeof x === "object" ? (x as Record<string, unknown>) : {};
    const pendienteId = uuid(r.pendienteId);
    const clave = uuid(r.clave);
    if (!pendienteId || !clave || vistos.has(pendienteId)) continue;
    vistos.add(pendienteId);
    pedidos.push({ pendienteId, clave });
  }
  if (!pedidos.length) throw new ErrorFormato(400, "No hay solicitudes que imprimir.");
  if (pedidos.length > MAX_SOLICITUDES_JUNTAS)
    throw new ErrorFormato(400, `Hasta ${MAX_SOLICITUDES_JUNTAS} solicitudes a la vez.`);
  return pedidos;
}

export interface SolicitudesJuntas {
  pdf: Buffer;
  archivo: string;
  hojas: number;
  /** Las hojas registradas (formatos_emitidos), en el orden del PDF. */
  emitidas: { pendienteId: string; id: string; folio: number }[];
  /** Los pendientes que no se incluyeron (ya no están abiertos o no tienen formato). */
  omitidas: string[];
}

/** Lo común a un PDF de varias hojas: identidad, catálogos y los datos de cada paciente, una vez. */
async function paraVarias(cliente: ClienteSupabase, ahora: Date) {
  const [identidad, catalogos] = await Promise.all([
    identidadImpresa(cliente),
    leerCatalogos(cliente).catch(() => normalizarCatalogos(null)),
  ]);
  const marca = marcaDePie();
  const porEstancia = new Map<string, DatosFormato>();
  const hojas: HojaFormato[] = [];
  return {
    catalogos,
    async datosDe(estanciaId: string) {
      let datos = porEstancia.get(estanciaId);
      if (!datos) {
        datos = await leerDatosFormato(cliente, estanciaId);
        porEstancia.set(estanciaId, datos);
      }
      return datos;
    },
    agregar(formato: Formato, datos: DatosFormato, contenido: Contenido, folio: number) {
      hojas.push({
        formato,
        datos,
        contenido,
        identidad,
        pie: {
          impreso: fechaHora(ahora, datos.zona),
          quien: quienImprime(datos.quien),
          folio: folioImpreso(folio),
          reimpresion: false,
          vistaPrevia: false,
          leyenda: LEYENDA_IMPRESO,
        },
        blanco: false,
        marca,
      });
    },
    async pdf() {
      // Queda en la bitácora de lecturas: quién generó el PDF de cada paciente, cuándo y desde dónde.
      for (const estanciaId of porEstancia.keys()) {
        const { error } = await cliente.schema("app").rpc("registrar_lectura", {
          objeto_tipo: "formato_impreso",
          objeto_id: estanciaId,
          accion: "exportar",
        });
        if (error)
          throw new ErrorFormato(500, "No se pudo registrar la impresión. Vuelve a intentarlo.");
      }
      return renderizarPDF(
        createElement(DocumentoFormatos, {
          hojas,
          titulo: "Solicitudes",
          catalogo: catalogos.laboratorio,
        }),
      );
    },
  };
}

/**
 * La misma hoja sale con quien la firmó y quien la autorizó (1503, 1512). Lo que falta (la hoja es de antes
 * de guardarlo, o la matrícula se capturó después) lo contesta la base, como al reimprimir.
 */
async function conSusFirmas<F extends FilaEmitida>(cliente: ClienteSupabase, f: F): Promise<F> {
  const completa = (x: Json | null) => Boolean((x as { matricula?: unknown } | null)?.matricula);
  const hoja = { p_formato_emitido: f.id };
  const [firma, autoriza] = await Promise.all([
    completa(f.firma) ? null : cliente.schema("app").rpc("fn_firma_de_hoja", hoja),
    f.formato !== "referencia" || completa(f.autoriza)
      ? null
      : cliente.schema("app").rpc("fn_autoriza_de_hoja", hoja),
  ]);
  const error = firma?.error ?? autoriza?.error;
  if (error) throw errorDeBase(error);
  return {
    ...f,
    firma: firma ? firma.data : f.firma,
    autoriza: autoriza ? autoriza.data : f.autoriza,
  };
}

/** Hojas ya registradas, por su id: solo originales y, por la RLS, solo del servicio de la sesión. */
async function leerOriginales(
  cliente: ClienteSupabase,
  ids: readonly string[],
): Promise<Map<string, FilaEmitida & { pendiente_id: string | null }>> {
  if (!ids.length) return new Map();
  const { data, error } = await cliente
    .from("formatos_emitidos")
    .select(
      "id, formato, folio, contenido, estancia_id, emitido_en, reimpresion_de, pendiente_id, firma, autoriza",
    )
    .in("id", [...ids])
    .is("reimpresion_de", null);
  if (error) throw new ErrorFormato(500, "No se pudieron leer las hojas.");
  return new Map(
    await Promise.all(
      (data ?? []).map(async (f) => [f.id, await conSusFirmas(cliente, f)] as const),
    ),
  );
}

/**
 * Las hojas ya registradas, otra vez y sin registrar nada: «No se imprimió» (Ángel, 26 dic) vuelve a
 * abrir la impresión con la misma hoja y el mismo folio. No es una reimpresión (no dice «Reimpresión»):
 * ese papel nunca salió.
 */
export async function generarOriginales(
  cliente: ClienteSupabase,
  ids: readonly string[],
  ahora = new Date(),
): Promise<SolicitudesJuntas> {
  const [filas, pdf] = await Promise.all([
    leerOriginales(cliente, ids),
    paraVarias(cliente, ahora),
  ]);
  const emitidas: SolicitudesJuntas["emitidas"] = [];
  for (const id of ids) {
    const f = filas.get(id);
    if (!f?.pendiente_id || !esFormato(f.formato) || !seEmite(f.formato))
      throw new ErrorFormato(404, "No se encontró la hoja en tu servicio.");
    const datos = await pdf.datosDe(f.estancia_id);
    pdf.agregar(
      f.formato,
      conFirmasGuardadas(datos, f),
      normalizarContenido(f.formato, f.contenido),
      f.folio,
    );
    emitidas.push({ pendienteId: f.pendiente_id, id: f.id, folio: f.folio });
  }
  const listo = await pdf.pdf();
  return {
    pdf: listo,
    archivo:
      emitidas.length === 1
        ? `${FICHA_FORMATO[filas.get(ids[0])!.formato as Formato].archivo}-${folioImpreso(emitidas[0].folio)}.pdf`
        : "solicitudes.pdf",
    hojas: contarHojasPDF(listo),
    emitidas,
    omitidas: [],
  };
}

/** Las hojas que pide «No se imprimió», ya limpias; null si el pedido es de pendientes. */
export function normalizarHojasPedidas(crudo: unknown): string[] | null {
  const lista = (crudo as { hojas?: unknown } | null | undefined)?.hojas;
  if (!Array.isArray(lista)) return null;
  const ids = [...new Set(lista.flatMap((x) => uuid(x) ?? []))];
  if (!ids.length) throw new ErrorFormato(400, "No hay solicitudes que imprimir.");
  if (ids.length > MAX_SOLICITUDES_JUNTAS)
    throw new ErrorFormato(400, `Hasta ${MAX_SOLICITUDES_JUNTAS} solicitudes a la vez.`);
  return ids;
}

/**
 * «Imprimir todas» (p9; Ángel, 16 dic: «en las solicitudes basta imprimir una por una, pero también
 * que haya la opción de imprimir todas»): UN PDF con la hoja de cada solicitud pendiente, cada una
 * con lo que su pendiente ya implica marcado (`contenidoInicial`, lo mismo que abre la captura) y
 * registrada con su folio (`fn_emitir_formato`, idempotente con su clave). El pendiente NO pasa a
 * «recabar» aquí: pasa cuando la hoja salió (`fn_marcar_solicitud_impresa`, 0540), como la de una.
 * Los pendientes se buscan con la sesión de quien pide (la RLS limita al servicio); servicio,
 * unidad y persona salen de la sesión. Lo que ya no está abierto o no tiene hoja se omite,
 * y el material también: se elige en su panel. La que ya tenía su hoja con folio («No se imprimió»)
 * sale con esa misma.
 */
export async function generarSolicitudesJuntas(
  cliente: ClienteSupabase,
  pedidos: readonly PedidoSolicitudJunta[],
  ahora = new Date(),
): Promise<SolicitudesJuntas> {
  const pdf = await paraVarias(cliente, ahora);
  const { data: filas, error } = await cliente
    .from("pendientes")
    .select("id, tipo, estado, estancia_id, datos")
    .in(
      "id",
      pedidos.map((p) => p.pendienteId),
    );
  if (error) throw new ErrorFormato(500, "No se pudieron leer las solicitudes.");
  const porId = new Map((filas ?? []).map((f) => [f.id, f]));
  const { regresadas } = await leerSolicitudesYHojas(cliente);
  const suya = (id: string, formato: Formato) => {
    const h = regresadas.get(id);
    return h?.formato === formato ? h.id : null;
  };
  const originales = await leerOriginales(
    cliente,
    pedidos.flatMap((p) => regresadas.get(p.pendienteId)?.id ?? []),
  );
  const emitidas: SolicitudesJuntas["emitidas"] = [];
  const omitidas: string[] = [];

  for (const pedido of pedidos) {
    const f = porId.get(pedido.pendienteId);
    const datosPendiente = (f?.datos ?? {}) as Record<string, unknown>;
    const elegido =
      datosPendiente.formato === "referencia" || datosPendiente.formato === "servicios"
        ? datosPendiente.formato
        : null;
    const formato: Formato | null = f
      ? elegido && pendienteAdmiteFormato(f.tipo, elegido)
        ? elegido
        : (CICLO_DE_SOLICITUD[f.tipo]?.formato ?? null)
      : null;
    if (!f || f.estado !== "abierto" || !formato || !seEmite(formato)) {
      omitidas.push(pedido.pendienteId);
      continue;
    }
    const datos = await pdf.datosDe(f.estancia_id);
    const conFolio = originales.get(suya(f.id, formato) ?? "");
    if (conFolio) {
      pdf.agregar(
        formato,
        conFirmasGuardadas(datos, conFolio),
        normalizarContenido(formato, conFolio.contenido),
        conFolio.folio,
      );
      emitidas.push({ pendienteId: f.id, id: conFolio.id, folio: conFolio.folio });
      continue;
    }
    const pendiente = await leerPendienteDeFormato(cliente, f.estancia_id, f.id, formato);
    let contenido = contenidoInicial(formato, datos, pdf.catalogos, pendiente) as Contenido;
    const { data, error: errorEmitir } = await cliente.schema("app").rpc("fn_emitir_formato", {
      p_estancia: f.estancia_id,
      p_formato: formato,
      p_contenido: contenido as unknown as Json,
      p_pendiente: f.id,
      p_clave: pedido.clave,
      // Pasa a «recabar» cuando la hoja salió (0540), no aquí.
      p_marcar_solicitud: false,
    });
    if (errorEmitir || !data) throw errorDeBase(errorEmitir);
    const fila = data as unknown as FilaEmitida;
    if (esFormato(fila.formato)) contenido = normalizarContenido(fila.formato, fila.contenido);
    emitidas.push({ pendienteId: f.id, id: fila.id, folio: fila.folio });
    pdf.agregar(formato, conFirmasGuardadas(datos, fila), contenido, fila.folio);
  }
  if (!emitidas.length)
    throw new ErrorFormato(409, "Ya no hay solicitudes por imprimir: se pusieron al día.");

  const listo = await pdf.pdf();
  return {
    pdf: listo,
    archivo: "solicitudes.pdf",
    hojas: contarHojasPDF(listo),
    emitidas,
    omitidas,
  };
}
