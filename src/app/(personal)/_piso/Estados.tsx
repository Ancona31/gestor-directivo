"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { Aviso, Boton, clasesBoton, EstadoVacio } from "@/componentes/ui";
import { usePiso } from "./contexto";

/** No se pudo leer: dice qué pasó y deja reintentar sin recargar toda la app. */
export function ErrorCarga({ mensaje }: { mensaje: string }) {
  const router = useRouter();
  const [cargando, iniciar] = useTransition();
  return (
    <EstadoVacio
      icono="atencion"
      titulo="No se pudo cargar"
      descripcion={mensaje}
      accion={
        <Boton icono="deshacer" cargando={cargando} onClick={() => iniciar(() => router.refresh())}>
          Reintentar
        </Boton>
      }
    />
  );
}

/**
 * La sesión venció a media acción (enlace revocado, jefe que salió en otra pestaña): se dice
 * claro y se ofrece volver a entrar. Nada se pierde en silencio.
 */
export function AvisoSesionVencida({ esJefe }: { esJefe: boolean }) {
  const { sesionVencida } = usePiso();
  if (!sesionVencida) return null;
  return (
    <Aviso
      tono="atencion"
      anunciar="urgente"
      titulo="Tu sesión terminó"
      accion={
        <a
          href={esJefe ? "/entrar" : "/sin-acceso"}
          className={clasesBoton({ variante: "tintado", tamano: "compacto" })}
        >
          Volver a entrar
        </a>
      }
    >
      {esJefe
        ? "Entra de nuevo con tu correo y contraseña."
        : "Abre otra vez tu enlace personal o pídeselo a tu jefe de servicio."}
    </Aviso>
  );
}
