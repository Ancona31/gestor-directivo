import type { Metadata } from "next";
import { Suspense } from "react";
import { fechaMerida } from "@/lib/dominio/fechas";
import { RUTA_MATERIAL } from "@/lib/material/rutas";
import { CargandoPantalla, MarcoJefatura } from "../../_componentes/MarcoJefatura";
import { leerCambiosProveedor, leerEmpresas } from "../datos";
import { Proveedores } from "./Proveedores";

export const metadata: Metadata = {
  title: "Proveedores y contratos · Material de osteosíntesis",
};

/**
 * Proveedores y contratos (docs/especificacion/material-de-osteosintesis.md §3): proveedor →
 * contrato → grupos del contrato → claves con precio, y las extensiones. Solo jefe o suplente (la
 * base lo exige en cada lectura y cambio: hay precios).
 */
export default function PaginaProveedores() {
  return (
    <MarcoJefatura activo={RUTA_MATERIAL}>
      <Suspense fallback={<CargandoPantalla titulo="Proveedores y contratos" />}>
        <Contenido />
      </Suspense>
    </MarcoJefatura>
  );
}

async function Contenido() {
  const [empresas, cambios] = await Promise.all([leerEmpresas(), leerCambiosProveedor()]);
  // Solo para proponer fechas en el alta y decir «desde hoy»; la vigencia y el «hoy» que valen
  // los decide la base.
  return <Proveedores empresas={empresas} cambios={cambios} hoy={fechaMerida(new Date())} />;
}
