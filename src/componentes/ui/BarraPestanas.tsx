"use client";

import { useRouter } from "next/navigation";
import { useEffect, useLayoutEffect, useRef, type PointerEvent as EventoPuntero } from "react";
import { clases } from "./clases";
import { Icono } from "./Icono";
import type { DestinoNavegacion } from "./MarcoApp";
import { navegarConTransicion } from "./navegacion-transicion";
import { elastico, proyectar, Resorte, RESORTES } from "./resorte";

/** Dónde iba la lente (y a qué velocidad) en la pantalla anterior: persiste entre pantallas del cliente. */
let ultimaLente: { x: number; v: number } | null = null;

export interface PropsBarraPestanas {
  destinos: DestinoNavegacion[];
  activo: string;
}

/**
 * 9A · Barra de pestañas como píldora flotante de vidrio, separada del borde,
 * con una lente que se desliza hasta la pestaña elegida y se estira según su
 * velocidad (resorte 0.74 · 0.42 s). Al tocar la barra la lente se hincha un
 * poco; se puede arrastrar de lado y, al soltar, cae en la pestaña hacia la que
 * iba (inercia proyectada). Al cambiar de pantalla la lente sale de donde
 * estaba: la posición anterior se recuerda entre pantallas.
 * Teclado: Tab llega a cada pestaña; flechas izquierda y derecha cambian.
 */
