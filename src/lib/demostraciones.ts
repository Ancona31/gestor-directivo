/**
 * Pantallas y PDF de demostración con datos ficticios (/muestra, /muestra-calendario,
 * /api/pdf/demo/*). No piden sesión: sirven para revisar diseño en desarrollo y en las vistas
 * previas. En producción no existen (404): no son parte del producto y nadie las debe encontrar
 * en el dominio del hospital (f1-endurecer-piso, hallazgo 20 de la auditoría de cierre de Piso).
 *
 * «Producción» es el despliegue de Vercel con VERCEL_ENV=production. En local (next dev,
 * next start de las e2e) y en las vistas previas (preview) siguen disponibles.
 */
export function demostracionesDisponibles(
  entorno: Readonly<Record<string, string | undefined>> = process.env,
): boolean {
  return entorno.VERCEL_ENV !== "production";
}

const PREFIJOS = ["/muestra", "/muestra-calendario", "/api/pdf/demo"] as const;

/**
 * El diagnóstico del marco (medidas de la pantalla del aparato: viewport, zonas seguras, modo
 * instalado) no lleva datos ni sesión y hace falta justo en el aparato del usuario, contra la app
 * instalada de producción: no cuenta como demostración.
 */
export const RUTA_DIAGNOSTICO = "/muestra/diagnostico";

/** ¿La ruta es de una demostración? (exacta o debajo de uno de sus prefijos) */
export function esRutaDeDemostracion(ruta: string): boolean {
  if (ruta === RUTA_DIAGNOSTICO) return false;
  return PREFIJOS.some((p) => ruta === p || ruta.startsWith(`${p}/`));
}

/** Respuesta de las rutas de API de demostración en producción. */
export function demostracionNoDisponible(): Response {
  return new Response("No encontrado", {
    status: 404,
    headers: { "Cache-Control": "no-store", "X-Robots-Tag": "noindex, nofollow" },
  });
}
