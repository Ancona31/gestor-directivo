/**
 * Nombre corto del equipo a partir del navegador («Windows · Chrome», «iPhone · Safari»). Solo
 * para que la persona reconozca dónde pasó algo (sus dispositivos, intentos de su PIN); no
 * identifica a nadie ni sirve de prueba.
 */
export function describirEquipo(ua: string | null | undefined): string {
  const u = ua ?? "";
  const sistema = /iPhone/.test(u)
    ? "iPhone"
    : /iPad/.test(u)
      ? "iPad"
      : /Android/.test(u)
        ? "Android"
        : /Mac OS X|Macintosh/.test(u)
          ? "Mac"
          : /Windows/.test(u)
            ? "Windows"
            : /Linux/.test(u)
              ? "Linux"
              : "Dispositivo";
  const programa = /Edg\//.test(u)
    ? "Edge"
    : /Chrome\//.test(u)
      ? "Chrome"
      : /Firefox\//.test(u)
        ? "Firefox"
        : /Safari\//.test(u)
          ? "Safari"
          : null;
  return programa ? `${sistema} · ${programa}` : sistema;
}
