import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense, type ReactNode } from "react";
import { ProveedorReloj } from "@/componentes/RelojDelHospital";
import { EmbudoProtocolo } from "@/componentes/censo/ingreso/EmbudoProtocolo";
import { CargandoEmbudo, ErrorAlCargar } from "@/componentes/censo/ingreso/Estados";
import { faltaDelProtocolo } from "@/componentes/censo/ingreso/flujo-ingreso";
import { EstadoVacio, FilaLista, Lista, clasesBoton } from "@/componentes/ui";
import { leerQuien } from "@/app/(personal)/_piso/datos";
import { ProveedorVigente } from "@/componentes/censo/salidas/vigente";
import { leerVigente } from "@/lib/datos/censo/vigente";
import { leerCensoDelDia, type CensoDeAlgunos } from "@/lib/datos/censo";
import { exigirCaptura } from "@/lib/datos/censo/exigir-captura";
import {
  formatoDiagnostico,
  avisosDelProtocolo,
  leyendaAvisos,
  labsNoBasicos,
  motivosDelProtocolo,
  motivosFueraDelEmbudo,
  accionSinProtocolo,
  caminoSinProtocolo,
  ofrecerSinProtocolo,
  protocoloCompleto,
  type ResultadoValoracion,
  type Vigente,
} from "@/lib/dominio/censo";
import { ZONA_HORARIA } from "@/lib/dominio/fechas";

export const metadata: Metadata = { title: "Completar protocolo · Censo" };

/**
 * "Completar protocolo" de un paciente del censo: recorre lo que se puede capturar y dice, con su
 * número y su acceso directo, lo que no (0640). Un solo juez: la base (`protocolo` de la fila,
 * app.protocolo_juicio). La página dice «Protocolo completo» solo si la base lo dice.
 */
