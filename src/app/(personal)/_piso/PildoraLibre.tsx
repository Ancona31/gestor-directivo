"use client";

/**
 * Una píldora de aviso que no se pone encima de un botón: busca lugar (lugar-libre.ts) al salir y cada vez que donde
 * está deja de servir. Mientras la pantalla se desliza no se ve, para no perseguir al dedo. Recibe su toque y no hace
 * nada con él: quien la toque para quitarla no aprieta lo de abajo.
 */
import { useLayoutEffect, useRef, type ReactNode } from "react";
import { AIRE, lugarLibre, seTocan, TAPA, type Caja } from "./lugar-libre";

const SE_TOCA =
  'button, a[href], input, select, textarea, label, summary, [role="button"], [role="switch"], [role="tab"], [role="option"], [role="menuitem"], [contenteditable="true"]';
const OTRO_AVISO = "[data-actualizando], [data-antecedente-por-guardar]";
const REVISAR_MS = 250;
const TRAS_DESLIZAR_MS = 200;
/** Sin hueco en toda la pantalla, cada cuánto se vuelve a buscar. Al deslizar se busca enseguida. */
const SIN_LUGAR_MS = 2_000;
/** Debajo hay algo que se puede tocar: peor que cualquier otra cosa que tape. */
const UN_BOTON = 9;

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
function aLaVista(x: Element): boolean {
  if (getComputedStyle(x).pointerEvents === "none") return true;
  const r = x.getBoundingClientRect();
  return [0.02, 0.5, 0.98].some((fy) =>
    [0.1, 0.5, 0.9].some((fx) => {
      const alli = document.elementFromPoint(r.left + r.width * fx, r.top + r.height * fy);
      return !!alli && (x.contains(alli) || alli.contains(x));
    }),
  );
}
const queSeTocan = (raiz: ParentNode, menos: Element) =>
  cajasDe(raiz, `${SE_TOCA}, ${OTRO_AVISO}`, menos, (x) => !x.matches(APAGADO) && aLaVista(x));

const conLetras = (e: Element) =>
  [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent?.trim());

/** ¿Hay letras debajo? Se mira en unos puntos: basta para preferir un hueco. */
function hayTexto(c: Caja): boolean {
  for (const y of [c.arriba + 4, (c.arriba + c.abajo) / 2, c.abajo - 4])
    for (let i = 0; i <= 6; i++) {
      const x = c.izquierda + ((c.derecha - c.izquierda) * i) / 6;
      const e = document.elementFromPoint(x, y);
      if (e && conLetras(e)) return true;
    }
  return false;
}

/**
 * Lo peor que tiene debajo ahora mismo, mirando solo ahí: se pregunta cada REVISAR_MS y medir toda la pantalla cada
 * vez ocupaba el procesador. Los otros avisos no reciben toques, así que no salen por punto: se miden aparte.
 */
function loDeAbajo(raiz: ParentNode, c: Caja, menos: Element): number {
  if (cajasDe(raiz, OTRO_AVISO, menos).some((b) => seTocan(c, b))) return UN_BOTON;
  let peor: number = hayTexto(c) ? TAPA.texto : TAPA.nada;
  const vistos = new Set<Element>();
  for (const y of [c.arriba + 1, (c.arriba + c.abajo) / 2, c.abajo - 1])
    for (let i = 0; i <= 12; i++) {
      const x = c.izquierda + 1 + ((c.derecha - c.izquierda - 2) * i) / 12;
      const e = document.elementFromPoint(x, y);
      if (!e || vistos.has(e) || !raiz.contains(e)) continue;
      vistos.add(e);
      const boton = e.closest(SE_TOCA);
      if (boton && !boton.matches(APAGADO)) return UN_BOTON;
      if (e.closest(TITULO)) peor = Math.max(peor, TAPA.titulo);
      else if (boton) peor = Math.max(peor, TAPA.apagado);
    }
  return peor;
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
    let buscado = 0;
    let deslizando: ReturnType<typeof setTimeout> | null = null;
    // Al medir, los puntos no cuentan al aviso: preguntar por toda la pila bajo él cuesta diez veces más.
    const poner = () => {
      if (deslizando) return;
      el.style.pointerEvents = "none";
      try {
        buscar();
      } finally {
        el.style.pointerEvents = "";
      }
    };
    const buscar = () => {
      const r = cajaDe(el.getBoundingClientRect());
      // Se queda donde está mientras no tape un botón ni algo peor que al ponerse: que no ande saltando.
      const cabe = r.arriba >= 0 && r.abajo <= window.innerHeight;
      if (el.style.visibility === "visible" && cabe) {
        if (tapaba === UN_BOTON && performance.now() - buscado < SIN_LUGAR_MS) return;
        const abajoHay = loDeAbajo(raiz, r, el);
        if (abajoHay < UN_BOTON && abajoHay <= tapaba) return;
      }
      buscado = performance.now();
      const botones = queSeTocan(raiz, el);
      const apagados = cajasDe(raiz, SE_TOCA, el, (x) => x.matches(APAGADO));
      const titulos = cajasDe(raiz, TITULO, el);
      const queTapa = (c: Caja) =>
        titulos.some((x) => seTocan(c, x))
          ? TAPA.titulo
          : apagados.some((x) => seTocan(c, x))
            ? TAPA.apagado
            : hayTexto(c)
              ? TAPA.texto
              : TAPA.nada;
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
      // En una hoja que se mueve, lo fijo cuenta desde la hoja y no desde la pantalla.
      const origen = el.parentElement!.getBoundingClientRect();
      el.style.top = `${lugar.arriba - origen.top}px`;
      el.style.left = `${lugar.izquierda - origen.left}px`;
      el.style.visibility = "visible";
      tapaba = loDeAbajo(raiz, lugar, el) === UN_BOTON ? UN_BOTON : queTapa(lugar);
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
