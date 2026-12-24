import { createElement } from "react";
import type { ClienteSupabase } from "@/lib/datos/cookies";
import { leerPendientesParaImprimir } from "@/lib/datos/pendientes-de-hoy";
import { armarPendientesDeHoy, diaLargo, type FiltroDeHoy } from "@/lib/dominio/pendientes-de-hoy";
import { PlantillaPendientesDeHoy } from "@/lib/pdf/plantillas/pendientes-de-hoy";
import { renderizarPDF } from "@/lib/pdf/renderizar";
import { ErrorImpreso, LEYENDA_IMPRESO } from "./censo-impreso";

/**
 * «Pendientes de hoy» en papel, con el cliente de quien lo pide: la misma lectura que la pantalla
 * (`app.pendientes_del_servicio()`, el servicio de la sesión). Del pedido solo llega el filtro
 * (todos, míos o prioritarios: presentación); quién es «yo» sale de la sesión. Queda en la bitácora de lecturas como una
 * exportación; si no se puede registrar, no se entrega. Sin caché.
 */
export async function generarPendientesDeHoyImpreso(
  cliente: ClienteSupabase,
  filtro: FiltroDeHoy,
  yo: string | null,
  ahora = new Date(),
): Promise<{ pdf: Buffer; archivo: string }> {
  const [lectura, unidades] = await Promise.all([
    leerPendientesParaImprimir(cliente, ahora).catch(() => {
      throw new ErrorImpreso(500, "No se pudieron leer los pendientes. Vuelve a intentarlo.");
    }),
    // La RLS (unidades_leer) solo deja ver la unidad de la sesión.
    cliente
      .from("unidades")
      .select("nombre")
      .then(
        ({ data }) => data ?? [],
        () => [],
      ),
  ]);
  if (!lectura.servicio)
    throw new ErrorImpreso(403, "Tu sesión no tiene un servicio para imprimir.");
  const { error } = await cliente.schema("app").rpc("registrar_lectura", {
    objeto_tipo: "pendientes_de_hoy_impreso",
    objeto_id: lectura.servicio.id,
    accion: "exportar",
  });
  if (error) throw new ErrorImpreso(500, "No se pudo registrar la impresión. Vuelve a intentarlo.");
  const lista = armarPendientesDeHoy(lectura, { filtro, yo });
  const pdf = await renderizarPDF(
    createElement(PlantillaPendientesDeHoy, {
      datos: {
        lista,
        unidad: unidades.length === 1 ? unidades[0].nombre : "Unidad médica",
        servicio: lectura.servicio.nombre,
        dia: diaLargo(lista.fecha),
        alcance:
          filtro === "mios"
            ? "Míos"
            : filtro === "prioritarios"
              ? "Prioritarios"
              : "Todo el servicio",
        generadoEn: ahora,
        leyenda: LEYENDA_IMPRESO,
      },
    }),
  );
  return { pdf, archivo: `pendientes-de-hoy-${lista.fecha || "sin-fecha"}.pdf` };
}
