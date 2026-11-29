import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { Esqueleto } from "@/componentes/ui";
import { exigirSesion } from "@/lib/datos/exigir-sesion";
import { MiAcceso } from "./MiAcceso";

export const metadata: Metadata = { title: "Mi acceso · Gestor Directivo" };

/** Mi PIN, mis dispositivos y "Bloquear ahora", desde el dispositivo propio desbloqueado. */
export default function PaginaMiAcceso() {
  return (
    <main className="mx-auto flex w-full max-w-xl flex-1 flex-col gap-6 p-gutter py-8">
      <Suspense fallback={<Esqueleto forma="bloque" className="h-64 w-full" />}>
        <Contenido />
      </Suspense>
    </main>
  );
}

async function Contenido() {
  const { cliente, sesion } = await exigirSesion({ conNombre: true });
  if (!sesion.nombre_fijo) redirect("/inicio");
  const [{ data: dispositivos }, { data: estado }] = await Promise.all([
    cliente.schema("app").rpc("mis_dispositivos"),
    cliente.schema("app").rpc("fn_estado_sesion"),
  ]);
  return (
    <MiAcceso
      tienePin={Boolean(estado?.[0]?.tiene_pin)}
      dispositivos={(dispositivos ?? []).map((d) => ({
        id: d.sesion_id,
        navegador: d.navegador,
        creado: d.creado_en,
        ultimoUso: d.ultimo_uso,
        esEste: d.es_este,
      }))}
    />
  );
}
