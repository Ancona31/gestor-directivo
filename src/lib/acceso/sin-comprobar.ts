/**
 * Lo que responde el proxy cuando no pudo leer de quién es la petición (503). No es «sin acceso»:
 * la persona conserva su sesión y solo hay que volver a intentarlo. Página suelta, sin JavaScript,
 * sin datos y sin nombrar ninguna pantalla: con la identidad sin leer no se sabe a cuál puede entrar
 * (la colegiada y el proveedor están confinados en la suya). Mismo aspecto que
 * public/sin-conexion.html. «Reintentar» es un enlace vacío: abre otra vez esta misma dirección.
 */

/** Para acciones del servidor y peticiones de datos (texto llano). */
export const TEXTO_SIN_COMPROBAR = "No pudimos comprobar tu acceso. Vuelve a intentarlo.";

/** «No se pudo leer quién es»: ni sesión buena ni sesión terminada (null). Nunca deja pasar. */
export const SIN_COMPROBAR = "sin_comprobar";

/**
 * Lo que contesta una acción que no se hizo porque no se pudo comprobar la sesión. Es un rechazo con
 * motivo, sin `sesionVencida`: la pantalla conserva lo escrito, lo dice y deja repetir.
 */
export const NO_SE_PUDO_COMPROBAR = {
  ok: false,
  codigo: "otro",
  error: TEXTO_SIN_COMPROBAR,
} as const;

/** Una lectura de sesión para una guarda: lo que diga, o `SIN_COMPROBAR` si la lectura falló. */
export async function comprobar<T>(lectura: Promise<T>): Promise<T | typeof SIN_COMPROBAR> {
  try {
    return await lectura;
  } catch (e) {
    console.error("no se pudo comprobar el acceso", e);
    return SIN_COMPROBAR;
  }
}

/**
 * Lo mismo para lo que no es la sesión (un enlace, el hospital de este equipo, un teléfono): la
 * lectura falló y no se sabe qué había. También es el `?motivo=` que lleva la dirección de una
 * redirección: solo elige un aviso fijo, que no dice si lo que se abrió existe.
 */
export const SIN_LEER = "sin_leer";
/** Otro `?motivo=`: el enlace pudo quedar usado, pero no llegó la respuesta. */
export const SIN_SABER = "sin_saber";
export const TEXTO_INSTALACION_SIN_LEER = "No pudimos revisar tu enlace. Vuelve a intentarlo.";
export const TEXTO_REGISTRO_SIN_LEER = "No pudimos revisar este enlace. Vuelve a intentarlo.";
export const TEXTO_HOSPITAL_SIN_LEER = "No pudimos leer tu hospital. Vuelve a intentarlo.";

/** Lo que diga la lectura, o `SIN_LEER` si falló. */
export async function leer<T>(lectura: Promise<T>): Promise<T | typeof SIN_LEER> {
  try {
    return await lectura;
  } catch (e) {
    console.error("no se pudo leer", e);
    return SIN_LEER;
  }
}

/** ¿El servicio de cuentas no contestó (red, 5xx o 408)? Un rechazo suyo (los demás 4xx) no lo es. */
export function cuentasSinRespuesta(error: { status?: number }): boolean {
  const estado = error.status ?? 0;
  return estado < 400 || estado >= 500 || estado === 408;
}

export const PAGINA_SIN_COMPROBAR = `<!doctype html>
<html lang="es-MX">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="theme-color" content="#f2f2f7" media="(prefers-color-scheme: light)">
<meta name="theme-color" content="#000000" media="(prefers-color-scheme: dark)">
<title>No pudimos comprobar tu acceso · Argus</title>
<style>
:root{color-scheme:light dark;--fondo:#f2f2f7;--texto:#000;--sec:#6c6c70;--acento:#0071e3}
@media (prefers-color-scheme:dark){:root{--fondo:#000;--texto:#fff;--sec:#aeaeb2}}
*{box-sizing:border-box}
body{margin:0;min-height:100dvh;display:grid;place-items:center;background:var(--fondo);color:var(--texto);font:17px/1.35 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;letter-spacing:-.02em;padding:max(24px,env(safe-area-inset-top)) max(20px,env(safe-area-inset-right)) max(24px,env(safe-area-inset-bottom)) max(20px,env(safe-area-inset-left))}
main{max-width:22rem;text-align:center;display:flex;flex-direction:column;align-items:center;gap:10px}
h1{font-size:22px;line-height:28px;margin:0}
p{margin:0;color:var(--sec);font-size:15px;line-height:20px}
a{margin-top:18px;min-height:44px;padding:0 22px;display:inline-flex;align-items:center;border-radius:999px;background:var(--acento);color:#fff;font-weight:600;text-decoration:none}
a:active{transform:scale(.97)}
a:focus-visible{outline:3px solid var(--acento);outline-offset:3px}
</style>
</head>
<body>
<main data-sin-comprobar>
<h1>No pudimos comprobar tu acceso</h1>
<p>Es una falla del sistema o de la red; tu sesión sigue como estaba. Espera un momento y vuelve a intentarlo.</p>
<a href="">Reintentar</a>
</main>
</body>
</html>
`;
