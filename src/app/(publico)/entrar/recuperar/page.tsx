import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";
import { Aviso, Esqueleto } from "@/componentes/ui";
import { recuperacionActiva } from "@/lib/servidor/recuperacion";
import { MarcoCuenta } from "../MarcoCuenta";
import { FormularioRecuperar } from "./FormularioRecuperar";

export const metadata: Metadata = {
  title: "Recuperar contraseña · Gestor Directivo",
  robots: { index: false },
};

/** Recuperación por correo (apagada hasta tener dominio de envío; ver src/lib/servidor/recuperacion.ts). */
export default function PaginaRecuperar() {
  return (
    <MarcoCuenta titulo="Recuperar contraseña" detalle="Te mandaremos un enlace a tu correo.">
      <Suspense fallback={<Esqueleto forma="bloque" className="h-24 w-full" />}>
        <Contenido />
      </Suspense>
    </MarcoCuenta>
  );
}

async function Contenido() {
  await connection();
  if (!(await recuperacionActiva())) {
    return (
      <Aviso tono="info" titulo="Aún no está activa">
        Pide al responsable de la plataforma un enlace para poner una contraseña nueva.
      </Aviso>
    );
  }
  return <FormularioRecuperar />;
}
