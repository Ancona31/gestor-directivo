/**
 * Página (servidor) de un embudo de salida: lee el censo con la sesión de quien captura, busca al
 * paciente y arma lo que su embudo necesita. Sin paciente (ya egresó u otro servicio) o sin lo que
 * el embudo pide (p. ej. salida sin cirugía), lo dice con un estado vacío y una salida clara.
 */
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { CargandoEmbudo, ErrorAlCargar } from "@/componentes/censo/ingreso/Estados";
import { EstadoVacio, clasesBoton } from "@/componentes/ui";
import {
  leerCamasLibres,
  leerCensoDelDia,
  leerServiciosInterconsulta,
  type CensoDelDia,
  type PacienteDelCenso,
} from "@/lib/datos/censo";
import { exigirCaptura } from "@/lib/datos/censo/exigir-captura";
import { camaAjena, formatoDiagnostico, horaCorta, queYDonde } from "@/lib/dominio/censo";
import {
  EmbudoActualizar,
  EmbudoAltaDemorada,
  EmbudoCama,
  EmbudoEgreso,
  EmbudoEstado,
  EmbudoGrave,
  EmbudoOtroServicio,
  EmbudoRegresa,
  EmbudoRequiereCirugia,
  EmbudoSalida,
  EmbudoTercerNivel,
  MarcoSalida,
  type PacienteSalida,
} from "./EmbudosSalida";
import { EmbudoProgramar } from "./EmbudoProgramar";
import { EmbudoFuera, EmbudoRegreso } from "./EmbudosFuera";
import { cuando } from "./flujo-salidas";

export type ClaveSalida =
  | "salida"
  | "egreso"
  | "alta-demorada"
  | "estado"
  | "actualizar"
  | "grave"
  | "cama"
  | "tercer-nivel"
  | "otro-servicio"
  | "regresa"
  | "requiere-cirugia"
  | "programar"
  | "fuera"
  | "regreso";

export function PaginaSalida({
  params,
  embudo,
}: {
  params: Promise<{ estancia: string }>;
  embudo: ClaveSalida;
}) {
  return (
    <Suspense
      fallback={
        <main data-ambiente="clinico" className="lienzo-ambiente flex min-h-dvh flex-col">
          <CargandoEmbudo />
        </main>
      }
    >
      <Contenido params={params} embudo={embudo} />
    </Suspense>
  );
}

function Vacio({
  titulo,
  descripcion,
  estanciaId,
}: {
  titulo: string;
  descripcion: string;
  estanciaId?: string;
}) {
  return (
    <div className="flex flex-1 flex-col px-4">
      <EstadoVacio
        icono="bandeja"
        titulo={titulo}
        descripcion={descripcion}
        className="mt-16"
        accion={
          <Link
            href={estanciaId ? `/censo?paciente=${estanciaId}` : "/censo"}
            className={clasesBoton({})}
          >
            Ir al censo
          </Link>
        }
      />
    </div>
  );
}

/** Catálogo de interconsultas; si falla o está vacío, el embudo usa los de fábrica. */
async function serviciosDe(cliente: Parameters<typeof leerServiciosInterconsulta>[0]) {
  try {
    return await leerServiciosInterconsulta(cliente);
  } catch {
    return [];
  }
}

function diagnostico(f: PacienteDelCenso): string {
  return formatoDiagnostico(f.diagnostico);
}

async function Contenido({
  params,
  embudo,
}: {
  params: Promise<{ estancia: string }>;
  embudo: ClaveSalida;
}) {
  const { estancia } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(estancia)) notFound();
  // La raíz es siempre el mismo marco: si el servidor vuelve a pintar sin el paciente (egresado),
  // la pantalla "Hecho" con su Deshacer sigue a la vista.
  return (
    <MarcoSalida estanciaId={estancia}>
      <Cuerpo estancia={estancia} embudo={embudo} />
    </MarcoSalida>
  );
}

