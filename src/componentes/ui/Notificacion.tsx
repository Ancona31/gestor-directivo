"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { clases } from "./clases";
import { Icono, type NombreIcono } from "./Icono";
import {
  animarResorte,
  prefiereMenosMovimiento,
  RESORTE_SUAVE,
  type AnimacionResorte,
} from "./resorte";

export interface PropsNotificacion {
  visible: boolean;
  alCerrar: () => void;
  titulo: ReactNode;
  mensaje?: ReactNode;
  icono?: NombreIcono;
  /** Color del ícono. */
  tono?: "acento" | "verde" | "naranja" | "rojo";
  /** Milisegundos antes de irse sola (0 = no se va sola). */
  duracion?: number;
  /** pantalla: fija arriba de la ventana · contenedor: arriba del contenedor posicionado más cercano. */
  posicion?: "pantalla" | "contenedor";
}

const tonos = {
  acento: "bg-sistema-azul",
  verde: "bg-sistema-verde",
  naranja: "bg-sistema-naranja",
  rojo: "bg-sistema-rojo",
} as const;

/**
 * Notificación tipo banner de iOS: cápsula de vidrio que baja desde arriba con
 * un resorte y vuelve a subir al irse (mismo camino). Se cierra sola, al
 * tocarla o al deslizarla hacia arriba con la rueda/teclado (Escape).
 */
export function Notificacion({
  visible,
  alCerrar,
  titulo,
  mensaje,
  icono = "campana",
  tono = "acento",
  duracion = 4000,
  posicion = "pantalla",
}: PropsNotificacion) {
  const [montada, setMontada] = useState(visible);
  const ref = useRef<HTMLDivElement>(null);
  const anim = useRef<AnimacionResorte | null>(null);
  const pos = useRef(-140);

  if (visible && !montada) setMontada(true);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const pintar = (y: number) => {
      pos.current = y;
      el.style.transform = `translate3d(-50%, ${y}%, 0) scale(${0.92 + 0.08 * Math.max(0, Math.min(1, (y + 140) / 140))})`;
      el.style.opacity = String(Math.max(0, Math.min(1, (y + 140) / 90)));
    };
    const desde = anim.current ? anim.current.detener().valor : pos.current;
    if (visible) {
      if (prefiereMenosMovimiento()) pintar(0);
      else
        anim.current = animarResorte({
          desde,
          hasta: 0,
          parametros: { amortiguacion: 0.82, respuesta: 0.42 },
          alCuadro: pintar,
          umbral: 0.2,
        });
      if (duracion > 0) {
        const t = window.setTimeout(alCerrar, duracion);
        return () => window.clearTimeout(t);
      }
    } else if (montada) {
      const fin = () => setMontada(false);
      if (prefiereMenosMovimiento()) fin();
      else
        anim.current = animarResorte({
          desde,
          hasta: -140,
          parametros: RESORTE_SUAVE,
          alCuadro: pintar,
          alTerminar: fin,
          umbral: 0.5,
        });
    }
  }, [visible, montada, duracion, alCerrar]);

  if (!montada) return null;
  return (
    <div
      ref={ref}
      role="status"
      aria-live="polite"
      onClick={alCerrar}
      onKeyDown={(e) => e.key === "Escape" && alCerrar()}
      style={{ transform: "translate3d(-50%, -140%, 0)", opacity: 0 }}
      className={clases(
        "vidrio esquina-continua left-1/2 z-50 flex w-[min(24rem,calc(100%-1.5rem))] cursor-pointer items-center gap-3 rounded-[1.6rem] px-3.5 py-3 will-change-transform",
        posicion === "pantalla"
          ? "fixed top-[max(0.5rem,env(safe-area-inset-top))]"
          : "absolute top-2",
      )}
    >
      <span
        className={clases(
          "flex size-9 shrink-0 items-center justify-center rounded-[10px] text-white",
          tonos[tono],
        )}
      >
        <Icono nombre={icono} tamano={20} grosor={2.2} />
      </span>
      <span className="flex min-w-0 flex-col">
        <span className="text-subencabezado font-semibold text-texto">{titulo}</span>
        {mensaje ? (
          <span className="text-subencabezado text-texto-secundario">{mensaje}</span>
        ) : null}
      </span>
    </div>
  );
}
