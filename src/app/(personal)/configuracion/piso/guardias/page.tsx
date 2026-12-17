import type { Metadata } from "next";
import { FilaLista, Lista } from "@/componentes/ui";
import {
  grupoPiso,
  RUTA_GUARDIAS_RESIDENTES,
  RUTA_ROL_TRATANTE,
} from "@/lib/navegacion/configuracion";
import { leerGuardias, leerRol } from "../../../jefatura/datos";
import { CensoServicio } from "../../../jefatura/servicio/CensoServicio";
import { leerCensoServicio } from "../../../jefatura/servicio/censo-datos";
import { PaginaDelJefe, PantallaDeConfiguracion } from "../../_comun/piezas";

const GRUPO = grupoPiso("guardias");
export const metadata: Metadata = { title: `${GRUPO.etiqueta} · Configuración` };

/**
 * Piso › Guardias y rol: las guardias de los residentes y el rol de médico tratante (sus pantallas
 * de siempre, un toque más adentro) y la hora de corte de la entrega de guardia.
 */
export default function PaginaGuardiasYRol() {
  return (
    <PaginaDelJefe activo={GRUPO.href} titulo={GRUPO.etiqueta}>
      <Contenido />
    </PaginaDelJefe>
  );
}

async function Contenido() {
  const [guardias, rol, censo] = await Promise.all([
    leerGuardias(1),
    leerRol(),
    leerCensoServicio(),
  ]);
  const guardiaHoy = guardias.calendario[0]?.guardia?.nombre;
  const sigue = rol.find((r) => r.siguiente);
  return (
    <PantallaDeConfiguracion titulo={GRUPO.etiqueta}>
      <Lista>
        <FilaLista
          href={RUTA_GUARDIAS_RESIDENTES}
          icono="reloj-arena"
          colorIcono="indigo"
          titulo="Guardias de residentes"
          detalle={
            guardiaHoy
              ? `Hoy: Guardia ${guardiaHoy}`
              : guardias.catalogo.length
                ? "Sin rotación"
                : "Sin configurar"
          }
        />
        <FilaLista
          href={RUTA_ROL_TRATANTE}
          icono="calendario"
          colorIcono="indigo"
          titulo="Rol de médico tratante"
          detalle={sigue ? `Sigue: ${sigue.nombre}` : "Nadie disponible en el rol"}
        />
      </Lista>
      <CensoServicio {...censo} grupo="guardias" />
    </PantallaDeConfiguracion>
  );
}
