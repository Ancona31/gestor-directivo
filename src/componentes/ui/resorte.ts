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

export function prefiereMenosMovimiento(): boolean {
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
