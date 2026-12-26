import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

/** ¿El archivo se omite entero con este entorno? Solo cuando un `test.skip(a || b, …)` suelto (sin
 *  sangría: aplica a todo el archivo) tiene un término que ya es verdadero por una variable de
 *  entorno. Lo que no se entienda cuenta como que sí corre. */
export function seOmiteEntero(codigo: string, entorno: Record<string, string | undefined>) {
  const limpio = codigo.replace(/\/\*[\s\S]*?\*\//g, "");
  const constantes = new Map(
    [...limpio.matchAll(/^const (\w+) = process\.env\.(\w+);$/gm)].map((m) => [m[1], m[2]]),
  );
  const cumple = (termino: string) => {
    const falta = /^!(?:process\.env\.)?(\w+)$/.exec(termino);
    if (falta) {
      const variable = termino.includes("process.env.") ? falta[1] : constantes.get(falta[1]);
      return variable !== undefined && !entorno[variable];
    }
    const distinta = /^process\.env\.(\w+) !== "([^"]*)"$/.exec(termino);
    return distinta !== null && entorno[distinta[1]] !== distinta[2];
  };
  return [...limpio.matchAll(/^test\.skip\(\s*([^,]*),/gm)].some(([, condicion]) => {
    if (/&&|[?()]/.test(condicion)) return false;
    return condicion.split("||").some((t) => cumple(t.trim()));
  });
}

/** Archivos de `carpeta` que se omiten enteros: `--shard` reparte por número de pruebas y, si los
 *  cuenta, una parte sale con menos trabajo que las demás. */
export function archivosOmitidos(carpeta: string, entorno = process.env) {
  return readdirSync(carpeta)
    .filter((a) => a.endsWith(".spec.ts"))
    .filter((a) => seOmiteEntero(readFileSync(join(carpeta, a), "utf8"), entorno))
    .sort();
}
