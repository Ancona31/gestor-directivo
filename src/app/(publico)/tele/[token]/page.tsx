import type { Metadata } from "next";
import { Suspense } from "react";
import { Tele } from "./Tele";
import "./tele.css";

/** Ni hospital ni servicio: es también lo que enseña la vista previa de un mensaje. */
export const metadata: Metadata = {
  title: "Turnos",
  description: "Se abre en la tele de la sala.",
  robots: { index: false, follow: false, nocache: true },
  referrer: "no-referrer",
};

/**
 * La tele de turnos (1432; docs/especificacion/atencion-a-pacientes.md §6), en una dirección que es siempre la misma: sin
 * cuenta ni clave y sin nada que tocar. Enseña el número, el nombre y una inicial; nunca a qué viene. Cambiada o inventada se
 * ven igual. Sin caché, sin Referer, fuera de buscadores y nunca dentro de otra página (lo pone el proxy). Los datos no
 * vienen aquí: se piden aparte (api/atencion/tele).
 */
export default function Pagina({ params }: PageProps<"/tele/[token]">) {
  return (
    <main className="tele">
      <Suspense fallback={null}>
        <Contenido params={params} />
      </Suspense>
    </main>
  );
}

async function Contenido({ params }: { params: Promise<{ token: string }> }) {
  return <Tele token={(await params).token} />;
}
