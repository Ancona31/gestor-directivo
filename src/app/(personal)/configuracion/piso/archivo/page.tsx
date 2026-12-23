import type { Metadata } from "next";
import { FilaLista, Lista } from "@/componentes/ui";
import { RUTA_CENSOS_ANTERIORES } from "@/lib/dominio/historial-censos";
import { grupoPiso } from "@/lib/navegacion/configuracion";
import { jefeDeLaPeticion } from "../../../jefatura/datos";
import { CensoServicio } from "../../../jefatura/servicio/CensoServicio";
import { leerCensoServicio } from "../../../jefatura/servicio/censo-datos";
import { CandadoTitular, PaginaDelJefe, PantallaDeConfiguracion } from "../../_comun/piezas";

const GRUPO = grupoPiso("archivo");
export const metadata: Metadata = { title: `${GRUPO.etiqueta} · Configuración` };

/**
 * Piso › Archivo: espacio de adjuntos, límite del archivo de censos y el camino a los censos
 * anteriores. Depurar sigue siendo solo del jefe titular (app.fn_depurar_censos): el suplente lo
 * ve con candado.
 */
export default function PaginaArchivo() {
  return (
    <PaginaDelJefe activo={GRUPO.href} titulo={GRUPO.etiqueta}>
      <Contenido />
    </PaginaDelJefe>
  );
}

async function Contenido() {
  const [{ jefe }, censo] = await Promise.all([jefeDeLaPeticion(), leerCensoServicio()]);
  return (
    <PantallaDeConfiguracion titulo={GRUPO.etiqueta}>
      <CensoServicio {...censo} grupo="archivo" />
      <Lista titulo="Censos anteriores">
        <FilaLista
          href={RUTA_CENSOS_ANTERIORES}
          icono="calendario"
          colorIcono="gris"
          titulo="Censos anteriores"
          detalle="Ver, exportar y depurar los meses viejos"
        />
        {jefe.titular ? null : (
          <FilaLista
            icono="basura"
            colorIcono="gris"
            titulo="Depurar censos anteriores"
            accesorio={<CandadoTitular />}
          />
        )}
      </Lista>
    </PantallaDeConfiguracion>
  );
}
