import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { Esqueleto } from "@/componentes/ui";
import { destinoTrasEntrar, RUTA_ENTRAR_JEFE } from "@/lib/acceso/canje";
import { clienteServidor } from "@/lib/datos/servidor";
import { estadoCuenta } from "@/lib/datos/sesion";
import { ConfirmarCuenta } from "../ConfirmarCuenta";
import { MarcoCuenta } from "../MarcoCuenta";

export const metadata: Metadata = {
  title: "Confirmar · Gestor Directivo",
  robots: { index: false },
};

/** Segundo factor de cada entrada del jefe: su huella o cara (0082). */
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
  const cuenta = await estadoCuenta(await clienteServidor()).catch(() => null);
  if (!cuenta) redirect(RUTA_ENTRAR_JEFE);
  if (!cuenta.tienePasskey)
    redirect(`/entrar/segundo-factor?siguiente=${encodeURIComponent(siguiente)}`);
  if (cuenta.verificada) redirect(siguiente);
  return <ConfirmarCuenta modo="verificar" siguiente={siguiente} />;
}
