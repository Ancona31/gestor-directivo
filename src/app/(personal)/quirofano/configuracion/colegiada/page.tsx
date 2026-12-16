import type { Metadata } from "next";
import { EstadoVacio } from "@/componentes/ui";
import { leerEstadoColegiada } from "@/lib/datos/quirofano/colegiada";
import { leerContexto, MarcoConfiguracion, PaginaConfiguracion } from "../_configuracion/Marco";
import { ActasYEnlace } from "../_configuracion/ActasYEnlace";
import { CicloColegiada } from "../_configuracion/CicloColegiada";

export const metadata: Metadata = { title: "Colegiada · Quirófano" };

/**
 * Quirófano › Configuración › Colegiada (Q4A; maqueta quirofano-colegiada.html, `vConfig`, pestaña
 * «Colegiada»): el estado del ciclo con sus controles manuales, las juntas de la semana, la carga
 * y el cierre, y la pausa. Edita el moderador (lo decide la base); los demás jefes lo ven. Debajo
 * (E4C): el enlace público de la colegiada vigente y las actas.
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
  const estado = ctx.config?.estrenado ? await leerEstadoColegiada(ctx.cliente) : null;
  return (
    <MarcoConfiguracion
      seccion="colegiada"
      ctx={ctx}
      subtitulo="Ciclo semanal de la colegiada"
      abierta
    >
      {() =>
        estado ? (
          <>
            <CicloColegiada inicial={estado} />
            <ActasYEnlace cliente={ctx.cliente} estado={estado} />
          </>
        ) : (
          <EstadoVacio
            icono="candado"
            titulo="No se pudo abrir la colegiada"
            descripcion="Tu sesión no ve la colegiada del hospital."
          />
        )
      }
    </MarcoConfiguracion>
  );
}
