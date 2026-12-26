// Barra lateral plegable (tableta y computadora; el teléfono sigue con sus pestañas).
//
// Plegada queda una tira angosta solo con íconos. Cómo arranca, de fábrica:
//   - ancho angosto (768–1023 px, iPad vertical): plegada.
//   - ancho amplio (≥ 1024 px, iPad horizontal y computadora): abierta.
// Lo que la persona elige se recuerda en ESTE aparato (localStorage), con una clave por ancho para
// que lo del iPad vertical no pise lo del horizontal.
//
// Se resuelve con dos atributos en <html> (data-barra-angosta, data-barra-amplia) que pone el guion
// del <head> antes del primer pintado; sin atributo manda lo de fábrica por media query. El CSS
// (globals.css: --ancho-barra-lateral, --reserva-barra-lateral y la variante `plegada:`) hace el
// resto: sin estado de React para el aspecto, así no hay parpadeo ni desajuste al hidratar.
// Sin dependencias de React: lo usan el guion del <head>, el cliente y las pruebas.

import type { Llave } from "./llaves";

export type AnchoBarra = "angosta" | "amplia";
export type EstadoBarra = "plegada" | "abierta";

export const CLAVES_BARRA = {
  angosta: "gd_barra_angosta",
  amplia: "gd_barra_amplia",
} as const satisfies Record<AnchoBarra, Llave>;

export const ATRIBUTOS_BARRA: Record<AnchoBarra, string> = {
  angosta: "data-barra-angosta",
  amplia: "data-barra-amplia",
};

/** Desde aquí la barra arranca abierta (lg de Tailwind, 1024 px). */
export const CONSULTA_AMPLIA = "(min-width: 64rem)";

export const DE_FABRICA: Record<AnchoBarra, EstadoBarra> = {
  angosta: "plegada",
  amplia: "abierta",
};

export function esEstadoBarra(v: unknown): v is EstadoBarra {
  return v === "plegada" || v === "abierta";
}

/** Lo guardado si es válido; si no, lo de fábrica para ese ancho. */
export function estadoBarra(ancho: AnchoBarra, guardado: string | null | undefined): EstadoBarra {
  return esEstadoBarra(guardado) ? guardado : DE_FABRICA[ancho];
}

/**
 * Pliega o despliega la barra en `ancho` sobre la raíz (<html>) y lo intenta recordar. El cambio
 * visible es el atributo, que se pone siempre ANTES de guardar: si el almacenamiento falla o está
 * bloqueado (ventana privada, app instalada sin permiso), la barra cambia igual y solo no se
 * recuerda.
 */
export function alternarEnRaiz(
  raiz: Pick<Element, "getAttribute" | "setAttribute">,
  ancho: AnchoBarra,
  almacen: () => Pick<Storage, "setItem">,
): EstadoBarra {
  const nuevo: EstadoBarra =
    estadoBarra(ancho, raiz.getAttribute(ATRIBUTOS_BARRA[ancho])) === "plegada"
      ? "abierta"
      : "plegada";
  raiz.setAttribute(ATRIBUTOS_BARRA[ancho], nuevo);
  try {
    almacen().setItem(CLAVES_BARRA[ancho], nuevo);
  } catch {
    // Sin almacenamiento: vale mientras dure la página.
  }
  return nuevo;
}

/**
 * Guion del <head>: copia lo guardado a los atributos de <html> antes del primer pintado, y marca
 * `data-instalada` en la app instalada y `data-ipad` en un iPad (franja superior del sistema,
 * globals.css).
 */
export function guionBarraLateral(): string {
  const d = JSON.stringify({
    c: [CLAVES_BARRA.angosta, CLAVES_BARRA.amplia],
    a: [ATRIBUTOS_BARRA.angosta, ATRIBUTOS_BARRA.amplia],
  });
  return `(function(){try{var D=${d},h=document.documentElement,i,v;
for(i=0;i<2;i++){v=null;try{v=window.localStorage.getItem(D.c[i])}catch(e){}
if(v==="plegada"||v==="abierta")h.setAttribute(D.a[i],v)}
if(navigator.standalone===true||matchMedia("(display-mode: standalone)").matches)h.setAttribute("data-instalada","");
if(/iPad/.test(navigator.userAgent)||(/Macintosh/.test(navigator.userAgent)&&navigator.maxTouchPoints>1))h.setAttribute("data-ipad","")}catch(e){}})()`;
}
