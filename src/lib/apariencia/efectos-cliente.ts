// Niveles de efectos en el navegador (ver efectos.ts). Leer y guardar la elección del
// dispositivo, aplicar el atributo y la medición única al abrir.
import {
  CLAVE_EFECTOS,
  CLAVE_EFECTOS_MEDIDO,
  VERSION_MEDICION,
  esPreferenciaEfectos,
  nivelInferior,
  resolverNivel,
  type NivelEfectos,
  type PreferenciaEfectos,
  type SenalesEquipo,
} from "./efectos";

function leer(clave: string): string | null {
  try {
    return window.localStorage.getItem(clave);
  } catch {
    return null;
  }
}
function escribir(clave: string, valor: string | null) {
  try {
    if (valor === null) window.localStorage.removeItem(clave);
    else window.localStorage.setItem(clave, valor);
  } catch {
    /* almacenamiento bloqueado: queda solo para esta visita */
  }
}

export function senalesDelNavegador(): SenalesEquipo {
  const nv = navigator as Navigator & {
    deviceMemory?: number;
    connection?: { saveData?: boolean };
  };
  const media = (q: string) => {
    try {
      return window.matchMedia?.(q).matches === true;
    } catch {
      return false;
    }
  };
  const soporta = (p: string) => {
    try {
      return typeof CSS !== "undefined" && CSS.supports?.(p, "blur(1px)") === true;
    } catch {
      return true;
    }
  };
  return {
    memoriaGB: typeof nv.deviceMemory === "number" ? nv.deviceMemory : undefined,
    ahorroDatos: nv.connection?.saveData === true,
    menosTransparencia: media("(prefers-reduced-transparency: reduce)"),
    sinDesenfoque:
      typeof CSS !== "undefined" &&
      typeof CSS.supports === "function" &&
      !soporta("backdrop-filter") &&
      !soporta("-webkit-backdrop-filter"),
  };
}

export function preferenciaEfectos(): PreferenciaEfectos {
  const v = leer(CLAVE_EFECTOS);
  return esPreferenciaEfectos(v) ? v : "automatico";
}

/** El nivel que toca en este dispositivo ahora mismo. */
export function nivelEfectosActual(): NivelEfectos {
  return resolverNivel(leer(CLAVE_EFECTOS), senalesDelNavegador(), leer(CLAVE_EFECTOS_MEDIDO));
}

/** Lo que Automático elegiría (para decirlo en /tema). */
export function nivelAutomatico(): NivelEfectos {
  return resolverNivel("automatico", senalesDelNavegador(), leer(CLAVE_EFECTOS_MEDIDO));
}

export function aplicarEfectos(n: NivelEfectos = nivelEfectosActual()) {
  const h = document.documentElement;
  if (h.getAttribute("data-efectos") !== n) h.setAttribute("data-efectos", n);
}

/** Guarda la elección (solo este dispositivo) y la aplica al momento. */
export function elegirEfectos(p: PreferenciaEfectos) {
  escribir(CLAVE_EFECTOS, p === "automatico" ? null : p);
  aplicarEfectos();
}

/**
 * Medición ÚNICA por dispositivo: con la app ya quieta, desliza durante ~0.7 s una capa de
 * vidrio del tamaño de la ventana (casi invisible, 2 % de opacidad) con el material del nivel
 * actual y cuenta los cuadros. Si se pierde más de 1 de cada 5 respecto al ritmo de la pantalla
 * en reposo, guarda un nivel abajo, que se aplica la PRÓXIMA vez que abra (el aspecto no cambia
 * mientras se usa). No vuelve a medir salvo que cambie VERSION_MEDICION.
 *
 * Mide con requestAnimationFrame: cuando la GPU no alcanza, el navegador también espacia los
 * cuadros del hilo principal. Es una cota aproximada; no sustituye probar en el equipo real.
 */
export function medirEfectosUnaVez(): () => void {
  let cancelado = false;
  const fin = () => {
    cancelado = true;
  };
  if (typeof window === "undefined" || typeof requestAnimationFrame !== "function") return fin;
  if (preferenciaEfectos() !== "automatico" || leer(CLAVE_EFECTOS_MEDIDO)) return fin;
  // Navegador automatizado (pruebas): no mide, salvo que la prueba lo pida.
  if (navigator.webdriver && !(window as { __medirEfectos?: boolean }).__medirEfectos) return fin;
  const nivel = nivelEfectosActual();
  if (nivel === "minimo") {
    escribir(CLAVE_EFECTOS_MEDIDO, `${VERSION_MEDICION}:minimo`);
    return fin;
  }

  const cuadros = (n: number, alTerminar: (marcas: number[]) => void) => {
    const marcas: number[] = [];
    const paso = (t: number) => {
      if (cancelado) return;
      marcas.push(t);
      if (marcas.length < n) requestAnimationFrame(paso);
      else alTerminar(marcas);
    };
    requestAnimationFrame(paso);
  };
  const mediana = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)] ?? 0;
  const intervalos = (m: number[]) => m.slice(1).map((t, i) => t - m[i]);

  const empezar = () => {
    if (cancelado || document.visibilityState !== "visible") return;
    // Ritmo de la pantalla en reposo (60, 120, o 30 con ahorro de batería).
    cuadros(16, (reposo) => {
      const base = mediana(intervalos(reposo));
      if (!base || cancelado) return;
      const capa = document.createElement("div");
      capa.setAttribute("aria-hidden", "true");
      capa.className = "vidrio";
      capa.style.cssText =
        "position:fixed;inset:0;pointer-events:none;z-index:2147483647;opacity:0.02;border-radius:0";
      document.body.appendChild(capa);
      const anim = capa.animate?.(
        [{ transform: "translate3d(0,0,0)" }, { transform: "translate3d(-24px,12px,0)" }],
        { duration: 350, iterations: 2, direction: "alternate", easing: "ease-in-out" },
      );
      const inicio = performance.now();
      const marcas: number[] = [];
      const paso = (t: number) => {
        if (cancelado) return terminar(null);
        marcas.push(t);
        if (t - inicio < 700) requestAnimationFrame(paso);
        else terminar(marcas);
      };
      const terminar = (m: number[] | null) => {
        anim?.cancel();
        capa.remove();
        // Si la pestaña se ocultó a medio camino, la medición no vale: otra vez la próxima.
        if (!m || document.visibilityState !== "visible" || m.length < 4) return;
        const d = intervalos(m);
        const perdidos = d.reduce((a, x) => a + Math.max(0, Math.round(x / base) - 1), 0);
        const esperados = d.length + perdidos;
        const sostiene = perdidos / Math.max(1, esperados) <= 0.2;
        escribir(
          CLAVE_EFECTOS_MEDIDO,
          `${VERSION_MEDICION}:${sostiene ? nivel : nivelInferior(nivel)}`,
        );
      };
      requestAnimationFrame(paso);
    });
  };

  // Con la app quieta: tras la carga, un respiro y el primer momento ocioso del navegador.
  const ocioso = (f: () => void) => {
    const w = window as Window & {
      requestIdleCallback?: (f: () => void, o?: { timeout: number }) => number;
    };
    if (w.requestIdleCallback) w.requestIdleCallback(f, { timeout: 4000 });
    else f();
  };
  const t = window.setTimeout(() => ocioso(empezar), 2500);
  return () => {
    cancelado = true;
    window.clearTimeout(t);
  };
}
