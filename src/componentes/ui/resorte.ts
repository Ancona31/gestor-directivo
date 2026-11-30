/**
 * Motor de resortes propio (sin dependencias), con los parámetros de Apple:
 *   amortiguacion: 1 = crítico, sin rebote · < 1 rebota (0.8 solo tras un gesto con inercia)
 *   respuesta: segundos hasta llegar (no es "duración": el asentamiento sale de la física)
 *
 * Es interrumpible: `detener()` devuelve el valor y la velocidad del cuadro actual
 * para arrancar el siguiente resorte desde ahí, sin saltos ni frenazos.
 * La física es analítica (exacta en cualquier dt), por eso es estable y se puede probar.
 */

export interface ParametrosResorte {
  amortiguacion: number;
  respuesta: number;
}

export const RESORTE_SUAVE: ParametrosResorte = { amortiguacion: 1, respuesta: 0.35 };

/** Lee un número de una variable CSS de :root (perillas de globals.css); si no hay, el respaldo. */
export function tokenNumero(nombre: string, respaldo: number): number {
  if (typeof document === "undefined") return respaldo;
  const v = parseFloat(getComputedStyle(document.documentElement).getPropertyValue(nombre));
  return Number.isFinite(v) ? v : respaldo;
}

/** Resorte de hojas según los tokens --resorte-amortiguacion y --resorte-respuesta. */
export function resorteDeTokens(): ParametrosResorte {
  return {
    amortiguacion: tokenNumero("--resorte-amortiguacion", 1),
    respuesta: tokenNumero("--resorte-respuesta", 0.32),
  };
}
export function resorteInerciaDeTokens(): ParametrosResorte {
  return {
    amortiguacion: tokenNumero("--resorte-inercia-amortiguacion", 0.86),
    respuesta: tokenNumero("--resorte-respuesta", 0.32),
  };
}
export const RESORTE_HOJA: ParametrosResorte = { amortiguacion: 1, respuesta: 0.32 };
export const RESORTE_INERCIA: ParametrosResorte = { amortiguacion: 0.86, respuesta: 0.32 };

export interface EstadoResorte {
  valor: number;
  velocidad: number;
}

/**
 * Estado del resorte `t` segundos después de partir de `desde` con `velocidad`
 * (unidades/s) hacia `hasta`. Solución cerrada del oscilador amortiguado.
 */
export function estadoResorte(
  desde: number,
  hasta: number,
  velocidad: number,
  { amortiguacion, respuesta }: ParametrosResorte,
  t: number,
): EstadoResorte {
  const w0 = (2 * Math.PI) / Math.max(respuesta, 0.001);
  const z = amortiguacion;
  const x0 = desde - hasta; // desplazamiento inicial
  const v0 = velocidad;
  if (z >= 1) {
    // Crítico (o sobreamortiguado tratado como crítico): x = (x0 + (v0 + w0 x0) t) e^{-w0 t}
    const b = v0 + w0 * x0;
    const e = Math.exp(-w0 * t);
    const x = (x0 + b * t) * e;
    const v = (b - w0 * (x0 + b * t)) * e;
    return { valor: hasta + x, velocidad: v };
  }
  const wd = w0 * Math.sqrt(1 - z * z);
  const a = x0;
  const b = (v0 + z * w0 * x0) / wd;
  const e = Math.exp(-z * w0 * t);
  const cos = Math.cos(wd * t);
  const sin = Math.sin(wd * t);
  const x = e * (a * cos + b * sin);
  const v = e * (-z * w0 * (a * cos + b * sin) + (-a * wd * sin + b * wd * cos));
  return { valor: hasta + x, velocidad: v };
}

/** ¿Ya se asentó? (posición y velocidad bajo el umbral, en las unidades del valor). */
export function asentado(e: EstadoResorte, hasta: number, umbral = 0.5): boolean {
  return Math.abs(e.valor - hasta) < umbral && Math.abs(e.velocidad) < umbral * 10;
}

/**
 * Proyección de inercia de Apple: dónde se detendría algo lanzado a `velocidad`
 * px/s con deceleración tipo scroll (0.998 normal, 0.99 más corta).
 */
export function proyectar(velocidad: number, desaceleracion = 0.998): number {
  return ((velocidad / 1000) * desaceleracion) / (1 - desaceleracion);
}

/** Resistencia progresiva al pasar un límite (rubber-band de iOS). */
export function elastico(exceso: number, dimension: number, constante = 0.55): number {
  const signo = exceso < 0 ? -1 : 1;
  const x = Math.abs(exceso);
  return signo * ((x * dimension * constante) / (dimension + constante * x));
}

/** El destino más cercano a un punto (para elegir detente tras proyectar). */
export function masCercano(punto: number, destinos: readonly number[]): number {
  let mejor = destinos[0];
  for (const d of destinos) if (Math.abs(d - punto) < Math.abs(mejor - punto)) mejor = d;
  return mejor;
}