export function BarraPestanas({ destinos, activo }: PropsBarraPestanas) {
  const router = useRouter();
  const barra = useRef<HTMLUListElement>(null);
  const lente = useRef<HTMLLIElement>(null);
  const n = destinos.length;
  const indiceActivo = Math.max(
    0,
    destinos.findIndex((d) => d.href === activo),
  );
  const estado = useRef({ x: indiceActivo, presion: 0, v: 0 });
  const resorteX = useRef<Resorte | null>(null);
  const resorteP = useRef<Resorte | null>(null);

  const pintar = () => {
    const l = lente.current;
    if (!l) return;
    const { x, presion, v } = estado.current;
    ultimaLente = { x, v };
    const estirar = Math.min(0.3, Math.abs(v) * 0.045);
    l.style.transform = `translate3d(${(x * 100).toFixed(3)}%, 0, 0) scale(${(1 + estirar + presion * 0.12).toFixed(4)}, ${(1 - estirar * 0.35 + presion * 0.12).toFixed(4)})`;
  };
  const rx = () =>
    (resorteX.current ??= new Resorte(indiceActivo, RESORTES.pestanas, (x, r) => {
      estado.current.x = x;
      estado.current.v = r.v;
      pintar();
    }));
  const rp = () =>
    (resorteP.current ??= new Resorte(0, RESORTES.pestanasPresion, (p) => {
      estado.current.presion = p;
      pintar();
    }));

  // Al montar: si venimos de otra pestaña, la lente viaja desde ella.
  useLayoutEffect(() => {
    const r = rx();
    const previa = ultimaLente;
    if (previa && Math.abs(previa.x - indiceActivo) > 0.001) {
      r.fijar(previa.x);
      r.ir(indiceActivo, { ...RESORTES.pestanas, velocidad: previa.v });
    } else r.fijar(indiceActivo);
    // Solo al montar o si cambia la pestaña activa.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [indiceActivo]);

  useEffect(
    () => () => {
      resorteX.current?.detener();
      resorteP.current?.detener();
    },
    [],
  );

  function ir(i: number, velocidad?: number) {
    const r = rx();
    r.ir(i, { ...RESORTES.pestanas, velocidad });
    if (i === indiceActivo) return;
    const d = destinos[i];
    navegarConTransicion(() => router.push(d.href), d.transicion ?? "pestana", d.href);
  }

  // Arrastre lateral de la lente (umbral 6 px).
  const gesto = useRef<{
    id: number;
    x0: number;
    y0: number;
    i0: number;
    tomado: boolean;
    muestras: { x: number; t: number }[];
  } | null>(null);
  const anchoPestana = () => ((barra.current?.offsetWidth ?? 320) - 10) / n;

  function alPresionar(e: EventoPuntero<HTMLUListElement>) {
    if (e.button > 0) return;
    rp().ir(1, RESORTES.pestanasPresion);
    gesto.current = {
      id: e.pointerId,
      x0: e.clientX,
      y0: e.clientY,
      i0: rx().x,
      tomado: false,
      muestras: [],
    };
  }
  function alMover(e: EventoPuntero<HTMLUListElement>) {
    const g = gesto.current;
    if (!g || g.id !== e.pointerId) return;
    const dx = e.clientX - g.x0;
    if (!g.tomado) {
      if (Math.abs(dx) < 6 || Math.abs(dx) < Math.abs(e.clientY - g.y0)) return;
      g.tomado = true;
      g.x0 = e.clientX;
      rx().detener();
      g.i0 = rx().x;
      e.currentTarget.setPointerCapture(e.pointerId);
    }
    g.muestras.push({ x: e.clientX, t: performance.now() });
    if (g.muestras.length > 8) g.muestras.shift();
    let nx = g.i0 + (e.clientX - g.x0) / anchoPestana();
    if (nx < 0) nx = -elastico(-nx, 1, 0.3);
    if (nx > n - 1) nx = n - 1 + elastico(nx - (n - 1), 1, 0.3);
    estado.current.v = 0;
    rx().fijar(nx);
  }
  function alSoltar(e: EventoPuntero<HTMLUListElement>) {
    rp().ir(0, RESORTES.pestanasSoltar);
    const g = gesto.current;
    gesto.current = null;
    if (!g?.tomado || g.id !== e.pointerId) return;
    const tragar = (ev: MouseEvent) => {
      ev.stopPropagation();
      ev.preventDefault();
    };
    document.addEventListener("click", tragar, { capture: true, once: true });
    window.setTimeout(() => document.removeEventListener("click", tragar, { capture: true }), 60);
    const m = g.muestras;
    const dt = m.length > 1 ? (m[m.length - 1].t - m[0].t) / 1000 : 0;
    const vx = dt > 0 ? (m[m.length - 1].x - m[0].x) / dt : 0;
    const w = anchoPestana();
    const destino = Math.max(0, Math.min(n - 1, Math.round(rx().x + proyectar(vx, 0.99) / w)));
    ir(destino, vx / w);
  }

  return (
    <nav
      aria-label="Secciones"
      data-fijo-abajo=""
      className="borde-pestanas fixed inset-x-0 bottom-0 z-30 pr-[max(0.875rem,env(safe-area-inset-right))] pb-[max(0.875rem,env(safe-area-inset-bottom))] pl-[max(0.875rem,env(safe-area-inset-left))] md:hidden"
    >
      <ul
        ref={barra}
        role="list"
        style={{
          viewTransitionName: "barra-pestanas",
          gridTemplateColumns: `repeat(${n}, minmax(0, 1fr))`,
        }}
        onPointerDown={alPresionar}
        onPointerMove={alMover}
        onPointerUp={alSoltar}
        onPointerCancel={alSoltar}
        className="vidrio vidrio-pestanas mx-auto grid h-[62px] max-w-md touch-none list-none rounded-full p-[5px]"
      >
        <li
          ref={lente}
          role="presentation"
          aria-hidden="true"
          style={{
            width: `calc((100% - 10px) / ${n})`,
            transform: `translate3d(${indiceActivo * 100}%, 0, 0)`,
          }}
          className="absolute top-[5px] bottom-[5px] left-[5px] z-0 rounded-full bg-[color-mix(in_srgb,var(--vidrio-base)_30%,transparent)] shadow-[inset_0_1px_1px_var(--vidrio-borde-alto),inset_0_-1px_1px_var(--vidrio-borde-bajo),0_0_0_0.5px_var(--vidrio-canto),0_2px_8px_var(--sombra-1)] will-change-transform"
        />
        {destinos.map((d, i) => {
          const actual = i === indiceActivo;
          return (
            <li key={d.href} className="relative z-10 flex">
              <a
                href={d.href}
                aria-current={actual ? "page" : undefined}
                onClick={(e) => {
                  if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
                  e.preventDefault();
                  ir(i);
                }}
                onKeyDown={(e) => {
                  if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
                  e.preventDefault();
                  const j = (i + (e.key === "ArrowRight" ? 1 : n - 1)) % n;
                  ir(j);
                }}
                className={clases(
                  "texto-sobre-vidrio flex flex-1 flex-col items-center justify-center gap-0.5 rounded-full text-center text-[0.65625rem]/[0.8125rem] font-semibold tracking-normal select-none",
                  actual ? "text-acento" : "text-texto",
                )}
              >
                <Icono nombre={d.icono} tamano={24} grosor={actual ? 2.1 : 1.9} />
                {d.etiquetaCorta ?? d.etiqueta}
              </a>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
