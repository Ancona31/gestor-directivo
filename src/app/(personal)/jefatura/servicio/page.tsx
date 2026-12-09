import type { Metadata } from "next";
import { Suspense } from "react";
import { EstadoVacio, Pantalla } from "@/componentes/ui";
import { UMBRALES_EDITABLES } from "@/lib/dominio/configuracion";
import { CargandoPantalla, MarcoJefatura } from "../_componentes/MarcoJefatura";
import { leerTipoHospital } from "@/lib/datos/tipo-hospital";
import { leerTipoDelServicio } from "@/lib/dominio/tipo-hospital";
import type { OcupacionCruda } from "@/lib/dominio/censo";
import { cargaRealDe } from "@/lib/dominio/tablero";
import { jefeDeLaPeticion, leerConfiguracion, leerOcupacion, leerVersiones } from "../datos";
import { CensoServicio } from "./CensoServicio";
import { leerCensoServicio } from "./censo-datos";
import { Servicio } from "./Servicio";
import { TipoHospital } from "./TipoHospital";
import { RangosLaboratorio } from "./RangosLaboratorio";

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
  const [config, ocupacion, versiones, censo, tipo] = await Promise.all([
    leerConfiguracion(),
    leerOcupacion(),
    leerVersiones(nombres),
    leerCensoServicio(),
    leerTipoHospital(cliente, jefe.servicioId).catch(() => leerTipoDelServicio(null)),
  ]);
  // Rangos de laboratorio (0710): del servicio de la sesión; si no se pueden leer, los de fábrica.
  const configLabs = await cliente
    .schema("app")
    .rpc("config_labs_de_sesion")
    .then(
      (r) => (r.error ? null : r.data),
      () => null,
    );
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
      // Carga real y camas propias: la misma definición que el tablero (app.ocupacion_servicio, 0243).
      carga={ocupacion ? cargaRealDe(ocupacion as OcupacionCruda) : null}
      versiones={versiones}
      censo={<CensoServicio {...censo} esperaDelTipo={tipo.umbralUrgenciasHoras} />}
      tipo={<TipoHospital actual={tipo} esperaHoras={censo.esperaHoras} />}
      labs={<RangosLaboratorio config={configLabs} />}
    />
  );
}
