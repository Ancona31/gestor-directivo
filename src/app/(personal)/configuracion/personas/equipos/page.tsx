import type { Metadata } from "next";
import { pestanaPersonas } from "@/lib/navegacion/configuracion";
import { Dispositivos } from "../../../jefatura/dispositivos/Dispositivos";
import { leerDispositivos } from "../../../jefatura/datos";
import { PaginaDelJefe } from "../../_comun/piezas";
import { leerEsperan } from "../_personas/datos";
import { PantallaPersonas } from "../_personas/PantallaPersonas";

const PESTANA = pestanaPersonas("equipos");
export const metadata: Metadata = { title: `${PESTANA.etiqueta} · Configuración` };

/**
 * Personas y acceso › Equipos (entrega 2A): lo de Dispositivos, tal cual (la computadora del piso
 * y los equipos abiertos, cada uno con «Cerrar»). Los equipos de cada persona también están en su
 * ficha. /jefatura/dispositivos lleva aquí.
 */
export default function Pagina() {
  return (
    <PaginaDelJefe activo={PESTANA.href} titulo="Personas y acceso">
      <Contenido />
    </PaginaDelJefe>
  );
}

async function Contenido() {
  const [dispositivos, esperan] = await Promise.all([leerDispositivos(), leerEsperan()]);
  return (
    <PantallaPersonas actual="equipos" esperan={esperan}>
      <Dispositivos dispositivos={dispositivos} incrustado />
    </PantallaPersonas>
  );
}
