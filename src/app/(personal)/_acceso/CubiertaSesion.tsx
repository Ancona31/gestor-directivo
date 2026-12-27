"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { Boton } from "@/componentes/ui";
import { rutaDeAcceso, RUTA_DESBLOQUEAR } from "@/lib/acceso/rutas-acceso";
import { alCambiarLaRed, sinRed } from "@/lib/navegacion/sin-red";

/**
 * Lo que se ve entre que el servidor dice que la sesión se bloqueó y que llega la pantalla de
 * desbloqueo (con mala red puede tardar): nada de lo que había, ni las hojas ni la tarjeta abiertas.
 * La marca en <html> las oculta en el acto (globals.css); lo escrito sigue en su sitio debajo por si
 * la sesión resulta abierta.
 */
const MARCA = "data-sesion-cerrada";
const oyentes = new Set<() => void>();
function marcar(si: boolean) {
  if (document.documentElement.hasAttribute(MARCA) === si) return;
  document.documentElement.toggleAttribute(MARCA, si);
  for (const f of oyentes) f();
}
export const taparPantalla = () => marcar(true);
export const destaparPantalla = () => marcar(false);

export function CubiertaSesion() {
  const ruta = usePathname();
  const tapada = useSyncExternalStore(
    (f) => {
      oyentes.add(f);
      return () => oyentes.delete(f);
    },
    () => document.documentElement.hasAttribute(MARCA),
    () => false,
  );
  return tapada && !rutaDeAcceso(ruta) ? <Cubierta ruta={ruta} /> : null;
}

function Cubierta({ ruta }: { ruta: string }) {
  // Modal: si abajo quedó una hoja o la tarjeta abiertas, el botón de aquí sí responde.
  const ref = useRef<HTMLDialogElement>(null);
  const esperaRed = useSyncExternalStore(alCambiarLaRed, sinRed, () => false);
  useEffect(() => {
    const d = ref.current;
    d?.showModal();
    return () => d?.close();
  }, []);
  return createPortal(
    <dialog
      ref={ref}
      data-cubierta-sesion=""
      aria-label="Tu sesión se cerró"
      onCancel={(e) => e.preventDefault()}
      // Un segundo Esc la cierra aunque se cancele: sigue tapando.
      onClose={() => ref.current?.showModal()}
      className="fixed inset-0 m-0 h-full max-h-none w-full max-w-none flex-col items-center justify-center gap-4 border-0 bg-fondo p-gutter text-center text-texto open:flex"
    >
      <p className="text-cuerpo">
        {esperaRed
          ? "Pantalla bloqueada y sin conexión. Se revisará tu sesión en cuanto vuelva."
          : "Tu sesión se cerró. Abriendo la pantalla para volver a entrar…"}
      </p>
      {esperaRed ? null : (
        <Boton
          variante="tintado"
          onClick={() =>
            window.location.replace(`${RUTA_DESBLOQUEAR}?siguiente=${encodeURIComponent(ruta)}`)
          }
        >
          Abrir ahora
        </Boton>
      )}
    </dialog>,
    document.body,
  );
}
