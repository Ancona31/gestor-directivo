import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { Esqueleto } from "@/componentes/ui";
import { primerArranqueDisponible } from "@/lib/servidor/primer-arranque-disponible";
import { MarcoCuenta } from "../entrar/MarcoCuenta";
import { FormularioPrimerArranque } from "./FormularioPrimerArranque";

export const metadata: Metadata = {
  title: "Instalación · Gestor Directivo",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

/**
 * Primer arranque (0091, docs/operacion/primer-arranque.md): en un despliegue vacío el dueño crea
 * el hospital, el servicio y su cuenta de jefe con el código de INSTALACION_CODIGO. Sin la
 * variable, o en cuanto existe la primera cuenta, esta página no existe (404).
 */
export default function PaginaPrimerArranque() {
  return (
    <Suspense fallback={<Esqueleto forma="bloque" className="m-auto h-64 w-full max-w-sm" />}>
      <Contenido />
    </Suspense>
  );
}

async function Contenido() {
  await connection();
  if (!(await primerArranqueDisponible())) notFound();
  return (
    <MarcoCuenta
      titulo="Instalación"
      detalle="Crea el hospital, el servicio y tu cuenta de jefe. Después registrarás tu huella o cara."
    >
      <FormularioPrimerArranque />
    </MarcoCuenta>
  );
}
