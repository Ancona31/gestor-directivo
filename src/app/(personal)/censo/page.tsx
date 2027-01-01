import type { Metadata } from "next";
import { Suspense } from "react";
import { ProveedorReloj } from "@/componentes/RelojDelHospital";
import { Pantalla } from "@/componentes/ui";
import {
  capturaDeLaPeticion,
  cargarCenso,
  cargarEgresosDeHoy,
  cargarEstiloImpreso,
  cargarMiVistaCenso,
  cargarMisAsignados,
  leerQuien,
} from "../_piso/datos";
import { ErrorCarga } from "../_piso/Estados";
import { AlInstante } from "../_piso/AlInstante";
import { CargandoPiso, MarcoPiso } from "../_piso/MarcoPiso";
import { Censo } from "./Censo";

export const metadata: Metadata = { title: "Censo" };

/**
 * Censo del día: lista agrupada por estado en el teléfono y tabla densa en escritorio (solo la
 * cama queda fija), con búsqueda, filtros y la ficha simplificada del paciente. Piso cierra con
 * tabla y lista: las vistas Tarjetas y Tablero de la maqueta se quitaron (decisión del 1 dic). El
 * filtro «Egresos» lista los egresos desde el último corte (1376), con «Deshacer» a quien puede (1376).
 */
export default function PaginaCenso({ searchParams }: PageProps<"/censo">) {
  const cargando = (
    <MarcoPiso activo="/censo" quien={null} denso>
      <CargandoPiso titulo="Censo" />
    </MarcoPiso>
  );
  return (
    <Suspense fallback={cargando}>
      <AlInstante modulo="/censo" respaldo={cargando}>
        <ContenidoCenso searchParams={searchParams} />
      </AlInstante>
    </Suspense>
  );
}

async function ContenidoCenso({ searchParams }: Pick<PageProps<"/censo">, "searchParams">) {
  // «Egresos de hoy» (0221): una lectura aparte, en paralelo; si falla, el censo se ve igual.
  // «Mi vista» y la última pestaña (0290): otra lectura pequeña, también en paralelo.
  // El estilo del censo impreso (0360): otra lectura pequeña, en paralelo.
  const [{ captura }, quien, lectura, egresos, miVista, estiloImpreso, params, asignados] =
    await Promise.all([
      capturaDeLaPeticion(),
      leerQuien(),
      cargarCenso(),
      cargarEgresosDeHoy(),
      cargarMiVistaCenso(),
      cargarEstiloImpreso(),
      searchParams,
      // Lo asignado a quien mira (0595): la franja y la marca «para ti» del renglón.
      cargarMisAsignados(),
    ]);
  const paciente = typeof params.paciente === "string" ? params.paciente : null;
  // «Abrir» de un prioritario del tablero: la ficha en ese pendiente (a1-ver-y-asignar).
  const pendiente = typeof params.pendiente === "string" ? params.pendiente : null;
  // «Ver mis pacientes» de Hoy: solo un indicador; quién es «mío» lo decide la sesión.
  const mios = params.mios === "1";
  return (
    <MarcoPiso
      activo="/censo"
      quien={quien}
      asignados={asignados}
      enVivo={{ pantalla: "censo" }}
      servicio={lectura.ok ? (lectura.datos.servicio?.nombre ?? null) : null}
      denso
    >
      {lectura.ok ? (
        <ProveedorReloj instante={lectura.datos.generadoEn} zona={lectura.datos.zonaHoraria}>
          <Censo
            censo={lectura.datos}
            egresos={egresos}
            miVista={miVista}
            estiloImpreso={estiloImpreso}
            esJefe={quien.esJefe}
            tipo={quien.tipo ?? null}
            yo={captura.personalId}
            pacienteInicial={paciente}
            pendienteInicial={paciente ? pendiente : null}
            misPacientesInicial={mios}
          />
        </ProveedorReloj>
      ) : (
        <Pantalla titulo="Censo">
          <ErrorCarga mensaje={lectura.error} />
        </Pantalla>
      )}
    </MarcoPiso>
  );
}
