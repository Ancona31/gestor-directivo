"use client";

import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent as EventoTeclado,
  type MouseEvent as EventoRaton,
  type PointerEvent as EventoPuntero,
  type ReactNode,
} from "react";
import { clases } from "./clases";
import {
  anclaVisible,
  posicionarBurbuja,
  RETARDO_BURBUJA_MS,
  siguienteEstado,
  type EstadoBurbuja,
  type EventoBurbuja,
} from "./burbuja-logica";

export interface PropsBurbujaIcono {
  /** Título corto: «Le falta», «Grave», «Alergia»… */
  titulo: string;
  /** Lista limpia («hemoglobina», «tiempo de protrombina»…); se lee separada por « · ». */
  lista?: readonly string[];
  /** Texto en lugar de la lista (o además de ella). */
  texto?: ReactNode;
  /** El ícono. */
  children: ReactNode;
  /**
   * El ícono va dentro de otro control (la fila del teléfono es un botón): el disparador no puede
   * ser otro botón. Se abre igual con toque o cursor; para el teclado, la descripción queda en la
   * fila (aria-describedby del control de afuera, con `idDescripcion`).
   */
  dentroDeControl?: boolean;
  /** Milisegundos con el cursor encima antes de asomar. Por omisión, 500. */
  retardo?: number;
  /**
   * Va sobre una tarjeta que se toca y se arrastra (Quirófano): abre hacia arriba si cabe, el toque de
   * fuera solo la cierra (no abre lo que haya debajo), se quita al arrastrar, Escape no cierra además la
   * ficha y la lista no parte un renglón antes del punto. Sin esto, todo queda como en el censo.
   */
  enTarjeta?: boolean;
  className?: string;
  /** Atributos de datos para las pruebas («data-burbuja-de="falta"»…). */
  datos?: Record<`data-${string}`, string>;
}

const ARRASTRANDO = "data-ms-arrastrando";
const arrastrando = () => document.body.hasAttribute(ARRASTRANDO);

/** El clic del toque que cerró la burbuja no llega a nada más. Vale hasta el siguiente toque. */
function soloCierra(): void {
  let reloj = 0;
  const quitar = () => {
    window.clearTimeout(reloj);
    window.removeEventListener("click", parar, true);
    window.removeEventListener("pointerdown", quitar, true);
    window.removeEventListener("pointerup", esperar, true);
    window.removeEventListener("pointercancel", esperar, true);
  };
  const parar = (e: MouseEvent) => {
    e.preventDefault();
    e.stopImmediatePropagation();
    quitar();
  };
  const esperar = () => {
    reloj = window.setTimeout(quitar, 350);
  };
  window.addEventListener("click", parar, true);
  window.addEventListener("pointerdown", quitar, true);
  window.addEventListener("pointerup", esperar, true);
  window.addEventListener("pointercancel", esperar, true);
}

/**
 * Burbuja de los íconos de alerta y estado del censo (entrevista del 2 dic, punto 32), en lugar del
 * `title` del navegador: con el diseño de Argus, aparece a medio segundo de dejar el cursor encima
 * y con un clic o un toque en el ícono queda FIJA hasta tocar fuera o pulsar Esc. El clic en el
 * ícono no hace nada más (no abre la ficha ni el cambio de estado: eso es del chip).
 *
 * Accesible: el foco del teclado la abre (y la cierra al irse), el ícono la describe con
 * `aria-describedby` (role="tooltip"), Esc la cierra. Se coloca debajo de la fila (o encima si no
 * cabe), sin taparla, recorrida en los bordes de la ventana; sigue al ícono al desplazar y se
 * cierra si el ícono sale de la vista. Vive en la capa superior (Popover API): ninguna tabla con
 * desplazamiento la recorta. Con «reducir movimiento» solo funde.
 */
