"use client";

import { useLayoutEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { clases } from "@/componentes/ui";
import {
  formaDelNombre,
  nombrePacienteCorto,
  type FormaDelNombre,
} from "@/lib/dominio/censo/nombre-paciente";

/** Ancho disponible: la caja de contenido del contenedor (sin relleno ni borde), con decimales. */
function anchoDisponible(contenedor: HTMLElement): number {
  const cs = getComputedStyle(contenedor);
  const px = (v: string) => Number.parseFloat(v) || 0;
  return (
    contenedor.getBoundingClientRect().width -
    px(cs.paddingLeft) -
    px(cs.paddingRight) -
    px(cs.borderLeftWidth) -
    px(cs.borderRightWidth)
  );
}

/** Un nombre en pantalla que espera su medida. */
export interface NombrePorMedir {
  el: HTMLElement;
  contenedor: HTMLElement;
  /** Con su medida: la forma que toca. */
  alMedir: (forma: FormaDelNombre) => void;
}

/**
 * Mide de una vez todos los nombres: lo que ocupa cada uno en una sola línea, completo y corto, con
 * la maquetación real del navegador (el mismo elemento, por un instante a lo ancho de su contenido,
 * sin elipsis ni límite, y con el resto del nombre a la vista o no). Todo ocurre dentro de la misma
 * tarea y se deja como estaba antes de pintar: no parpadea ni deja copias en el DOM. Mide con la
 * tipografía, el tamaño y el espaciado que de verdad se pintan (a diferencia de un `canvas`, que no
 * siempre resuelve la misma fuente que la página).
 *
 * Por tandas (leer todos, escribir todos, leer todos…): el navegador recalcula el diseño tres veces
 * en total, no dos por paciente. Mientras se mide, cada nombre conserva su alto: ni la lista se
 * encoge ni se mueve su desplazamiento.
 */
export function medirNombres(
  nombres: readonly NombrePorMedir[],
): { nombre: NombrePorMedir; forma: FormaDelNombre }[] {
  const medibles = nombres.flatMap((n) => {
    const disponible = n.el.isConnected ? anchoDisponible(n.contenedor) : 0;
    // Oculto (display: none, pestaña sin pintar): no hay medida; se repite al aparecer.
    if (!(disponible > 0)) return [];
    const resto = n.el.querySelector<HTMLElement>("[data-resto-nombre]");
    return [
      {
        nombre: n,
        el: n.el,
        resto,
        disponible,
        alto: n.el.getBoundingClientRect().height,
        estilo: n.el.style.cssText,
        claseResto: resto?.className ?? "",
      },
    ];
  });
  const ancho = (m: { el: HTMLElement }) => m.el.getBoundingClientRect().width;
  try {
    for (const m of medibles) {
      m.el.style.cssText =
        `${m.estilo};display:block;flex:none;width:max-content;max-width:none;min-width:0;` +
        `min-height:${m.alto}px;` +
        "white-space:nowrap;overflow:visible;text-overflow:clip;-webkit-line-clamp:none";
      if (m.resto) m.resto.className = "";
    }
    const completos = medibles.map(ancho);
    for (const m of medibles) if (m.resto) m.resto.className = "sr-only";
    const cortos = medibles.map((m, i) => (m.resto ? ancho(m) : completos[i]));
    return medibles.map((m, i) => ({
      nombre: m.nombre,
      forma: formaDelNombre({
        completo: completos[i],
        corto: cortos[i],
        disponible: m.disponible,
      }),
    }));
  } finally {
    for (const m of medibles) {
      m.el.style.cssText = m.estilo;
      if (m.resto) m.resto.className = m.claseResto;
    }
  }
}

// ── La tanda: los nombres que piden medida en la misma tarea se miden juntos ───
const enEspera = new Set<NombrePorMedir>();
let antesDePintar = false;

/**
 * Pide la medida. `alMontar`: el nombre se acaba de poner en pantalla y su forma tiene que quedar
 * antes del primer pintado (flushSync, en una microtarea: después de montar todos, antes de pintar).
 */
function pedirMedida(n: NombrePorMedir, alMontar: boolean) {
  if (enEspera.size === 0) queueMicrotask(medirLaTanda);
  enEspera.add(n);
  antesDePintar ||= alMontar;
}

// ── Un solo vigía para todos: con uno por nombre, cada aviso mediría por su cuenta ─
const vigilados = new Map<Element, Set<NombrePorMedir>>();
let vigia: ResizeObserver | null = null;

const volverAMedir = (contenedores: Iterable<Element>) => {
  for (const c of contenedores) for (const n of vigilados.get(c) ?? []) pedirMedida(n, false);
};
const alCargarFuentes = () => volverAMedir(vigilados.keys());

/** Vuelve a medir al cambiar el ancho de su contenedor o al cargar fuentes. Devuelve cómo dejarlo. */
function vigilar(n: NombrePorMedir): () => void {
  if (vigilados.size === 0) {
    document.fonts?.addEventListener?.("loadingdone", alCargarFuentes);
    if (typeof ResizeObserver !== "undefined")
      vigia = new ResizeObserver((entradas) => volverAMedir(entradas.map((e) => e.target)));
  }
  const suyos = vigilados.get(n.contenedor) ?? new Set();
  vigilados.set(n.contenedor, suyos.add(n));
  vigia?.observe(n.contenedor);
  return () => {
    enEspera.delete(n);
    suyos.delete(n);
    if (suyos.size) return;
    vigilados.delete(n.contenedor);
    vigia?.unobserve(n.contenedor);
    if (vigilados.size) return;
    vigia?.disconnect();
    vigia = null;
    document.fonts?.removeEventListener?.("loadingdone", alCargarFuentes);
  };
}

function medirLaTanda() {
  const tanda = [...enEspera];
  const urgente = antesDePintar;
  enEspera.clear();
  antesDePintar = false;
  const medidas = medirNombres(tanda);
  const aplicar = () => {
    for (const { nombre, forma } of medidas) nombre.alMedir(forma);
  };
  if (urgente) flushSync(aplicar);
  else aplicar();
}

/**
 * El nombre del paciente en una fila angosta (el jefe, 6 dic: en el celular el nombre se borraba
 * detrás de las insignias). Va en su propio renglón: completo si cabe; si no, «Nombre
 * PrimerApellido» (nombrePacienteCorto); si tampoco cabe en un renglón (fuentes más anchas, como
 * las de Linux en el WebKit del CI), ese corto en dos renglones partido por palabras. Solo lo que
 * ni así cabe se corta con elipsis. Lo demás del nombre sigue en el DOM, solo para el lector de
 * pantalla, y el completo queda en el título (puntero). Ver `formaDelNombre`.
 *
 * Mide contra el ancho del contenedor, no el propio: al mostrar el corto el elemento se encoge y
 * nunca volvería al completo al ensancharse la pantalla. Vuelve a medir al cambiar el nombre, el
 * ancho del contenedor (ResizeObserver) o al terminar de cargar fuentes. Sin medir (servidor,
 * primer pintado) sale el completo con elipsis, que nunca es peor que antes; ya medido lleva
 * `data-nombre-medido`.
 */
export function NombrePaciente({ nombre, className }: { nombre: string; className?: string }) {
  const limpio = nombre.trim().replace(/\s+/g, " ");
  const corto = nombrePacienteCorto(limpio);
  // Solo si el corto es el principio del nombre («Apellidos, Nombres» no se acorta: se parte).
  const resto =
    corto && corto.length < limpio.length && limpio.startsWith(corto)
      ? limpio.slice(corto.length)
      : "";
  const caja = useRef<HTMLSpanElement>(null);
  const [forma, setForma] = useState<FormaDelNombre>("completo");
  const [medido, setMedido] = useState(false);

  useLayoutEffect(() => {
    const el = caja.current;
    const contenedor = el?.parentElement;
    if (!el || !contenedor) return;
    const nombre: NombrePorMedir = {
      el,
      contenedor,
      alMedir: (f) => {
        setForma(f);
        setMedido(true);
      },
    };
    pedirMedida(nombre, true);
    const dejar = vigilar(nombre);
    let vivo = true;
    void document.fonts?.ready.then(() => vivo && pedirMedida(nombre, false));
    return () => {
      vivo = false;
      dejar();
    };
  }, [limpio, resto]);

  const conCorto = forma !== "completo" && !!resto;
  return (
    <span
      ref={caja}
      data-nombre-paciente=""
      data-nombre-forma={forma}
      data-nombre-medido={medido ? "" : undefined}
      data-nombre-corto={conCorto ? "" : undefined}
      title={limpio}
      className={clases(
        "max-w-full min-w-0",
        forma === "dos-renglones" ? "line-clamp-2 break-words" : "block truncate",
        className,
      )}
    >
      {resto ? (
        <>
          {corto}
          <span data-resto-nombre="" className={conCorto ? "sr-only" : undefined}>
            {resto}
          </span>
        </>
      ) : (
        limpio
      )}
    </span>
  );
}
