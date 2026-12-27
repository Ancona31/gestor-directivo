// Apariencia por persona (0130; docs/decisiones/2026-11-30-tema-por-usuario.md): tema del modo
// claro, intensidad y claro/oscuro/automático. Sin dependencias de Node ni de React: lo usan el
// proxy, las acciones del servidor, el guion del <head> y los componentes de cliente.
//
// Cómo llega al primer pintado sin parpadeo (ver docs/estado/reportes/f1-tema-usuario.md):
//   1. La preferencia vive en la base (public.preferencias_apariencia) y la COOKIE ESPEJO
//      `gd_apariencia` la copia en cada navegador ("verde.120.automatica").
//   2. El proxy, en cada carga completa de una pantalla con sesión, pregunta a la base
//      (app.fn_mi_apariencia) y reescribe la cookie si cambió en otro dispositivo, o la pone de
//      fábrica en la computadora compartida del piso. Llega en la MISMA respuesta del HTML.
//   3. El guion en línea del <head> (guionApariencia) lee la cookie y pone data-tema,
//      data-apariencia y --k en <html> mientras el navegador analiza el HTML: antes de pintar
//      y antes de React. El <html> estático de la app no cambia (la caché de Next sigue
//      sirviendo el mismo cascarón para todos).
//   4. En las pantallas sin sesión (/entrar, /sin-acceso, /instalar…) el guion ignora la
//      cookie: siempre el de fábrica.

export const TEMAS_CLARO = ["actual", "verde", "acero", "piedra"] as const;
export type TemaClaro = (typeof TEMAS_CLARO)[number];

export const APARIENCIAS = ["clara", "oscura", "automatica"] as const;
export type Apariencia = (typeof APARIENCIAS)[number];

export interface PreferenciaApariencia {
  tema: TemaClaro;
  /** Porcentaje: 40 a 140, en pasos de 5. */
  intensidad: number;
  apariencia: Apariencia;
}

export const INTENSIDAD_MIN = 40;
export const INTENSIDAD_MAX = 140;
export const INTENSIDAD_PASO = 5;

/** De fábrica (corrección del dueño, 30-nov): el "Actual" al 100 %, apariencia automática. */
export const APARIENCIA_DE_FABRICA: PreferenciaApariencia = {
  tema: "actual",
  intensidad: 100,
  apariencia: "automatica",
};

export const COOKIE_APARIENCIA = "gd_apariencia";
/** Un año: la cookie es solo un espejo; la base manda y el proxy la corrige. */
export const COOKIE_APARIENCIA_SEGUNDOS = 60 * 60 * 24 * 365;
/**
 * La lee el guion del <head>, así que no es httpOnly. No lleva Secure a propósito: no guarda
 * nada sensible, y así el servidor y el navegador escriben la MISMA cookie también en
 * http://localhost (una Secure no se deja pisar desde una página http).
 */
export const OPCIONES_COOKIE_APARIENCIA = {
  path: "/",
  maxAge: COOKIE_APARIENCIA_SEGUNDOS,
  sameSite: "lax",
  httpOnly: false,
} as const;

/** Nombre, descripción y muestra (para la pantalla Tema). */
export const DESCRIPCION_TEMAS: Record<TemaClaro, { nombre: string; detalle: string }> = {
  actual: { nombre: "Actual", detalle: "Azul tenue, el de siempre" },
  verde: { nombre: "Verde institucional", detalle: "Verde profundo y sobrio" },
  acero: { nombre: "Azul acero", detalle: "Frío y técnico, hermano del oscuro" },
  piedra: { nombre: "Piedra y grafito", detalle: "Casi sin color: lo clínico resalta" },
};

/**
 * Pantallas que siempre usan el tema de fábrica aunque el navegador tenga la cookie de alguien:
 * las públicas, sin sesión. El guion del <head> y el aplicador de cliente usan esta lista.
 */
export const RUTAS_APARIENCIA_DE_FABRICA = [
  "/entrar",
  "/sin-acceso",
  "/instalar",
  "/recuperar-jefe",
  "/e",
  // La programación pública: en claro, salvo que el aparato pida oscuro.
  "/dia",
  "/tele",
] as const;

