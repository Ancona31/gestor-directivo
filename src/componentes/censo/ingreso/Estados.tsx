"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { Boton, Esqueleto, EstadoVacio } from "@/componentes/ui";

/** Mientras llega lo necesario para abrir el embudo: la silueta de la pantalla, sin brillos de más. */
export function CargandoEmbudo() {
  return (
    <div
      role="status"
      aria-label="Cargando el ingreso…"
      className="mx-auto flex w-full max-w-[520px] flex-1 flex-col gap-3 px-5 pt-[calc(env(safe-area-inset-top)+5rem)]"
    >
      <Esqueleto forma="linea" lineas={1} className="w-28" />
      <Esqueleto forma="bloque" className="h-9 w-3/4" />
      <Esqueleto forma="bloque" className="mt-4 h-16 w-full" />
      <Esqueleto forma="bloque" className="h-16 w-full" />
      <Esqueleto forma="bloque" className="h-16 w-full" />
    </div>
  );
}

/** Falla de red o del servidor al abrir: se puede reintentar (nada se ha capturado aún). */
export function ErrorAlCargar({ mensaje }: { mensaje: string }) {
  const router = useRouter();
  const [reintentando, iniciar] = useTransition();
  return (
    <EstadoVacio
      icono="atencion"
      titulo="No se pudo abrir"
      descripcion={mensaje}
      className="mt-16"
      accion={
        <Boton
          cargando={reintentando}
          textoCargando="Reintentando…"
          onClick={() => iniciar(() => router.refresh())}
        >
          Reintentar
        </Boton>
      }
    />
  );
}

export const SESION_VENCIDA =
  "Tu sesión terminó. Lo capturado quedó guardado en este dispositivo: vuelve a abrir tu enlace y retómalo.";

/** Tras una falla al guardar: ¿fue la red o la sesión? (sin sesión, el proxy redirige). */
export async function sesionVencida(): Promise<boolean> {
  try {
    const r = await fetch(window.location.pathname, {
      method: "HEAD",
      redirect: "manual",
      cache: "no-store",
    });
    return r.type === "opaqueredirect" || r.status === 303;
  } catch {
    return false;
  }
}
