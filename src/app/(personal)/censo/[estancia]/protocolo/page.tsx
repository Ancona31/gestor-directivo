import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { EmbudoProtocolo } from "@/componentes/censo/ingreso/EmbudoProtocolo";
import { CargandoEmbudo, ErrorAlCargar } from "@/componentes/censo/ingreso/Estados";
import { faltaDelProtocolo } from "@/componentes/censo/ingreso/flujo-ingreso";
import { EstadoVacio, clasesBoton } from "@/componentes/ui";
import { leerCensoDelDia, type CensoDelDia } from "@/lib/datos/censo";
import { exigirCaptura } from "@/lib/datos/censo/exigir-captura";
import { formatoDiagnostico, type ResultadoValoracion } from "@/lib/dominio/censo";

export const metadata: Metadata = { title: "Completar protocolo · Censo · Gestor Directivo" };

/** "Completar protocolo" de un paciente del censo: recorre solo lo que le falta. */
export default function PaginaProtocolo({ params }: PageProps<"/censo/[estancia]/protocolo">) {
  return (
    <main data-ambiente="clinico" className="lienzo-ambiente flex min-h-dvh flex-col">
      <Suspense fallback={<CargandoEmbudo />}>
        <Contenido params={params} />
      </Suspense>
    </main>
  );
}

async function Contenido({ params }: { params: Promise<{ estancia: string }> }) {
  const { estancia } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(estancia)) notFound();
  const { cliente, captura } = await exigirCaptura();
  let censo: CensoDelDia;
  try {
    censo = await leerCensoDelDia(cliente);
  } catch {
    return (
      <ErrorAlCargar mensaje="No hubo respuesta del servidor. Revisa la conexión e intenta de nuevo." />
    );
  }
  const f = censo.pacientes.find((x) => x.estancia_id === estancia);
  if (!f) {
    return (
      <EstadoVacio
        icono="bandeja"
        titulo="No está en el censo"
        descripcion="El paciente ya egresó o no es de este servicio."
        className="mt-16"
        accion={
          <Link href="/censo" className={clasesBoton({})}>
            Ir al censo
          </Link>
        }
      />
    );
  }
  const labs = {
    hb: f.labs.hb,
    tp: f.labs.tp,
    plaquetas: f.labs.plaquetas,
    glucosa: f.labs.glucosa,
    tsh: f.labs.tsh,
  };
  const falta = faltaDelProtocolo({
    labs,
    comorbilidades: f.comorbilidades,
    pendientes: f.pendientes,
    vencidos: f.vigencia_labs?.aplica ? f.vigencia_labs.vencidos : [],
  });
  const nada =
    !falta.labs.length && !falta.ecg && !falta.rxLesion && !falta.tele && !falta.vpo && !falta.vpa;
  if (nada || f.requiere_protocolo === false) {
    return (
      <EstadoVacio
        icono="cheque"
        titulo={
          f.requiere_protocolo === false ? "Sin protocolo prequirúrgico" : "Protocolo completo"
        }
        descripcion={
          f.requiere_protocolo === false
            ? `${f.paciente.nombre} ingresó sin protocolo prequirúrgico.`
            : `A ${f.paciente.nombre} no le falta nada del protocolo.`
        }
        className="mt-16"
        accion={
          <Link href="/censo" className={clasesBoton({})}>
            Ir al censo
          </Link>
        }
      />
    );
  }
  const fecha = (iso: string) =>
    new Date(iso).toLocaleDateString("es-MX", {
      day: "numeric",
      month: "short",
      timeZone: "America/Merida",
    });
  return (
    <EmbudoProtocolo
      espacio={`protocolo:${captura.personalId ?? "sin-nombre"}`}
      config={censo.config}
      falta={falta}
      paciente={{
        estanciaId: f.estancia_id,
        ingresoEn: f.ingreso_en,
        nombre: f.paciente.nombre,
        edad: f.paciente.edad,
        sexo: f.paciente.sexo,
        nss: f.paciente.nss,
        agregado: f.paciente.agregado,
        diagnostico: formatoDiagnostico(f.diagnostico, ""),
        alergias: f.paciente.alergias,
        anticoagulante: f.anticoagulante ? (f.anticoagulante_detalle ?? "Anticoagulante") : null,
        comorbilidades: f.comorbilidades,
        labs: Object.fromEntries(
          Object.entries(labs).map(([k, m]) => [
            k,
            m ? { valor: m.valor, fecha: fecha(m.tomado_en) } : null,
          ]),
        ),
        valoraciones: {
          vpo: (f.valoraciones.vpo?.resultado ?? null) as ResultadoValoracion | null,
          vpa: (f.valoraciones.vpa?.resultado ?? null) as ResultadoValoracion | null,
        },
        pendientes: f.pendientes.map((x) => x.tipo),
        grave: f.grave,
        impedimentos: f.impedimentos,
      }}
    />
  );
}
