import { headers } from "next/headers";
import { NOMBRE_PRODUCTO } from "@/lib/marca";

/**
 * Parte de confianza (Relying Party) de WebAuthn por entorno. Una passkey queda ligada a su rpID:
 * solo sirve en ese dominio (y sus subdominios).
 *
 *  - Producción: WEBAUTHN_RP_ID=<dominio de producción> y WEBAUTHN_ORIGENES=https://<dominio>.
 *    Fijo, para que las passkeys sobrevivan a cualquier cambio de despliegue.
 *  - Vercel preview: sin variables, se toma el host de la petición. Cada URL de preview tiene sus
 *    propias passkeys (hay que registrarlas ahí); no se mezclan con producción.
 *  - Local: sin variables, "localhost" (WebAuthn no acepta direcciones IP como rpID: las pruebas
 *    usan http://localhost:<puerto>, que el navegador trata como contexto seguro).
 */
export async function configuracionWebAuthn(): Promise<{
  rpID: string;
  rpName: string;
  origenes: string[];
}> {
  const cabeceras = await headers();
  const host = cabeceras.get("x-forwarded-host") ?? cabeceras.get("host") ?? "localhost";
  const hostname = host.replace(/:\d+$/, "");
  const local = hostname === "localhost" || hostname.endsWith(".localhost");
  const protocolo = cabeceras.get("x-forwarded-proto") ?? (local ? "http" : "https");
  const rpID = process.env.WEBAUTHN_RP_ID?.trim() || hostname;
  const configurados = (process.env.WEBAUTHN_ORIGENES ?? "")
    .split(",")
    .map((o) => o.trim())
    .filter(Boolean);
  const origenes = configurados.length ? configurados : [`${protocolo}://${host}`];
  return { rpID, rpName: NOMBRE_PRODUCTO, origenes };
}
