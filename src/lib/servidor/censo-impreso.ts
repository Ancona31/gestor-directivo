import { createElement } from "react";
import type { ClienteSupabase } from "@/lib/datos/cookies";
import { ErrorCenso, leerCensoDelDia } from "@/lib/datos/censo";
import { datosDelImpreso } from "@/lib/datos/censo/impreso";
import { columnasDelImpreso } from "@/lib/dominio/censo/columnas";
import { leerGuardiaEn } from "@/lib/datos/guardias";
import { PlantillaCenso } from "@/lib/pdf/plantillas/censo";
import type { OpcionesCenso } from "@/lib/pdf/plantillas/censo-datos";
import { renderizarPDF } from "@/lib/pdf/renderizar";

/**
 * Censo impreso del servicio de la sesión (botón «Imprimir» del censo). Todo con el cliente de
 * quien lo pide: la RLS decide qué servicio y qué pacientes (el mismo `app.censo_del_dia` que la
 * pantalla); ningún dato del pedido elige servicio ni unidad. Sin caché de ningún tipo.
 *
 * La generación queda en la bitácora de lecturas (`app.registrar_lectura`, 0012: quién, cuándo y
 * desde qué dispositivo) como una exportación del censo del servicio. Si no se puede registrar,
 * no se entrega el PDF.
 */

/** Opciones de fábrica del botón: carta horizontal, compacta y sin fondos (ahorro de tinta). */
export const OPCIONES_IMPRESO: OpcionesCenso = {
  tamano: "carta",
  densidad: "compacta",
  tinta: "ahorro",
};

/** Mientras la plataforma solo tenga datos ficticios, como el aviso de la pantalla del censo. */
export const LEYENDA_IMPRESO = "DATOS DE PRUEBA";

export interface CensoImpreso {
  pdf: Buffer;
  archivo: string;
  pacientes: number;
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

export async function generarCensoImpreso(
  cliente: ClienteSupabase,
  opciones: OpcionesCenso = OPCIONES_IMPRESO,
  ahora = new Date(),
): Promise<CensoImpreso> {
  const t0 = performance.now();
  let tCenso = 0;
  const [censo, unidad, guardia] = await Promise.all([
    leerCensoDelDia(cliente, ahora)
      .finally(() => (tCenso = performance.now() - t0))
      .catch((e: unknown) => {
        if (e instanceof ErrorCenso && e.codigo === "sin_permiso") {
          throw new ErrorImpreso(403, "Tu sesión no tiene permiso para imprimir el censo.");
        }
        throw new ErrorImpreso(500, "No se pudo leer el censo. Vuelve a intentarlo.");
      }),
    nombreDeUnidad(cliente).catch(() => null),
    leerGuardiaEn(cliente, ahora).catch(() => null),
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

  const datos = datosDelImpreso(censo, { unidad, guardia, ahora, leyenda: LEYENDA_IMPRESO });
  // Exactamente las columnas del servicio: el orden y las prendidas que dicta el jefe (0206,
  // 0218), la cama primero. Lo que cada quien oculta en su pantalla no cuenta.
  const conOrden: OpcionesCenso = {
    ...opciones,
    columnas:
      opciones.columnas ??
      columnasDelImpreso(censo.config.orden_columnas, censo.config.columnas_apagadas),
  };
  const pdf = await renderizarPDF(createElement(PlantillaCenso, { datos, opciones: conOrden }));
  const t3 = performance.now();

  return {
    pdf,
    archivo: `censo-${censo.fechaBitacora}.pdf`,
    pacientes: datos.pacientes.length,
    tiempos: {
      lectura: Math.round(t1 - t0),
      censo: Math.round(tCenso),
      registro: Math.round(t2 - t1),
      render: Math.round(t3 - t2),
    },
  };
}
