"use client";

import { useEffect, useRef, useState } from "react";
import { Boton } from "@/componentes/ui";

type Fila = [etiqueta: string, valor: string];

const SONDAS_ALTO = ["100vh", "100svh", "100lvh", "100dvh"] as const;
const LADOS = ["top", "right", "bottom", "left"] as const;

const px = (n: number) => `${Math.round(n * 100) / 100}`;

/** Una sonda invisible y fija: su caja dice cuánto vale una unidad o variable de CSS aquí. */
function Sonda({ nombre, estilo }: { nombre: string; estilo: React.CSSProperties }) {
  return (
    <div
      aria-hidden="true"
      data-sonda={nombre}
      style={{
        position: "fixed",
        top: 0,
        left: 0,
        width: 0,
        visibility: "hidden",
        pointerEvents: "none",
        ...estilo,
      }}
    />
  );
}

function medir(): Fila[] {
  const html = document.documentElement;
  const vv = window.visualViewport;
  const sonda = (n: string) =>
    document.querySelector<HTMLElement>(`[data-sonda="${n}"]`)?.getBoundingClientRect().height ??
    NaN;
  const estandar = window.matchMedia("(display-mode: standalone)").matches;
  const navegador = window.matchMedia("(display-mode: browser)").matches;
  const barra = document.querySelector("nav[data-fijo-abajo]")?.getBoundingClientRect();
  const filas: Fila[] = [
    ["innerWidth × innerHeight", `${innerWidth} × ${innerHeight}`],
    ["documentElement.client", `${html.clientWidth} × ${html.clientHeight}`],
    ["documento (scroll)", `${html.scrollWidth} × ${html.scrollHeight}`],
    ["scrollX, scrollY", `${px(scrollX)}, ${px(scrollY)}`],
    ["screen", `${screen.width} × ${screen.height}`],
    ["visualViewport w × h", vv ? `${px(vv.width)} × ${px(vv.height)}` : "no existe"],
    [
      "visualViewport offsetTop, offsetLeft",
      vv ? `${px(vv.offsetTop)}, ${px(vv.offsetLeft)}` : "—",
    ],
    ["visualViewport scale", vv ? px(vv.scale) : "—"],
    ...SONDAS_ALTO.map((u): Fila => [u, px(sonda(u))]),
    ...LADOS.map((l): Fila => [`safe-area-inset-${l}`, px(sonda(`zona-${l}`))]),
    ["--zona-superior", px(sonda("zona-superior"))],
    [
      "--desfase-viewport",
      getComputedStyle(html).getPropertyValue("--desfase-viewport").trim() || "(no existe)",
    ],
    ["display-mode", estandar ? "standalone" : navegador ? "browser" : "otro"],
    [
      "navigator.standalone",
      String((navigator as Navigator & { standalone?: boolean }).standalone ?? "(no existe)"),
    ],
    [
      "orientación",
      `${screen.orientation?.type ?? "—"} · ${window.matchMedia("(orientation: portrait)").matches ? "vertical" : "horizontal"}`,
    ],
    ["devicePixelRatio", px(devicePixelRatio)],
    ["data-instalada / data-ipad", `${"instalada" in html.dataset} / ${"ipad" in html.dataset}`],
    [
      "barra de pestañas (caja)",
      barra
        ? `x ${px(barra.left)} · y ${px(barra.top)} · ${px(barra.width)} × ${px(barra.height)}`
        : "no se ve (tableta o escritorio)",
    ],
    [
      "barra: hueco al fondo",
      barra ? `${px(innerHeight - barra.bottom)} (0 = pegada al fondo)` : "—",
    ],
    ["userAgent", navigator.userAgent],
  ];
  return filas;
}

export function Diagnostico() {
  const [filas, setFilas] = useState<Fila[]>([]);
  const [copiado, setCopiado] = useState<"" | "ok" | "selecciona">("");
  const texto = useRef<HTMLPreElement>(null);

  useEffect(() => {
    let cuadro = 0;
    const actualizar = () => {
      cancelAnimationFrame(cuadro);
      cuadro = requestAnimationFrame(() => setFilas(medir()));
    };
    actualizar();
    const vv = window.visualViewport;
    const eventos = ["resize", "scroll", "orientationchange", "pageshow"] as const;
    for (const e of eventos) window.addEventListener(e, actualizar, { passive: true });
    document.addEventListener("visibilitychange", actualizar);
    vv?.addEventListener("resize", actualizar);
    vv?.addEventListener("scroll", actualizar);
    // Por si el sistema cambia algo sin avisar (barra de estado, plegado a medias).
    const reloj = window.setInterval(actualizar, 1000);
    return () => {
      cancelAnimationFrame(cuadro);
      window.clearInterval(reloj);
      for (const e of eventos) window.removeEventListener(e, actualizar);
      document.removeEventListener("visibilitychange", actualizar);
      vv?.removeEventListener("resize", actualizar);
      vv?.removeEventListener("scroll", actualizar);
    };
  }, []);

  const comoTexto = () =>
    [`Diagnóstico · ${new Date().toISOString()}`, ...filas.map(([e, v]) => `${e}: ${v}`)].join(
      "\n",
    );

  const copiar = async () => {
    try {
      await navigator.clipboard.writeText(comoTexto());
      setCopiado("ok");
    } catch {
      // Sin portapapeles: se selecciona el texto para copiarlo a mano.
      const el = texto.current;
      const sel = window.getSelection();
      if (el && sel) {
        const rango = document.createRange();
        rango.selectNodeContents(el);
        sel.removeAllRanges();
        sel.addRange(rango);
      }
      setCopiado("selecciona");
    }
  };

  return (
    <div className="flex flex-col gap-4 pb-6">
      {SONDAS_ALTO.map((u) => (
        <Sonda key={u} nombre={u} estilo={{ height: u }} />
      ))}
      {LADOS.map((l) => (
        <Sonda key={l} nombre={`zona-${l}`} estilo={{ height: `env(safe-area-inset-${l}, 0px)` }} />
      ))}
      <Sonda nombre="zona-superior" estilo={{ height: "var(--zona-superior, 0px)" }} />

      <div className="flex items-center gap-3">
        <Boton onClick={copiar}>Copiar</Boton>
        <span role="status" className="text-pie text-texto-secundario">
          {copiado === "ok"
            ? "Copiado"
            : copiado === "selecciona"
              ? "No se pudo copiar: el texto quedó seleccionado"
              : ""}
        </span>
      </div>

      <dl className="flex flex-col divide-y divide-borde rounded-2xl bg-superficie">
        {filas.map(([e, v]) => (
          <div key={e} className="flex flex-col gap-0.5 px-4 py-2.5">
            <dt className="text-pie text-texto-secundario">{e}</dt>
            <dd className="text-titulo-3 font-semibold break-words tabular-nums text-texto">{v}</dd>
          </div>
        ))}
      </dl>

      <pre
        ref={texto}
        className="text-pie break-words whitespace-pre-wrap text-texto-secundario select-text"
      >
        {filas.length ? comoTexto() : ""}
      </pre>
    </div>
  );
}
