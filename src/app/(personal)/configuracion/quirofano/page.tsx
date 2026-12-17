import type { Metadata } from "next";
import { FilaLista, Lista } from "@/componentes/ui";
import { RUTA_QUIROFANO_CONFIGURACION, RUTA_VIGENCIAS_EXTERNA } from "@/lib/navegacion/bloques";
import { RUTA_PARTE } from "@/lib/navegacion/configuracion";
import { jefeDeLaPeticion } from "../../jefatura/datos";
import { PaginaDelJefe, PantallaDeConfiguracion } from "../_comun/piezas";

export const metadata: Metadata = { title: "Quirófano · Configuración" };

/**
 * Quirófano (entrega 1): índice de los ajustes del quirófano, que siguen en sus pantallas («Ajustes
 * de quirófano» del bloque). Salas, servicios y festivos son del hospital: sus pantallas deciden
 * quién los cambia (la jefatura del servicio anfitrión), como hasta hoy.
 */
export default function PaginaQuirofano() {
  return (
    <PaginaDelJefe activo={RUTA_PARTE.quirofano} titulo="Quirófano">
      <Contenido />
    </PaginaDelJefe>
  );
}

const RENGLONES = [
  {
    href: RUTA_QUIROFANO_CONFIGURACION,
    titulo: "Salas y turnos del quirófano",
    icono: "bisturi",
    color: "rosa",
  },
  {
    href: `${RUTA_QUIROFANO_CONFIGURACION}/servicios`,
    titulo: "Servicios del hospital",
    icono: "edificio",
    color: "azul",
  },
  {
    href: `${RUTA_QUIROFANO_CONFIGURACION}/festivos`,
    titulo: "Festivos",
    icono: "calendario",
    color: "rojo",
  },
  {
    href: RUTA_VIGENCIAS_EXTERNA,
    titulo: "Vigencias del protocolo",
    icono: "reloj",
    color: "gris",
  },
  {
    href: `${RUTA_QUIROFANO_CONFIGURACION}/colegiada`,
    titulo: "Junta colegiada",
    icono: "personas",
    color: "indigo",
  },
] as const;

async function Contenido() {
  await jefeDeLaPeticion();
  return (
    <PantallaDeConfiguracion titulo="Quirófano">
      <Lista>
        {RENGLONES.map((r) => (
          <FilaLista
            key={r.href}
            href={r.href}
            transicion="pestana"
            icono={r.icono}
            colorIcono={r.color}
            titulo={r.titulo}
          />
        ))}
      </Lista>
    </PantallaDeConfiguracion>
  );
}
