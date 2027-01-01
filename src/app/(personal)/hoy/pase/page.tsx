import type { Metadata } from "next";
import { Suspense } from "react";
import { ProveedorReloj } from "@/componentes/RelojDelHospital";
import { Pantalla } from "@/componentes/ui";
import { leerNovedadesDelPase, leerPaseDeVisita } from "@/lib/datos/pase";
import { capturaDeLaPeticion, cargarCenso, cargarMisAsignados, leerQuien } from "../../_piso/datos";
import { ErrorCarga } from "../../_piso/Estados";
import { AlInstante } from "../../_piso/AlInstante";
import { CargandoPiso, MarcoPiso } from "../../_piso/MarcoPiso";
import { RUTA_PASE_VISITA } from "@/lib/navegacion/bloques";
import { PaseDeVisita } from "./PaseDeVisita";

export const metadata: Metadata = { title: "Pase de visita" };

/**
 * Pase de visita (propuesta pase-de-visita-modo-pendientes-y-secciones §2, V1–V4): una tarjeta
 * por paciente, cama por cama, que se desliza como galería en el teléfono y es lista más tarjeta
 * grande en la computadora. Lee el censo del día (lo mismo que la ficha) y, aparte, los vistos de
 * hoy y lo cerrado en los últimos días (`app.pase_de_visita()`, 0480: el avance del riel). Si esa
 * segunda lectura falla, el pase sirve igual: sin vistos de otros ni avance. El historial completo
 * de cada paciente lo pide la tarjeta a la vista (`historialDelPase`, en `lecturas-aparte.ts`).
 */
export default function PaginaPase({ searchParams }: PageProps<"/hoy/pase">) {
  const cargando = (
    <MarcoPiso activo={RUTA_PASE_VISITA} quien={null}>
      <CargandoPiso titulo="Pase de visita" />
    </MarcoPiso>
  );
  return (
    <Suspense fallback={cargando}>
      <AlInstante modulo="/hoy/pase" respaldo={cargando}>
        <Pase searchParams={searchParams} />
      </AlInstante>
    </Suspense>
  );
}

async function Pase({ searchParams }: Pick<PageProps<"/hoy/pase">, "searchParams">) {
  // Una sola comprobación de sesión por petición; ninguna de estas lecturas espera a otra.
  const { cliente, captura } = await capturaDeLaPeticion();
  const [quien, censo, params, asignados, lectura, novedades] = await Promise.all([
    leerQuien(),
    cargarCenso(),
    searchParams,
    // Lo asignado a quien mira (0595): la marca «para ti» de la tarjeta.
    cargarMisAsignados(),
    leerPaseDeVisita(cliente).catch(() => null),
    // Lo nuevo desde el último pase, por cama (1001); si falla, el riel sale sin el número.
    leerNovedadesDelPase(cliente).catch(() => null),
  ]);
  const paciente = typeof params.paciente === "string" ? params.paciente : null;
  const filtro = typeof params.filtro === "string" ? params.filtro : null;
  const yo = lectura?.yo ?? (captura.tipo === "jefe" ? null : (captura.personalId ?? null));
  return (
    <MarcoPiso
      activo={RUTA_PASE_VISITA}
      quien={quien}
      asignados={asignados}
      // En vivo «directo» (u4): se pone al día aunque haya una hoja abierta; el aviso de «Sin
      // conexión» lo pinta el pase en su lugar.
      enVivo={{ pantalla: "pase", modo: "directo", yo, indicador: false }}
      servicio={censo.ok ? (censo.datos.servicio?.nombre ?? null) : null}
    >
      {censo.ok ? (
        <ProveedorReloj instante={censo.datos.generadoEn} zona={censo.datos.zonaHoraria}>
          <PaseDeVisita
            censo={censo.datos}
            lectura={lectura}
            novedades={novedades}
            rol={quien.tipo ?? (quien.esJefe ? "jefe" : null)}
            esJefe={quien.esJefe}
            yo={yo}
            pacienteInicial={paciente}
            filtroPedido={filtro}
          />
        </ProveedorReloj>
      ) : (
        <Pantalla
          titulo="Pase de visita"
          volver={{ href: "/hoy", etiqueta: "Resumen", soloTelefono: true }}
        >
          <ErrorCarga mensaje={censo.error} />
        </Pantalla>
      )}
    </MarcoPiso>
  );
}
