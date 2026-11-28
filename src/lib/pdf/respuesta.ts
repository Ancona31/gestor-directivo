/** Respuesta HTTP de un PDF generado al vuelo. */
export function respuestaPDF(pdf: Buffer, archivo: string): Response {
  return new Response(new Uint8Array(pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename="${archivo}"`,
      "Cache-Control": "no-store",
    },
  });
}
