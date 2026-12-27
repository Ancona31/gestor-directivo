/**
 * La pieza ÚNICA de zoom de las fotos (pedido 91; maqueta aprobada por Ángel, 26 dic). Una o varias
 * vistas que se mueven juntas: pellizcar hacia los dedos, doble toque, arrastrar lo ampliado con
 * inercia, rueda, teclado y botones, de 100 a 400 %. Es el gesto de «Encuadra tu cara»
 * (`_acceso/PasoFoto.tsx`): sigue al dedo 1:1, resiste en la orilla y al soltar un resorte termina
 * con la velocidad del dedo; se puede volver a tomar a medio camino. Con movimiento reducido no hay
 * resortes. Sin ampliar, un dedo es de la pantalla: pasar de foto o bajar para cerrar (`OpcionesZoom`).
 *
 * No conoce React: `useZoom` la monta. La posición va directo al DOM; solo el porcentaje avisa.
 */
import {
  elastico,
  estadoResorte,
  prefiereMenosMovimiento,
  proyectar,
  velocidadDeMuestras,
} from "@/componentes/ui/resorte";
import {
  acotar,
  cajaContenida,
  dentroDe,
  escalarHacia,
  estaAmpliada,
  limitesDe,
  pasoDeZoom,
  SIN_ZOOM,
  unirLimites,
  ZOOM_DOBLE_TOQUE,
  ZOOM_MAXIMO,
  type Encaje,
  type Punto,
} from "@/lib/dominio/zoom";

/** Lo que hace la pantalla con un dedo mientras la foto no está ampliada. */
export interface OpcionesZoom {
  /** Primer dedo: detener lo que la pantalla venga animando. */
  alTomar?: () => void;
  /** Si algo quedó a medio camino, qué arrastre sigue (sin volver a decidir la dirección). */
  sigue?: () => "lado" | "abajo" | null;
  alLado?: (dx: number) => void;
  alSoltarLado?: (velocidad: number, cancelado: boolean) => void;
  alBajar?: (dy: number, dx: number) => void;
  alSoltarBajar?: (velocidad: number, cancelado: boolean) => void;
  /** Se soltó sin arrastrar. */
  alSoltarQuieto?: () => void;
  /** Un toque solo (espera a saber que no es doble). */
  alTocar?: () => void;
}

type Valores = Record<string, number>;

/** Un resorte sin rebote para varios valores a la vez, que se puede tomar a la mitad. */
export function resorteDeVarios(pinta: (v: Valores) => void) {
  let id = 0;
  return {
    get moviendo() {
      return id !== 0;
    },
    detener() {
      if (id) cancelAnimationFrame(id);
      id = 0;
    },
    ir(
      desde: Valores,
      hasta: Valores,
      { velocidad = {} as Valores, respuesta = 0.34, alReposo = () => {} } = {},
    ) {
      this.detener();
      if (prefiereMenosMovimiento()) {
        pinta({ ...hasta });
        alReposo();
        return;
      }
      const inicio = performance.now();
      const cuadro = (ahora: number) => {
        const t = Math.max(0, (ahora - inicio) / 1000);
        if (t > respuesta * 1.9) {
          id = 0;
          pinta({ ...hasta });
          alReposo();
          return;
        }
        const v: Valores = {};
        for (const k in hasta)
          v[k] = estadoResorte(
            desde[k],
            hasta[k],
            velocidad[k] ?? 0,
            { amortiguacion: 1, respuesta },
            t,
          ).valor;
        id = requestAnimationFrame(cuadro);
        pinta(v);
      };
      id = requestAnimationFrame(cuadro);
    },
  };
}