async function Cuerpo({ estancia, embudo }: { estancia: string; embudo: ClaveSalida }) {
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
  if (!f)
    return (
      <Vacio
        titulo="No está en el censo"
        descripcion="El paciente ya egresó o no es de este servicio. No se cambió nada."
      />
    );
  const p: PacienteSalida = {
    estanciaId: f.estancia_id,
    nombre: f.paciente.nombre,
    cama: f.cama,
    camaAjena: camaAjena(f),
    diagnostico: diagnostico(f),
    estado: f.estadoEfectivo,
    estadoMotivo: f.estado_motivo,
    espacio: `salidas:${captura.personalId ?? "jefe"}`,
  };

  switch (embudo) {
    case "salida": {
      const c = f.cirugia;
      if (!c || !c.salida_quirofano)
        return (
          <Vacio
            titulo="Aún no se opera"
            descripcion={`${f.paciente.nombre} no tiene una cirugía realizada; la salida se marca después de operarse.`}
            estanciaId={f.estancia_id}
          />
        );
      const prealta = new Date(Date.parse(c.salida_quirofano) + 24 * 3_600_000).toISOString();
      return (
        <EmbudoSalida
          p={p}
          cirugiaId={c.id}
          procedimiento={c.procedimiento ?? "Cirugía"}
          contexto={{
            sugerirHb: f.sugerirHbPosquirurgica,
            sangradoMl: c.sangrado_ml,
            cirugiaMayor: !!c.mayor,
            prealtaEstimada: cuando(prealta),
            unidadesDestino: censo.config.unidades_destino,
            otroServicio: {
              servicios: await serviciosDe(cliente),
              camaActual: f.cama,
              camaAjena: camaAjena(f),
            },
          }}
        />
      );
    }
    case "egreso":
      return (
        <EmbudoEgreso
          p={p}
          contexto={{
            estado: f.estadoEfectivo,
            ambulanciaSugerida: f.ambulanciaSugerida,
            diagnostico: p.diagnostico,
            unidadesDestino: censo.config.unidades_destino,
            ingresoEn: f.ingreso_en,
            pendientes: f.pendientes.map((x, i) => ({
              id: x.id,
              texto: f.pendientesTexto[i] ?? x.descripcion ?? x.tipo,
            })),
          }}
        />
      );
    case "alta-demorada":
      return <EmbudoAltaDemorada p={p} />;
    case "estado":
      return <EmbudoEstado p={p} />;
    case "actualizar":
      return (
        <EmbudoActualizar
          p={p}
          aCargoDeOtro={
            f.a_cargo_otro_servicio
              ? `A cargo de ${f.a_cargo_otro_servicio.servicio ?? "otro servicio"}: ${f.a_cargo_otro_servicio.motivo.toLowerCase()}`
              : null
          }
        />
      );
    case "grave":
      return <EmbudoGrave p={p} motivoActual={f.grave ? (f.grave_motivo ?? "Grave") : null} />;
    case "cama": {
      let libres: string[] = [];
      try {
        libres = censo.servicio ? await leerCamasLibres(cliente, censo.servicio.id) : [];
      } catch {
        libres = [];
      }
      return <EmbudoCama p={p} libres={libres.filter((c) => c !== f.cama)} />;
    }
    case "tercer-nivel":
      return <EmbudoTercerNivel p={p} unidades={censo.config.unidades_destino} />;
    case "otro-servicio":
      return <EmbudoOtroServicio p={p} servicios={await serviciosDe(cliente)} />;
    case "regresa": {
      if (!f.a_cargo_otro_servicio && !camaAjena(f))
        return (
          <Vacio
            titulo="Ya está en Ortopedia"
            descripcion={`${f.paciente.nombre} está a cargo de Ortopedia en su cama. No se cambió nada.`}
            estanciaId={f.estancia_id}
          />
        );
      let libres: string[] = [];
      try {
        libres = censo.servicio ? await leerCamasLibres(cliente, censo.servicio.id) : [];
      } catch {
        libres = [];
      }
      return (
        <EmbudoRegresa
          p={p}
          libres={libres.filter((c) => c !== f.cama)}
          servicio={
            f.a_cargo_otro_servicio?.servicio ??
            (f.via_ingreso === "otro_servicio" ? f.via_ingreso_detalle : null)
          }
        />
      );
    }
    case "requiere-cirugia":
      return <EmbudoRequiereCirugia p={p} />;
    case "programar":
      if (!f.programar)
        return (
          <Vacio
            titulo="Aún no está para programar"
            descripcion={
              f.requiere_protocolo === false
                ? `${f.paciente.nombre} no requiere protocolo prequirúrgico.`
                : `«Programar cirugía» aparece solo cuando el protocolo está completo. Falta: ${
                    f.semaforo.motivos.map((m) => m.texto.toLowerCase()).join(", ") ||
                    "completar el protocolo"
                  }.`
            }
            estanciaId={f.estancia_id}
          />
        );
      return <EmbudoProgramar p={p} programar={f.programar} />;
    case "fuera":
      if (f.fuera)
        return (
          <Vacio
            titulo="Ya está fuera de la unidad"
            descripcion={`${f.paciente.nombre} salió a las ${horaCorta(f.fuera.salio_en)}: ${queYDonde(f.fuera)}. No se cambió nada.`}
            estanciaId={f.estancia_id}
          />
        );
      if (camaAjena(f))
        return (
          <Vacio
            titulo="Está en cama de otro servicio"
            descripcion={`${f.paciente.nombre} está en una cama de otro servicio; «Fuera de la unidad» es para quien conserva su cama aquí.`}
            estanciaId={f.estancia_id}
          />
        );
      return <EmbudoFuera p={p} unidades={censo.config.unidades_destino} />;
    case "regreso":
      if (!f.fuera)
        return (
          <Vacio
            titulo="Está en la unidad"
            descripcion={`${f.paciente.nombre} no está fuera de la unidad. No se cambió nada.`}
            estanciaId={f.estancia_id}
          />
        );
      return <EmbudoRegreso p={p} salioEn={f.fuera.salio_en} queDonde={queYDonde(f.fuera)} />;
  }
}
