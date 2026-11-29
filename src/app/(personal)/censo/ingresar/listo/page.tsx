import type { Metadata } from "next";
import { Suspense } from "react";
import { Aterrizaje } from "@/componentes/censo/ingreso/Aterrizaje";
import { CargandoEmbudo, ErrorAlCargar } from "@/componentes/censo/ingreso/Estados";
import { leerCensoDelDia, type PacienteDelCenso } from "@/lib/datos/censo";
import { exigirCaptura } from "@/lib/datos/censo/exigir-captura";

export const metadata: Metadata = { title: "Ingresado · Censo · Gestor Directivo" };

/**
 * Aterrizaje tras ingresar o guardar el protocolo: si /censo ya existe, se va ahí (con
 * ?ingresado=<estancia> para resaltarlo); si no, muestra el resultado aquí.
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
  const { cliente } = await exigirCaptura();
  const sp = await searchParams;
  const id = typeof sp.e === "string" && /^[0-9a-f-]{36}$/i.test(sp.e) ? sp.e : null;
  const resultado = typeof sp.r === "string" ? sp.r : "creada";
  let paciente: PacienteDelCenso | null = null;
  try {
    const censo = id ? await leerCensoDelDia(cliente) : null;
    paciente = censo?.pacientes.find((p) => p.estancia_id === id) ?? null;
  } catch {
    return (
      <ErrorAlCargar mensaje="Se guardó, pero no se pudo leer cómo quedó. Intenta de nuevo." />
    );
  }
  return (
    <Aterrizaje
      estanciaId={id}
      resultado={resultado}
      paciente={
        paciente
          ? {
              nombre: paciente.paciente.nombre,
              cama: paciente.cama,
              estado: paciente.estadoEfectivo,
              estadoMotivo: paciente.estado_motivo,
              semaforo: paciente.semaforo.color,
              medico: paciente.medico_tratante?.nombre ?? null,
              pendientes: paciente.pendientesTexto,
              alergias: paciente.paciente.alergias,
              anticoagulante: paciente.anticoagulante
                ? (paciente.anticoagulante_detalle ?? "Anticoagulante")
                : null,
              diagnostico: paciente.diagnostico.descripcion ?? paciente.diagnostico.texto ?? "",
            }
          : null
      }
    />
  );
}
