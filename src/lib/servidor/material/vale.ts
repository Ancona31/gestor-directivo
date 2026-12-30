import { createElement } from "react";
import type { ClienteSupabase } from "@/lib/datos/cookies";
import { leerVale, type DestinoMaterial } from "@/lib/datos/material/pedido";
import { marcaDePie } from "@/lib/marca";
import { folioDeVale, type ValeMaterial } from "@/lib/material/pedido";
import { personaEnFirma } from "@/lib/pdf/plantillas/formatos/hojas";
import { PlantillaValeMaterial } from "@/lib/pdf/plantillas/vale-material";
import { renderizarPDF } from "@/lib/pdf/renderizar";
import { LEYENDA_IMPRESO } from "../censo-impreso";
import { fechaHora, identidadImpresa } from "../formatos";

/**
 * El vale de un pedido de material, con la sesión de quien lo imprime: la base (app.vale_material)
 * busca el pedido dentro de su servicio y dice a nombre de quién sale. No se guarda: cada vez sale lo
 * pedido en ese momento, con el mismo folio. Generarlo no cambia nada: cuando sale a imprimir, la pantalla llama a `marcarValeImpreso`.
 */
export async function generarVale(
  cliente: ClienteSupabase,
  destino: DestinoMaterial,
  ahora = new Date(),
): Promise<
  { ok: true; pdf: Buffer; archivo: string; persona: string | null } | { ok: false; error: string }
> {
  const [{ resultado }, identidad] = await Promise.all([
    leerVale(cliente, destino),
    identidadImpresa(cliente),
  ]);
  if (!resultado.ok) return resultado;
  const vale = resultado.valor;
  const pdf = await renderizarPDF(
    createElement(PlantillaValeMaterial, {
      vale,
      identidad,
      pedido: fechaHora(new Date(vale.solicitadaEn), vale.zona),
      firma: firmaDe(vale.solicita),
      pie: {
        impreso: fechaHora(ahora, vale.zona),
        quien: "",
        folio: "",
        leyenda: LEYENDA_IMPRESO,
      },
      marca: marcaDePie(),
    }),
  );
  return {
    ok: true,
    pdf,
    archivo: `vale-material-${folioDeVale(vale.folio)}.pdf`,
    persona: vale.solicita?.persona ?? null,
  };
}

/** Sin matrícula queda la raya para escribirla a mano. */
export function firmaDe(s: ValeMaterial["solicita"]): string | null {
  if (!s) return null;
  const { tipo } = s;
  return personaEnFirma(
    {
      nombre: s.nombre,
      matricula: s.matricula,
      tipo: tipo === "jefe" || tipo === "medico_base" || tipo === "residente" ? tipo : null,
      grado: s.grado,
      suplente: s.suplente,
    },
    false,
    true,
  );
}
