import type { Metadata } from "next";
import { Suspense } from "react";
import { HojaPorDireccion } from "@/componentes/atencion/HojaPorDireccion";

/** Ni hospital ni de quién es: es también lo que enseña la vista previa de un mensaje. */
export const metadata: Metadata = {
  title: "Comprobante",
  description: "Ábralo para verlo o imprimirlo.",
  robots: { index: false, follow: false, nocache: true },
  referrer: "no-referrer",
};

/**
 * La hoja que hizo un paciente, abierta con su código (1622; docs/especificacion/atencion-a-pacientes.md §4), sin cuenta y solo
 * mientras no vence. Mismas cabeceras que la entrada del paciente (las pone el proxy). Lo que dice no viene aquí: se pide aparte
 * (api/atencion/documento).
 */
export default function Pagina({ params }: PageProps<"/atencion/documento/[token]">) {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-xl flex-col gap-5 px-5 pt-[max(2rem,env(safe-area-inset-top))] pb-[max(1.75rem,env(safe-area-inset-bottom))]">
      <noscript>
        <p>Active JavaScript en su navegador y vuelva a abrir esta página.</p>
      </noscript>
      <Suspense fallback={null}>
        <Contenido params={params} />
      </Suspense>
    </main>
  );
}

async function Contenido({ params }: { params: Promise<{ token: string }> }) {
  return <HojaPorDireccion token={(await params).token} />;
}
