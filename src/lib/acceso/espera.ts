/**
 * Cuánto falta para volver a probar el PIN desde una red frenada (0825): «en 25 min», «en 2 h» o
 * «en 1 día». Sin hora, «en unos minutos». Nunca «en 0 min».
 */
export function esperaLegible(hasta: string | null, ahora = Date.now()): string {
  const instante = hasta ? Date.parse(hasta) : Number.NaN;
  if (Number.isNaN(instante)) return "en unos minutos";
  const minutos = Math.max(1, Math.ceil((instante - ahora) / 60_000));
  if (minutos < 60) return `en ${minutos} min`;
  const horas = Math.ceil(minutos / 60);
  if (horas < 24) return `en ${horas} h`;
  const dias = Math.ceil(horas / 24);
  return `en ${dias} día${dias > 1 ? "s" : ""}`;
}
