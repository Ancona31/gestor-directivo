import { createElement } from "react";
import type { ClienteSupabase } from "@/lib/datos/cookies";
import { ErrorCenso, leerCensoDelDia } from "@/lib/datos/censo";
import { datosDelImpreso } from "@/lib/datos/censo/impreso";
import { columnasDelImpreso, esOrdenable } from "@/lib/dominio/censo/columnas";
import {
  aplicarPresentacion,
  contextoVista,
  describirFiltros,
  describirRapidos,
  normalizarPresentacion,
  SIN_FILTROS_RAPIDOS,
  vistaDesdeOficial,
  type PresentacionImpreso,
} from "@/lib/dominio/censo/vista";
import { leerGuardiaEn } from "@/lib/datos/guardias";
import { leerEstiloImpreso } from "@/lib/datos/censo/estilo-impreso";
import {
  COLUMNAS_PREAJUSTE,
  ESTILO_IMPRESO_FABRICA,
  normalizarOpcionesImpreso,
  type OpcionesImpreso,
} from "@/lib/dominio/censo/opciones-impreso";
import { COLOR_CABECERA_CENSO } from "@/lib/pdf/plantillas/censo-estilos";
import { PlantillaCenso } from "@/lib/pdf/plantillas/censo";
import type { OpcionesCenso } from "@/lib/pdf/plantillas/censo-datos";
import { renderizarPDF } from "@/lib/pdf/renderizar";
import { unidadImpresa } from "@/lib/dominio/identidad";
import { leerIdentidad, logosParaImprimir } from "./identidad";

/**
 * Censo impreso del servicio de la sesión (botón «Imprimir» del censo). Todo con el cliente de
 * quien lo pide: la RLS decide qué servicio y qué pacientes (el mismo `app.censo_del_dia` que la
 * pantalla); ningún dato del pedido elige servicio ni unidad. Sin caché de ningún tipo.
 *
 * La generación queda en la bitácora de lecturas (`app.registrar_lectura`, 0012: quién, cuándo y
 * desde qué dispositivo) como una exportación del censo del servicio. Si no se puede registrar,
 * no se entrega el PDF.
 */

/**
 * El impreso anterior al 2 dic (carta horizontal, compacta, sin fondos): ya no lo usa el botón; se
 * conserva para comparar que los estilos nuevos no pierden pacientes por hoja.
 */
export const OPCIONES_IMPRESO: OpcionesCenso = {
  tamano: "carta",
  densidad: "compacta",
  tinta: "ahorro",
};

/** Las opciones elegidas, en lo que entiende la plantilla. */
export function opcionesDePlantilla(o: OpcionesImpreso): OpcionesCenso {
  return {
    tamano: "carta",
    estilo: o.estilo,
    grises: o.color === "grises",
    letra: o.tamano,
    columnas: o.columnas === "pantalla" ? undefined : COLUMNAS_PREAJUSTE[o.columnas],
  };
}

/** Hojas de un PDF (cuenta los objetos /Type /Page; @react-pdf no usa flujos de objetos). */
export function contarHojasPDF(pdf: Uint8Array): number {
  const texto = Buffer.from(pdf).toString("latin1");
  return texto.match(/\/Type\s*\/Page(?![a-zA-Z])/g)?.length ?? 0;
}

/** Mientras la plataforma solo tenga datos ficticios, como el aviso de la pantalla del censo. */
export const LEYENDA_IMPRESO = "DATOS DE PRUEBA";

export interface CensoImpreso {
  pdf: Buffer;
  archivo: string;
  /** Los que salen en el papel (con los filtros, si se aplican). */
  pacientes: number;
  /** Todos los del censo del servicio. */
  total: number;
  hojas: number;
  /** Las opciones con que se dibujó (ya normalizadas). */
  opciones: OpcionesImpreso;
  /**
   * Milisegundos: lectura (en paralelo: censo, unidad, guardia; `censo` es solo app.censo_del_dia
   * y su armado), bitácora y dibujo del PDF.
   */
  tiempos: { lectura: number; censo: number; registro: number; render: number };
}

