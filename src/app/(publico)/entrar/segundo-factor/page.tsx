import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { Esqueleto } from "@/componentes/ui";
import { destinoTrasEntrar, RUTA_ENTRAR_JEFE } from "@/lib/acceso/canje";
import { comprobar, SIN_COMPROBAR, TEXTO_SIN_COMPROBAR } from "@/lib/acceso/sin-comprobar";
import { clienteServidor } from "@/lib/datos/servidor";
import { estadoCuenta } from "@/lib/datos/sesion";
import { ConfirmarCuenta } from "../ConfirmarCuenta";
import { MarcoCuenta } from "../MarcoCuenta";
import { SinComprobar } from "../SinComprobar";

export const metadata: Metadata = {
  title: "Segundo factor",
  robots: { index: false },
};

/** La primera vez: registrar la huella o cara de la cuenta del jefe (0082). */
export default function PaginaSegundoFactor({ searchParams }: PageProps<"/entrar/segundo-factor">) {
  return (
    <MarcoCuenta
      titulo="Protege tu cuenta"
      detalle="Además de tu contraseña, cada vez que entres te pediremos tu huella o tu cara."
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
  if (cuenta.tienePasskey && !cuenta.verificada) {
    redirect(`/entrar/verificar?siguiente=${encodeURIComponent(siguiente)}`);
  }
  if (cuenta.tienePasskey) redirect(siguiente);
  return <ConfirmarCuenta modo="registrar" siguiente={siguiente} />;
}
