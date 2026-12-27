import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Aviso, Pantalla } from "@/componentes/ui";
import { leerVigenciasExterna } from "@/lib/datos/quirofano/solicitud-externa";
import {
  puedeSolicitarExterna,
  RUTA_QUIROFANO,
  RUTA_VIGENCIAS_EXTERNA,
} from "@/lib/navegacion/bloques";
import { grupoQuirofano } from "@/lib/navegacion/configuracion";
import { capturaDeLaPeticion, leerQuien } from "../../../_piso/datos";
import { MarcoPiso } from "../../../_piso/MarcoPiso";
import { Vigencias } from "../../_externa/Vigencias";
import { PaginaConfiguracion, Pestanas } from "../_configuracion/Marco";
import "@/componentes/quirofano/quirofano.css";
import "../_configuracion/configuracion.css";

export const metadata: Metadata = { title: "Vigencias · Quirófano" };

/**
 * Quirófano › Configuración › Vigencias (Q2B en la pantalla de Q1P; el jefe, desde la entrega 2A
 * de la Configuración, en Configuración › Quirófano › Vigencias del protocolo): cuánto vale cada estudio del
 * protocolo de consulta externa y el semáforo de espera. Son del SERVICIO, así que no pasa por la
 * puerta del anfitrión: el jefe o su suplente de cualquier servicio las cambia aquí, con las demás
 * pestañas de Configuración; el médico de base las ve en solo lectura en esta misma ruta (sin
 * pestañas: no entra a lo demás). Quien puede cambiarlas lo decide la base (`puede_editar`). El
 * residente y la computadora del piso no las tienen en su barra y, por la URL, vuelven a «Mi servicio».
 */
export default function Pagina() {
  return (
    <PaginaConfiguracion>
      <Contenido />
    </PaginaConfiguracion>
  );
}

async function Contenido() {
  const [{ cliente }, quien] = await Promise.all([capturaDeLaPeticion(), leerQuien()]);
  if (!quien.esJefe && !puedeSolicitarExterna(quien.tipo)) redirect(RUTA_QUIROFANO);
  // El jefe y su suplente las cambian en Configuración › Quirófano (entrega 2A); aquí queda la
  // vista de solo lectura del médico de base.
  if (quien.esJefe) redirect(grupoQuirofano("vigencias").href);
  const v = await leerVigenciasExterna(cliente).catch(() => null);
  const cuerpo = v ? (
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
  );
  return (
    <MarcoPiso activo={RUTA_VIGENCIAS_EXTERNA} quien={quien}>
      {quien.esJefe ? (
        <Pantalla
          titulo="Configuración"
          subtitulo="Vigencias del servicio"
          ancho="amplio"
          encabezado={<Pestanas seccion="vigencias" />}
        >
          <div className="qx cq">{cuerpo}</div>
        </Pantalla>
      ) : (
        <Pantalla
          titulo="Vigencias"
          subtitulo="Cuánto vale cada estudio del protocolo de consulta externa"
          volver={{ href: RUTA_QUIROFANO, etiqueta: "Mi servicio", soloTelefono: true }}
        >
          {cuerpo}
        </Pantalla>
      )}
    </MarcoPiso>
  );
}
