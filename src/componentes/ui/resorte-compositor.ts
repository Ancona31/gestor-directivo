/**
 * Resorte que corre en el COMPOSITOR (Web Animations API), no en el hilo principal.
 *
 * Por qué (prueba 1 de Ángel, transiciones del embudo "a 15 FPS" en el iPhone): el resorte de
 * resorte.ts escribe `style.transform` en cada requestAnimationFrame. Si el hilo principal está
 * ocupado (React pinta la pantalla nueva, llega la respuesta del servidor, hidrata), ese cuadro
 * no se dibuja y el movimiento se entrecorta. Aquí la misma física (solución exacta de
 * estadoResorte) se muestrea a 120 Hz y se entrega como fotogramas clave de `element.animate`
 * con solo transform y opacidad: Chromium, WebKit y Firefox la corren en el compositor aunque el
 * hilo principal esté trabado, y el compositor la presenta al ritmo de la pantalla (60, 90, 120
 * Hz): con fotogramas cada 8.3 ms la curva es la del resorte también a 120 Hz, sin tramos
 * rectos entre muestras de 60 Hz (movimiento 2026-11-30).
 *
 * Interrumpible como pide la skill apple-design: `x` y `v` se calculan en cualquier instante con
 * la física (el tiempo real de la animación), y `ir()` vuelve a arrancar desde ese valor y esa
 * velocidad: sin saltos ni frenazos. `fijar()` sigue al dedo (sin animar).
 */
import {
  HZ_COMPOSITOR,
  estadoResorte,
  muestrasResorte,
  prefiereMenosMovimiento,
  type OpcionesIr,
  type ParametrosResorte,
} from "./resorte";

/** Solo propiedades del compositor. */
export interface EstiloCompositor {
  transform?: string;
  opacity?: string;
}

export interface ObjetivoCompositor {
  el: HTMLElement;
  estilo: (x: number) => EstiloCompositor;
}

const aplicar = (el: HTMLElement, e: EstiloCompositor) => {
  if (e.transform !== undefined) el.style.transform = e.transform;
  if (e.opacity !== undefined) el.style.opacity = e.opacity;
};

export class ResorteCompositor {
  private desde: number;
  private v0 = 0;
  destino: number;
  private parametros: ParametrosResorte;
  private animaciones: Animation[] = [];
  private alReposo: (() => void) | null = null;
  private vPendiente: number | null = null;

  constructor(
    x: number,
    parametros: ParametrosResorte,
    /** Qué se mueve y cómo (se consulta en cada `ir`/`fijar`: los nodos pueden cambiar). */
    private readonly objetivos: () => ObjetivoCompositor[],
    /** Lo que no es del compositor (visibilidad, atributos): al fijar, al empezar y al llegar. */
    private readonly alEstado?: (x: number, enMovimiento: boolean) => void,
    private readonly umbral = 0.0008,
  ) {
    this.desde = x;
    this.destino = x;
    this.parametros = parametros;
  }

  /** Segundos transcurridos de la animación en curso (0 si no hay). */
  private t(): number {
    const a = this.animaciones[0];
    if (!a) return 0;
    const ms = typeof a.currentTime === "number" ? a.currentTime : Number(a.currentTime ?? 0);
    return Math.max(0, ms / 1000);
  }

  /** Valor presente (lo que está en pantalla). */
  get x(): number {
    if (!this.animaciones.length) return this.destino;
    return estadoResorte(this.desde, this.destino, this.v0, this.parametros, this.t()).valor;
  }

  /** Velocidad presente (unidades/s). */
  get v(): number {
    if (!this.animaciones.length) return 0;
    return estadoResorte(this.desde, this.destino, this.v0, this.parametros, this.t()).velocidad;
  }

  get moviendo(): boolean {
    return this.animaciones.length > 0;
  }

  private cancelar() {
    for (const a of this.animaciones) {
      a.onfinish = null;
      a.cancel();
    }
    this.animaciones = [];
  }

  /** Pone el valor a mano (sin animar). */
  fijar(x: number) {
    this.cancelar();
    this.alReposo = null;
    this.desde = x;
    this.destino = x;
    this.v0 = 0;
    for (const o of this.objetivos()) aplicar(o.el, o.estilo(x));
    this.alEstado?.(x, false);
  }

  /** Detiene donde va (deja ese valor fijo). */
  detener() {
    if (!this.animaciones.length) return;
    this.fijar(this.x);
  }

  /** Velocidad para el próximo `ir` (la del dedo al soltar, cuando otro dispara la animación). */
  impulsar(velocidad: number) {
    this.vPendiente = velocidad;
  }

  /** Persigue `destino` desde el valor y la velocidad presentes (o la velocidad dada). */
  ir(destino: number, o: OpcionesIr = {}) {
    const desde = this.x;
    const velocidad = o.velocidad ?? this.vPendiente ?? this.v;
    this.vPendiente = null;
    let parametros: ParametrosResorte = {
      amortiguacion: o.amortiguacion ?? this.parametros.amortiguacion,
      respuesta: o.respuesta ?? this.parametros.respuesta,
    };
    if (prefiereMenosMovimiento()) {
      parametros = { amortiguacion: 1, respuesta: Math.min(parametros.respuesta, 0.25) };
    }
    // Lo anterior queda fijo en su valor presente antes de soltar la animación (sin parpadeo).
    for (const ob of this.objetivos()) aplicar(ob.el, ob.estilo(desde));
    this.cancelar();
    this.desde = desde;
    this.destino = destino;
    this.v0 = velocidad;
    this.parametros = parametros;
    this.alReposo = o.alReposo ?? null;

    const valores = muestrasResorte(
      desde,
      destino,
      velocidad,
      parametros,
      this.umbral,
      HZ_COMPOSITOR,
    );
    const objetivos = this.objetivos();
    const puede = objetivos.every((ob) => typeof ob.el.animate === "function");
    if (valores.length <= 2 || !puede) {
      const r = this.alReposo;
      this.fijar(destino);
      r?.();
      return;
    }
    const duracion = ((valores.length - 1) * 1000) / HZ_COMPOSITOR;
    this.alEstado?.(desde, true);
    this.animaciones = objetivos.map((ob) => {
      const cuadros = valores.map((x, i) => ({
        ...ob.estilo(x),
        offset: i / (valores.length - 1),
      })) as Keyframe[];
      return ob.el.animate(cuadros, { duration: duracion, easing: "linear", fill: "forwards" });
    });
    const primera = this.animaciones[0];
    primera.onfinish = () => {
      if (this.animaciones[0] !== primera) return;
      // El estilo final queda en línea y se suelta la animación (no se acumulan efectos).
      for (const ob of this.objetivos()) aplicar(ob.el, ob.estilo(destino));
      for (const a of this.animaciones) a.cancel();
      this.animaciones = [];
      this.desde = destino;
      this.v0 = 0;
      this.alEstado?.(destino, false);
      this.terminar();
    };
  }

  private terminar() {
    const r = this.alReposo;
    this.alReposo = null;
    r?.();
  }
}