type Fase = "posible" | "lado" | "abajo" | "nada" | "mueve" | "pellizco";
interface Gesto {
  fase: Fase;
  /** Dónde empezó (un dedo). */
  p: Punto;
  /** Encaje al empezar. */
  e: Encaje;
  /** Pellizco: distancia y punto medio al empezar. */
  distancia: number;
  medio: Punto;
  muestras: { p: Punto; t: number }[];
  /** Sigue siendo un toque: un dedo, sin moverse. */
  quieto: boolean;
}

const TOQUE_DOBLE_MS = 320;
const medioDe = (a: Punto, b: Punto): Punto => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
const separacion = (a: Punto, b: Punto) => Math.hypot(a.x - b.x, a.y - b.y);

export class ControlZoom {
  private opciones: OpcionesZoom = {};
  private e: Encaje = SIN_ZOOM;
  /** A dónde va (los botones cuentan desde el destino, no desde el cuadro que se ve). */
  private meta = 1;
  private readonly vistas = new Set<HTMLElement>();
  private readonly lienzos = new Set<HTMLElement>();
  private readonly oyentes = new Set<() => void>();
  private readonly dedos = new Map<number, Punto>();
  private g: Gesto | null = null;
  private variosDedos = false;
  private ultimoToque: { p: Punto; t: number } | null = null;
  private espera = 0;
  private readonly resorte = resorteDeVarios((v) =>
    this.pintar({ escala: v.escala, x: v.x, y: v.y }),
  );

  // ── Montaje ──
  /** La caja que recibe los gestos y recorta la foto (`VistaZoom`). Devuelve cómo soltarla. */
  montarVista(el: HTMLElement) {
    this.vistas.add(el);
    const fin = new AbortController();
    const o = { signal: fin.signal };
    el.addEventListener("pointerdown", (ev) => this.baja(ev, el), o);
    el.addEventListener("pointermove", (ev) => this.mueve(ev, el), o);
    for (const t of ["pointerup", "pointercancel", "lostpointercapture"] as const)
      el.addEventListener(t, (ev) => this.sube(ev), o);
    el.addEventListener("wheel", (ev) => this.rueda(ev, el), { ...o, passive: false });
    this.gestoDeSafari(el, fin.signal);
    const mide =
      typeof ResizeObserver === "undefined" ? null : new ResizeObserver(() => this.ajustar());
    mide?.observe(el);
    return () => {
      fin.abort();
      mide?.disconnect();
      this.vistas.delete(el);
      this.dedos.clear();
      this.g = null;
      clearTimeout(this.espera);
      if (this.vistas.size === 0) this.resorte.detener();
    };
  }
  /** Lo que se amplía, con la foto dentro (`LienzoZoom`). */
  montarLienzo(el: HTMLElement) {
    this.lienzos.add(el);
    this.vestir(el);
    return () => {
      this.lienzos.delete(el);
      el.style.transform = "";
    };
  }

  atender(opciones: OpcionesZoom) {
    this.opciones = opciones;
  }

  // ── Lo que se lee ──
  get ampliada() {
    return estaAmpliada(this.e.escala);
  }
  /** La pieza está usando los dedos: la tarjeta de atrás no debe moverse. */
  get ocupada() {
    return this.ampliada || this.variosDedos;
  }
  readonly porcentaje = () => Math.round(this.e.escala * 100);
  readonly suscribir = (f: () => void) => {
    this.oyentes.add(f);
    return () => {
      this.oyentes.delete(f);
    };
  };

