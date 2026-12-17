import type { Metadata } from "next";
import { leerContexto, MarcoConfiguracion, PaginaConfiguracion } from "../_configuracion/Marco";
import { PersonasDeLaColegiada } from "../_configuracion/PersonasDeLaColegiada";

export const metadata: Metadata = { title: "Personas · Quirófano" };

/**
 * Quirófano › Configuración › Personas de la colegiada (E4C; maqueta quirofano-colegiada.html,
 * `cfgPersonas`): un solo panel con la lista angosta y el editor ancho. Edita el moderador (lo
 * decide la base); los demás jefes ven por qué no.
 */
export default function Pagina() {
  return (
    <PaginaConfiguracion>
      <Contenido />
    </PaginaConfiguracion>
  );
}

async function Contenido() {
  const ctx = await leerContexto();
  const cuerpo = ctx.config?.estrenado ? <PersonasDeLaColegiada cliente={ctx.cliente} /> : null;
  return (
    <MarcoConfiguracion seccion="personas" ctx={ctx} subtitulo="Personas de la colegiada" abierta>
      {() => cuerpo}
    </MarcoConfiguracion>
  );
}
