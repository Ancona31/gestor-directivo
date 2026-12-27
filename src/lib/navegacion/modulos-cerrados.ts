import type { ClaveBloque } from "./bloques";
import type { Llave } from "./llaves";

// Los módulos que cada persona dejó cerrados en la barra lateral de ESTE aparato.
//
// La llave lleva el id interno de la persona, para que en la computadora del piso cada quien
// encuentre lo suyo; se guarda solo «quirofano piso» (claves de módulo separadas por espacio): ni
// nombres ni nada de un paciente. Sin nada guardado, todo abierto.
//
// La barra llega del servidor con todo abierto y un guion junto a ella cierra lo guardado antes de
// que se pinte (React acepta lo que puso el guion). Sin dependencias de React: lo usan el guion, el
// cliente y las pruebas.

export const llaveModulos = (persona: string) =>
  `gd_barra_modulos:${persona}` as const satisfies Llave;

/** Lo guardado, ya revisado: solo módulos que existen, sin repetir. */
export function modulosCerrados(
  guardado: string | null | undefined,
  modulos: readonly string[],
): ReadonlySet<string> {
  return new Set((guardado ?? "").split(" ").filter((m) => modulos.includes(m)));
}

/** Lo que queda guardado al tocar el encabezado de `modulo`. */
export function alternarModulo(
  guardado: string | null | undefined,
  modulo: ClaveBloque,
  modulos: readonly string[],
): string {
  const cerrados = new Set(modulosCerrados(guardado, modulos));
  if (!cerrados.delete(modulo)) cerrados.add(modulo);
  return [...cerrados].sort().join(" ");
}

/** Guion que va justo después de la barra: cierra lo que esta persona dejó cerrado. */
export function guionModulos(persona: string): string {
  const llave = JSON.stringify(llaveModulos(persona)).replace(/</g, "\\u003c");
  return `(function(s){try{var v=(window.localStorage.getItem(${llave})||"").split(" "),m=s.previousElementSibling.querySelectorAll("[data-modulo]"),i;
for(i=0;i<m.length;i++)if(v.indexOf(m[i].getAttribute("data-modulo"))>-1){m[i].setAttribute("data-cerrado","");m[i].querySelector("[aria-expanded]").setAttribute("aria-expanded","false")}}catch(e){}})(document.currentScript)`;
}
