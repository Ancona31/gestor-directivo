import { createElement } from "react";
import { connection } from "next/server";
import { PlantillaPruebaMotor } from "@/lib/pdf/plantillas/prueba-motor";
import { renderizarPDF } from "@/lib/pdf/renderizar";
import { respuestaPDF } from "@/lib/pdf/respuesta";

// Prueba técnica del motor (no es un formato clínico).
export async function GET() {
  await connection();
  const pdf = await renderizarPDF(createElement(PlantillaPruebaMotor, { generadoEn: new Date() }));
  return respuestaPDF(pdf, "prueba-motor.pdf");
}