  // ── Órdenes ──
  /** Un escalón más (1) o menos (−1). */
  readonly paso = (direccion: 1 | -1) =>
    this.a(pasoDeZoom(this.resorte.moviendo ? this.meta : this.e.escala, direccion));
  readonly a = (escala: number, hacia: Punto = this.centro()) => {
    const s = acotar(escala, 1, ZOOM_MAXIMO);
    this.meta = s;
    this.resorte.ir({ ...this.e }, { ...this.dentro(escalarHacia(this.e, s, hacia)) });
  };
  correr(dx: number, dy: number) {
    this.resorte.ir(
      { ...this.e },
      { ...this.dentro({ ...this.e, x: this.e.x + dx, y: this.e.y + dy }) },
    );
  }
  /** Otra foto: de golpe a 100 %. */
  readonly reiniciar = () => {
    this.resorte.detener();
    clearTimeout(this.espera);
    this.dedos.clear();
    this.g = null;
    this.variosDedos = false;
    this.ultimoToque = null;
    this.meta = 1;
    this.pintar(SIN_ZOOM);
  };
  /** + − 0 y, ampliada, las flechas. Devuelve si la tecla era suya. */
  readonly tecla = (tecla: string): boolean => {
    if (tecla === "+" || tecla === "=") this.paso(1);
    else if (tecla === "-" || tecla === "_") this.paso(-1);
    else if (tecla === "0") this.a(1);
    else if (this.ampliada && tecla === "ArrowLeft") this.correr(90, 0);
    else if (this.ampliada && tecla === "ArrowRight") this.correr(-90, 0);
    else if (this.ampliada && tecla === "ArrowUp") this.correr(0, 90);
    else if (this.ampliada && tecla === "ArrowDown") this.correr(0, -90);
    else return false;
    return true;
  };

  // ── Pintar ──
  private vestir(l: HTMLElement) {
    const { escala, x, y } = this.e;
    l.style.transformOrigin = "0 0";
    l.style.transform =
      escala === 1 && x === 0 && y === 0
        ? ""
        : `translate3d(${x.toFixed(2)}px,${y.toFixed(2)}px,0) scale(${escala.toFixed(4)})`;
  }
  private pintar(e: Encaje) {
    const antes = this.porcentaje();
    this.e = e;
    for (const l of this.lienzos) this.vestir(l);
    for (const v of this.vistas) v.toggleAttribute("data-ampliada", this.ampliada);
    if (antes !== this.porcentaje()) for (const f of this.oyentes) f();
  }
  private ajustar() {
    if (this.dedos.size || this.resorte.moviendo || !this.ampliada) return;
    this.pintar(this.dentro(this.e));
  }

  // ── Medidas (offset*: no las cambia el transform) ──
  private medida() {
    const v = this.vistas.values().next().value;
    return { ancho: v?.clientWidth || 1, alto: v?.clientHeight || 1 };
  }
  private centro(): Punto {
    const m = this.medida();
    return { x: m.ancho / 2, y: m.alto / 2 };
  }
  private limites(escala: number) {
    const varios = [];
    for (const l of this.lienzos) {
      const img = l.querySelector("img");
      if (!img) continue;
      const vista = [...this.vistas].find((v) => v.contains(l)) ?? l;
      varios.push(
        limitesDe(
          { ancho: vista.clientWidth, alto: vista.clientHeight },
          cajaContenida(
            {
              x: img.offsetLeft,
              y: img.offsetTop,
              ancho: img.offsetWidth,
              alto: img.offsetHeight,
            },
            { ancho: img.naturalWidth, alto: img.naturalHeight },
          ),
          escala,
        ),
      );
    }
    return unirLimites(varios);
  }
  private dentro(e: Encaje) {
    return e.escala === 1 ? SIN_ZOOM : dentroDe(e, this.limites(e.escala));
  }