export function rutaDeFabrica(ruta: string): boolean {
  return RUTAS_APARIENCIA_DE_FABRICA.some((base) => ruta === base || ruta.startsWith(`${base}/`));
}

export function esTemaClaro(v: unknown): v is TemaClaro {
  return typeof v === "string" && (TEMAS_CLARO as readonly string[]).includes(v);
}

export function esApariencia(v: unknown): v is Apariencia {
  return typeof v === "string" && (APARIENCIAS as readonly string[]).includes(v);
}

export function intensidadValida(v: unknown): v is number {
  return (
    typeof v === "number" &&
    Number.isInteger(v) &&
    v >= INTENSIDAD_MIN &&
    v <= INTENSIDAD_MAX &&
    v % INTENSIDAD_PASO === 0
  );
}

/** Lleva cualquier número al paso más cercano dentro del rango. */
export function ajustarIntensidad(v: number): number {
  if (!Number.isFinite(v)) return APARIENCIA_DE_FABRICA.intensidad;
  const paso = Math.round(v / INTENSIDAD_PASO) * INTENSIDAD_PASO;
  return Math.min(INTENSIDAD_MAX, Math.max(INTENSIDAD_MIN, paso));
}

export function preferenciaValida(p: unknown): p is PreferenciaApariencia {
  if (!p || typeof p !== "object") return false;
  const x = p as Record<string, unknown>;
  return esTemaClaro(x.tema) && intensidadValida(x.intensidad) && esApariencia(x.apariencia);
}

export function mismaPreferencia(a: PreferenciaApariencia, b: PreferenciaApariencia): boolean {
  return a.tema === b.tema && a.intensidad === b.intensidad && a.apariencia === b.apariencia;
}

export function esDeFabrica(p: PreferenciaApariencia): boolean {
  return mismaPreferencia(p, APARIENCIA_DE_FABRICA);
}

/** Valor de la cookie espejo: "tema.intensidad.apariencia". */
export function serializarApariencia(p: PreferenciaApariencia): string {
  return `${p.tema}.${p.intensidad}.${p.apariencia}`;
}

/** Lee la cookie espejo; cualquier cosa rara vuelve a la de fábrica. */
export function leerApariencia(valor: string | null | undefined): PreferenciaApariencia {
  if (!valor) return APARIENCIA_DE_FABRICA;
  const [tema, intensidad, apariencia] = decodeURIComponent(valor).split(".");
  const p = { tema, intensidad: Number(intensidad), apariencia };
  return preferenciaValida(p) ? p : APARIENCIA_DE_FABRICA;
}

/** Lo que la base devuelve (fn_mi_apariencia) a la preferencia de la app. */
export function deFilaBase(
  fila: { tema_claro: string; intensidad: number; apariencia: string } | null | undefined,
): PreferenciaApariencia {
  if (!fila) return APARIENCIA_DE_FABRICA;
  const p = { tema: fila.tema_claro, intensidad: fila.intensidad, apariencia: fila.apariencia };
  return preferenciaValida(p) ? p : APARIENCIA_DE_FABRICA;
}

// ── Color de la barra del sistema (meta theme-color) ──────────────────────────────────────────
// Lo mismo que --t-fondo en globals.css: papel + tinte × (porcentaje × intensidad), en sRGB.
export const FONDO_CLARO: Record<TemaClaro, { papel: string; tinte: string; porcentaje: number }> =
  {
    actual: { papel: "#f2f2f7", tinte: "#f2f2f7", porcentaje: 0 },
    verde: { papel: "#f5f7f5", tinte: "#2f6a50", porcentaje: 9 },
    acero: { papel: "#f4f6f8", tinte: "#2a5578", porcentaje: 9 },
    piedra: { papel: "#f7f6f3", tinte: "#7a6a55", porcentaje: 10 },
  };
/**
 * Igual que --o-fondo: la pareja oscura de cada tema (casi negro teñido). El Actual oscuro no
 * sigue la intensidad (sigue: false), como en la maqueta.
 */
export const FONDO_OSCURO: Record<
  TemaClaro,
  { papel: string; tinte: string; porcentaje: number; sigue: boolean }
