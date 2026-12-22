import type { Metadata } from "next";
import { Suspense } from "react";
import { EstadoVacio, Icono, Pantalla, clasesBoton } from "@/componentes/ui";
import { EnlaceTransicion } from "@/componentes/ui/navegacion-transicion";
import type { VistaTablero } from "@/componentes/quirofano";
import {
  puedeSolicitarExterna,
  RUTA_MIS_SOLICITUDES,
  RUTA_QUIROFANO,
  RUTA_SOLICITAR_EXTERNA,
} from "@/lib/navegacion/bloques";
import { diaSemana, inicioDeMes, lunesDe, sumarDias } from "@/lib/dominio/quirofano/dia";
import { leerColaPiso, leerTableroServicio } from "@/lib/datos/quirofano/programacion";
import { leerCirugiasSinCodigo } from "@/lib/datos/quirofano/programar";
import { BotonSinCodigo } from "@/componentes/quirofano/SinCodigo";
import { leerHojasImpresas, leerPublicaciones } from "@/lib/datos/quirofano/publicacion";
import { leerColaExterna, leerVigenciasExterna } from "@/lib/datos/quirofano/solicitud-externa";
import { leerColaSuspendidas, leerSinCierre, leerSinComoSale } from "@/lib/datos/quirofano/cierre";
import {
  leerUrgenciasDeLaGuardia,
  type UrgenciasDeLaGuardia as DatosUrgencias,
} from "@/lib/datos/quirofano/urgencias";
import { cargarMiServicio } from "@/lib/datos/quirofano/mi-servicio/carga";
import { ConmutadorMiServicio } from "@/componentes/quirofano/mi-servicio/telefono/ConmutadorMiServicio";
import { capturaDeLaPeticion, leerQuien } from "../_piso/datos";
import { CargandoPiso, MarcoPiso } from "../_piso/MarcoPiso";
import { TableroConectado } from "./TableroConectado";
import { BotonColegiada, BotonSinCierre, BotonUrgencias } from "./_mi-servicio/BotonesBarra";
import { UrgenciasDeLaGuardia } from "./_urgencias/UrgenciasDeLaGuardia";

export const metadata: Metadata = { title: "Quirófano" };

/** Lo que se lee de una vez: hasta 62 días (lo que admite la base), desde el lunes o el día 1. */
const RANGO_DIAS = 62;
const FECHA = /^\d{4}-\d{2}-\d{2}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const VISTAS: readonly VistaTablero[] = ["dia", "semana", "mes"];

