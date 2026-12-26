import type { Metadata } from "next";
import { fechaMerida } from "@/lib/dominio/fechas";
import { leerCambiosProveedor, leerEmpresas, leerZona } from "@/lib/datos/material/lecturas";
import { Proveedores } from "./Proveedores";
import { grupoMaterial, RUTA_PARTE } from "@/lib/navegacion/configuracion";
import { jefeDeLaPeticion } from "../../../jefatura/datos";
import { PaginaDelJefe } from "../../_comun/piezas";

const GRUPO = grupoMaterial("proveedores");
export const metadata: Metadata = { title: `${GRUPO.etiqueta} · Configuración` };

/**
 * Proveedores y contratos (docs/especificacion/material-de-osteosintesis.md §3): proveedor →
 * contrato → grupos del contrato → claves con precio, y las extensiones. Solo jefe o suplente (la
 * base lo exige en cada lectura y cambio: hay precios).
 */
export default function PaginaProveedores() {
  return (
    <PaginaDelJefe activo={RUTA_PARTE.material} titulo={GRUPO.etiqueta}>
      <Contenido />
    </PaginaDelJefe>
  );
}

async function Contenido() {
  const { cliente } = await jefeDeLaPeticion();
  const [empresas, cambios, zona] = await Promise.all([
    leerEmpresas(cliente),
    leerCambiosProveedor(cliente),
    leerZona(cliente),
  ]);
  // Solo para proponer fechas en el alta y decir «desde hoy»; la vigencia y el «hoy» que valen
  // los decide la base.
  return (
    <Proveedores empresas={empresas} cambios={cambios} hoy={fechaMerida(new Date())} zona={zona} />
  );
}
