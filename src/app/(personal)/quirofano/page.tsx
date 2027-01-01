import type { Metadata } from "next";
import { Suspense } from "react";
import { EstadoVacio, Icono, Pantalla, HuecoDePildora, clasesBoton } from "@/componentes/ui";
import { EnlaceTransicion } from "@/componentes/ui/navegacion-transicion";
import {
  puedeSolicitarExterna,
  RUTA_MIS_SOLICITUDES,
  RUTA_QUIROFANO,
  RUTA_SOLICITAR_EXTERNA,
} from "@/lib/navegacion/bloques";
import { grupoQuirofano } from "@/lib/navegacion/configuracion";
import { leerOficial } from "@/lib/datos/quirofano/mesa/oficial";
import { cargarMiServicio } from "@/lib/datos/quirofano/mi-servicio/carga";
import type { UrgenciasDeLaGuardia as DatosUrgencias } from "@/lib/datos/quirofano/urgencias";
import { capturaDeLaPeticion, leerQuien } from "../_piso/datos";
import { CargandoPiso, MarcoPiso } from "../_piso/MarcoPiso";
import { MiServicioConectado } from "./MiServicioConectado";
import { RegresoAtencion } from "./RegresoAtencion";
import { BotonUrgencias } from "./_mi-servicio/BotonesBarra";
import { UrgenciasDeLaGuardia } from "./_urgencias/UrgenciasDeLaGuardia";

export const metadata: Metadata = { title: "Quirófano" };

const FECHA = /^\d{4}-\d{2}-\d{2}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Quirófano · Mi servicio por bloques (miservicio-decisiones §5–§6, pieza S1): SOLO las salas propias
 * del servicio en Semana (por defecto), Día y Mes, con la cola «Por programar» (Piso, Consulta
 * externa, Suspendidas); se programa directo en espacios, tocando o arrastrando. Lo del servicio en
 * salas de la colegiada va en la franja «En la colegiada» (lectura). Jefe y suplente programan;
 * médicos de base y residentes ven. `?vista=dia|semana|mes&fecha=AAAA-MM-DD` abre ahí;
 * `?programar=<estancia|cirugía>` (censo, Solicitudes) abre con esa cirugía tomada; con
 * `&regreso=` igual, un botón para volver a Atención a pacientes. Abre en la semana
 * de hoy; el domingo, en la siguiente. Bajo 1000 px (teléfono, plegable) monta `MiServicioTelefono`.
 */
export default function PaginaQuirofano({ searchParams }: PageProps<"/quirofano">) {
  return (
    <Suspense
      fallback={
        <MarcoPiso activo={RUTA_QUIROFANO} quien={null}>
          <CargandoPiso titulo="Mi servicio" />
        </MarcoPiso>
      }
    >
      <Contenido searchParams={searchParams} />
    </Suspense>
  );
}

