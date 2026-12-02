import { createElement } from "react";
import { demostracionesDisponibles, demostracionNoDisponible } from "@/lib/demostraciones";
import { connection, type NextRequest } from "next/server";
import { fechaBitacora } from "@/lib/dominio/fechas";
import { sumarDias } from "@/lib/pdf/formato";
import { datosHojaCirugiaDemo } from "@/lib/pdf/plantillas/demo";
import { PlantillaHojaCirugia } from "@/lib/pdf/plantillas/hoja-cirugia";
import { renderizarPDF } from "@/lib/pdf/renderizar";
import { respuestaPDF } from "@/lib/pdf/respuesta";

// Demostración con datos ficticios: hoja de programación quirúrgica.
// ?tinta=color para acentos de color (de fábrica, monocromo).
export async function GET(request: NextRequest) {
  await connection();
  // En producción no existe (src/lib/demostraciones.ts); se decide al pedirla, no al compilar.
  if (!demostracionesDisponibles()) return demostracionNoDisponible();
  const tinta = request.nextUrl.searchParams.get("tinta") === "color" ? "color" : "monocromo";
  const ahora = new Date();
  const datos = datosHojaCirugiaDemo(sumarDias(fechaBitacora(ahora), 2), ahora);
  const pdf = await renderizarPDF(
    createElement(PlantillaHojaCirugia, { datos, opciones: { tinta } }),
  );
  return respuestaPDF(pdf, "hoja-cirugia-demo.pdf");
}
