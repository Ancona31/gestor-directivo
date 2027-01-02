import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { EstadoVacio, Pantalla, HuecoDePildora } from "@/componentes/ui";
import { RUTA_QUIROFANO, RUTA_QUIROFANO_COLEGIADA } from "@/lib/navegacion/bloques";
import { cargarMesa } from "@/lib/datos/quirofano/mesa/carga";
import { grupoQuirofano } from "@/lib/navegacion/configuracion";
import { capturaDeLaPeticion, leerQuien } from "../../_piso/datos";
import { AlInstante } from "../../_piso/AlInstante";
import { CargandoPiso, MarcoPiso } from "../../_piso/MarcoPiso";
import { MesaConectada } from "./MesaConectada";
import "@/componentes/quirofano/mesa/mesa.css";

export const metadata: Metadata = { title: "Colegiada" };

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const texto = (v: string | string[] | undefined) => (typeof v === "string" ? v : null);

/**
 * La mesa de la colegiada desde el bloque Quirófano (P1): el jefe y su suplente de cualquier
 * servicio de la unidad (y el moderador con jefatura) ven todas las salas con lo de todos los
 * servicios; apartan en un «+» y, el moderador, lleva la junta. Los médicos de base y los residentes
 * vuelven a «Mi servicio». `?programar=<cirugía>` («Reprogramar») abre con esa tomada. `?vista=semana|dia|mes|todos|compromisos&semana=&dia=&mes=`; `desde=mi-servicio`
 * pone el regreso a «Mi servicio» en la lista de cirugías.
 */
export default function PaginaColegiadaQuirofano({
  searchParams,
}: PageProps<"/quirofano/colegiada">) {
  const cargando = (
    <MarcoPiso activo={RUTA_QUIROFANO_COLEGIADA} quien={null}>
      <CargandoPiso titulo="Colegiada" />
    </MarcoPiso>
  );
  return (
    <Suspense fallback={cargando}>
      <AlInstante modulo={RUTA_QUIROFANO_COLEGIADA} respaldo={cargando}>
        <Contenido searchParams={searchParams} />
      </AlInstante>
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
  if (!quien.esJefe) redirect(RUTA_QUIROFANO);
  const programar = texto(busqueda.programar);
  const carga = await cargarMesa(cliente, {
    vista: texto(busqueda.vista),
    semana: texto(busqueda.semana) ?? texto(busqueda.fecha),
    dia: texto(busqueda.dia),
    mes: texto(busqueda.mes),
  });
  if (!carga)
    return (
      <MarcoPiso activo={RUTA_QUIROFANO_COLEGIADA} quien={quien}>
        <Pantalla titulo="Colegiada" subtitulo="Quirófano">
          <EstadoVacio
            icono="personas"
            titulo="La colegiada aún no está lista"
            descripcion="Cuando el quirófano del hospital esté configurado, aquí verás todas las salas con lo que aparta cada servicio."
          />
        </Pantalla>
      </MarcoPiso>
    );
  return (
    <MarcoPiso activo={RUTA_QUIROFANO_COLEGIADA} quien={quien} enVivo={{ enQuirofano: carga }}>
      <div className="mesa-pantalla">
        <MesaConectada
          carga={carga}
          yo={captura.personalId}
          dentroDeLaApp
          programarInicial={programar && UUID.test(programar) ? programar.toLowerCase() : null}
          rutaConfiguracion={grupoQuirofano("colegiada").href}
          regreso={
            texto(busqueda.desde) === "mi-servicio"
              ? {
                  texto: "Mi servicio",
                  href: `${RUTA_QUIROFANO}?vista=semana&fecha=${carga.lectura.lunes}`,
                }
              : null
          }
          inicioBarra={<HuecoDePildora />}
        />
      </div>
    </MarcoPiso>
  );
}
