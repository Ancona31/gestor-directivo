"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, type ReactNode } from "react";
import { AlertaClinica, BurbujaIcono } from "@/componentes/ui";
import {
  etiquetaAlergias,
  textosDeAlergias,
  type AlergiasQx,
  type EstadoAlergias,
} from "@/lib/dominio/quirofano/alergias";
import { lugarLibre, renglones, zonaDeToque, type Caja } from "./acomodo";
import "./alergias.css";

/**
 * Dónde se cuelga (siempre como lo último de su texto):
 *  - `hora`: junto a la hora, en el primer renglón de la tarjeta.
 *  - `fluye`: igual, en un encabezado donde siguen etiquetas pegadas: las recorre si no estrena renglón.
 *  - `nombre`: al final del nombre, en un renglón de lista.
 *  - `titulo`: al final del nombre, en el título del detalle.
 */
type Lugar = "hora" | "fluye" | "nombre" | "titulo";

const TOQUE = 44;
const SEPARACION = 5;
/** La tarjeta, el renglón o el encabezado donde va. */
const CAJA = "button:not([data-burbuja-disparador]), a, header, [role='group']";
/** Lo que se ve y no es texto: tampoco se tapa. */
const PIEZAS = "svg, button, .ms-tag, .ms-chip-mk > i, .qt-pil";

function dibujo(estado: EstadoAlergias, etiqueta: string): ReactNode {
  if (estado === "tiene")
    return (
      <AlertaClinica
        forma="icono"
        tamano="chico"
        tipo="alergia"
        detalle={etiqueta.replace(/^Alergia: /, "")}
        sinTitulo
      />
    );
  return (
    <span role="img" aria-label={etiqueta} className="aqx-d" data-estado={estado}>
      {estado === "ninguna" ? (
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M12 3.2 19 6v5.6c0 4.4-3 7.7-7 9.2-4-1.5-7-4.8-7-9.2V6Z" />
          <path d="m9 11.8 2.2 2.2 4-4.4" />
        </svg>
      ) : estado === "sin-preguntar" ? (
        "?"
      ) : (
        "s/d"
      )}
    </span>
  );
}

// Todas miden juntas y después escriben juntas: el navegador acomoda la página una sola vez.
const pendientes = new Set<() => (() => void) | null>();
function medirJuntas(medir: () => (() => void) | null): void {
  if (!pendientes.size)
    queueMicrotask(() => {
      const tanda = [...pendientes];
      pendientes.clear();
      for (const escribir of tanda.map((f) => f())) escribir?.();
    });
  pendientes.add(medir);
}

/** Los renglones de texto y las piezas de `raiz`, sin la burbuja. */
function loQueSeVe(raiz: Element, burbuja: Element): Caja[] {
  const cajas: Caja[] = [];
  const texto = document.createTreeWalker(raiz, NodeFilter.SHOW_TEXT);
  const rango = document.createRange();
  for (let n = texto.nextNode(); n; n = texto.nextNode()) {
    if (!n.nodeValue?.trim() || burbuja.contains(n) || n.parentElement?.closest(".sr-only"))
      continue;
    rango.selectNodeContents(n);
    for (const r of rango.getClientRects()) if (r.width > 0) cajas.push(r);
  }
  for (const x of raiz.querySelectorAll(PIEZAS)) {
    if (burbuja.contains(x) || x.contains(burbuja)) continue;
    const r = x.getBoundingClientRect();
    if (r.width > 0) cajas.push(r);
  }
  return cajas;
}

/** El último renglón del texto del que cuelga. */
function finDelTexto(e: HTMLElement): DOMRect | null {
  const rango = document.createRange();
  rango.setStart(e.parentElement!, 0);
  rango.setEndBefore(e);
  return [...rango.getClientRects()].filter((r) => r.width > 0).at(-1) ?? null;
}

const px = (n: number) => `${Math.round(n * 100) / 100}px`;

