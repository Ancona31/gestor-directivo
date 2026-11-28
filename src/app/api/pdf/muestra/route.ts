import { createElement } from "react";
import { connection } from "next/server";
import { PlantillaMuestra } from "@/lib/pdf/plantillas/muestra";
import { renderizarPDF } from "@/lib/pdf/renderizar";

// Con cacheComponents la ruta corre en Node por omisión y no admite `runtime`.
// connection() evita que se prerenderice en el build: la hora de generación
// debe ser la de cada solicitud.
export async function GET() {
  await connection();
  const pdf = await renderizarPDF(createElement(PlantillaMuestra, { generadoEn: new Date() }));
  return new Response(new Uint8Array(pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": 'inline; filename="muestra.pdf"',
      "Cache-Control": "no-store",
    },
  });
}
