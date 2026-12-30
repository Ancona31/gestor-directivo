"use client";

import { useEffect, useId, useRef, useState } from "react";
import { clases } from "@/componentes/ui";
import { useAdoptarValor } from "@/componentes/ui/useAdoptarValor";
import { LARGO_PIN } from "@/lib/acceso/pin";

/**
 * PIN de 6 en casillas (maqueta de Acceso): un solo campo numérico invisible encima de seis
 * círculos que se llenan. Se envía solo al sexto número (`alCompletar`): no hay botón. Al fallar,
 * la fila se sacude una vez y el mensaje se anuncia; el campo queda vacío y con el foco.
 */
export function CasillasPin({
  etiqueta,
  valor,
  alCambiar,
  alCompletar,
  mensaje,
  error = false,
  ocupado = false,
  autoFocus = true,
}: {
  etiqueta: string;
  valor: string;
  alCambiar: (v: string) => void;
  alCompletar?: (v: string) => void;
  /** Debajo de las casillas: «Comprobando…» o el error. */
  mensaje?: string | null;
  error?: boolean;
  ocupado?: boolean;
  autoFocus?: boolean;
}) {
  const id = useId();
  const campo = useRef<HTMLInputElement>(null);
  const fila = useRef<HTMLDivElement>(null);
  const [foco, setFoco] = useState(false);

  const recibir = (texto: string) => {
    const v = texto.replace(/\D/g, "").slice(0, LARGO_PIN);
    alCambiar(v);
    if (alCompletar && v.length === LARGO_PIN && v !== valor) alCompletar(v);
  };

  // Con red lenta el PIN se escribe antes de que la página responda: no se pierde.
  useAdoptarValor(campo, valor, recibir);

  // Cada error nuevo: una sacudida corta (sin ella con movimiento reducido) y el foco de vuelta.
  useEffect(() => {
    if (!error || !mensaje) return;
    campo.current?.focus();
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    fila.current?.animate?.(
      [
        { transform: "translateX(0)" },
        { transform: "translateX(-8px)" },
        { transform: "translateX(8px)" },
        { transform: "translateX(-6px)" },
        { transform: "translateX(4px)" },
        { transform: "translateX(0)" },
      ],
      { duration: 360, easing: "cubic-bezier(0.36, 0.07, 0.19, 0.97)" },
    );
  }, [error, mensaje]);

  return (
    <div className="flex flex-col items-center gap-3">
      <label htmlFor={id} className="text-subencabezado font-semibold text-texto">
        {etiqueta}
      </label>
      <div ref={fila} className="relative flex gap-3">
        {Array.from({ length: LARGO_PIN }, (_, i) => {
          const llena = i < valor.length;
          const activa = foco && !ocupado && i === Math.min(valor.length, LARGO_PIN - 1);
          return (
            <span
              key={i}
              aria-hidden="true"
              className={clases(
                "flex size-11 items-center justify-center rounded-full border-[1.5px] transition-[border-color,background-color] duration-150",
                error ? "border-rojo-texto" : activa ? "border-acento" : "border-borde-control",
                "bg-superficie",
              )}
            >
              <span
                className={clases(
                  "size-3 rounded-full bg-texto transition-transform duration-150",
                  llena ? "scale-100" : "scale-0",
                )}
              />
            </span>
          );
        })}
        <input
          ref={campo}
          id={id}
          type="password"
          inputMode="numeric"
          pattern="[0-9]*"
          autoComplete="off"
          maxLength={LARGO_PIN}
          autoFocus={autoFocus}
          disabled={ocupado}
          aria-label="PIN de 6 números"
          aria-describedby={`${id}-msg`}
          aria-invalid={error || undefined}
          value={valor}
          onFocus={() => setFoco(true)}
          onBlur={() => setFoco(false)}
          onChange={(e) => recibir(e.currentTarget.value)}
          className="absolute inset-0 size-full cursor-text appearance-none bg-transparent text-transparent caret-transparent opacity-0 outline-none"
        />
      </div>
      <p
        id={`${id}-msg`}
        role={error ? "alert" : "status"}
        aria-live="polite"
        className={clases(
          "min-h-[1.25rem] text-center text-pie",
          error ? "font-semibold text-rojo-texto" : "text-texto-secundario",
        )}
      >
        {mensaje ?? ""}
      </p>
    </div>
  );
}
