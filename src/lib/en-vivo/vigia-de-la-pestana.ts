/**
 * La única que vigila el registro de cambios en esta pestaña (fase 3): una conexión, una pregunta y un
 * reloj para todo lo que la pantalla lee, sean cuantas sean sus partes. Empieza con la primera que mira
 * y se apaga poco después de la última (con un respiro: al cambiar de pantalla sigue la misma).
 */
import { pedirRevisarSesion } from "@/lib/navegacion/sesion-cerrada";
import { sinConexionCallada } from "@/lib/navegacion/acciones";
import { leerAparte } from "@/lib/navegacion/fila";
import { alSoltarOcupacion } from "@/lib/navegacion/momento-seguro";
import {
  reabrirCambios,
  suscribirCambios,
  transporteDeCambios,
  transporteSoloSondeo,
} from "./conexion";
import type { AvisoDeCambios } from "./cursor";
import { crearVigia, type LoQueCambio, type Mirador, type Mirando, type Vigia } from "./desde";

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
/** Quien mira: de sus canales son los que están abiertos. */
let quien: string | null = null;

/** ¿Cambió el acceso de quien mira? Sus canales pueden ser otros. */
function revisarAcceso(cambios: LoQueCambio): void {
  if (cambios === "todo" || quien === null) return;
  if (cambios.some((c) => c.clase === "acceso" && c.sujeto === quien)) reabrirCambios();
}

function encender(): Encendida {
  const vigia = crearVigia({
    visible: () => document.visibilityState === "visible",
    preguntar: async (cursor) => {
      const r = (await leerAparte("cambiosDesde", { cursor }).catch(sinConexionCallada)) ?? null;
      if (r?.acceso) revisarAcceso(r.cambios);
      return r;
    },
    // La sesión se bloqueó, terminó o ya no es de aquí: la pantalla lo comprueba y sale.
    sinAcceso: () => {
      // Mientras lo comprueba ya no oye nada: sin acceso, la base no da canales.
      reabrirCambios();
      pedirRevisarSesion();
    },
  });
  const quitar = suscribirCambios(
    {
      alAviso: (a) => {
        vigia.aviso(a);
        revisarAcceso(a.cambios);
      },
      alEstado: vigia.estado,
    },
    transporte,
  );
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
  // En la computadora del piso entra otra persona sin que la conexión se haya cerrado.
  if (m.yo && quien && m.yo !== quien) reabrirCambios();
  quien = m.yo ?? quien;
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
