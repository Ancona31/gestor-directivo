import type { Metadata } from "next";
import { Suspense } from "react";
import { Esqueleto, MarcaAutoria } from "@/componentes/ui";
import { SIN_COMPROBAR } from "@/lib/acceso/sin-comprobar";
import { Identificarse, type MotivoQr } from "./Identificarse";

export const metadata: Metadata = {
  title: "Cierre de la cirugía",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

const MOTIVOS: readonly MotivoQr[] = [
  "identificarse",
  "no_sirve",
  "realizada",
  "suspendida",
  "cancelada",
  "sin_fecha",
  SIN_COMPROBAR,
];

/**
 * Tras escanear el QR de la hoja quirúrgica sin una sesión del servicio en este teléfono: pide
 * nombre y PIN (Acceso) y vuelve al QR, que abre el cierre. Si la cirugía ya terminó (cerrada,
 * suspendida, cancelada), el QR no es del servicio o no se pudo comprobar, lo dice. El token llega en el fragmento (#t=…).
 */
export default function PaginaEntrarQr({ searchParams }: PageProps<"/q/entrar">) {
  return (
    <>
      <main className="mx-auto flex w-full max-w-md flex-1 flex-col gap-6 p-gutter py-10">
        <Suspense fallback={<Esqueleto forma="bloque" className="h-80 w-full" />}>
          <Contenido searchParams={searchParams} />
        </Suspense>
      </main>
      <MarcaAutoria lugar="entrada" />
    </>
  );
}

async function Contenido({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { r } = await searchParams;
  const motivo = (MOTIVOS as readonly string[]).includes(String(r))
    ? (r as MotivoQr)
    : "identificarse";
  return <Identificarse motivo={motivo} />;
}
