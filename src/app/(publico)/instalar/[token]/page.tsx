import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";
import { EstadoVacio, Esqueleto } from "@/componentes/ui";
import { SIN_LEER, TEXTO_INSTALACION_SIN_LEER } from "@/lib/acceso/sin-comprobar";
import { consultarInstalacion } from "@/lib/servidor/instalacion";
import { MarcoCuenta } from "../../entrar/MarcoCuenta";
import { SinComprobar } from "../../entrar/SinComprobar";
import { FormularioInstalar } from "./FormularioInstalar";

export const metadata: Metadata = {
  title: "Instalar cuenta",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

/**
 * Enlace de instalación de un solo uso (0082): la cuenta del jefe (o del suplente) se crea aquí
 * con su correo y contraseña; si ya existía, aquí se pone una contraseña nueva (procedimiento de
 * operador mientras no hay correo). Después, su huella o cara.
 */
export default function PaginaInstalar({ params }: PageProps<"/instalar/[token]">) {
  return (
    <Suspense fallback={<Esqueleto forma="bloque" className="m-auto h-64 w-full max-w-sm" />}>
      <Contenido params={params} />
    </Suspense>
  );
}

async function Contenido({ params }: { params: Promise<{ token: string }> }) {
  await connection();
  const { token } = await params;
  const instalacion = await consultarInstalacion(token);
  if (instalacion === SIN_LEER) {
    return (
      <main className="flex flex-1 items-center justify-center p-6">
        <SinComprobar texto={TEXTO_INSTALACION_SIN_LEER} />
      </main>
    );
  }
  if (!instalacion) {
    return (
      <main className="flex flex-1 items-center justify-center p-6">
        <EstadoVacio
          icono="escudo"
          titulo="Este enlace ya no sirve"
          descripcion="Los enlaces de instalación son de un solo uso y vencen a las 72 horas. Pide uno nuevo."
        />
      </main>
    );
  }
  return (
    <MarcoCuenta
      titulo={instalacion.restablecer ? "Nueva contraseña" : "Crea tu cuenta"}
      detalle={`${instalacion.nombre}: ${
        instalacion.restablecer
          ? "pon una contraseña nueva. Tu huella o cara siguen siendo las mismas."
          : "tu correo y una contraseña. Después registrarás tu huella o cara."
      }`}
    >
      <FormularioInstalar token={token} restablecer={instalacion.restablecer} />
    </MarcoCuenta>
  );
}
