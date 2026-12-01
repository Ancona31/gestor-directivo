import { createElement } from "react";
import { demostracionesDisponibles, demostracionNoDisponible } from "@/lib/demostraciones";
import { connection, type NextRequest } from "next/server";
import { fechaBitacora } from "@/lib/dominio/fechas";
import { PlantillaCenso } from "@/lib/pdf/plantillas/censo";
import { COLUMNAS_CENSO, type ColumnaCenso } from "@/lib/pdf/plantillas/censo-datos";
import { datosCensoDemo } from "@/lib/pdf/plantillas/demo";
import { renderizarPDF } from "@/lib/pdf/renderizar";
import { respuestaPDF } from "@/lib/pdf/respuesta";

// Demostración con datos ficticios. Parámetros opcionales:
//   ?tamano=oficio            hoja oficio en lugar de carta (la de fábrica)
//   ?densidad=comoda          letra mayor y más aire (de fábrica, compacta)
//   ?tinta=monocromo          para impresora blanco y negro (de fábrica, color)
//   ?columnas=cama,nombre,…   columnas visibles y su orden
// Con cacheComponents la ruta corre en Node por omisión y no admite `runtime`.
export async function GET(request: NextRequest) {
  await connection();
  // En producción no existe (src/lib/demostraciones.ts); se decide al pedirla, no al compilar.
  if (!demostracionesDisponibles()) return demostracionNoDisponible();
  const parametros = request.nextUrl.searchParams;
  const tamano = parametros.get("tamano") === "oficio" ? "oficio" : "carta";
  const densidad = parametros.get("densidad") === "comoda" ? "comoda" : "compacta";
  const tinta = parametros.get("tinta") === "monocromo" ? "monocromo" : "color";
  const pedidas = parametros
    .get("columnas")
    ?.split(",")
    .map((c) => c.trim());
  const columnas = pedidas?.filter((c): c is ColumnaCenso =>
    (COLUMNAS_CENSO as readonly string[]).includes(c),
  );

  const ahora = new Date();
  const datos = datosCensoDemo(fechaBitacora(ahora), ahora);
  const pdf = await renderizarPDF(
    createElement(PlantillaCenso, {
      datos,
      opciones: { tamano, densidad, tinta, columnas: columnas?.length ? columnas : undefined },
    }),
  );
  return respuestaPDF(pdf, "censo-demo.pdf");
}
