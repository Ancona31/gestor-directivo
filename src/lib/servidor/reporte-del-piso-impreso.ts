import { createElement } from "react";
import type { ClienteSupabase } from "@/lib/datos/cookies";
import { leerCensoCrudo, leerHilos, leerHoyEnElPiso } from "@/lib/datos/censo";
import { ponerSeriesAlDia } from "@/lib/datos/series";
import { unidadImpresa } from "@/lib/dominio/identidad";
import {
  armarReporteDelPiso,
  type MovimientoCrudo,
  type ReporteDelPiso,
} from "@/lib/dominio/reporte-del-piso";
import { PlantillaReporteDelPiso } from "@/lib/pdf/plantillas/reporte-del-piso";
import { renderizarPDF } from "@/lib/pdf/renderizar";
import { contarHojasPDF, ErrorImpreso, LEYENDA_IMPRESO } from "./censo-impreso";
import { leerIdentidad, logosParaImprimir } from "./identidad";

/**
 * Reporte del piso en papel (botón del bloque «Piso» del tablero del jefe), con el cliente de quien
 * lo pide. La puerta la cierra la base: app.reporte_del_piso() (0596) solo responde al jefe o a su
 * suplente vigente; a cualquier otro, 42501 → 403 (aunque pida la ruta a mano). Las cifras salen
 * de las MISMAS lecturas que el tablero (app.hoy_en_el_piso, app.censo_del_dia y el hilo de las
 * valoraciones), armadas con las mismas reglas; ningún dato del pedido elige servicio ni unidad.
 * La impresión queda en la bitácora de lecturas como una exportación; si no se registra, no se
 * entrega. Sin caché.
 */
export interface ReporteImpreso {
  pdf: Buffer;
  archivo: string;
  hojas: number;
  reporte: ReporteDelPiso;
}

export async function generarReporteDelPisoImpreso(
  cliente: ClienteSupabase,
  ahora = new Date(),
): Promise<ReporteImpreso> {
  // Las series, al día antes de contar sus omisiones (lo mismo que hace la pantalla; cualquiera del
  // servicio puede pedirlo y no lee nada). Si falla, se lee igual.
  await ponerSeriesAlDia(cliente);
  // Luego la puerta: sin ella no se lee nada más.
  const { data: mov, error } = await cliente.schema("app").rpc("reporte_del_piso");
  if (error) {
    if (error.code === "42501")
      throw new ErrorImpreso(403, "Solo el jefe del servicio genera el reporte del piso.");
    throw new ErrorImpreso(500, "No se pudo leer el piso. Vuelve a intentarlo.");
  }
  const movimiento = mov as unknown as MovimientoCrudo;
  const [hoy, censo, hilos, identidad] = await Promise.all([
    leerHoyEnElPiso(cliente),
    leerCensoCrudo(cliente),
    leerHilos(cliente),
    leerIdentidad(cliente).catch(() => null),
  ]).catch((e: unknown) => {
    if (e instanceof ErrorImpreso) throw e;
    throw new ErrorImpreso(500, "No se pudo leer el piso. Vuelve a intentarlo.");
  });
  if (!censo.servicio) throw new ErrorImpreso(403, "Tu sesión no tiene un servicio.");

  const { error: errorBitacora } = await cliente.schema("app").rpc("registrar_lectura", {
    objeto_tipo: "reporte_del_piso_impreso",
    objeto_id: censo.servicio.id,
    accion: "exportar",
  });
  if (errorBitacora)
    throw new ErrorImpreso(500, "No se pudo registrar la impresión. Vuelve a intentarlo.");

  const servicio = identidad?.servicio ?? censo.servicio.nombre;
  const reporte = armarReporteDelPiso({
    hoy,
    censo,
    hilos: hilos.nodos,
    movimiento,
    servicio,
  });
  const logos = identidad
    ? await logosParaImprimir(cliente, identidad, false)
    : { logo: null, logoSecundario: null };
  const pdf = await renderizarPDF(
    createElement(PlantillaReporteDelPiso, {
      datos: {
        reporte,
        instituciones: identidad?.instituciones ?? [],
        unidad: identidad ? unidadImpresa(identidad) : "Unidad médica",
        servicio,
        logoIzquierdo: logos.logo,
        logoDerecho: logos.logoSecundario,
        generadoEn: ahora,
        leyenda: LEYENDA_IMPRESO,
      },
    }),
  );
  return {
    pdf,
    archivo: `reporte-del-piso-${reporte.dia}.pdf`,
    hojas: contarHojasPDF(pdf),
    reporte,
  };
}
