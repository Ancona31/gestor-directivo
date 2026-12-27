import type { ClienteSupabase } from "@/lib/datos/cookies";
import type { EnlaceDia } from "@/lib/dominio/quirofano/mesa/enlace-dia";
import { enlaceDelDia } from "@/lib/servidor/privilegiado/enlace-del-dia";

/**
 * Tras «Cerrar colegiada» (lo llaman las dos acciones del cierre): el enlace público fijo de la colegiada
 * (1415; especificación §6.7) queda listo. Nace si nunca hubo; si el moderador lo apagó, sigue apagado. Devuelve
 * cómo está para el resumen del cierre; null: no se pudo saber. Nunca tumba el cierre: si algo falla, el moderador
 * lo hace a mano en Configuración › Colegiada.
 *
 * Hoy no se manda a nadie: lo reparte el moderador. PUNTO DE ENGANCHE para la sesión «Telegram» (encargo, no
 * construido aquí): aquí se encargaría el envío a `app.colegiada_destinatarios_enlace` (0991), con el envío
 * automático encendido (`envioAutomatico`) y la dirección (`url`), por el worker de mensajes (0010).
 * Frontera: el enlace es solo para personas del directorio; nada se envía a PHEDS ni a ningún sistema del IMSS.
 */
export async function trasCerrarColegiada(
  cliente: ClienteSupabase,
  origen: string,
): Promise<EnlaceDia | null> {
  try {
    const r = await enlaceDelDia(
      cliente,
      { que: "colegiada", accion: "al_cerrar", visto: null },
      origen,
    );
    return r.ok ? r.enlace : null;
  } catch {
    // El cierre ya quedó; el enlace se puede crear después.
    return null;
  }
}
