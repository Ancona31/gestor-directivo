import { createElement } from "react";
import { connection } from "next/server";
import { fechaBitacora } from "@/lib/dominio/fechas";
import { sumarDias } from "@/lib/pdf/formato";
import { datosHojaCirugiaDemo } from "@/lib/pdf/plantillas/demo";
import { PlantillaHojaCirugia } from "@/lib/pdf/plantillas/hoja-cirugia";
import { renderizarPDF } from "@/lib/pdf/renderizar";
import { respuestaPDF } from "@/lib/pdf/respuesta";

// Demostración con datos ficticios: hoja de programación quirúrgica.
export async function GET() {
  await connection();
  const ahora = new Date();
  const datos = datosHojaCirugiaDemo(sumarDias(fechaBitacora(ahora), 2), ahora);
  const pdf = await renderizarPDF(createElement(PlantillaHojaCirugia, { datos }));
  return respuestaPDF(pdf, "hoja-cirugia-demo.pdf");
}
