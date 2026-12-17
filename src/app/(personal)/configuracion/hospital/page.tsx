import type { Metadata } from "next";
import { FilaLista, Lista } from "@/componentes/ui";
import { RUTA_JEFATURA_ACCESOS } from "@/lib/acceso/rutas-acceso";
import { leerConfigCenso } from "@/lib/datos/jefatura/lecturas";
import { leerTipoHospital } from "@/lib/datos/tipo-hospital";
import { normalizarConfig, umbralEsperaCama } from "@/lib/dominio/censo";
import { leerTipoDelServicio } from "@/lib/dominio/tipo-hospital";
import { describirTurnos, leerConfigTurnos } from "@/lib/dominio/turnos";
import {
  NOMBRE_HORARIO_JEFATURA,
  RUTA_HORARIO_JEFATURA,
  RUTA_LOGO_MEMBRETE,
  RUTA_PARTE,
} from "@/lib/navegacion/configuracion";
import { jefeDeLaPeticion, leerConfiguracion } from "../../jefatura/datos";
import { TipoHospital } from "../../jefatura/servicio/TipoHospital";
import { PaginaDelJefe, PantallaDeConfiguracion } from "../_comun/piezas";

export const metadata: Metadata = { title: "Hospital e identidad · Configuración" };

/**
 * Hospital e identidad: logo y membrete (la pantalla de Identidad), el tipo de hospital (la misma
 * pieza que estaba en Servicio), la dirección para entrar (vive en Accesos: aquí, el camino) y el
 * horario de atención de la jefatura (antes «Turnos»). Logo, membrete y tipo de hospital: solo el
 * jefe titular (1100); el suplente los ve con candado.
 */
export default function PaginaHospital() {
  return (
    <PaginaDelJefe activo={RUTA_PARTE.hospital} titulo="Hospital e identidad">
      <Contenido />
    </PaginaDelJefe>
  );
}

async function Contenido() {
  const { cliente, jefe } = await jefeDeLaPeticion();
  const [tipo, censo, config] = await Promise.all([
    leerTipoHospital(cliente, jefe.servicioId).catch(() => leerTipoDelServicio(null)),
    leerConfigCenso({ cliente, jefe }).then(
      (datos) => datos,
      () => null,
    ),
    leerConfiguracion(),
  ]);
  const turnos = leerConfigTurnos(config?.turnos_atencion);
  return (
    <PantallaDeConfiguracion titulo="Hospital e identidad">
      <Lista titulo="Logo y membrete">
        <FilaLista
          href={RUTA_LOGO_MEMBRETE}
          icono="sello"
          colorIcono="turquesa"
          titulo="Identidad de la unidad"
          detalle="Logo, institución y unidad del censo impreso y los formatos"
        />
      </Lista>

      <TipoHospital
        actual={tipo}
        esperaHoras={umbralEsperaCama(normalizarConfig(censo))}
        titular={jefe.titular}
      />

      <Lista titulo="Entrada">
        <FilaLista
          href={RUTA_JEFATURA_ACCESOS}
          icono="llave"
          colorIcono="gris"
          titulo="Dirección para entrar"
          detalle="Está en Accesos"
        />
      </Lista>

      <Lista titulo="Jefatura">
        <FilaLista
          href={RUTA_HORARIO_JEFATURA}
          icono="reloj"
          colorIcono="indigo"
          titulo={NOMBRE_HORARIO_JEFATURA}
          detalle={turnos ? describirTurnos(turnos) : "Apagado"}
        />
      </Lista>
    </PantallaDeConfiguracion>
  );
}