export class ErrorImpreso extends Error {
  constructor(
    readonly estado: 401 | 403 | 500,
    mensaje: string,
  ) {
    super(mensaje);
    this.name = "ErrorImpreso";
  }
}

async function nombreDeUnidad(cliente: ClienteSupabase): Promise<string | null> {
  // La RLS (unidades_leer) solo deja ver la unidad de la sesión; no se filtra por un id ajeno.
  const { data } = await cliente.from("unidades").select("nombre");
  const nombres = (data ?? []).map((u) => u.nombre);
  return nombres.length === 1 ? nombres[0] : null;
}

/**
 * Imprimir = lo que está en pantalla (ronda del 2 dic, punto 18): la pestaña abierta con sus
 * columnas, su orden y sus filtros. La presentación solo quita filas y acomoda columnas de lo que
 * ya se leyó con la sesión (los mismos filtros puros que la pantalla); nunca elige servicio,
 * unidad ni pacientes. Si filtra, el encabezado lo dice: «Viendo N de M pacientes · filtros: …».
 */
export async function generarCensoImpreso(
  cliente: ClienteSupabase,
  /** Solo para pruebas: dibuja con estas opciones de la plantilla en lugar de las del pedido. */
  opcionesPlantilla: OpcionesCenso | undefined = undefined,
  ahora = new Date(),
  /** Lo que pidió la pantalla, sin validar (se normaliza aquí); null = la oficial sin filtros. */
  pedida: unknown = null,
  /**
   * Quien imprime (id de personal DE LA SESIÓN, nunca del pedido): «Mis pacientes» son los suyos
   * como tratante. null: ese filtro no quita a nadie.
   */
  yo: string | null = null,
): Promise<CensoImpreso> {
  const t0 = performance.now();
  let tCenso = 0;
  const [censo, unidad, guardia, estiloGuardado, identidad] = await Promise.all([
    leerCensoDelDia(cliente, ahora, { sinParaMi: true })
      .finally(() => (tCenso = performance.now() - t0))
      .catch((e: unknown) => {
        if (e instanceof ErrorCenso && e.codigo === "sin_permiso") {
          throw new ErrorImpreso(403, "Tu sesión no tiene permiso para imprimir el censo.");
        }
        throw new ErrorImpreso(500, "No se pudo leer el censo. Vuelve a intentarlo.");
      }),
    nombreDeUnidad(cliente).catch(() => null),
    leerGuardiaEn(cliente, ahora).catch(() => null),
    // Estilo de la jefatura (0360): lo que vale si el pedido no trae opciones (GET).
    leerEstiloImpreso(cliente).catch(() => null),
    // Identidad de la unidad (0390): institución, unidad, delegación y logos.
    leerIdentidad(cliente).catch(() => null),
  ]);
  if (!censo.servicio) {
    throw new ErrorImpreso(403, "Tu sesión no tiene un servicio para imprimir.");
  }
  const t1 = performance.now();

  const { error } = await cliente.schema("app").rpc("registrar_lectura", {
    objeto_tipo: "censo_impreso",
    objeto_id: censo.servicio.id,
    accion: "exportar",
  });
  if (error) throw new ErrorImpreso(500, "No se pudo registrar la impresión. Vuelve a intentarlo.");
  const t2 = performance.now();

  // Opciones del papel: listas cerradas; lo desconocido vale lo de la jefatura.
  const opciones = normalizarOpcionesImpreso(
    pedida && typeof pedida === "object" ? (pedida as Record<string, unknown>).opciones : null,
    estiloGuardado?.servicio ?? ESTILO_IMPRESO_FABRICA,
  );
  const presentacion: PresentacionImpreso = normalizarPresentacion(
    pedida,
    vistaDesdeOficial(censo.config.orden_columnas, censo.config.columnas_apagadas),
  );
  const ctx = contextoVista(censo.pacientes, yo);
  const vista = presentacion.pestana === "mi_vista" ? presentacion.vista : null;
  // «Sin filtros» (opción del modal): todos los pacientes, en el orden de la vista.
  const rapidos = opciones.filtros ? presentacion.rapidos : SIN_FILTROS_RAPIDOS;
  const filtrosColumnas = opciones.filtros ? (vista?.filtros ?? {}) : {};
  const filtrados = aplicarPresentacion(
    censo.pacientes,
    { rapidos, filtros: filtrosColumnas, ordenFilas: vista?.ordenFilas ?? null },
    ctx,
  );
  const total = censo.pacientes.length;
  const enPalabras = [...describirRapidos(rapidos, ctx), ...describirFiltros(filtrosColumnas)];
  const filtro =
    filtrados.length < total || enPalabras.length > 0
      ? `Viendo ${filtrados.length} de ${total} pacientes${enPalabras.length ? ` · filtros: ${enPalabras.join("; ")}` : ""}`
      : null;
  // Logos: a color, o en escala de grises si el papel sale en grises (generada aquí, no guardada).
  const logos = identidad
    ? await logosParaImprimir(cliente, identidad, opciones.color === "grises")
    : { logo: null, logoSecundario: null };
  const datos = datosDelImpreso(
    { ...censo, pacientes: filtrados },
    {
      unidad,
      // Hasta que exista «Identidad de la unidad», la cabecera usa el color de la maqueta aprobada.
      colorCabecera: COLOR_CABECERA_CENSO,
      guardia,
      ahora,
      leyenda: LEYENDA_IMPRESO,
      medicos: ctx.medicos,
      // «Mi vista» ordenada por una columna (no por estado): en ese orden; si no, por cama.
      ordenarPorCama: !(vista?.ordenFilas && vista.ordenFilas.clave !== "estado"),
      filtro,
      vista: vista ? "Mi vista (vista personal, no la oficial)" : null,
      identidad: identidad
        ? {
            titulos: identidad.instituciones,
            organo: identidad.delegacion,
            unidad: unidadImpresa(identidad),
            servicio: identidad.servicio,
            imagenIzquierda: logos.logo ? { src: logos.logo } : null,
            imagenDerecha: logos.logoSecundario ? { src: logos.logoSecundario } : null,
          }
        : null,
    },
  );
  // Oficial: exactamente las columnas del servicio, el orden y las prendidas que dicta el jefe
  // (0206, 0218), la cama primero. «Mi vista»: las suyas, en su orden, sin las que oculta. En las
  // dos, las colapsadas en pantalla tampoco salen: se imprime lo que está abierto (punto 19).
  const deLaPlantilla = opcionesPlantilla ?? opcionesDePlantilla(opciones);
  const conOrden: OpcionesCenso = {
    ...deLaPlantilla,
    columnas:
      deLaPlantilla.columnas ??
      (vista
        ? columnasDelImpreso(
            vista.orden.filter(esOrdenable),
            vista.ocultas.filter(esOrdenable),
            vista.colapsadas,
          )
        : columnasDelImpreso(
            censo.config.orden_columnas,
            censo.config.columnas_apagadas,
            presentacion.colapsadas ?? [],
          )),
  };
  const pdf = await renderizarPDF(createElement(PlantillaCenso, { datos, opciones: conOrden }));
  const t3 = performance.now();

  return {
    pdf,
    archivo: `censo-${censo.fechaBitacora}.pdf`,
    pacientes: datos.pacientes.length,
    total,
    hojas: contarHojasPDF(pdf),
    opciones,
    tiempos: {
      lectura: Math.round(t1 - t0),
      censo: Math.round(tCenso),
      registro: Math.round(t2 - t1),
      render: Math.round(t3 - t2),
    },
  };
}