  // ── Gestos ──
  private punto(ev: { clientX: number; clientY: number }, el: HTMLElement): Punto {
    const r = el.getBoundingClientRect();
    return { x: ev.clientX - r.left, y: ev.clientY - r.top };
  }
  /** Empieza (o vuelve a empezar, al poner o quitar un dedo) desde donde va. */
  private empezar(quieto: boolean) {
    const [a, b] = [...this.dedos.values()];
    if (!a) return;
    const fase: Fase = b
      ? "pellizco"
      : this.ampliada || this.variosDedos
        ? "mueve"
        : (this.opciones.sigue?.() ?? "posible");
    this.g = {
      fase,
      p: { ...a },
      e: { ...this.e },
      distancia: b ? separacion(a, b) || 1 : 1,
      medio: b ? medioDe(a, b) : a,
      muestras: [],
      quieto,
    };
  }
  private baja(ev: PointerEvent, el: HTMLElement) {
    // Lo que se toca dentro de la vista (Reintentar, la manija) es suyo.
    if (ev.button > 0 || (ev.target as Element).closest?.("button, input, [data-sin-zoom]")) return;
    // Un tercer dedo no cuenta.
    if (this.dedos.size >= 2) return;
    this.resorte.detener();
    if (this.dedos.size === 0) this.opciones.alTomar?.();
    try {
      el.setPointerCapture(ev.pointerId);
    } catch {
      /* sin captura: sigue mientras el puntero esté encima */
    }
    this.dedos.set(ev.pointerId, this.punto(ev, el));
    if (this.dedos.size === 2) {
      this.variosDedos = true;
      // Lo que llevaba un dedo regresa a su sitio: ahora manda el pellizco.
      if (this.g?.fase === "lado") this.opciones.alSoltarLado?.(0, true);
      if (this.g?.fase === "abajo") this.opciones.alSoltarBajar?.(0, true);
    }
    this.empezar(this.dedos.size === 1);
  }
  private mueve(ev: PointerEvent, el: HTMLElement) {
    const g = this.g;
    if (!g || !this.dedos.has(ev.pointerId)) return;
    const p = this.punto(ev, el);
    this.dedos.set(ev.pointerId, p);
    if (g.fase === "pellizco") {
      const [a, b] = [...this.dedos.values()];
      const m = medioDe(a, b);
      let s = (g.e.escala * separacion(a, b)) / g.distancia;
      if (s < 1) s = 1 - elastico(1 - s, 1) * 0.6;
      else if (s > ZOOM_MAXIMO) s = ZOOM_MAXIMO + elastico(s - ZOOM_MAXIMO, 2);
      const k = s / g.e.escala;
      this.pintar({
        escala: s,
        x: m.x - (g.medio.x - g.e.x) * k,
        y: m.y - (g.medio.y - g.e.y) * k,
      });
      return;
    }
    const dx = p.x - g.p.x;
    const dy = p.y - g.p.y;
    if (Math.hypot(dx, dy) > 8) g.quieto = false;
    if (g.fase === "posible") {
      if (Math.hypot(dx, dy) < 10) return;
      if (Math.abs(dx) > Math.abs(dy)) g.fase = this.opciones.alLado ? "lado" : "nada";
      else g.fase = dy > 0 && this.opciones.alBajar ? "abajo" : "nada";
      // Respeta dónde se tomó: sin salto al cruzar el umbral.
      g.p = p;
      return;
    }
    g.muestras.push({ p, t: ev.timeStamp });
    if (g.muestras.length > 8) g.muestras.shift();
    if (g.fase === "lado") this.opciones.alLado?.(dx);
    else if (g.fase === "abajo") this.opciones.alBajar?.(dy, dx);
    else if (g.fase === "mueve") {
      const { ancho, alto } = this.medida();
      const l = this.limites(this.e.escala);
      const resiste = (v: number, [i, j]: [number, number], d: number) =>
        v < i ? i + elastico(v - i, d) : v > j ? j + elastico(v - j, d) : v;
      this.pintar({
        escala: this.e.escala,
        x: resiste(g.e.x + dx, l.x, ancho),
        y: resiste(g.e.y + dy, l.y, alto),
      });
    }
  }
  private sube(ev: PointerEvent) {
    const p = this.dedos.get(ev.pointerId);
    if (!p) return;
    this.dedos.delete(ev.pointerId);
    const g = this.g;
    if (!g) return;
    if (this.dedos.size) {
      this.empezar(false);
      return;
    }
    this.g = null;
    this.variosDedos = false;
    const cancelado = ev.type !== "pointerup";
    const v = {
      x: velocidadDeMuestras(
        g.muestras.map((m) => ({ valor: m.p.x, t: m.t })),
        ev.timeStamp,
      ),
      y: velocidadDeMuestras(
        g.muestras.map((m) => ({ valor: m.p.y, t: m.t })),
        ev.timeStamp,
      ),
    };
    if (g.fase === "lado" && !g.quieto) return this.opciones.alSoltarLado?.(v.x, cancelado);
    if (g.fase === "abajo" && !g.quieto) return this.opciones.alSoltarBajar?.(v.y, cancelado);
    this.opciones.alSoltarQuieto?.();
    if (g.quieto && !cancelado && this.toque(p)) return;
    // Al soltar sigue con la velocidad del dedo y se detiene en la orilla.
    const s = acotar(this.e.escala, 1, ZOOM_MAXIMO);
    this.meta = s;
    const base = s === this.e.escala ? this.e : escalarHacia(this.e, s, p);
    const inercia = (k: number) => (prefiereMenosMovimiento() ? 0 : proyectar(k, 0.989));
    const n = this.dentro({ escala: s, x: base.x + inercia(v.x), y: base.y + inercia(v.y) });
    const falta =
      Math.abs(n.x - this.e.x) + Math.abs(n.y - this.e.y) + Math.abs(n.escala - this.e.escala);
    if (falta > 0.001) this.resorte.ir({ ...this.e }, { ...n }, { velocidad: v, respuesta: 0.42 });
  }
  /** Un toque; el segundo en el mismo punto amplía ahí o regresa. Devuelve si fue el segundo. */
  private toque(p: Punto): boolean {
    const t = performance.now();
    const u = this.ultimoToque;
    clearTimeout(this.espera);
    if (u && t - u.t < TOQUE_DOBLE_MS && separacion(p, u.p) < 32) {
      this.ultimoToque = null;
      this.a(this.e.escala > 1.05 ? 1 : ZOOM_DOBLE_TOQUE, p);
      return true;
    }
    this.ultimoToque = { p, t };
    if (this.opciones.alTocar)
      this.espera = window.setTimeout(() => this.opciones.alTocar?.(), TOQUE_DOBLE_MS + 10);
    return false;
  }
  private rueda(ev: WheelEvent, el: HTMLElement) {
    // Sin ampliar, rodar hacia abajo es de la página (con Ctrl es el pellizco del panel táctil).
    if (!ev.ctrlKey && ev.deltaY >= 0 && !this.ampliada) return;
    ev.preventDefault();
    this.resorte.detener();
    const d = acotar(ev.deltaY * (ev.deltaMode ? 18 : 1), -120, 120);
    const s = acotar(this.e.escala * Math.exp(-d * (ev.ctrlKey ? 0.01 : 0.0016)), 1, ZOOM_MAXIMO);
    this.meta = s;
    this.pintar(this.dentro(escalarHacia(this.e, s, this.punto(ev, el))));
  }
  /** Safari en la Mac manda el pellizco del panel táctil como `gesture*`, no como rueda. */
  private gestoDeSafari(el: HTMLElement, signal: AbortSignal) {
    let base = 1;
    const oir = (tipo: string, f: (ev: MouseEvent & { scale: number }) => void) =>
      el.addEventListener(
        tipo,
        (ev) => {
          ev.preventDefault();
          if (this.dedos.size === 0) f(ev as MouseEvent & { scale: number });
        },
        { signal, passive: false },
      );
    oir("gesturestart", () => {
      this.resorte.detener();
      base = this.e.escala;
    });
    oir("gesturechange", (ev) => {
      const s = acotar(base * ev.scale, 1, ZOOM_MAXIMO);
      this.meta = s;
      this.pintar(this.dentro(escalarHacia(this.e, s, this.punto(ev, el))));
    });
  }
}
