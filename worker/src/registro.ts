// Logs en una línea JSON. Solo admite campos operativos: nunca chat_id, correo, texto
// del mensaje, nombres ni el token. El tipo cerrado impide pasar cualquier otra cosa.

export interface CamposRegistro {
  mensaje_id?: string;
  canal?: string;
  resultado?: string;
  error?: string;
  cantidad?: number;
  intentos?: number;
  modo?: string;
  hosts?: readonly string[];
}

export type Nivel = "info" | "aviso" | "error";

export interface Registro {
  (nivel: Nivel, evento: string, campos?: CamposRegistro): void;
}

const CLAVES = new Set<keyof CamposRegistro>([
  "mensaje_id", "canal", "resultado", "error", "cantidad", "intentos", "modo", "hosts",
]);

export function crearRegistro(escribir: (linea: string) => void = (l) => process.stdout.write(l + "\n")): Registro {
  return (nivel, evento, campos = {}) => {
    const limpio: Record<string, unknown> = {};
    // Defensa en profundidad por si alguien fuerza el tipo.
    for (const [k, v] of Object.entries(campos)) {
      if (CLAVES.has(k as keyof CamposRegistro)) limpio[k] = v;
    }
    escribir(JSON.stringify({ t: new Date().toISOString(), nivel, evento, ...limpio }));
  };
}

export const registroMudo: Registro = () => {};

/** Código corto y seguro de registrar a partir de cualquier error (sin su mensaje). */
export function codigoDeError(e: unknown): string {
  if (e && typeof e === "object" && "name" in e && typeof e.name === "string") {
    return e.name.replace(/[^A-Za-z0-9_]/g, "").slice(0, 40) || "error";
  }
  return "error";
}
