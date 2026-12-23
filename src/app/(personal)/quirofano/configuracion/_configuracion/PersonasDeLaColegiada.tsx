import { headers } from "next/headers";
import { EstadoVacio } from "@/componentes/ui";
import type { ClienteSupabase } from "@/lib/datos/cookies";
import { leerPanelPersonas } from "@/lib/datos/quirofano/colegiada-directorio";
import { telegramDisponible } from "@/lib/servidor/envio-codigos";
import { origenPublico } from "@/lib/servidor/origen";
import { PanelPersonas } from "./PanelPersonas";

/**
 * Personas de la colegiada (E4C), lo mismo en Configuración › Personas (jefe moderador) y en
 * /colegiada/personas (moderador sin jefatura). El directorio solo lo lee el moderador: a los demás,
 * la base les dice que no y aquí se dice en llano.
 */
export async function PersonasDeLaColegiada({ cliente }: { cliente: ClienteSupabase }) {
  const [panel, telegram] = await Promise.all([
    leerPanelPersonas(cliente, origenPublico(await headers())),
    hayTelegram(),
  ]);
  if (!panel)
    return (
      <EstadoVacio
        icono="candado"
        titulo="Las personas de la colegiada las ve el moderador"
        descripcion="El jefe dueño de la plataforma y los moderadores dan de alta a los médicos que programan y a quienes asisten."
      />
    );
  return (
    <PanelPersonas inicial={panel.directorio} hoja={panel.hoja} telegram={telegram} editable />
  );
}

/** ¿Está configurado el envío de códigos por Telegram? Si no se sabe, no se ofrece. */
async function hayTelegram(): Promise<boolean> {
  try {
    return await telegramDisponible();
  } catch {
    return false;
  }
}
