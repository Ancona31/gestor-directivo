// Niveles de efectos (docs/decisiones/2026-11-30-movimiento.md): "primero el rendimiento, luego
// la estética". Se resuelven en el sistema de diseño con UN atributo en <html>, data-efectos:
//
//   completo  como siempre: vidrio con desenfoque, ambiente con tramado, sombras grandes.
//   ligero    vidrio sin desenfoque (tinte sólido equivalente), velos sin desenfoque, ambiente
//             sin tramado. Las mismas animaciones.
//   minimo    fondos planos: sin vidrio, sin ambiente, sin sombras grandes; el movimiento se
//             reduce a desvanecimientos cortos (como prefers-reduced-motion).
//
// Cómo se elige (sin ajuste en vivo cuadro a cuadro; el aspecto no cambia mientras se usa):
//   1. Lo que la persona eligió en /tema (Efectos: Automático · Completos · Sencillos ·
//      Mínimos) manda sobre todo.
//   2. En Automático, lo que declara el equipo: navigator.deviceMemory (solo Chromium; si no
//      existe no se asume nada), connection.saveData, prefers-reduced-transparency y si hay
//      backdrop-filter. Cada señal solo puede BAJAR el nivel.
//   3. Una medición corta, una vez por dispositivo (medirEfectosUnaVez, cliente): si el equipo
//      no sostiene los cuadros con el nivel que tiene, la próxima vez que abra baja uno.
//
// Persistencia por DISPOSITIVO en localStorage (no en la base ni en cookie): el servidor no
// necesita saberlo y el guion del <head> lo lee antes del primer pintado, como el tema. La
// computadora compartida del piso conserva su elección aunque cambie la persona.
// Sin dependencias de React: lo usan el guion del <head>, el cliente y las pruebas.

export const NIVELES_EFECTOS = ["minimo", "ligero", "completo"] as const;
export type NivelEfectos = (typeof NIVELES_EFECTOS)[number];

export const PREFERENCIAS_EFECTOS = ["automatico", "completo", "ligero", "minimo"] as const;
export type PreferenciaEfectos = (typeof PREFERENCIAS_EFECTOS)[number];

/** Lo que eligió la persona en este dispositivo ("automatico" si nada). */
export const CLAVE_EFECTOS = "gd_efectos";
/** Resultado de la medición única ("v1:ligero"). Cambiar la versión vuelve a medir a todos. */
export const CLAVE_EFECTOS_MEDIDO = "gd_efectos_medido";
export const VERSION_MEDICION = "v1";

export const ETIQUETAS_EFECTOS: Record<PreferenciaEfectos, string> = {
  automatico: "Automático",
  completo: "Completos",
  ligero: "Sencillos",
  minimo: "Mínimos",
};

export function esPreferenciaEfectos(v: unknown): v is PreferenciaEfectos {
  return typeof v === "string" && (PREFERENCIAS_EFECTOS as readonly string[]).includes(v);
}

export interface SenalesEquipo {
  /** navigator.deviceMemory (GB, redondeado por el navegador); undefined si no lo expone. */
  memoriaGB?: number;
  /** navigator.connection.saveData. */
  ahorroDatos?: boolean;
  /** prefers-reduced-transparency: reduce. */
  menosTransparencia?: boolean;
  /** El navegador no tiene backdrop-filter (ni con prefijo). */
  sinDesenfoque?: boolean;
}

const indice = (n: NivelEfectos) => NIVELES_EFECTOS.indexOf(n);
const menor = (a: NivelEfectos, b: NivelEfectos) => (indice(a) <= indice(b) ? a : b);

/** Nivel según lo que declara el equipo. Lo que no existe no cuenta (no se asume lo peor). */
export function nivelDeclarado(s: SenalesEquipo): NivelEfectos {
  let n: NivelEfectos = "completo";
  if (typeof s.memoriaGB === "number" && s.memoriaGB > 0) {
    if (s.memoriaGB <= 2) n = "minimo";
    else if (s.memoriaGB <= 4) n = menor(n, "ligero");
  }
  if (s.ahorroDatos) n = menor(n, "ligero");
  if (s.menosTransparencia) n = menor(n, "ligero");
  if (s.sinDesenfoque) n = menor(n, "ligero");
  return n;
}

/** Lee "v1:ligero"; null si no hay medición válida de esta versión. */
export function leerMedicion(valor: string | null | undefined): NivelEfectos | null {
  if (!valor) return null;
  const [v, n] = valor.split(":");
  return v === VERSION_MEDICION && (NIVELES_EFECTOS as readonly string[]).includes(n)
    ? (n as NivelEfectos)
    : null;
}

/** El nivel que se aplica: la elección manual manda; en Automático, lo más bajo de las señales. */
export function resolverNivel(
  preferencia: string | null | undefined,
  senales: SenalesEquipo,
  medido: string | null | undefined,
): NivelEfectos {
  if (preferencia && preferencia !== "automatico" && esPreferenciaEfectos(preferencia))
    return preferencia as NivelEfectos;
  const declarado = nivelDeclarado(senales);
  const m = leerMedicion(medido);
  return m ? menor(declarado, m) : declarado;
}

/** Un nivel abajo (lo que hace la medición si el equipo no sostiene los cuadros). */
export function nivelInferior(n: NivelEfectos): NivelEfectos {
  return NIVELES_EFECTOS[Math.max(0, indice(n) - 1)];
}

/**
 * Guion en línea del <head>: pone data-efectos en <html> antes del primer pintado. Hace lo
 * mismo que resolverNivel (efectos.test.ts lo comprueba con los mismos casos). Tolerante: si
 * algo falla (almacenamiento bloqueado, API ausente), queda "completo", que es lo que pinta el
 * CSS sin atributo.
 */
export function guionEfectos(): string {
  const d = JSON.stringify({
    n: NIVELES_EFECTOS,
    c: CLAVE_EFECTOS,
    m: CLAVE_EFECTOS_MEDIDO,
    v: VERSION_MEDICION,
  });
  return `(function(){try{var D=${d},h=document.documentElement,p=null,m=null,w=window,nv=navigator,i=2,k;
try{p=w.localStorage.getItem(D.c);m=w.localStorage.getItem(D.m)}catch(e){}
if(p&&p!=="automatico"&&D.n.indexOf(p)>=0){i=D.n.indexOf(p)}else{
var dm=nv.deviceMemory;if(typeof dm==="number"&&dm>0){if(dm<=2)i=0;else if(dm<=4)i=Math.min(i,1)}
if(nv.connection&&nv.connection.saveData)i=Math.min(i,1);
if(w.matchMedia&&w.matchMedia("(prefers-reduced-transparency: reduce)").matches)i=Math.min(i,1);
if(typeof CSS!=="undefined"&&CSS&&CSS.supports&&!CSS.supports("backdrop-filter","blur(1px)")&&!CSS.supports("-webkit-backdrop-filter","blur(1px)"))i=Math.min(i,1);
if(m){var q=m.split(":");k=D.n.indexOf(q[1]);if(q[0]===D.v&&k>=0)i=Math.min(i,k)}}
h.setAttribute("data-efectos",D.n[i])}catch(e){}})()`;
}