/** Velocidad (unidades/s) a partir de las últimas muestras de un gesto (≤ 100 ms). */
export function velocidadDeMuestras(
  muestras: readonly { valor: number; t: number }[],
  ahora: number,
): number {
  const recientes = muestras.filter((m) => ahora - m.t <= 100);
  if (recientes.length < 2) return 0;
  const a = recientes[0];
  const b = recientes[recientes.length - 1];
  return b.t > a.t ? ((b.valor - a.valor) / (b.t - a.t)) * 1000 : 0;
}

/**
 * Movimiento reducido: lo pide el sistema (prefers-reduced-motion) o el nivel de efectos Mínimo
 * del dispositivo (data-efectos="minimo", src/lib/apariencia/efectos.ts). En ambos casos nada se
 * desliza ni rebota: solo desvanecimientos cortos.
 */
export function prefiereMenosMovimiento(): boolean {
  if (typeof document !== "undefined" && document.documentElement?.dataset?.efectos === "minimo")
    return true;
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") return false;
  try {
    return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  } catch {
    return false;
  }
}

export interface AnimacionResorte {
  /** Detiene y devuelve dónde iba (para encadenar otro resorte sin salto). */
  detener: () => EstadoResorte;
  readonly activa: boolean;
}

export interface OpcionesAnimar {
  desde: number;
  hasta: number;
  velocidad?: number;
  parametros?: ParametrosResorte;
  alCuadro: (valor: number) => void;
  alTerminar?: () => void;
  /** Umbral de asentamiento en unidades del valor (px por omisión 0.5). */
  umbral?: number;
}

/**
 * Anima un número con un resorte en requestAnimationFrame. Con movimiento
 * reducido salta al destino en el siguiente cuadro.
 */
export function animarResorte({
  desde,
  hasta,
  velocidad = 0,
  parametros = RESORTE_SUAVE,
  alCuadro,
  alTerminar,
  umbral = 0.5,
}: OpcionesAnimar): AnimacionResorte {
  let activa = true;
  let actual: EstadoResorte = { valor: desde, velocidad };
  let id = 0;
  const reducido = prefiereMenosMovimiento();
  const inicio = typeof performance !== "undefined" ? performance.now() : 0;

  const cuadro = (ahora: number) => {
    if (!activa) return;
    if (reducido) {
      actual = { valor: hasta, velocidad: 0 };
      alCuadro(hasta);
      activa = false;
      alTerminar?.();
      return;
    }
    // Escala de tiempo solo para capturas de cuadros intermedios (por omisión 1).
    const escala = (globalThis as { __escalaTiempoResorte?: number }).__escalaTiempoResorte ?? 1;
    const t = Math.max(0, (ahora - inicio) / 1000 / escala);
    actual = estadoResorte(desde, hasta, velocidad, parametros, t);
    if (asentado(actual, hasta, umbral)) {
      actual = { valor: hasta, velocidad: 0 };
      alCuadro(hasta);
      activa = false;
      alTerminar?.();
      return;
    }
    alCuadro(actual.valor);
    id = requestAnimationFrame(cuadro);
  };
  id = requestAnimationFrame(cuadro);

  return {
    detener() {
      if (activa) {
        activa = false;
        cancelAnimationFrame(id);
      }
      return actual;
    },
    get activa() {
      return activa;
    },
  };
}

/* ───────────────────────── Resorte vivo (redirigible) ─────────────────────────
 * El mismo modelo que la maqueta de interacciones (docs/maquetas/interacciones.html):
 * un valor con velocidad que persigue un destino. `ir()` cambia el destino sin
 * perder la velocidad (interrupción sin frenazo); `fijar()` lo pone a mano
 * (seguir al dedo). Todos los resortes vivos comparten un solo bucle de
 * requestAnimationFrame y avanzan con la solución exacta por cada dt real, así
 * que se ven iguales a 60 y a 120 Hz.
 * Con movimiento reducido: sin rebote y respuesta ≤ 0.25 s (quien pinta decide
 * además cambiar desplazamientos por fundidos).
 */

/** Valores de fábrica elegidos sobre la maqueta (docs/decisiones/2026-11-28-diseno.md). */
export const RESORTES = {
  /** 2C · tarjeta modal: abre con 0.8 / 0.40 s y cierra sin rebote. */
  modal: { amortiguacion: 0.8, respuesta: 0.4 },
  modalCierre: { amortiguacion: 1, respuesta: 0.4 },
  /** 4A · botón: hunde rápido y regresa con rebote leve. */
  botonPresion: { amortiguacion: 1, respuesta: 0.1 },
  botonRegreso: { amortiguacion: 0.55, respuesta: 0.36 },
  /** 5C · interruptor, segmentado y casilla: sobrios. */
  control: { amortiguacion: 1, respuesta: 0.24 },
  casilla: { amortiguacion: 1, respuesta: 0.2 },
  /** 6B · banner y menú: fundido sutil. */
  banner: { amortiguacion: 1, respuesta: 0.32 },
  menu: { amortiguacion: 1, respuesta: 0.24 },
  menuCierre: { amortiguacion: 1, respuesta: 0.28 },
  /** 7A · lista → detalle: empujar de lado. */
  empuje: { amortiguacion: 1, respuesta: 0.4 },
  /** 9A · lente de la barra de pestañas. */
  pestanas: { amortiguacion: 0.74, respuesta: 0.42 },
  pestanasPresion: { amortiguacion: 1, respuesta: 0.2 },
  pestanasSoltar: { amortiguacion: 0.6, respuesta: 0.35 },
} as const satisfies Record<string, ParametrosResorte>;

