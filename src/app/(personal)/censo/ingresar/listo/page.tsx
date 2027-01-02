import type { Metadata } from "next";
import { Suspense } from "react";
import { Aterrizaje } from "@/componentes/censo/ingreso/Aterrizaje";
import { CargandoEmbudo, ErrorAlCargar } from "@/componentes/censo/ingreso/Estados";
import { espacioIngreso } from "@/componentes/censo/ingreso/borrador-ingreso";
import { leerCensoDelDia, type PacienteSuelto } from "@/lib/datos/censo";
import { exigirCaptura } from "@/lib/datos/censo/exigir-captura";
import { PENDIENTES_PROTOCOLO, formatoDiagnostico, textoEsperaCama } from "@/lib/dominio/censo";

export const metadata: Metadata = { title: "Ingresado · Censo" };

/**
 * Aterrizaje tras ingresar: muestra el resultado con sus opciones y espera el toque (no se va
 * sola). Tras guardar el protocolo va directo a /censo?paciente=<estancia>.
 */
export default function PaginaListo({ searchParams }: PageProps<"/censo/ingresar/listo">) {
  return (
    <main data-ambiente="clinico" className="lienzo-ambiente flex min-h-dvh flex-col px-4">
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
  const id = typeof sp.e === "string" && /^[0-9a-f-]{36}$/i.test(sp.e) ? sp.e : null;
  const resultado = typeof sp.r === "string" ? sp.r : "creada";
  const borradorId = typeof sp.b === "string" && /^[0-9a-f-]{36}$/i.test(sp.b) ? sp.b : null;
  // Aviso de la cirugía de Quirófano (no se registró o no se ligó): texto llano, acotado.
  const aviso = typeof sp.aviso === "string" ? sp.aviso.slice(0, 400) : null;
  let paciente: PacienteSuelto | null = null;
  try {
    const censo = id ? await leerCensoDelDia(cliente, new Date(), { estancias: [id] }) : null;
    paciente = censo?.pacientes.find((p) => p.estancia_id === id) ?? null;
  } catch {
    return (
      <ErrorAlCargar mensaje="Se guardó, pero no se pudo leer cómo quedó. Intenta de nuevo." />
    );
  }
  return (
    <Aterrizaje
      key={`${id}-${resultado}`}
      estanciaId={id}
      resultado={resultado}
      borradorId={borradorId}
      espacio={espacioIngreso(captura.personalId)}
      aviso={aviso}
      paciente={
        paciente
          ? {
              nombre: paciente.paciente.nombre,
              cama: paciente.cama,
              espera: paciente.espera_cama ? textoEsperaCama(paciente.espera_cama) : null,
              estado: paciente.estadoEfectivo,
              estadoMotivo: paciente.estado_motivo,
              semaforo: paciente.semaforo.color,
              medico: paciente.medico_tratante?.nombre ?? null,
              pendientes: paciente.pendientesTexto,
              alergias: paciente.paciente.alergias,
              anticoagulante: paciente.anticoagulante
                ? (paciente.anticoagulante_detalle ?? "Anticoagulante")
                : null,
              diagnostico: formatoDiagnostico(paciente.diagnostico, ""),
              anulableHasta: paciente.anulableHasta,
              tratanteTemporal: paciente.tratanteTemporal,
              faltanProtocolo: paciente.pendientes.filter((x) =>
                PENDIENTES_PROTOCOLO.includes(x.tipo),
              ).length,
            }
          : null
      }
    />
  );
}
