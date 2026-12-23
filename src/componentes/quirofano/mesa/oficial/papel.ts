/** La ruta del PDF de la programación oficial. `ver`: la vista previa (no cuenta como impresión). */
export function rutaPapel(
  dias: readonly string[],
  { version, ver }: { version?: number | null; ver?: boolean } = {},
): string {
  const q = new URLSearchParams({ tipo: "programacion_oficial", dias: dias.join(",") });
  if (version) q.set("version", String(version));
  if (ver) q.set("ver", "1");
  return `/api/quirofano/pdf?${q}`;
}