export default function PaginaProtocolo({
  params,
  searchParams,
}: PageProps<"/censo/[estancia]/protocolo">) {
  return (
    <main data-ambiente="clinico" className="lienzo-ambiente flex min-h-dvh flex-col">
      <Suspense fallback={<CargandoEmbudo />}>
        <Contenido params={params} searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function Contenido({
  params,
  searchParams,
}: {
  params: Promise<{ estancia: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { estancia } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(estancia)) notFound();
  /** «Capturar laboratorios» desde un motivo (`?labs=1`): pide una toma nueva aunque la haya. */
  const forzarLabs = (await searchParams).labs === "1";
  const { cliente, captura } = await exigirCaptura();
  const quien = await leerQuien().catch(() => null);
  const rol = quien ? (quien.tipo ?? (quien.esJefe ? "jefe" : null)) : null;
  let censo: CensoDeAlgunos;
  let ahora: Vigente | null;
  try {
    // Antes que el censo: si algo cambia entre las dos lecturas, se avisa de más y no de menos.
    ahora = await leerVigente(cliente, estancia, null, true);
    censo = await leerCensoDelDia(cliente, new Date(), { estancias: [estancia] });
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
  const fecha = (iso: string) =>
    new Date(iso).toLocaleDateString("es-MX", {
      day: "numeric",
      month: "short",
      timeZone: censo.zonaHoraria ?? ZONA_HORARIA,
    });
  // Lo capturado que no es de los cinco básicos (proBNP): no detiene, pero se ve (pedido 98).
  const demas = labsNoBasicos(f, censo.configLabs);
  const motivos = motivosDelProtocolo(f.protocolo, f.estancia_id, labs, censo.config);
  // Analíticas presentes pero fuera de rango: avisan, no bloquean (Ángel, 6 dic).
  const avisos = avisosDelProtocolo(f.protocolo, labs, censo.config, f.estancia_id);
  const listaAvisos = avisos.length ? (
    <Lista titulo="Avisos · no detienen la programación">
      {avisos.map((a, i) => (
        <FilaLista
          key={`${a.clave}-${i}`}
          titulo={a.texto}
          detalle={a.acceso?.etiqueta}
          icono="atencion"
          colorIcono={a.nivel === "rojo" ? "rojo" : "naranja"}
          href={a.acceso?.href}
          chevron
        />
      ))}
    </Lista>
  ) : null;
  const claves = new Set(motivos.map((m) => m.clave));
  const embudo = faltaDelProtocolo({
    labs,
    comorbilidades: f.comorbilidades,
    pendientes: f.pendientes,
    vencidos: f.vigencia_labs?.aplica ? f.vigencia_labs.vencidos : [],
    forzarLabs,
  });
  // La valoración que la base dice que falta se captura aquí aunque su pendiente no esté abierto
  // (p. ej. una VPA cerrada sin resultado: desde 0643 no renace como pendiente nuevo). Nunca un
  // motivo sin dónde resolverlo.
  const falta = {
    ...embudo,
    vpo: embudo.vpo || claves.has("falta_vpo"),
    vpa: embudo.vpa || claves.has("falta_vpa"),
  };
  const nada =
    !falta.labs.length && !falta.ecg && !falta.rxLesion && !falta.tele && !falta.vpo && !falta.vpa;
  const irAlCenso = (
    <Link href={`/censo?paciente=${f.estancia_id}`} className={clasesBoton({})}>
      Ir a la ficha
    </Link>
  );
  if (f.requiere_protocolo === false) {
    return (
      <EstadoVacio
        icono="cheque"
        titulo="Sin protocolo prequirúrgico"
        descripcion={`${f.paciente.nombre} ingresó sin protocolo prequirúrgico.`}
        className="mt-16"
        accion={irAlCenso}
      />
    );
  }
  // Lo que se enseña si aquí ya no hay qué capturar. Con algo contestado sin guardar, el embudo sigue para decidir.
  let siNada: ReactNode = null;
  // «Completo» solo si la base lo dice (y no se pidió una toma nueva).
  if (protocoloCompleto(f.protocolo) && !forzarLabs) {
    siNada = avisos.length ? (
      <div className="mx-auto flex w-full max-w-xl flex-col gap-4 px-4 pt-10 pb-12">
        <div className="flex flex-col gap-1 px-1" data-protocolo-completo="">
          <h1 className="text-titulo-2 font-bold text-texto">Protocolo completo</h1>
          <p className="text-subencabezado text-texto-secundario">
            {`${f.paciente.nombre} tiene el protocolo completo, ${leyendaAvisos(avisos)?.includes("analíticas") ? "con analíticas anormales" : "con avisos"}. Ya está para programar: decide el servicio.`}
          </p>
        </div>
        {listaAvisos}
        <div className="px-1">{irAlCenso}</div>
      </div>
    ) : (
      <EstadoVacio
        icono="cheque"
        titulo="Protocolo completo"
        descripcion={`A ${f.paciente.nombre} no le falta nada del protocolo.`}
        className="mt-16"
        accion={irAlCenso}
      />
    );
  }
  // Nada que capturar aquí, pero la base dice que le falta: el motivo y a dónde ir.
  else if (nada) {
    siNada = (
      <div className="mx-auto flex w-full max-w-xl flex-col gap-4 px-4 pt-10 pb-12">
        <div className="flex flex-col gap-1 px-1">
          <h1 className="text-titulo-2 font-bold text-texto">Le falta para el protocolo</h1>
          <p className="text-subencabezado text-texto-secundario">
            {f.paciente.nombre}: no hay nada que capturar aquí. Esto es lo que lo detiene.
          </p>
        </div>
        <Lista titulo="Motivo y acceso directo">
          {motivos.length ? (
            motivos.map((m, i) => (
              <FilaLista
                key={`${m.clave}-${i}`}
                titulo={m.texto}
                detalle={m.acceso.etiqueta}
                icono={m.nivel === "rojo" ? "error" : "atencion"}
                colorIcono={m.nivel === "rojo" ? "rojo" : "naranja"}
                href={m.acceso.href}
                chevron
              />
            ))
          ) : (
            <FilaLista
              titulo="Sin motivo a la vista"
              detalle="La ficha dice cómo va"
              href={`/censo?paciente=${f.estancia_id}`}
              chevron
            />
          )}
        </Lista>
        {listaAvisos}
        {demas.length ? (
          <Lista titulo="Otros laboratorios">
            {demas.map((x) => (
              <FilaLista
                key={x.texto}
                titulo={x.nombre}
                detalle={fecha(x.tomadoEn)}
                valor={x.valor}
              />
            ))}
          </Lista>
        ) : null}
        {/* Programar sin protocolo (1509), discreto, para jefe y médicos de base; el grave, a su urgencia. */}
        {ofrecerSinProtocolo(f.protocolo, rol) && caminoSinProtocolo(f, rol) ? (
          <Link
            href={`/censo/${f.estancia_id}/sin-protocolo`}
            data-programar-sin-protocolo=""
            className="self-center px-3 py-2.5 text-subencabezado font-semibold text-acento"
          >
            {accionSinProtocolo(f.protocolo)}…
          </Link>
        ) : null}
      </div>
    );
  }
  const abierto = (tipo: "vpo" | "vpa") => f.pendientes.find((x) => x.tipo === tipo)?.id ?? null;
  return (
    <ProveedorReloj instante={censo.generadoEn} zona={censo.zonaHoraria}>
      <ProveedorVigente
        de={ahora && { estanciaId: estancia, valoracion: null, protocolo: true, ahora }}
      >
        <EmbudoProtocolo
          siNada={siNada}
          espacio={`protocolo:${captura.personalId ?? "sin-nombre"}`}
          config={censo.config}
          falta={falta}
          otros={motivosFueraDelEmbudo(motivos, falta.labs.length > 0)}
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
            anticoagulante: f.anticoagulante
              ? (f.anticoagulante_detalle ?? "Anticoagulante")
              : null,
            comorbilidades: f.comorbilidades,
            demasLabs: demas.map((x) => ({ ...x, fecha: fecha(x.tomadoEn) })),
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
            porCerrar: { vpo: abierto("vpo"), vpa: abierto("vpa") },
            grave: f.grave,
            impedimentos: f.impedimentos,
          }}
        />
      </ProveedorVigente>
    </ProveedorReloj>
  );
}
