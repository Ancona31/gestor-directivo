import { leerTipoHospital } from "@/lib/datos/tipo-hospital";
import { UMBRALES_EDITABLES } from "@/lib/dominio/configuracion";
import type { OcupacionCruda } from "@/lib/dominio/censo";
import { cargaRealDe } from "@/lib/dominio/tablero";
import { leerTipoDelServicio } from "@/lib/dominio/tipo-hospital";
import {
  jefeDeLaPeticion,
  leerConfiguracion,
  leerOcupacion,
  leerVersiones,
} from "../../jefatura/datos";
import { leerCensoServicio } from "../../jefatura/servicio/censo-datos";

/**
 * Lo que leía la pantalla «Servicio» (jefatura/servicio/page.tsx), ahora para los grupos de
 * Configuración › Piso: las mismas lecturas, con la sesión del jefe.
 */
export async function leerServicioDelPiso() {
  const nombres = Object.fromEntries(UMBRALES_EDITABLES.map((u) => [u.clave, u.titulo]));
  const { cliente, jefe } = await jefeDeLaPeticion();
  const [config, ocupacion, versiones, censo, tipo] = await Promise.all([
    leerConfiguracion(),
    leerOcupacion(),
    leerVersiones(nombres),
    leerCensoServicio(),
    leerTipoHospital(cliente, jefe.servicioId).catch(() => leerTipoDelServicio(null)),
  ]);
  return {
    config,
    ocupacion,
    versiones,
    censo,
    tipo,
    // Carga real y camas propias: la misma definición que el tablero (app.ocupacion_servicio, 0243).
    carga: ocupacion ? cargaRealDe(ocupacion as OcupacionCruda) : null,
  };
}

/** Rangos de laboratorio (0710): del servicio de la sesión; si no se pueden leer, los de fábrica. */
export async function leerConfigLabs() {
  const { cliente } = await jefeDeLaPeticion();
  return cliente
    .schema("app")
    .rpc("config_labs_de_sesion")
    .then(
      (r) => (r.error ? null : r.data),
      () => null,
    );
}
