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
 * El ESTADO lo fija el estilo en línea, no la animación (censo contraído en WebKit, 30-nov): al
 * arrancar, el destino ya queda escrito en línea y la animación solo "decora" el camino encima
 * (fill: backwards). Si la animación se cancela, no arranca, o su `finish` no llega (WebKit con
 * el hilo ocupado, nodo que se desmonta), lo que queda a la vista es el destino, nunca un
 * `opacity:0` o un desplazamiento a medias. El reposo (alReposo: desmontar, cerrar) tampoco
 * depende solo de `finish`: hay un respaldo al cumplirse la duración.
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

  private respaldo: ReturnType<typeof setTimeout> | null = null;

  /** ¿La animación en curso sigue viva? (alguien pudo cancelarla desde fuera). */
  private viva(): boolean {
    const a = this.animaciones[0];
    return Boolean(a) && a.playState !== "idle" && a.playState !== "finished";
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
    if (!this.viva()) return this.destino;
    return estadoResorte(this.desde, this.destino, this.v0, this.parametros, this.t()).valor;
  }

  /** Velocidad presente (unidades/s). */
  get v(): number {
    if (!this.viva()) return 0;
    return estadoResorte(this.desde, this.destino, this.v0, this.parametros, this.t()).velocidad;
  }

  get moviendo(): boolean {
    return this.animaciones.length > 0;
  }

  private cancelar() {
    if (this.respaldo) clearTimeout(this.respaldo);
    this.respaldo = null;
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
    // El destino, ya en línea: es el estado. La animación (que arranca en `desde`, en el mismo
    // cuadro) solo lo decora y al terminar no deja nada propio.
    for (const ob of objetivos) aplicar(ob.el, ob.estilo(destino));
    this.animaciones = objetivos.map((ob) => {
      const cuadros = valores.map((x, i) => ({
        ...ob.estilo(x),
        offset: i / (valores.length - 1),
      })) as Keyframe[];
      return ob.el.animate(cuadros, { duration: duracion, easing: "linear", fill: "backwards" });
    });
    const primera = this.animaciones[0];
    const llegar = () => {
      if (this.animaciones[0] !== primera) return;
      if (this.respaldo) clearTimeout(this.respaldo);
      this.respaldo = null;
      // Por si algo pisó el estilo en línea a media animación (el dedo, React): el destino.
      for (const ob of this.objetivos()) aplicar(ob.el, ob.estilo(destino));
      for (const a of this.animaciones) {
        a.onfinish = null;
        a.cancel();
      }
      this.animaciones = [];
      this.desde = destino;
      this.v0 = 0;
      this.alEstado?.(destino, false);
      this.terminar();
    };
    primera.onfinish = llegar;
    // Respaldo del reposo: si `finish` no llega (o alguien canceló la animación desde fuera),
    // el estado de llegada se cumple igual poco después de la duración.
    const vigilar = () => {
      if (this.animaciones[0] !== primera) return;
      const t = Number(primera.currentTime ?? 0);
      // Pausada a propósito (capturas) o aún en camino (arrancó tarde): se espera lo que falta.
      if (primera.playState === "paused" || (primera.playState === "running" && t < duracion)) {
        this.respaldo = setTimeout(vigilar, Math.max(50, duracion - t) + 250);
        return;
      }
      llegar();
    };
    this.respaldo = setTimeout(vigilar, duracion + 250);
  }

  private terminar() {
    const r = this.alReposo;
    this.alReposo = null;
    r?.();
  }
}
