"use client";

import type { TextareaHTMLAttributes } from "react";
import {
  AYUDA_COMPLEMENTO,
  ETIQUETA_COMPLEMENTO,
  EXPLICACION_COMPLEMENTO,
  type CatalogoComplemento,
} from "@/lib/dominio/complemento";
import { Campo } from "./Campo";

export interface PropsCampoComplemento extends Omit<
  TextareaHTMLAttributes<HTMLTextAreaElement>,
  "className" | "onChange" | "value"
> {
  catalogo: CatalogoComplemento;
  value: string;
  /** El texto en una sola línea (los saltos se cambian por espacios). */
  alCambiar: (texto: string) => void;
  error?: string;
}

/**
 * El campo «Complemento» (obligatorio) que acompaña a un código CIE-10 o CIE-9, con su paréntesis
 * de qué es y por qué es obligatorio (src/lib/dominio/complemento.ts). Común a Quirófano y Piso.
 * Crece con lo escrito: un diagnóstico largo nunca se corta (regla de colisiones del teléfono).
 */
export function CampoComplemento({
  catalogo,
  value,
  alCambiar,
  error,
  ...resto
}: PropsCampoComplemento) {
  return (
    <Campo
      {...resto}
      variante="area"
      rows={resto.rows ?? 2}
      className="[&_textarea]:[field-sizing:content] [&_textarea]:resize-none"
      etiqueta={
        <>
          {ETIQUETA_COMPLEMENTO}{" "}
          <span className="font-normal" data-explicacion-complemento="">
            {EXPLICACION_COMPLEMENTO[catalogo]}
          </span>
        </>
      }
      ayuda={AYUDA_COMPLEMENTO[catalogo]}
      value={value}
      aria-required="true"
      autoComplete="off"
      error={error}
      onChange={(e) => alCambiar(e.target.value.replace(/\n/g, " "))}
    />
  );
}
