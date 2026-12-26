import type { Metadata } from "next";
import { Suspense } from "react";
import { ProveedorReloj } from "@/componentes/censo/RelojDelHospital";
import { EmbudoIngreso } from "@/componentes/censo/ingreso/EmbudoIngreso";
import { CargandoEmbudo, ErrorAlCargar } from "@/componentes/censo/ingreso/Estados";
import { espacioIngreso } from "@/componentes/censo/ingreso/borrador-ingreso";
import { leerDatosParaIngreso, type DatosParaIngreso } from "@/lib/datos/censo";
import { exigirCaptura } from "@/lib/datos/censo/exigir-captura";
import { leerZonaDeLaUnidad } from "@/lib/datos/censo/zona";
import type { ViaIngreso } from "@/lib/dominio/censo";
import { ahoraDelServidor } from "@/lib/dominio/reloj";

export const metadata: Metadata = { title: "Ingresar paciente · Censo" };

const VIAS: readonly ViaIngreso[] = [
  "urgencias",
  "posquirurgico",
  "otro_servicio",
  "consulta_externa",
];

/**
 * Embudo de ingreso. Lo abre el botón + del censo (/censo/ingresar, que pregunta "¿Por dónde
 * llega?"), o directo con la vía (?via=urgencias) o para retomar un borrador (?retomar=<id>).
 * Personal con su enlace o el jefe con su cuenta.
 */
export default function PaginaIngresar({ searchParams }: PageProps<"/censo/ingresar">) {
  return (
    <main data-ambiente="clinico" className="lienzo-ambiente flex min-h-dvh flex-col">
      <Suspense fallback={<CargandoEmbudo />}>
        <Contenido searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function Contenido({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { cliente, captura } = await exigirCaptura();
  const sp = await searchParams;
  const via =
    typeof sp.via === "string" && (VIAS as string[]).includes(sp.via)
      ? (sp.via as ViaIngreso)
      : null;
  const retomar =
    typeof sp.retomar === "string" && /^[0-9a-f-]{36}$/i.test(sp.retomar) ? sp.retomar : null;
  let datos: DatosParaIngreso;
  let zona: string;
  try {
    [datos, zona] = await Promise.all([leerDatosParaIngreso(cliente), leerZonaDeLaUnidad(cliente)]);
  } catch {
    return (
      <ErrorAlCargar mensaje="No hubo respuesta del servidor. Revisa la conexión e intenta de nuevo." />
    );
  }
  return (
    <>
      <div className="mx-auto hidden w-full max-w-3xl px-8 pt-16 lg:block" aria-hidden="true">
        <p className="text-pie font-semibold text-texto-secundario">Censo</p>
        <p className="text-titulo-grande text-texto">Ingresar paciente</p>
      </div>
      <ProveedorReloj instante={ahoraDelServidor().toISOString()} zona={zona}>
        <EmbudoIngreso
          key={`${via ?? ""}-${retomar ?? ""}`}
          datos={datos}
          viaInicial={via}
          retomar={retomar}
          espacio={espacioIngreso(captura.personalId)}
        />
      </ProveedorReloj>
    </>
  );
}
