"use client";

import { Campo } from "@/componentes/ui";

/** PIN de 4 números: teclado numérico, sin autocompletar ni mostrarlo. */
export function CampoPin({
  etiqueta,
  valor,
  alCambiar,
  error,
  autoFocus,
}: {
  etiqueta: string;
  valor: string;
  alCambiar: (v: string) => void;
  error?: string | null;
  autoFocus?: boolean;
}) {
  return (
    <Campo
      etiqueta={etiqueta}
      type="password"
      inputMode="numeric"
      autoComplete="off"
      maxLength={4}
      autoFocus={autoFocus}
      value={valor}
      onChange={(e) => alCambiar(e.currentTarget.value.replace(/\D/g, "").slice(0, 4))}
      error={error}
    />
  );
}
