import type { Metadata } from "next";
import { Aviso } from "@/componentes/ui";
import { leerVigenciasExterna } from "@/lib/datos/quirofano/solicitud-externa";
import { RUTA_QUIROFANO } from "@/lib/navegacion/bloques";
import { grupoQuirofano } from "@/lib/navegacion/configuracion";
import { Vigencias } from "../../../quirofano/_externa/Vigencias";
import { jefeDeLaPeticion } from "../../../jefatura/datos";
import { PaginaDelJefe } from "../../_comun/piezas";
import { PantallaQuirofano } from "../_grupo";
import "@/componentes/quirofano/quirofano.css";
import "../../../quirofano/configuracion/_configuracion/configuracion.css";

const GRUPO = grupoQuirofano("vigencias");
export const metadata: Metadata = { title: `${GRUPO.etiqueta} · Configuración` };

/**
 * Quirófano › Vigencias del protocolo (Q2B): son del SERVICIO, así que no pasan por la puerta del
 * anfitrión; el jefe o su suplente las cambia (lo decide la base, `puede_editar`). El médico de base
 * las sigue viendo en solo lectura en /quirofano/configuracion/vigencias, desde Quirófano.
 */
export default function Pagina() {
  return (
    <PaginaDelJefe activo={GRUPO.href} titulo={GRUPO.etiqueta} siNoEsJefe={RUTA_QUIROFANO}>
      <Contenido />
    </PaginaDelJefe>
  );
}

async function Contenido() {
  const { cliente } = await jefeDeLaPeticion();
  const v = await leerVigenciasExterna(cliente).catch(() => null);
  return (
    <PantallaQuirofano grupo="vigencias">
      <div className="qx cq pb-10">
        {v ? (
          <Vigencias
            inicial={{ ...v.vigencias, espera: v.espera }}
            puedeEditar={v.puedeEditar}
            prolongada={v.prolongada}
            hoy={v.hoy}
            zona={v.zona}
          />
        ) : (
          <Aviso tono="error" titulo="No se pudo cargar">
            Revisa la conexión y vuelve a intentarlo.
          </Aviso>
        )}
      </div>
    </PantallaQuirofano>
  );
}
