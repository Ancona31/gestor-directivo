import { headers } from "next/headers";
import { NOMBRE_PRODUCTO } from "@/lib/marca";
import { origenPublico } from "./origen";

/**
 * Parte de confianza (Relying Party) de WebAuthn por entorno. Una passkey queda ligada a su rpID:
 * solo sirve en ese dominio (y sus subdominios).
 *
 *  - Producción: WEBAUTHN_RP_ID=<dominio de producción> y WEBAUTHN_ORIGENES=https://<dominio>.
 *    Fijo, para que las passkeys sobrevivan a cualquier cambio de despliegue.
 *  - Vercel preview: sin variables, el origen público del despliegue (./origen: el host de la
 *    petición solo si es una dirección del propio despliegue). Cada URL de preview tiene sus
 *    propias passkeys (hay que registrarlas ahí); no se mezclan con producción.
 *  - Local: sin variables, "localhost" (WebAuthn no acepta direcciones IP como rpID: las pruebas
 *    usan http://localhost:<puerto>, que el navegador trata como contexto seguro).
 */
export async function configuracionWebAuthn(): Promise<{
  rpID: string;
  rpName: string;
  origenes: string[];
}> {
  const origen = origenPublico(await headers());
  const rpID = process.env.WEBAUTHN_RP_ID?.trim() || new URL(origen).hostname;
  const configurados = (process.env.WEBAUTHN_ORIGENES ?? "")
    .split(",")
    .map((o) => o.trim())
    .filter(Boolean);
  const origenes = configurados.length ? configurados : [origen];
  return { rpID, rpName: NOMBRE_PRODUCTO, origenes };
}
