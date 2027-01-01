/**
 * La única que vigila el registro de cambios en esta pestaña (fase 3): una conexión, una pregunta y un
 * reloj para todo lo que la pantalla lee, sean cuantas sean sus partes. Empieza con la primera que mira
 * y se apaga poco después de la última (con un respiro: al cambiar de pantalla sigue la misma).
 */
import { pedirRevisarSesion } from "@/lib/navegacion/sesion-cerrada";
import { sinConexionCallada } from "@/lib/navegacion/acciones";
import { leerAparte } from "@/lib/navegacion/fila";
import { alSoltarOcupacion } from "@/lib/navegacion/momento-seguro";
import { suscribirCambios, transporteDeCambios, transporteSoloSondeo } from "./conexion";
import type { AvisoDeCambios } from "./cursor";
import { crearVigia, type Mirador, type Mirando, type Vigia } from "./desde";

const RESPIRO_MS = 1_000;

const transporte = () =>
  process.env.NEXT_PUBLIC_EN_VIVO === "sondeo"
    ? transporteSoloSondeo
    : transporteDeCambios(() => leerAparte("canalesDeCambios"));

interface Encendida {
  vigia: Vigia;
  apagar: () => void;
}
let encendida: Encendida | null = null;
const mirando = new Set<Mirando>();
let respiro: ReturnType<typeof setTimeout> | null = null;

function encender(): Encendida {
  const vigia = crearVigia({
    visible: () => document.visibilityState === "visible",
    preguntar: async (cursor) =>
      (await leerAparte("cambiosDesde", { cursor }).catch(sinConexionCallada)) ?? null,
    // La sesión se bloqueó, terminó o ya no es de aquí: la pantalla lo comprueba y sale.
    sinAcceso: pedirRevisarSesion,
  });
  const quitar = suscribirCambios({ alAviso: vigia.aviso, alEstado: vigia.estado }, transporte);
  // Al cerrar una hoja, el <dialog> tarda un cuadro en soltar `open`.
  const yaMismo = () => setTimeout(() => mirando.forEach((m) => m.yaMismo()), 0);
  // Un teléfono puede dormir el websocket sin que el canal se entere: al volver se pregunta.
  const alVolver = () => {
    if (document.visibilityState === "visible") vigia.revisar();
  };
  const dejarDeOir = alSoltarOcupacion(yaMismo);
  document.addEventListener("visibilitychange", alVolver);
  document.addEventListener("close", yaMismo, true);
  document.addEventListener("focusout", yaMismo, true);
  return {
    vigia,
    apagar() {
      quitar();
      vigia.cancelar();
      dejarDeOir();
      document.removeEventListener("visibilitychange", alVolver);
      document.removeEventListener("close", yaMismo, true);
      document.removeEventListener("focusout", yaMismo, true);
    },
  };
}

/** Una parte de la pantalla empieza a mirar los cambios. `dejar()` al irse. */
export function mirarCambios(m: Mirador): Mirando {
  if (respiro) clearTimeout(respiro);
  respiro = null;
  encendida ??= encender();
  const este = encendida.vigia.mirar(m);
  mirando.add(este);
  return {
    ...este,
    dejar() {
      este.dejar();
      mirando.delete(este);
      if (mirando.size || respiro) return;
      respiro = setTimeout(() => {
        respiro = null;
        encendida?.apagar();
        encendida = null;
      }, RESPIRO_MS);
    },
  };
}

/** Los avisos tal como llegan y si hay canal, por la misma conexión. */
export const oirCambios = (
  alAviso: (a: AvisoDeCambios) => void,
  alEstado: (vivo: boolean) => void,
): (() => void) => suscribirCambios({ alAviso, alEstado }, transporte);