async function Contenido({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [quien, { cliente, captura }, busqueda] = await Promise.all([
    leerQuien(),
    capturaDeLaPeticion(),
    searchParams,
  ]);
  const vista = typeof busqueda.vista === "string" ? busqueda.vista : null;
  const fecha =
    typeof busqueda.fecha === "string" && FECHA.test(busqueda.fecha) ? busqueda.fecha : null;
  // «Programar» desde el censo (la estancia) o desde «Solicitudes» (la cirugía): llega tomado.
  const programar =
    typeof busqueda.programar === "string" && UUID.test(busqueda.programar)
      ? busqueda.programar.toLowerCase()
      : null;
  const [carga, oficial] = await Promise.all([
    cargarMiServicio(cliente, { vista, fecha }),
    // La franja «Liberar la de mañana»: la base solo se la da a quien modera la colegiada.
    quien.esJefe ? leerOficial(cliente).catch(() => null) : null,
  ]);
  // Las urgencias no dependen de las salas: se ven aunque el quirófano aún no esté listo.
  if (!carga.lectura) return <SinQuirofano quien={quien} urgencias={carga.urgencias} />;
  const urgencias = carga.urgencias;
  return (
    <MarcoPiso
      activo={RUTA_QUIROFANO}
      quien={quien}
      enVivo={{ enQuirofano: { ...carga, oficial } }}
    >
      <div className="qy-pantalla" data-ms-pantalla="">
        <MiServicioConectado
          carga={carga}
          oficial={oficial}
          yo={captura.personalId}
          solicitaExterna={puedeSolicitarExterna(quien.tipo)}
          programarInicial={programar}
          rutaAjustes={quien.esJefe ? grupoQuirofano("salas").href : null}
          inicioBarra={<HuecoDePildora />}
          urgencias={
            urgencias ? (
              <BotonUrgencias
                zona={urgencias.zona}
                guardiaTexto={urgencias.guardiaTexto}
                urgencias={urgencias.urgencias}
                sinCerrar={urgencias.sinCerrar}
              />
            ) : null
          }
        />
      </div>
      <RegresoAtencion de={busqueda.regreso} cola={carga.cola} />
    </MarcoPiso>
  );
}

type Quien = Awaited<ReturnType<typeof leerQuien>>;

/**
 * La consulta externa desde «Mi servicio» (Q2B): el médico de base no tiene la barra lateral en el
 * teléfono (ni selector de bloques), así que aquí manda pacientes y ve los suyos en un toque. El
 * residente no los ve. En la barra de arriba solo desde tableta: en el teléfono (390 px) no caben
 * junto al título y se salían por la derecha (I4); ahí van debajo del título, a todo lo ancho.
 */
function AccionesExterna({ quien, telefono = false }: { quien: Quien; telefono?: boolean }) {
  if (!puedeSolicitarExterna(quien.tipo)) return null;
  return (
    <div
      className={
        telefono ? "grid grid-cols-2 gap-2 md:hidden" : "flex items-center gap-2 max-md:hidden"
      }
      data-acciones-externa={telefono ? "telefono" : "barra"}
    >
      <EnlaceTransicion
        href={RUTA_MIS_SOLICITUDES}
        transicion="avanzar"
        className={clasesBoton({ variante: "gris", tamano: "compacto" }) + " px-3.5"}
      >
        Mis solicitudes
      </EnlaceTransicion>
      <EnlaceTransicion
        href={RUTA_SOLICITAR_EXTERNA}
        transicion="avanzar"
        className={clasesBoton({ variante: "tintado", tamano: "compacto" }) + " gap-1 px-3.5"}
      >
        <Icono nombre="mas" tamano={17} />
        Solicitar cirugía
      </EnlaceTransicion>
    </div>
  );
}

/** «Urgencias de la guardia» (Q3C): la entrada a «Solicitar urgencia» y la lista de la guardia. */
function Urgencias({ datos }: { datos: DatosUrgencias | null }) {
  if (!datos) return null;
  return (
    <UrgenciasDeLaGuardia
      zona={datos.zona}
      guardiaTexto={datos.guardiaTexto}
      urgencias={datos.urgencias}
      sinCerrar={datos.sinCerrar}
    />
  );
}

function SinQuirofano({ quien, urgencias }: { quien: Quien; urgencias: DatosUrgencias | null }) {
  return (
    <MarcoPiso activo={RUTA_QUIROFANO} quien={quien}>
      <Pantalla
        titulo="Mi servicio"
        subtitulo="Quirófano"
        acciones={<AccionesExterna quien={quien} />}
        encabezado={
          puedeSolicitarExterna(quien.tipo) ? <AccionesExterna quien={quien} telefono /> : undefined
        }
      >
        <Urgencias datos={urgencias} />
        <EstadoVacio
          icono="bisturi"
          titulo="Todavía no hay cirugías que mostrar"
          descripcion="Aquí verás las salas, los turnos y las cirugías de tu servicio en cuanto el quirófano del hospital esté listo."
        />
      </Pantalla>
    </MarcoPiso>
  );
}
