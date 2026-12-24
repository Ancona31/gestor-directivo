import { SIN_COMPROBAR, comprobar } from "@/lib/acceso/sin-comprobar";
import { clienteServidor } from "@/lib/datos/servidor";
import { jefeVigente, sesionVigente } from "@/lib/datos/sesion";
import { registrarIntento } from "@/lib/servidor/privilegiado/acceso";
import { LIMITE_LECTOR, type Dependencias } from "./cartilla";

/**
 * Dependencias reales del lector para un route handler: la sesión del usuario (RLS), el freno de
 * intentos (app.registrar_intento, con la clave secreta) y la auditoría de uso
 * (app.registrar_lectura con la sesión del usuario: queda quién, cuándo, desde qué dispositivo).
 * Solo el personal clínico (ámbito con nombre) y el jefe usan el lector, como en 0018 para el
 * tipo de archivo 'cartilla'.
 */
export async function dependenciasDelLector(): Promise<Dependencias> {
  const cliente = await clienteServidor();
  return {
    async usuario() {
      const sesion = await comprobar(sesionVigente(cliente));
      if (sesion === SIN_COMPROBAR) return sesion;
      if (sesion)
        return sesion.ambito === "personal" ? { tipo: "dispositivo", id: sesion.id } : null;
      const jefe = await comprobar(jefeVigente(cliente));
      if (jefe === SIN_COMPROBAR) return jefe;
      return jefe ? { tipo: "jefe", id: jefe.id } : null;
    },
    frenar: (clave) => registrarIntento(clave, LIMITE_LECTOR.maximo, LIMITE_LECTOR.ventanaSegundos),
    async auditar(idLectura) {
      const { error } = await cliente.schema("app").rpc("registrar_lectura", {
        objeto_tipo: "lector_cartilla",
        objeto_id: idLectura,
        accion: "ver",
      });
      if (error) throw new Error(`No se pudo registrar el uso del lector: ${error.message}`);
    },
  };
}