const vivos = new Set<Resorte>();
let idBucle = 0;
let ultimoT = 0;

function reportarSinDetener(e: unknown) {
  if (typeof reportError === "function") reportError(e);
  else
    setTimeout(() => {
      throw e;
    });
}

function bucle(t: number) {
  const dt = Math.min(0.05, Math.max(0.001, (t - ultimoT) / 1000));
  ultimoT = t;
  for (const r of Array.from(vivos)) {
    // Un cuadro que truena (p. ej. pinta un nodo que ya no existe) no puede congelar el bucle
    // compartido: se suelta ese resorte y los demás siguen. El error se reporta sin detener nada.
    try {
      r.avanzar(dt);
    } catch (e) {
      vivos.delete(r);
      reportarSinDetener(e);
    }
  }
  idBucle = vivos.size ? requestAnimationFrame(bucle) : 0;
}

export interface OpcionesIr {
  velocidad?: number;
  amortiguacion?: number;
  respuesta?: number;
  alReposo?: () => void;
}

export class Resorte {
  x: number;
  v = 0;
  destino: number;
  amortiguacion: number;
  respuesta: number;
  private alReposo: (() => void) | null = null;

  constructor(
    x: number,
    parametros: ParametrosResorte,
    private readonly alCuadro: (x: number, r: Resorte) => void,
    private readonly umbral = 0.0008,
  ) {
    this.x = x;
    this.destino = x;
    this.amortiguacion = parametros.amortiguacion;
    this.respuesta = parametros.respuesta;
  }

  /** Persigue `destino` desde donde va, conservando (o imponiendo) la velocidad. */
  ir(destino: number, o: OpcionesIr = {}) {
    this.destino = destino;
    if (o.velocidad !== undefined) this.v = o.velocidad;
    if (o.amortiguacion !== undefined) this.amortiguacion = o.amortiguacion;
    if (o.respuesta !== undefined) this.respuesta = o.respuesta;
    this.alReposo = o.alReposo ?? null;
    if (prefiereMenosMovimiento()) {
      this.amortiguacion = 1;
      this.respuesta = Math.min(this.respuesta, 0.25);
    }
    if (typeof requestAnimationFrame === "undefined") {
      this.fijar(destino);
      this.alReposo?.();
      return;
    }
    if (!vivos.has(this)) {
      vivos.add(this);
      if (!idBucle) {
        ultimoT = performance.now();
        idBucle = requestAnimationFrame(bucle);
      }
    }
  }

  /** Pone el valor a mano (sin animar) y detiene el resorte. */
  fijar(x: number) {
    this.x = x;
    this.destino = x;
    this.v = 0;
    vivos.delete(this);
    this.alCuadro(x, this);
  }

  detener() {
    vivos.delete(this);
    this.alReposo = null;
  }

  get moviendo() {
    return vivos.has(this);
  }

  /** Un paso de dt segundos (lo llama el bucle compartido; público para pruebas). */
  avanzar(dt: number) {
    const e = estadoResorte(
      this.x,
      this.destino,
      this.v,
      { amortiguacion: this.amortiguacion, respuesta: this.respuesta },
      dt,
    );
    this.x = e.valor;
    this.v = e.velocidad;
    if (Math.abs(this.v) < this.umbral * 12 && Math.abs(this.x - this.destino) < this.umbral) {
      this.x = this.destino;
      this.v = 0;
      vivos.delete(this);
      this.alCuadro(this.x, this);
      const r = this.alReposo;
      this.alReposo = null;
      r?.();
      return;
    }
    this.alCuadro(this.x, this);
  }
}

/** Muestreo de los fotogramas clave del compositor: uno por cuadro de una pantalla de 120 Hz. */
export const HZ_COMPOSITOR = 120;

/**
 * Valores del resorte cuadro a cuadro (a `hz`) desde `desde` hasta asentarse en `hasta`: los
 * fotogramas clave de una animación del compositor (resorte-compositor.ts). El último es
 * exactamente `hasta`. Con `maximoS` se corta una física que no se asienta.
 */
export function muestrasResorte(
  desde: number,
  hasta: number,
  velocidad: number,
  parametros: ParametrosResorte,
  umbral: number,
  hz = 60,
  maximoS = 2,
): number[] {
  const valores = [desde];
  const n = Math.ceil(maximoS * hz);
  for (let i = 1; i <= n; i++) {
    const e = estadoResorte(desde, hasta, velocidad, parametros, i / hz);
    if (Math.abs(e.valor - hasta) < umbral && Math.abs(e.velocidad) < umbral * 12) break;
    valores.push(e.valor);
  }
  valores.push(hasta);
  return valores;
}
