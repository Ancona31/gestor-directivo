import { createElement } from "react";
import { demostracionesDisponibles, demostracionNoDisponible } from "@/lib/demostraciones";
import { connection } from "next/server";
import { PlantillaPruebaMotor } from "@/lib/pdf/plantillas/prueba-motor";
import { renderizarPDF } from "@/lib/pdf/renderizar";
import { respuestaPDF } from "@/lib/pdf/respuesta";

// Prueba técnica del motor (no es un formato clínico).
export async function GET() {
  await connection();
  // En producción no existe (src/lib/demostraciones.ts); se decide al pedirla, no al compilar.
  if (!demostracionesDisponibles()) return demostracionNoDisponible();
  const pdf = await renderizarPDF(createElement(PlantillaPruebaMotor, { generadoEn: new Date() }));
  return respuestaPDF(pdf, "prueba-motor.pdf");
}
