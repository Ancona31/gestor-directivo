"use client";

/**
 * Una píldora de aviso que no se pone encima de un botón: busca lugar (lugar-libre.ts) al salir y cada vez que donde
 * está deja de servir. Mientras la pantalla se desliza no se ve, para no perseguir al dedo. Recibe su toque y no hace
 * nada con él: quien la toque para quitarla no aprieta lo de abajo.
 */
import { useLayoutEffect, useRef, type ReactNode } from "react";
import { AIRE, lugarLibre, seTocan, TAPA, type Caja } from "./lugar-libre";

const SE_TOCA =
  'button, a[href], input, select, textarea, label, summary, [role="button"], [role="switch"], [role="tab"], [role="option"], [role="menuitem"], [contenteditable="true"], [data-actualizando], [data-antecedente-por-guardar]';
const REVISAR_MS = 250;
const TRAS_DESLIZAR_MS = 200;

const cajaDe = (r: DOMRect): Caja => ({
  arriba: r.top,
  abajo: r.bottom,
  izquierda: r.left,
  derecha: r.right,
});

const APAGADO = ':disabled, [aria-disabled="true"], [inert] *';
const TITULO = "h1, h2, h3";

function cajasDe(
  raiz: ParentNode,
  cual: string,
  menos: Element,
  sirve: (x: Element) => boolean = () => true,
) {
  return [...raiz.querySelectorAll(cual)]
    .filter((x) => !menos.contains(x))
    .map((x) => ({ x, r: x.getBoundingClientRect() }))
    .filter(({ r }) => r.width > 0 && r.height > 0 && r.bottom > 0 && r.top < window.innerHeight)
    .filter(({ x }) => sirve(x))
    .map(({ r }) => cajaDe(r));
}
/** Se ve algo de él: ni lo recorta su lista ni lo tapa una barra. Lo que no recibe toques cuenta como visto. */
function aLaVista(x: Element, menos: Element): boolean {
  if (getComputedStyle(x).pointerEvents === "none") return true;
  const r = x.getBoundingClientRect();
  return [0.02, 0.5, 0.98].some((fy) =>
    [0.1, 0.5, 0.9].some((fx) => {
      const alli = document
        .elementsFromPoint(r.left + r.width * fx, r.top + r.height * fy)
        .find((e) => !menos.contains(e));
      return !!alli && (x.contains(alli) || alli.contains(x));
    }),
  );
}
const queSeTocan = (raiz: ParentNode, menos: Element) =>
  cajasDe(raiz, SE_TOCA, menos, (x) => !x.matches(APAGADO) && aLaVista(x, menos));

/** ¿Hay letras debajo? Se mira en unos puntos: basta para preferir un hueco. */
function hayTexto(c: Caja, menos: Element): boolean {
  for (const y of [c.arriba + 4, (c.arriba + c.abajo) / 2, c.abajo - 4])
    for (let i = 0; i <= 6; i++) {
      const x = c.izquierda + ((c.derecha - c.izquierda) * i) / 6;
      const e = document.elementsFromPoint(x, y).find((z) => !menos.contains(z));
      if (e && [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent?.trim()))
        return true;
    }
  return false;
}

export function PildoraLibre({
  className,
  children,
  ...datos
}: {
  className: string;
  children: ReactNode;
  "data-sigue-guardando"?: string;
  "data-guardando"?: string;
}) {
  const ref = useRef<HTMLParagraphElement>(null);
  useLayoutEffect(() => {
    const el = ref.current!;
    const raiz = el.closest("dialog") ?? document;
    // Su lugar de siempre: sobre las pestañas; en una hoja, cerca de su orilla.
    const deAbajo = () => (raiz === document ? 112 : 16);
    let tapaba: number = TAPA.nada;
    let deslizando: ReturnType<typeof setTimeout> | null = null;
    const poner = () => {
      if (deslizando) return;
      const r = cajaDe(el.getBoundingClientRect());
      const botones = queSeTocan(raiz, el);
      const apagados = cajasDe(raiz, SE_TOCA, el, (x) => x.matches(APAGADO));
      const titulos = cajasDe(raiz, TITULO, el);
      const queTapa = (c: Caja) =>
        titulos.some((x) => seTocan(c, x))
          ? TAPA.titulo
          : apagados.some((x) => seTocan(c, x))
            ? TAPA.apagado
            : hayTexto(c, el)
              ? TAPA.texto
              : TAPA.nada;
      // Se queda donde está mientras no tape un botón ni algo peor que al ponerse: que no ande saltando.
      const cabe = r.arriba >= 0 && r.abajo <= window.innerHeight;
      const visible = el.style.visibility === "visible";
      if (visible && cabe && !botones.some((b) => seTocan(r, b)) && queTapa(r) <= tapaba) return;
      const ancho = r.derecha - r.izquierda;
      const izquierda = (window.innerWidth - ancho) / 2;
      const abajo = window.innerHeight - deAbajo();
      const aviso = {
        arriba: abajo - (r.abajo - r.arriba),
        abajo,
        izquierda,
        derecha: izquierda + ancho,
      };
      const en = (aire: number) =>
        lugarLibre({
          aviso,
          botones,
          aire,
          zona: {
            arriba: AIRE,
            abajo: window.innerHeight - AIRE,
            izquierda: 16,
            derecha: window.innerWidth - 16,
          },
          queTapa,
        });
      const lugar = en(AIRE) ?? en(0) ?? aviso;
      tapaba = queTapa(lugar);
      // En una hoja que se mueve, lo fijo cuenta desde la hoja y no desde la pantalla.
      const origen = el.parentElement!.getBoundingClientRect();
      el.style.top = `${lugar.arriba - origen.top}px`;
      el.style.left = `${lugar.izquierda - origen.left}px`;
      el.style.visibility = "visible";
    };
    const alDeslizar = () => {
      if (deslizando) clearTimeout(deslizando);
      el.style.visibility = "hidden";
      deslizando = setTimeout(() => {
        deslizando = null;
        poner();
      }, TRAS_DESLIZAR_MS);
    };
    poner();
    const reloj = setInterval(poner, REVISAR_MS);
    document.addEventListener("scroll", alDeslizar, true);
    window.addEventListener("resize", alDeslizar);
    return () => {
      clearInterval(reloj);
      if (deslizando) clearTimeout(deslizando);
      document.removeEventListener("scroll", alDeslizar, true);
      window.removeEventListener("resize", alDeslizar);
    };
  }, []);
  return (
    <div className="fixed inset-x-0 top-0 h-0">
      <p
        ref={ref}
        role="status"
        {...datos}
        className={`${className} pointer-events-auto fixed top-0 left-0 w-max max-w-[calc(100vw-2rem)]!`}
        style={{ visibility: "hidden" }}
      >
        {children}
      </p>
    </div>
  );
}
