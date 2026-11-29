import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { Esqueleto } from "@/componentes/ui";
import { recuperacionJefeDisponible } from "@/lib/servidor/primer-arranque-disponible";
import { MarcoCuenta } from "../entrar/MarcoCuenta";
import { FormularioRecuperarJefe } from "./FormularioRecuperarJefe";

export const metadata: Metadata = {
  title: "Recuperar acceso · Gestor Directivo",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

/**
 * Recuperación de emergencia del jefe titular (0091, docs/operacion/primer-arranque.md). Existe
 * solo con RECUPERACION_CODIGO sin usar; si no, el proxy responde 404 (y aquí se repite).
 */
export default function PaginaRecuperarJefe() {
  return (
    <Suspense fallback={<Esqueleto forma="bloque" className="m-auto h-64 w-full max-w-sm" />}>
      <Contenido />
    </Suspense>
  );
}

async function Contenido() {
  await connection();
  if (!(await recuperacionJefeDisponible())) notFound();
  return (
    <MarcoCuenta
      titulo="Recuperar acceso"
      detalle="Para el jefe titular: una contraseña nueva. Tus huellas o caras anteriores se quitan y registrarás una nueva."
    >
      <FormularioRecuperarJefe />
    </MarcoCuenta>
  );
}
