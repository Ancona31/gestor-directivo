/**
 * Dónde está dentro de su página, en la dirección (`?ver=`, `?solicitud=`): el botón de regresar del
 * teléfono vuelve a la lista en vez de sacarlo de la app. Sin ir al servidor.
 */
export function ir(donde: { ver?: string; solicitud?: string }, reemplazar = false): void {
  const q = new URLSearchParams(donde).toString();
  const ruta = `${window.location.pathname}${q ? `?${q}` : ""}`;
  if (reemplazar) window.history.replaceState(null, "", ruta);
  else window.history.pushState(null, "", ruta);
}
