"use client";

import { sugerirProcedimiento } from "@/lib/servidor/quirofano/procedimientos";
import { BuscadorCie, type PropsBuscadorCie } from "./BuscadorCie";

/**
 * El buscador de procedimientos de Quirófano (paquete QB): uno solo para la solicitud de consulta
 * externa, urgencias y el cierre. Se escribe como habla el cirujano («RAFI de radio y cúbito»,
 * «instrumentación transpedicular de T9 a T11»); salen al instante las opciones del diccionario
 * del cirujano y del catálogo, solo cirugías. Si no hay buenas, aparecen solas las sugerencias
 * (o con «Buscar con sugerencias»). Al elegir queda el código oficial con su nombre del catálogo;
 * el «Complemento» es aparte.
 *
 * `precargarComplemento` queda encendido por omisión para no cambiarle el comportamiento al
 * ingreso de Piso (EmbudoIngreso), que todavía precarga el complemento con lo tecleado; las
 * pantallas de Quirófano lo apagan (el complemento empieza vacío y lo tecleado se ofrece con un
 * toque). Cuando Piso decida igualarse, basta con quitar la omisión.
 *
 * `buscar` es la acción de búsqueda de cada pantalla (todas con buscarProcedimientosQuirofano).
 */
export function BuscadorProcedimiento({
  precargarComplemento = true,
  ...props
}: Omit<PropsBuscadorCie, "catalogo" | "sugerir">) {
  return (
    <BuscadorCie
      {...props}
      catalogo="cie9"
      sugerir={sugerirProcedimiento}
      precargarComplemento={precargarComplemento}
    />
  );
}
