import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { Esqueleto } from "@/componentes/ui";
import { destinoTrasEntrar, RUTA_ENTRAR_JEFE } from "@/lib/acceso/canje";
import { comprobar, SIN_COMPROBAR, TEXTO_SIN_COMPROBAR } from "@/lib/acceso/sin-comprobar";
import { clienteServidor } from "@/lib/datos/servidor";
import { estadoCuenta } from "@/lib/datos/sesion";
import { leerConfirmarCon } from "@/lib/servidor/confirmar-con";
import { leerIntentosPin, leerPinCuenta } from "@/lib/servidor/pin-cuenta-lectura";
import { AvisoIntentosPin } from "../AvisoIntentosPin";
import { ConfirmarCuenta } from "../ConfirmarCuenta";
import { MarcoCuenta } from "../MarcoCuenta";
import { SinComprobar } from "../SinComprobar";

export const metadata: Metadata = {
  title: "Confirmar",
  robots: { index: false },
};

/**
 * Segundo factor de cada entrada del jefe: su huella o cara (0082) o, si lo creó, su PIN de 4 o
 * 6 números (0597, 0821). Solo llega aquí quien ya puso su contraseña.
 */
export default function PaginaVerificar({ searchParams }: PageProps<"/entrar/verificar">) {
  return (
    <MarcoCuenta
      titulo="Confirma que eres tú"
      detalle="Usa tu huella o tu cara para terminar de entrar."
    >
      <Suspense fallback={<Esqueleto forma="bloque" className="h-24 w-full" />}>
        <Contenido searchParams={searchParams} />
      </Suspense>
    </MarcoCuenta>
  );
}

async function Contenido({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await connection();
  const p = await searchParams;
  const siguiente = destinoTrasEntrar(typeof p.siguiente === "string" ? p.siguiente : null);
  const cuenta = await comprobar(estadoCuenta(await clienteServidor()));
  if (cuenta === SIN_COMPROBAR) return <SinComprobar texto={TEXTO_SIN_COMPROBAR} />;
  if (!cuenta) redirect(RUTA_ENTRAR_JEFE);
  if (!cuenta.tienePasskey)
    redirect(`/entrar/segundo-factor?siguiente=${encodeURIComponent(siguiente)}`);
  if (cuenta.verificada) {
    // Recién confirmada con passkey: si alguien intentó su PIN, se lo decimos antes de seguir
    // (con el PIN no se ven: leerIntentosPin exige la passkey).
    const sinVer = (await leerIntentosPin())?.filter((i) => i.sinVer > 0) ?? [];
    if (sinVer.length) return <AvisoIntentosPin intentos={sinVer} siguiente={siguiente} />;
    redirect(siguiente);
  }
  const [pin, ultimo] = await Promise.all([leerPinCuenta(), leerConfirmarCon()]);
  return (
    <ConfirmarCuenta
      modo="verificar"
      siguiente={siguiente}
      pin={
        pin?.tienePin
          ? {
              tiene: true,
              largo: pin.largo ?? 4,
              bloqueo:
                pin.bloqueoTotal || pin.bloqueadoHasta
                  ? { hasta: pin.bloqueadoHasta, total: pin.bloqueoTotal }
                  : null,
              preferido: ultimo === "pin",
            }
          : null
      }
    />
  );
}
