import type { ClienteSupabase } from "@/lib/datos/cookies";
import type { EnlaceTrasCierre } from "@/lib/dominio/quirofano/acta-colegiada";
import { enlaceDelModerador } from "@/lib/servidor/privilegiado/enlace-colegiada";

export type { EnlaceTrasCierre };

/**
 * Al cerrar la colegiada (E4C; especificación §6.7: «al cerrar la colegiada el enlace se comparte
 * solo, por correo o Telegram, a las personas del directorio»): se asegura el enlace público de
 * ese ciclo y, si «Enviar solo al cerrar» está encendido, se ENCARGA su envío.
 *
 * PUNTO DE ENGANCHE para la sesión «Telegram» (encargo, no construido aquí): esta app no habla con
 * Telegram ni con el correo. El envío real lo hace el worker de mensajes (outbox
 * `public.mensajes_salientes`, 0010) cuando la sesión de Telegram agregue:
 *   1. la plantilla `enlace_colegiada` (canales telegram y correo; variables `fecha` = lunes de la
 *      semana que cubre y `enlace` = la dirección https de la programación);
 *   2. el canal correo para personal con `correo_destino` = `colegiada_personas.correo`;
 *   3. que `encargarEnvioEnlace` encole un mensaje por destinatario y canal leyendo
 *      `app.colegiada_destinatarios_enlace(p_unidad)` (0991: personal_id, nombre, canales, correo,
 *      telegram) con la clave de idempotencia `enlace_colegiada:<ciclo>:<persona>:<canal>`.
 *      Telegram llega por el vínculo de la persona (`public.telegram_vinculos`), no por su @usuario.
 * Frontera: solo se manda el enlace a personas del directorio; nada se envía a PHEDS ni a ningún
 * sistema del IMSS.
 */
export interface EncargoEnvioEnlace {
  cicloId: string;
  url: string;
  destinatarios: number;
}

export async function encargarEnvioEnlace(
  encargo: EncargoEnvioEnlace,
): Promise<"pendiente_sesion_telegram" | "sin_destinatarios"> {
  // PUNTO DE ENGANCHE: hasta que la sesión «Telegram» lo conecte, no sale nada de aquí.
  return encargo.destinatarios > 0 ? "pendiente_sesion_telegram" : "sin_destinatarios";
}

/**
 * Tras «Cerrar colegiada» (lo llaman las dos acciones del cierre): el enlace del ciclo queda creado
 * y, con el envío automático encendido, se encarga su envío. Si el moderador lo apagó para esa
 * colegiada, sigue apagado (decidido por Ángel, 16-dic-2026; `al_cerrar`, 1007) y no se envía.
 * Devuelve la dirección para que el resumen del cierre ofrezca «Copiar enlace» y «Compartir», o
 * que está apagado para ofrecer «Encender enlace». Nunca tumba el cierre: si algo falla, el
 * moderador lo hace a mano en Configuración › Colegiada.
 */
export async function trasCerrarColegiada(
  cliente: ClienteSupabase,
  cicloId: string,
  origen: string,
): Promise<EnlaceTrasCierre> {
  try {
    const r = await enlaceDelModerador(cliente, cicloId, "al_cerrar", origen);
    if (!r.ok) return { url: null, apagado: false };
    if (r.enlace.apagado) return { url: null, apagado: true };
    if (!r.enlace.url) return { url: null, apagado: false };
    if (r.enlace.envioAutomatico)
      await encargarEnvioEnlace({
        cicloId,
        url: r.enlace.url,
        destinatarios: r.enlace.destinatarios,
      });
    return { url: r.enlace.url, apagado: false };
  } catch {
    // El cierre ya quedó; el enlace se puede crear después.
    return { url: null, apagado: false };
  }
}