/**
 * Quirófano · Mi servicio (plan técnico §4.1; quirofano-servicio.md §3–§6): la cola «Por programar»
 * (Piso, Consulta externa, Suspendidas) y el tablero Día | Semana | Mes con las salas y SOLO las
 * cirugías del servicio (las suyas en sala colegiada, aparte). Jefe y suplente programan y mueven;
 * médicos de base y residentes ven. `?vista=dia|semana|mes&fecha=AAAA-MM-DD` abre ahí.
 * `?programar=<estancia>` (el botón «Programar» del censo) abre con ese paciente de Piso tomado;
 * `?programar=<cirugía>` («Programar» o «Reprogramar» en «Solicitudes», E4D), con esa cirugía de
 * consulta externa en cola o suspendida tomada, en su pestaña.
 *
 * Día de quirófano (Q3A; quirofano-dia.md §1): la vista Día lleva su franja (tentativa o
 * publicada, «Publicar», hoja del día y hojas quirúrgicas). El tablero con arrastre sigue ahí: lo
 * que se mueve después de publicar queda marcado.
 *
 * QY (el jefe, 11 dic: «el tablero de programación es lo que debe mandar»): el tablero llena todo el
 * panel a la derecha de la barra lateral; arriba, una sola barra delgada. Abre en la semana de hoy
 * (hoy también se programa); si hoy es domingo, en la semana siguiente (la de hoy ya solo tiene hoy).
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
  const [quien, { cliente }, busqueda] = await Promise.all([
    leerQuien(),
    capturaDeLaPeticion(),
    searchParams,
  ]);
  const vistaPedida = typeof busqueda.vista === "string" ? busqueda.vista : "";
  const vista = (VISTAS as readonly string[]).includes(vistaPedida)
    ? (vistaPedida as VistaTablero)
    : undefined;
  const fechaPedida =
    typeof busqueda.fecha === "string" && FECHA.test(busqueda.fecha) ? busqueda.fecha : null;
  // «Programar» desde el censo (la estancia) o desde «Solicitudes» (la cirugía): llega tomado.
  const programar =
    typeof busqueda.programar === "string" && UUID.test(busqueda.programar)
      ? busqueda.programar.toLowerCase()
      : null;

  // «Hoy» de la unidad lo da la base; primero una lectura corta para saberlo.
  const { data: hoyBd } = await cliente.schema("app").rpc("tablero_servicio", {
    p_desde: "2000-01-01",
    p_hasta: "2000-01-01",
  });
  const hoy = (hoyBd as { hoy?: string } | null)?.hoy ?? null;
  // Las urgencias no dependen de las salas: se ven aunque el quirófano aún no esté listo.
  const urgencias = await leerUrgenciasDeLaGuardia(cliente).catch(() => null);
  if (!hoy) return <SinQuirofano quien={quien} urgencias={urgencias} />;
  const centro = fechaPedida ?? (diaSemana(hoy) === 0 ? sumarDias(hoy, 1) : hoy);
  const desde = [lunesDe(centro), inicioDeMes(centro)].sort()[0];
  const hasta = sumarDias(desde, RANGO_DIAS);
  // La huella ANTES que los datos (un cambio en medio, a lo más, pide una lectura de más).
  const { data: huella } = await cliente
    .schema("app")
    .rpc("quirofano_version", { p_desde: desde, p_hasta: hasta });
  const [
    tablero,
    piso,
    externa,
    vigencias,
    publicaciones,
    suspendidas,
    sinCierre,
    sinCodigo,
    carga,
  ] = await Promise.all([
    leerTableroServicio(cliente, desde, hasta),
    leerColaPiso(cliente),
    leerColaExterna(cliente).catch(() => []),
    leerVigenciasExterna(cliente).catch(() => null),
    // Publicar el día (Q3A): qué días del rango ya se publicaron y qué cambió después.
    leerPublicaciones(cliente, desde, hasta).catch(() => null),
    leerColaSuspendidas(cliente).catch(() => []),
    // «Sin cierre registrado» (Q3B): la lista es del jefe y su suplente.
    quien.esJefe ? leerSinCierre(cliente).catch(() => []) : Promise.resolve([]),
    // 1138: lo programado antes de pedir el código (jefe y suplente lo completan).
    quien.esJefe ? leerCirugiasSinCodigo(cliente).catch(() => []) : Promise.resolve([]),
    // «Mi servicio» por bloques en el teléfono y el plegable (S3): las salas propias.
    cargarMiServicio(cliente, { vista: vista ?? null, fecha: fechaPedida }),
  ]);
  if (!tablero || !tablero.servicio_hospital)
    return <SinQuirofano quien={quien} urgencias={urgencias} />;
  // Cerradas de un internado sin «¿Cómo sale?» (las de antes de 0964): «Falta decir cómo sale».
  // y las que ya tienen su hoja quirúrgica impresa: «Reimprimir hoja» (si no, «Imprimir hoja», 0972).
  const [sinComoSale, hojasImpresas] = await Promise.all([
    leerSinComoSale(
      cliente,
      (tablero.cirugias ?? []).filter((c) => c.estado === "realizada"),
    ).catch(() => new Set<string>()),
    leerHojasImpresas(
      cliente,
      (tablero.cirugias ?? []).filter((c) => c.estado !== "realizada").map((c) => c.cirugia_id),
    ).catch(() => new Set<string>()),
  ]);
  const botonUrgencias = urgencias ? (
    <BotonUrgencias
      zona={urgencias.zona}
      guardiaTexto={urgencias.guardiaTexto}
      urgencias={urgencias.urgencias}
      sinCerrar={urgencias.sinCerrar}
    />
  ) : null;
  return (
    <MarcoPiso activo={RUTA_QUIROFANO} quien={quien} enVivo={{ yo: null }}>
      <div className="qy-pantalla">
        <ConmutadorMiServicio
          carga={carga}
          programar={programar}
          solicitaExterna={puedeSolicitarExterna(quien.tipo)}
          urgencias={botonUrgencias}
          extrasBarra={
            <>
              <BotonSinCierre lista={sinCierre} zona={tablero.zona} />
              <BotonSinCodigo lista={sinCodigo} />
            </>
          }
        >
          <TableroConectado
            tablero={tablero}
            piso={piso}
            externa={externa}
            suspendidas={suspendidas}
            sinComoSale={[...sinComoSale]}
            hojasImpresas={[...hojasImpresas]}
            reglas={
              vigencias
                ? {
                    vigencias: vigencias.vigencias,
                    espera: vigencias.espera,
                    prolongada: vigencias.prolongada,
                  }
                : undefined
            }
            publicaciones={publicaciones}
            huella={typeof huella === "string" ? huella : null}
            fechaInicial={centro}
            vistaInicial={vista}
            solicitaExterna={puedeSolicitarExterna(quien.tipo)}
            programarInicial={programar}
            urgencias={botonUrgencias}
            extrasBarra={
              <>
                <BotonSinCierre lista={sinCierre} zona={tablero.zona} />
                <BotonSinCodigo lista={sinCodigo} />
              </>
            }
            colegiadaTelefono={quien.esJefe ? <BotonColegiada /> : null}
          />
        </ConmutadorMiServicio>
      </div>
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
