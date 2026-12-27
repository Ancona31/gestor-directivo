import type { Metadata } from "next";
import { Suspense } from "react";
import { fechaEn } from "@/lib/dominio/fechas";
import { CargandoPantalla, MarcoJefatura } from "../_componentes/MarcoJefatura";
import { fotosDelServicio } from "@/lib/servidor/fotos-perfil";
import { jefeDeLaPeticion, leerRol } from "../datos";
import { Rol } from "./Rol";

export const metadata: Metadata = { title: "Rol de médico tratante · Jefatura" };

export default function PaginaRol() {
  return (
    <MarcoJefatura activo="/jefatura/rol">
      <Suspense fallback={<CargandoPantalla titulo="Rol" />}>
        <Contenido />
      </Suspense>
    </MarcoJefatura>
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
