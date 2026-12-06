/**
 * Nombre corto del paciente para las filas angostas (el jefe, 6 dic: en el celular «aunque sea el
 * nombre y el primer apellido»): «Luis Felipe Tun Cauich» → «Luis Felipe Tun». Solo se usa cuando
 * el nombre completo no cabe en su renglón; el completo sigue en el título y para el lector.
 *
 * La base guarda un solo texto («Nombre(s) Paterno Materno»), así que se lee como lo lee una
 * persona: con tres partes o más, la última es el segundo apellido y se quita; con dos o menos, no
 * se quita nada (no se sabe cuál falta). Las partículas («de», «de la», «del», «y»…) van con la
 * palabra que sigue («Juan Pérez de la Cruz» → «Juan Pérez»; «María de los Ángeles Pérez López» →
 * «María de los Ángeles Pérez»). Si viene «Apellidos, Nombres», se voltea («Tun Cauich, Luis» →
 * «Luis Tun»). Nunca devuelve una inicial ni vacío si el nombre trae algo.
 */

const PARTICULAS = new Set(["de", "del", "la", "las", "los", "y", "e", "van", "von", "da", "di"]);

/** Palabras agrupadas en partes: las partículas se pegan a la palabra que sigue. */
function partes(texto: string): string[] {
  const palabras = texto.split(" ").filter(Boolean);
  const salida: string[] = [];
  let pendiente: string[] = [];
  for (const p of palabras) {
    if (PARTICULAS.has(p.toLowerCase())) {
      pendiente.push(p);
      continue;
    }
    salida.push([...pendiente, p].join(" "));
    pendiente = [];
  }
  // Partículas al final (nombre a medio escribir): se pegan a la parte anterior.
  if (pendiente.length) {
    if (salida.length) salida[salida.length - 1] += ` ${pendiente.join(" ")}`;
    else salida.push(pendiente.join(" "));
  }
  return salida;
}

export function nombrePacienteCorto(nombre: string | null | undefined): string {
  const limpio = (nombre ?? "").trim().replace(/\s+/g, " ");
  if (!limpio) return "";
  const coma = limpio.indexOf(",");
  if (coma > 0) {
    const apellidos = partes(limpio.slice(0, coma).trim());
    const nombres = limpio.slice(coma + 1).trim();
    if (!nombres) return apellidos.join(" ") || limpio;
    return apellidos.length ? `${nombres} ${apellidos[0]}` : nombres;
  }
  const p = partes(limpio);
  return p.length >= 3 ? p.slice(0, -1).join(" ") : limpio;
}
