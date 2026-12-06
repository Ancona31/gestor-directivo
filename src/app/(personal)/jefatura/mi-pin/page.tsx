import type { Metadata } from "next";
import { Suspense } from "react";
import { leerIntentosPin, leerPinCuentaConMotivo } from "@/lib/servidor/pin-cuenta-lectura";
import { CargandoPantalla, MarcoJefatura } from "../_componentes/MarcoJefatura";
import { jefeDeLaPeticion } from "../datos";
import { MiPin } from "./MiPin";

export const metadata: Metadata = { title: "PIN de la computadora · Jefatura" };

/**
 * PIN de la cuenta del jefe (0597): crearlo, cambiarlo o quitarlo, ver quién lo intentó y
 * desbloquearlo. Todo eso pide la sesión confirmada con passkey (huella, cara o el teléfono por
 * QR); confirmada con el PIN, la pantalla ofrece confirmar con la passkey aquí mismo. Si en
 * esta sesión no se puede usar el PIN (no entró con contraseña, o la lectura falló), lo explica
 * (0603): nunca una pantalla muda.
 */
export default function PaginaMiPin() {
  return (
    <MarcoJefatura activo="/jefatura/configuracion">
      <Suspense fallback={<CargandoPantalla titulo="PIN de la computadora" />}>
        <Contenido />
      </Suspense>
    </MarcoJefatura>
  );
}

async function Contenido() {
  await jefeDeLaPeticion();
  const [lectura, intentos] = await Promise.all([leerPinCuentaConMotivo(), leerIntentosPin()]);
  const pin = "estado" in lectura ? lectura.estado : null;
  return (
    <MiPin
      sinPin={"motivo" in lectura ? lectura.motivo : null}
      tienePin={Boolean(pin?.tienePin)}
      conPasskey={pin?.verificadaCon === "passkey"}
      intentos={intentos ?? []}
      bloqueoTotal={Boolean(pin?.bloqueoTotal)}
    />
  );
}
