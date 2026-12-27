import type { Metadata } from "next";
import { Suspense } from "react";
import { CalendarioServicio } from "@/componentes/calendario/servicio/CalendarioServicio";
import { ProveedorReloj } from "@/componentes/RelojDelHospital";
import { clasesBoton, EstadoVacio, Icono, Pantalla } from "@/componentes/ui";
import { puedeCambiarFestivos } from "@/lib/datos/agenda-captura";
import { leerCalendario } from "@/lib/datos/agenda-calendario";
import { leerZonaDeLaUnidad } from "@/lib/datos/censo/zona";
import { fechaValida, periodoDeLectura, vistaValida } from "@/lib/dominio/agenda-calendario";
import { fechaEnZona } from "@/lib/dominio/fechas";
import { RUTA_CALENDARIO } from "@/lib/navegacion/bloques";
import { capturaDeLaPeticion, leerQuien } from "../_piso/datos";
import { CargandoPiso, MarcoPiso } from "../_piso/MarcoPiso";

export const metadata: Metadata = { title: "Calendario" };

/**
 * Administrativo · Calendario del servicio (fase 11): guardias, cirugías, ausencias, eventos y
 * festivos en Día, Semana y Mes. Lo ve todo el servicio; de una ausencia ajena, los demás solo ven
 * «ausente» (la base no les manda el motivo). Abre en el mes de hoy;
 * `?vista=dia|semana|mes&fecha=AAAA-MM-DD` abre ahí.
 */
export default function PaginaCalendario({ searchParams }: PageProps<"/administrativo">) {
  return (
    <Suspense
      fallback={
        <MarcoPiso activo={RUTA_CALENDARIO} quien={null}>
          <CargandoPiso titulo="Calendario" />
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
  const zona = await leerZonaDeLaUnidad(cliente).catch(() => null);
  const instante = new Date();
  const fecha = fechaValida(busqueda.fecha) ?? (zona && fechaEnZona(instante, zona));
  const periodo = fecha && periodoDeLectura(fecha);
  const [calendario, puedeFestivos] = await Promise.all([
    periodo && leerCalendario(cliente, periodo.desde, periodo.hasta),
    quien.esJefe && puedeCambiarFestivos(cliente),
  ]);
  if (!calendario || !fecha || !zona)
    return (
      <MarcoPiso activo={RUTA_CALENDARIO} quien={quien}>
        <Pantalla titulo="Calendario">
          <EstadoVacio
            icono="calendario"
            titulo="No se pudo leer el calendario"
            descripcion="Revisa la conexión e intenta de nuevo."
            accion={
              <a href={RUTA_CALENDARIO} className={clasesBoton({ variante: "secundario" })}>
                <Icono nombre="repetir" tamano={18} />
                Reintentar
              </a>
            }
          />
        </Pantalla>
      </MarcoPiso>
    );
  return (
    <MarcoPiso
      activo={RUTA_CALENDARIO}
      quien={quien}
      enVivo={{ enQuirofano: { cirugias: calendario.quirofano?.cirugias ?? [] } }}
    >
      <ProveedorReloj instante={instante.toISOString()} zona={zona}>
        <CalendarioServicio
          calendario={calendario}
          esJefe={quien.esJefe}
          puedeFestivos={puedeFestivos}
          vistaInicial={vistaValida(busqueda.vista) ?? "mes"}
          fechaInicial={fecha}
        />
      </ProveedorReloj>
    </MarcoPiso>
  );
}