export function BurbujaIcono({
  titulo,
  lista,
  texto,
  children,
  dentroDeControl = false,
  retardo = RETARDO_BURBUJA_MS,
  enTarjeta = false,
  className,
  datos,
}: PropsBurbujaIcono) {
  const id = useId();
  const [estado, setEstado] = useState<EstadoBurbuja>("cerrada");
  const disparador = useRef<HTMLElement | null>(null);
  const burbuja = useRef<HTMLSpanElement>(null);
  const temporizador = useRef<number | null>(null);
  const salida = useRef<number | null>(null);
  const abierta = estado !== "cerrada";

  const limpiar = () => {
    if (temporizador.current !== null) window.clearTimeout(temporizador.current);
    if (salida.current !== null) window.clearTimeout(salida.current);
    temporizador.current = null;
    salida.current = null;
  };
  const enviar = useCallback((evento: EventoBurbuja) => {
    setEstado((e) => siguienteEstado(e, evento));
  }, []);

  // Colocarla (antes de pintar) y seguir al ícono al desplazar o cambiar el tamaño de la ventana.
  const colocar = useCallback(() => {
    const a = disparador.current;
    const b = burbuja.current;
    if (!a || !b) return;
    const ancla = a.getBoundingClientRect();
    const ventana = { ancho: window.innerWidth, alto: window.innerHeight };
    if (!anclaVisible(ancla, ventana)) {
      enviar("cerrar");
      return;
    }
    const fila = (a.closest("tr, li, [data-burbuja-fila]") ?? a).getBoundingClientRect();
    const p = posicionarBurbuja(
      ancla,
      fila,
      { ancho: b.offsetWidth, alto: b.offsetHeight },
      ventana,
      { haciaArriba: enTarjeta },
    );
    b.style.left = `${Math.round(p.left)}px`;
    b.style.top = `${Math.round(p.top)}px`;
    b.style.transformOrigin = `${Math.round(p.flecha)}px ${p.lado === "abajo" ? "0" : "100%"}`;
    b.dataset.lado = p.lado;
  }, [enviar, enTarjeta]);

  useLayoutEffect(() => {
    const b = burbuja.current;
    if (!b) return;
    try {
      const enCapa = b.matches(":popover-open");
      if (abierta && !enCapa) b.showPopover?.();
      if (!abierta && enCapa) b.hidePopover?.();
    } catch {
      /* sin Popover API: queda como capa fija normal */
    }
    if (abierta) colocar();
  }, [abierta, colocar]);

  useEffect(() => {
    if (!abierta) return;
    let cuadro = 0;
    const seguir = () => {
      cancelAnimationFrame(cuadro);
      cuadro = requestAnimationFrame(() => {
        const a = disparador.current;
        // Dentro de un calendario que se desplaza, el ícono puede quedar tapado por lo fijo.
        if (enTarjeta && a) {
          const r = a.getBoundingClientRect();
          const encima = document.elementFromPoint((r.left + r.right) / 2, (r.top + r.bottom) / 2);
          if (encima && !a.contains(encima) && !burbuja.current?.contains(encima))
            return enviar("cerrar");
        }
        colocar();
      });
    };
    const fuera = (e: PointerEvent) => {
      const t = e.target as Node;
      if (disparador.current?.contains(t) || burbuja.current?.contains(t)) return;
      // La que solo asomó por el cursor no gasta el clic.
      if (enTarjeta && burbuja.current?.dataset.estado === "fija") soloCierra();
      enviar("cerrar");
    };
    const tecla = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (enTarjeta) e.preventDefault();
        e.stopPropagation();
        enviar("cerrar");
      }
    };
    const arrastre = enTarjeta
      ? new MutationObserver(() => arrastrando() && enviar("cerrar"))
      : null;
    arrastre?.observe(document.body, { attributeFilter: [ARRASTRANDO] });
    window.addEventListener("scroll", seguir, { capture: true, passive: true });
    window.addEventListener("resize", seguir);
    document.addEventListener("pointerdown", fuera, { capture: true });
    document.addEventListener("keydown", tecla, { capture: true });
    return () => {
      cancelAnimationFrame(cuadro);
      arrastre?.disconnect();
      window.removeEventListener("scroll", seguir, { capture: true });
      window.removeEventListener("resize", seguir);
      document.removeEventListener("pointerdown", fuera, { capture: true });
      document.removeEventListener("keydown", tecla, { capture: true });
    };
  }, [abierta, colocar, enviar, enTarjeta]);

  useEffect(() => () => limpiar(), []);

  const alEntrar = (e: EventoPuntero) => {
    // Solo el cursor asoma la burbuja; el dedo la abre con el toque.
    if (e.pointerType === "touch") return;
    if (salida.current !== null) window.clearTimeout(salida.current);
    salida.current = null;
    if (abierta || temporizador.current !== null) return;
    temporizador.current = window.setTimeout(() => {
      temporizador.current = null;
      if (!enTarjeta || !arrastrando()) enviar("asomar");
    }, retardo);
  };
  const alSalir = (e: EventoPuntero) => {
    if (e.pointerType === "touch") return;
    if (temporizador.current !== null) window.clearTimeout(temporizador.current);
    temporizador.current = null;
    // Un respiro para pasar del ícono a la burbuja sin que se vaya (se puede leer con el cursor).
    salida.current = window.setTimeout(() => {
      salida.current = null;
      enviar("salir");
    }, 120);
  };
  const alTocar = (e: EventoRaton) => {
    // Ni la ficha ni el cambio de estado: el toque en el ícono es solo para la burbuja.
    e.preventDefault();
    e.stopPropagation();
    limpiar();
    enviar("tocar");
  };
  const alEnfocar = (e: React.FocusEvent<HTMLElement>) => {
    let teclado = true;
    try {
      teclado = e.currentTarget.matches(":focus-visible");
    } catch {
      /* navegador sin :focus-visible */
    }
    if (teclado) enviar("asomar");
  };
  const alDesenfocar = () => enviar("salir");
  const alTeclear = (e: EventoTeclado) => {
    if (e.key === "Escape" && abierta) {
      e.preventDefault();
      e.stopPropagation();
      enviar("cerrar");
    }
  };

  const contenido = (
    <>
      <span className="block font-semibold text-texto">{titulo}</span>
      {lista && lista.length > 0 ? (
        <span className="mt-0.5 block text-texto-secundario">
          {lista.join(enTarjeta ? "\u00a0· " : " · ")}
        </span>
      ) : null}
      {texto ? <span className="mt-0.5 block text-texto-secundario">{texto}</span> : null}
    </>
  );

  const capa = (
    <span
      ref={burbuja}
      id={id}
      role="tooltip"
      popover="manual"
      hidden={!abierta}
      data-burbuja=""
      data-estado={estado}
      onPointerEnter={() => {
        if (salida.current !== null) window.clearTimeout(salida.current);
        salida.current = null;
      }}
      onPointerLeave={(e) => estado === "flotante" && alSalir(e)}
      onClick={(e) => e.stopPropagation()}
      onPointerDown={(e) => e.stopPropagation()}
      className={clases(
        "vidrio vidrio-menu esquina-continua fixed m-0 block w-max max-w-[min(18rem,calc(100vw-1rem))] overflow-visible rounded-[12px] border-0 px-3 py-2 text-left text-pie leading-snug font-normal whitespace-normal text-texto shadow-flotante",
        enTarjeta && "[overflow-wrap:anywhere]",
        "[inset:auto] transition-[opacity,scale] duration-150 ease-out starting:scale-[0.96] starting:opacity-0 motion-reduce:transition-opacity motion-reduce:starting:scale-100",
      )}
    >
      {contenido}
    </span>
  );

  const comunes = {
    "aria-describedby": id,
    onPointerEnter: alEntrar,
    onPointerLeave: alSalir,
    onClick: alTocar,
    "data-burbuja-disparador": "",
    "data-abierta": abierta ? "si" : undefined,
    "data-en-tarjeta": enTarjeta ? "" : undefined,
    ...datos,
  };

  if (dentroDeControl) {
    return (
      <span
        ref={(el) => {
          disparador.current = el;
        }}
        {...comunes}
        className={clases("relative inline-flex shrink-0 cursor-help", className)}
      >
        {children}
        {capa}
      </span>
    );
  }
  return (
    <span className="relative inline-flex shrink-0">
      <button
        ref={(el) => {
          disparador.current = el;
        }}
        type="button"
        aria-label={titulo}
        {...comunes}
        onFocus={alEnfocar}
        onBlur={alDesenfocar}
        onKeyDown={alTeclear}
        className={clases(
          "relative inline-flex shrink-0 cursor-help items-center rounded-[6px] after:absolute after:-inset-1.5 after:content-[''] focus-visible:outline-3 focus-visible:outline-offset-1 focus-visible:outline-foco",
          className,
        )}
      >
        {children}
      </button>
      {capa}
    </span>
  );
}