/** Mide y devuelve lo que hay que escribir (null: ya está bien o no se ve). */
function acomodar(e: HTMLElement, lugar: Lugar, otraVez: () => void): (() => void) | null {
  const caja = e.parentElement?.closest<HTMLElement>(CAJA);
  const ancla = finDelTexto(e);
  const suya = e.getBoundingClientRect();
  if (!caja || !ancla || !suya.width) return null;
  const borde = caja.getBoundingClientRect();
  // La ficha se mide mientras crece al abrirse.
  const escala = borde.width / caja.offsetWidth || 1;
  const medida = { ancho: suya.width, alto: suya.height };

  if (lugar === "fluye") {
    const hora = e.parentElement!;
    const encabezado = hora.parentElement!;
    const hueco = parseFloat(getComputedStyle(encabezado).columnGap) || 0;
    const anchos = [...encabezado.children].map((x) =>
      x === hora
        ? ancla.right - hora.getBoundingClientRect().left
        : x.getBoundingClientRect().width,
    );
    const con = [anchos[0] + SEPARACION * escala + medida.ancho, ...anchos.slice(1)];
    const ancho = encabezado.getBoundingClientRect().width;
    const cabe =
      renglones(con, hueco * escala, ancho) === renglones(anchos, hueco * escala, ancho) &&
      con[0] <= ancho;
    if (cabe !== e.hasAttribute("data-fluye"))
      return () => {
        e.toggleAttribute("data-fluye", cabe);
        e.style.translate = "";
        otraVez();
      };
  }

  const fluye = e.hasAttribute("data-fluye");
  const [dx = 0, dy = 0] = (e.style.translate || "0 0").split(" ").map(parseFloat);
  const natural = { left: suya.left - dx * escala, top: suya.top - dy * escala };
  const preferido = fluye
    ? natural
    : {
        left: ancla.right + SEPARACION * escala,
        top: (ancla.top + ancla.bottom - medida.alto) / 2,
      };
  const sitio = lugarLibre(preferido, medida, borde, loQueSeVe(caja, e));
  const donde: Caja = {
    ...sitio,
    right: sitio.left + medida.ancho,
    bottom: sitio.top + medida.alto,
  };
  const otros = [...caja.querySelectorAll("button")]
    .filter((b) => !e.contains(b))
    .map((b) => b.getBoundingClientRect());
  const z = zonaDeToque(donde, borde, otros, TOQUE * escala);
  const zona = [
    donde.top - z.top,
    z.right - donde.right,
    z.bottom - donde.bottom,
    donde.left - z.left,
  ]
    .map((n) => px(-n / escala))
    .join(" ");
  const mover = `${px((sitio.left - natural.left) / escala)} ${px((sitio.top - natural.top) / escala)}`;
  if (
    e.style.translate === mover &&
    e.style.getPropertyValue("--aqx-zona") === zona &&
    e.hasAttribute("data-listo")
  )
    return null;
  return () => {
    e.style.translate = mover;
    e.style.setProperty("--aqx-zona", zona);
    e.setAttribute("data-listo", "");
  };
}

/**
 * Las alergias de una cirugía del propio servicio: la burbuja del Censo de Piso sobre su tarjeta. No
 * ocupa alto ni tapa nada (se mide contra los textos de verdad y, si choca, se mueve ella). Sin
 * `alergias` no pinta nada: es de otro servicio.
 */
export function BurbujaAlergias({
  alergias,
  lugar,
}: {
  alergias: AlergiasQx | undefined;
  lugar: Lugar;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  const seVe = alergias !== undefined;
  const pedir = useCallback(() => {
    const medir = () => (ref.current ? acomodar(ref.current, lugar, pedirOtra) : null);
    const pedirOtra = () => medirJuntas(medir);
    pedirOtra();
  }, [lugar]);
  // Con cada pintado: el nombre, las etiquetas o la hora pudieron cambiar.
  useLayoutEffect(() => {
    if (seVe) pedir();
  });
  useEffect(() => {
    const caja = ref.current?.parentElement?.closest(CAJA);
    if (!caja) return;
    let vivo = true;
    const ro = new ResizeObserver(pedir);
    ro.observe(caja);
    void document.fonts?.ready.then(() => vivo && pedir());
    return () => {
      vivo = false;
      ro.disconnect();
    };
  }, [pedir, seVe]);
  if (alergias === undefined) return null;
  const { estado, titulo, lista, texto } = textosDeAlergias(alergias);
  return (
    // La pista vacía: con el cursor en la burbuja, la de la tarjeta se quita.
    <span ref={ref} className="aqx" data-lugar={lugar} data-alergias={estado} data-mesa-pista="">
      <BurbujaIcono
        titulo={titulo}
        lista={lista}
        texto={texto}
        enTarjeta
        dentroDeControl={lugar !== "titulo"}
        className="aqx-t"
        datos={{ "data-burbuja-de": "alergia" }}
      >
        {dibujo(estado, etiquetaAlergias(alergias)!)}
      </BurbujaIcono>
    </span>
  );
}
