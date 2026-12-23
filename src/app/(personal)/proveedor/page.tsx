import type { Metadata } from "next";
import { Suspense } from "react";
import { Esqueleto } from "@/componentes/ui";
import { exigirGrupo } from "@/lib/datos/acceso";
import { leerPaginaDelProveedor } from "@/lib/datos/material/proveedor";
import { leerAvisosDelProveedor } from "@/lib/datos/proveedor";
import { confirmarMaterial } from "./acciones";
import { VistaProveedor } from "./VistaProveedor";

export const metadata: Metadata = { title: "Proveedor" };

/**
 * La página del proveedor de material (docs/especificacion/origen/proveedor-de-material.md; maqueta
 * docs/maquetas/material-completo.html). Solo la abre una sesión de ámbito 'proveedor' (el proxy manda
 * aquí cualquier otra pantalla suya y saca de aquí a todos los demás; exigirGrupo lo vuelve a
 * comprobar). Qué ve y qué puede contestar lo decide la base, por su empresa (1342 y 1346).
 */
export default function PaginaProveedor() {
  return (
    <main className="prv">
      <Suspense fallback={<Esqueleto forma="bloque" className="h-64 w-full" />}>
        <Contenido />
      </Suspense>
    </main>
  );
}

async function Contenido() {
  const { cliente, contexto } = await exigirGrupo(["proveedor"]);
  const [avisos, pagina] = await Promise.all([
    leerAvisosDelProveedor(cliente),
    leerPaginaDelProveedor(cliente),
  ]);
  return (
    <VistaProveedor
      nombre={contexto.nombre}
      empresa={contexto.empresa}
      avisos={avisos}
      pagina={pagina}
      confirmar={confirmarMaterial}
    />
  );
}
