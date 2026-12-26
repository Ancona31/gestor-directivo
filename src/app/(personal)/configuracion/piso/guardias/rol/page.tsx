import type { Metadata } from "next";
import { fechaEn } from "@/lib/dominio/fechas";
import { RUTA_ROL_TRATANTE } from "@/lib/navegacion/configuracion";
import { fotosDelServicio } from "@/lib/servidor/fotos-perfil";
import { jefeDeLaPeticion, leerRol } from "../../../../jefatura/datos";
import { Rol } from "../../../../jefatura/rol/Rol";
import { PaginaDelJefe } from "../../../_comun/piezas";

export const metadata: Metadata = { title: "Rol de médico tratante · Configuración" };

/** Piso › Guardias y rol › Rol: la misma pantalla de /jefatura/rol. */
export default function PaginaRol() {
  return (
    <PaginaDelJefe activo={RUTA_ROL_TRATANTE} titulo="Rol">
      <Contenido />
    </PaginaDelJefe>
  );
}

async function Contenido() {
  const [lugares, { cliente, jefe }] = await Promise.all([leerRol(), jefeDeLaPeticion()]);
  // Fotos de perfil en un solo lote (0809).
  const fotos = await fotosDelServicio(
    cliente,
    lugares.map((l) => l.id),
  );
  return <Rol lugares={lugares} hoy={fechaEn(new Date(), jefe.zonaHoraria)} fotos={fotos} />;
}