> = {
  actual: { papel: "#000000", tinte: "#000000", porcentaje: 0, sigue: false },
  verde: { papel: "#030605", tinte: "#0f3324", porcentaje: 16, sigue: true },
  acero: { papel: "#030607", tinte: "#0d2a30", porcentaje: 16, sigue: true },
  piedra: { papel: "#070605", tinte: "#221c14", porcentaje: 18, sigue: true },
};

export function mezclar(tinte: string, papel: string, porcentaje: number): string {
  const a = parseInt(tinte.slice(1), 16);
  const b = parseInt(papel.slice(1), 16);
  const t = Math.min(100, Math.max(0, porcentaje)) / 100;
  let salida = "#";
  for (const corrimiento of [16, 8, 0]) {
    const x = (a >> corrimiento) & 255;
    const y = (b >> corrimiento) & 255;
    salida += Math.round(x * t + y * (1 - t))
      .toString(16)
      .padStart(2, "0");
  }
  return salida;
}

export function fondoClaro(p: PreferenciaApariencia): string {
  const f = FONDO_CLARO[p.tema];
  return mezclar(f.tinte, f.papel, (f.porcentaje * p.intensidad) / 100);
}

export function fondoOscuro(p: PreferenciaApariencia): string {
  const f = FONDO_OSCURO[p.tema];
  return mezclar(f.tinte, f.papel, (f.porcentaje * (f.sigue ? p.intensidad : 100)) / 100);
}

// ── Guion del <head> ──────────────────────────────────────────────────────────────────────────
/**
 * Guion en línea que corre al analizar el <head>, antes del primer pintado: lee la cookie espejo
 * (salvo en las pantallas de fábrica) y pone en <html> data-tema, data-apariencia y --k, y el
 * color de la barra del sistema. Autocontenido (sin módulos) y tolerante: si algo falla, queda
 * el de fábrica que ya pinta el CSS. Debe hacer lo mismo que aplicarEnDocumento (cliente.ts);
 * apariencia.test.ts lo comprueba.
 */
export function guionApariencia(): string {
  const datos = JSON.stringify({
    c: COOKIE_APARIENCIA,
    r: RUTAS_APARIENCIA_DE_FABRICA,
    t: TEMAS_CLARO,
    a: APARIENCIAS,
    f: FONDO_CLARO,
    o: FONDO_OSCURO,
    d: APARIENCIA_DE_FABRICA,
    min: INTENSIDAD_MIN,
    max: INTENSIDAD_MAX,
    paso: INTENSIDAD_PASO,
  });
  return `(function(){try{var D=${datos},h=document.documentElement,p=location.pathname,v=null,i;
var fab=false;for(i=0;i<D.r.length;i++){if(p===D.r[i]||p.indexOf(D.r[i]+"/")===0)fab=true}
if(!fab){var m=document.cookie.match(new RegExp("(?:^|; )"+D.c+"=([^;]*)"));if(m)v=decodeURIComponent(m[1]).split(".")}
var t=D.d.tema,k=D.d.intensidad,a=D.d.apariencia;
if(v&&D.t.indexOf(v[0])>=0&&D.a.indexOf(v[2])>=0){var n=+v[1];if(n>=D.min&&n<=D.max&&n%D.paso===0){t=v[0];k=n;a=v[2]}}
h.setAttribute("data-tema",t);h.setAttribute("data-apariencia",a);h.style.setProperty("--k",String(k/100));
function mx(f,q){var x=parseInt(f.tinte.slice(1),16),y=parseInt(f.papel.slice(1),16),r="#",s=[16,8,0],j;
for(j=0;j<3;j++){r+=("0"+Math.round(((x>>s[j])&255)*q+((y>>s[j])&255)*(1-q)).toString(16)).slice(-2)}return r}
var c=mx(D.f[t],D.f[t].porcentaje*k/10000),fo=D.o[t],o=mx(fo,fo.porcentaje*(fo.sigue?k:100)/10000);
var ms=document.querySelectorAll('meta[name="theme-color"]');for(i=0;i<ms.length;i++){var md=ms[i].getAttribute("media")||"";
ms[i].setAttribute("content",a==="oscura"?o:a==="clara"?c:md.indexOf("dark")>=0?o:c)}
}catch(e){}})()`;
}
