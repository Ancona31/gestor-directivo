import { createElement } from "react";
import type { ClienteSupabase } from "@/lib/datos/cookies";
import { leerHistoricoLaboratorios } from "@/lib/datos/censo/baterias";
import { armarHistorico } from "@/lib/dominio/historico-labs";
import { PlantillaHistoricoLabs } from "@/lib/pdf/plantillas/historico-labs";
import { renderizarPDF } from "@/lib/pdf/renderizar";
import { ErrorImpreso, LEYENDA_IMPRESO } from "./censo-impreso";

/**
 * La tabla del histórico de laboratorios en papel (carta horizontal), con el cliente de quien la
 * pide: la misma lectura que la pantalla (`app.historico_laboratorios`, el servicio de la sesión;
 * un internamiento de otro servicio no se ve). Queda en la bitácora de lecturas como exportación;
 * si no se puede registrar, no se entrega. Sin caché.
 */
export async function generarHistoricoLabsImpreso(
  cliente: ClienteSupabase,
  estanciaId: string,
  ahora = new Date(),
): Promise<{ pdf: Buffer; archivo: string }> {
  const [crudo, servicio, unidades] = await Promise.all([
    leerHistoricoLaboratorios(cliente, estanciaId).catch(() => {
      throw new ErrorImpreso(500, "No se pudieron leer los laboratorios. Vuelve a intentarlo.");
    }),
    cliente
      .schema("app")
      .rpc("servicio_id")
      .then(
        ({ data }) => (typeof data === "string" ? data : null),
        () => null,
      ),
    // La RLS (unidades_leer) solo deja ver la unidad de la sesión.
    cliente
      .from("unidades")
      .select("nombre")
      .then(
        ({ data }) => data ?? [],
        () => [],
      ),
  ]);
  if (!crudo) throw new ErrorImpreso(403, "Ese internamiento no es de tu servicio.");
  const nombreServicio = servicio
    ? await cliente
        .from("servicios")
        .select("nombre")
        .eq("id", servicio)
        .maybeSingle()
        .then(
          ({ data }) => (data?.nombre as string | undefined) ?? "Servicio",
          () => "Servicio",
        )
    : "Servicio";
  const { error } = await cliente.schema("app").rpc("registrar_lectura", {
    objeto_tipo: "historico_laboratorios_impreso",
    objeto_id: estanciaId,
    accion: "exportar",
  });
  if (error) throw new ErrorImpreso(500, "No se pudo registrar la impresión. Vuelve a intentarlo.");
  const historico = armarHistorico(crudo);
  const pdf = await renderizarPDF(
    createElement(PlantillaHistoricoLabs, {
      datos: {
        historico,
        unidad: unidades.length === 1 ? unidades[0].nombre : "Unidad médica",
        servicio: nombreServicio,
        generadoEn: ahora,
        leyenda: LEYENDA_IMPRESO,
      },
    }),
  );
  const cama = historico.cama ? `-cama-${historico.cama.replace(/[^\w-]+/g, "")}` : "";
  return { pdf, archivo: `historico-de-laboratorios${cama}.pdf` };
}
