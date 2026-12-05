import type { Metadata } from "next";
import { Suspense } from "react";
import { leerIntentosPin, leerPinCuenta } from "@/lib/servidor/pin-cuenta-lectura";
import { CargandoPantalla, MarcoJefatura } from "../_componentes/MarcoJefatura";
import { jefeDeLaPeticion } from "../datos";
import { MiPin } from "./MiPin";

export const metadata: Metadata = { title: "PIN de la computadora · Jefatura" };

/**
 * PIN de la cuenta del jefe (0597): crearlo, cambiarlo o quitarlo, ver quién lo intentó y
 * desbloquearlo. Todo eso pide la sesión confirmada con passkey (huella, cara o el teléfono por
 * QR); confirmada con el PIN, la pantalla ofrece confirmar con la passkey aquí mismo.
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
  const [pin, intentos] = await Promise.all([leerPinCuenta(), leerIntentosPin()]);
  return (
    <MiPin
      tienePin={Boolean(pin?.tienePin)}
      conPasskey={pin?.verificadaCon === "passkey"}
      intentos={intentos ?? []}
      bloqueoTotal={Boolean(pin?.bloqueoTotal)}
    />
  );
}
