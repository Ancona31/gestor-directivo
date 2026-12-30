import type { Metadata } from "next";
import { Suspense } from "react";
import { Paciente } from "./Paciente";

/** Ni hospital ni servicio: es también lo que enseña la vista previa de un mensaje. */
export const metadata: Metadata = {
  title: "Atención a pacientes",
  description: "Pregunte, saque su turno y vea lo que le contestó jefatura.",
  robots: { index: false, follow: false, nocache: true },
  referrer: "no-referrer",
};

/**
 * Lo del paciente, en su teléfono (1439; docs/especificacion/atencion-a-pacientes.md §3): entra con sus datos, sin cuenta. La
 * dirección es siempre la misma; el QR de la tele le agrega el sello del día, que deja sacar turno. Cambiada o inventada se
 * ven igual. Sin caché, sin Referer, fuera de buscadores y nunca dentro de otra página (lo pone el proxy). Los datos no vienen
 * aquí: se piden aparte (api/atencion/paciente).
 */
export default function Pagina({ params }: PageProps<"/atencion/[token]">) {
  return (
    <main className="[&_label]:text-subencabezado [&_:is(input,textarea):not([aria-invalid])]:bg-superficie [&_:is(input,textarea):not([aria-invalid],:focus)]:shadow-tarjeta mx-auto flex min-h-dvh w-full max-w-md flex-col gap-5 px-5 pt-[max(2rem,env(safe-area-inset-top))] pb-[max(1.75rem,env(safe-area-inset-bottom))]">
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
  return <Paciente token={(await params).token} />;
}
