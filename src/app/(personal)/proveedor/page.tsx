import type { Metadata } from "next";
import { Suspense } from "react";
import { Esqueleto } from "@/componentes/ui";
import { exigirGrupo } from "@/lib/datos/acceso";
import { VistaProveedor, type AvisoProveedor } from "./VistaProveedor";

export const metadata: Metadata = { title: "Proveedor" };

/**
 * La pantalla del proveedor de material (0818–0819; plan técnico de Acceso §9.2). Solo la abre una
 * sesión de ámbito 'proveedor' (el proxy manda aquí cualquier otra pantalla suya y saca de aquí a
 * todos los demás; exigirGrupo lo vuelve a comprobar). Acceso deja el saludo, su empresa, sus avisos,
 * «Mi acceso» y el hueco `[data-reservado-quirofano]`, que Quirófano reemplaza con las solicitudes
 * de material (lee `contexto.referencia` y, en la base, app.servicio_proveedor()).
 */
export default function PaginaProveedor() {
  return (
    <main className="mx-auto flex w-full max-w-xl flex-1 flex-col gap-6 p-gutter py-8">
      <Suspense fallback={<Esqueleto forma="bloque" className="h-64 w-full" />}>
        <Contenido />
      </Suspense>
    </main>
  );
}

async function Contenido() {
  const { cliente, contexto } = await exigirGrupo(["proveedor"]);
  const [avisos, claims] = await Promise.all([
    cliente.schema("app").rpc("avisos_del_proveedor"),
    cliente.auth.getClaims(),
  ]);
  // La sesión de este equipo es la del usuario anónimo (sesiones_dispositivo.id = auth.uid()).
  const este = claims.data?.claims?.sub ?? null;
  const lista: AvisoProveedor[] = (avisos.data ?? [])
    // Sin leer, y nunca el de su propia entrada en este mismo equipo.
    .filter((a) => !a.leida_en && !(a.tipo === "equipo_nuevo" && a.recurso_id === este))
    .map((a) => ({
      id: a.id,
      tipo: a.tipo,
      titulo: a.titulo,
      cuerpo: a.cuerpo,
      creado: a.creado_en,
      sesionId: a.recurso_tipo === "sesion_dispositivo" ? a.recurso_id : null,
    }));
  return <VistaProveedor nombre={contexto.nombre} empresa={contexto.empresa} avisos={lista} />;
}
