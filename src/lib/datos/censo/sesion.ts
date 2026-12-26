/**
 * Quién captura en el censo. Las operaciones de este directorio reciben el cliente de la sesión
 * tal cual: la base acepta tanto el dispositivo de ámbito "personal" como el jefe con su cuenta
 * (app.exigir_captura: ámbito 'personal' o 'jefe'), así que el cliente de `exigirJefe()` sirve
 * igual que el de `exigirSesion()`. Esto es solo para que una pantalla o acción sepa, antes de
 * llamar, si quien está puede capturar, a nombre de quién y en qué zona horaria está su unidad
 * (`zonaHoraria`: de ahí la toma la acción, nunca del navegador). La barrera real es la base.
 */
import type { ClienteSupabase } from "@/lib/datos/cookies";
import {
  jefeVigente,
  sesionVigente,
  type JefeVigente,
  type SesionDispositivo,
} from "@/lib/datos/sesion";

export type SesionDeCaptura =
  | {
      tipo: "dispositivo";
      sesion: SesionDispositivo;
      servicioId: string;
      personalId: string | null;
      zonaHoraria: string;
    }
  | {
      tipo: "jefe";
      jefe: JefeVigente;
      servicioId: string;
      personalId: string;
      zonaHoraria: string;
    };

/** Dispositivo "personal" vigente o jefe con su cuenta; null si no puede capturar (quirófano, kiosko…). */
export async function sesionDeCaptura(cliente: ClienteSupabase): Promise<SesionDeCaptura | null> {
  const sesion = await sesionVigente(cliente);
  if (sesion) {
    return sesion.ambito === "personal"
      ? {
          tipo: "dispositivo",
          sesion,
          servicioId: sesion.servicio_id,
          personalId: sesion.personal_declarado_id,
          zonaHoraria: sesion.zonaHoraria,
        }
      : null;
  }
  const jefe = await jefeVigente(cliente);
  return jefe
    ? {
        tipo: "jefe",
        jefe,
        servicioId: jefe.servicioId,
        personalId: jefe.id,
        zonaHoraria: jefe.zonaHoraria,
      }
    : null;
}
