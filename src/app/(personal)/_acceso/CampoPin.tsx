"use client";

import { Campo } from "@/componentes/ui";

/**
 * PIN de números: teclado numérico, sin autocompletar ni mostrarlo. El largo es el del PIN que se
 * pide: 6 el personal (0802); el de la cuenta del jefe es de 4 (0597, por omisión) o de 6 (0821). Con `alCompletar`,
 * se envía solo al escribir el último número (menos toques): no hace falta un botón.
 */
export function CampoPin({
  etiqueta,
  valor,
  alCambiar,
  alCompletar,
  error,
  ayuda,
  autoFocus,
  largo = 4,
}: {
  etiqueta: string;
  valor: string;
  alCambiar: (v: string) => void;
  alCompletar?: (v: string) => void;
  error?: string | null;
  ayuda?: string;
  autoFocus?: boolean;
  largo?: number;
}) {
  return (
    <Campo
      etiqueta={etiqueta}
      type="password"
      inputMode="numeric"
      autoComplete="off"
      maxLength={largo}
      autoFocus={autoFocus}
      value={valor}
      onChange={(e) => {
        const v = e.currentTarget.value.replace(/\D/g, "").slice(0, largo);
        alCambiar(v);
        if (alCompletar && v.length === largo && v !== valor) alCompletar(v);
      }}
      ayuda={ayuda}
      error={error}
    />
  );
}
