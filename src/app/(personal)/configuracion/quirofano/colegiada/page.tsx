import type { Metadata } from "next";
import { EstadoVacio } from "@/componentes/ui";
import { leerEstadoColegiada } from "@/lib/datos/quirofano/colegiada";
import { RUTA_QUIROFANO } from "@/lib/navegacion/bloques";
import { grupoQuirofano } from "@/lib/navegacion/configuracion";
import { ActasYEnlace } from "../../../quirofano/configuracion/_configuracion/ActasYEnlace";
import { CicloColegiada } from "../../../quirofano/configuracion/_configuracion/CicloColegiada";
import {
  leerContexto,
  MarcoConfiguracion,
} from "../../../quirofano/configuracion/_configuracion/Marco";
import { PaginaDelJefe } from "../../_comun/piezas";
import { PantallaQuirofano } from "../_grupo";

const GRUPO = grupoQuirofano("colegiada");
export const metadata: Metadata = { title: `${GRUPO.etiqueta} · Configuración` };

/**
 * Quirófano › Junta colegiada: el ciclo semanal (lo edita el moderador; lo decide la base), el
 * enlace público y las actas. Las mismas piezas de Q4A y E4C. Las personas de la colegiada y sus
 * moderadores están en Personas y acceso › Colegiada.
 */
export default function Pagina() {
  return (
    <PaginaDelJefe activo={GRUPO.href} titulo={GRUPO.etiqueta} siNoEsJefe={RUTA_QUIROFANO}>
      <Contenido />
    </PaginaDelJefe>
  );
}

async function Contenido() {
  const ctx = await leerContexto();
  const estado = ctx.config?.estrenado ? await leerEstadoColegiada(ctx.cliente) : null;
  return (
    <MarcoConfiguracion
      seccion="colegiada"
      ctx={ctx}
      subtitulo={GRUPO.etiqueta}
      abierta
      marco={(cuerpo) => <PantallaQuirofano grupo="colegiada">{cuerpo}</PantallaQuirofano>}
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
