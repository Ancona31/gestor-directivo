import type { Metadata } from "next";
import { Suspense } from "react";
import { EstadoVacio, Pantalla } from "@/componentes/ui";
import { UMBRALES_EDITABLES } from "@/lib/dominio/configuracion";
import { CargandoPantalla, MarcoJefatura } from "../_componentes/MarcoJefatura";
import { leerTipoHospital } from "@/lib/datos/tipo-hospital";
import { leerTipoDelServicio } from "@/lib/dominio/tipo-hospital";
import { leerCensoCrudo } from "@/lib/datos/censo";
import { cargaRealDelCenso } from "@/lib/dominio/tablero";
import { jefeDeLaPeticion, leerConfiguracion, leerOcupacion, leerVersiones } from "../datos";
import { CensoServicio } from "./CensoServicio";
import { leerCensoServicio } from "./censo-datos";
import { Servicio } from "./Servicio";
import { TipoHospital } from "./TipoHospital";

export const metadata: Metadata = { title: "Servicio · Jefatura" };

export default function PaginaServicio() {
  return (
    <MarcoJefatura activo="/jefatura/servicio">
      <Suspense fallback={<CargandoPantalla titulo="Servicio" />}>
        <Contenido />
      </Suspense>
    </MarcoJefatura>
  );
}

async function Contenido() {
  const nombres = Object.fromEntries(UMBRALES_EDITABLES.map((u) => [u.clave, u.titulo]));
  const { cliente, jefe } = await jefeDeLaPeticion();
  const [config, ocupacion, versiones, censo, tipo, crudo] = await Promise.all([
    leerConfiguracion(),
    leerOcupacion(),
    leerVersiones(nombres),
    leerCensoServicio(),
    leerTipoHospital(cliente, jefe.servicioId).catch(() => leerTipoDelServicio(null)),
    // Carga real y camas propias: el mismo cálculo que el tablero (si falla, solo la ocupación).
    leerCensoCrudo(cliente).catch(() => null),
  ]);
  if (!config) {
    return (
      <Pantalla titulo="Servicio">
        <EstadoVacio
          icono="ajustes"
          titulo="El servicio aún no tiene configuración"
          descripcion="La crea el administrador al dar de alta el servicio."
        />
      </Pantalla>
    );
  }
  return (
    <Servicio
      config={{
        version: config.version,
        camas: config.camas_censables,
        umbrales: config.umbrales,
        quirofano: config.quirofano,
      }}
      ocupacion={ocupacion}
      carga={
        crudo ? cargaRealDelCenso(crudo.pacientes, crudo.ocupacion?.camas_censables ?? null) : null
      }
      versiones={versiones}
      censo={<CensoServicio {...censo} esperaDelTipo={tipo.umbralUrgenciasHoras} />}
      tipo={<TipoHospital actual={tipo} esperaHoras={censo.esperaHoras} />}
    />
  );
}
