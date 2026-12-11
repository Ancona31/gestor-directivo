import { nombreNormalizado, nombreSuficiente } from "./accesos-jefatura";
import { revisarTelefono } from "./mensaje-codigo";

/**
 * «Agregar personas» con un renglón por persona (maqueta acceso-telegram.html, secciones 1A y 6A;
 * docs/especificacion/origen/acceso.md «Códigos por Telegram», objeción del jefe: nombre y teléfono
 * nunca en un mismo texto). Reglas puras de la revisión al escribir: cada renglón dice qué le falta
 * y el botón «Vista previa (N)» no deja avanzar mientras haya un error. La base vuelve a revisar
 * (envio-codigos.ts y 0816) y sus errores por renglón se ponen en su renglón (erroresDeLaBase).
 */

export interface RenglonPersona {
  /** Identificador estable del renglón en la pantalla (no es de la base). */
  id: string;
  nombre: string;
  /** Lo que se escribió en la casilla del teléfono (con o sin espacios). */
  telefono: string;
}

export type EstadoRenglon = "vacio" | "error" | "sin_telefono" | "bien";

export interface RevisionRenglon {
  id: string;
  estado: EstadoRenglon;
  /** El texto bajo el renglón («10 números ✓», «Faltan 2 números.»…); vacío si no dice nada. */
  mensaje: string;
  /** Los 10 números, o null sin teléfono (o con error). */
  telefono: string | null;
}

export interface RevisionFormulario {
  renglones: RevisionRenglon[];
  /** Renglones con algo escrito (los vacíos no cuentan ni estorban). */
  personas: number;
  errores: number;
  conTelefono: number;
  /** «Corrige 3 renglones para continuar.», o null. */
  resumen: string | null;
  /** «Vista previa (N)» se puede tocar. */
  listo: boolean;
}

/** Hasta 12 números (lo que deja escribir la casilla: así se ve que «sobra» uno). */
export function soloNumeros(texto: string, maximo = 12): string {
  return texto.replace(/\D/g, "").slice(0, maximo);
}

/** «999 555 0101» mientras se escribe (3, 3 y el resto). */
export function formatoTelefono(texto: string): string {
  const d = soloNumeros(texto);
  if (d.length > 6) return `${d.slice(0, 3)} ${d.slice(3, 6)} ${d.slice(6)}`;
  if (d.length > 3) return `${d.slice(0, 3)} ${d.slice(3)}`;
  return d;
}

/** «+52 999 555 0101» para la revisión. */
export function telefonoConLada(telefono: string): string {
  return `+52 ${formatoTelefono(telefono)}`;
}

/** Un nombre: sin espacios de más. */
export function nombreLimpio(nombre: string): string {
  return nombre.replace(/\s+/g, " ").trim();
}

/** Revisa todos los renglones juntos (los teléfonos repetidos se ven entre renglones). */
export function revisarRenglones(
  renglones: readonly RenglonPersona[],
  erroresBase: Readonly<Record<string, string>> = {},
): RevisionFormulario {
  const numeros = renglones.map((r) => soloNumeros(r.telefono, 20));
  const nombres = renglones.map((r) => nombreLimpio(r.nombre));
  const claves = nombres.map(nombreNormalizado);
  const revision = renglones.map((r, i): RevisionRenglon => {
    const nombre = nombres[i];
    const d = numeros[i];
    const telefonoEscrito = r.telefono.trim() !== "";
    if (!nombre && !telefonoEscrito)
      return { id: r.id, estado: "vacio", mensaje: "", telefono: null };
    const error = (mensaje: string): RevisionRenglon => ({
      id: r.id,
      estado: "error",
      mensaje,
      telefono: null,
    });
    if (!nombre) return error("Falta el nombre.");
    if (!nombreSuficiente(nombre)) return error("Escribe el nombre completo.");
    const antes = claves.findIndex((c, k) => k < i && c === claves[i] && nombres[k]);
    if (antes >= 0) return error("Ese nombre ya está en la lista.");
    if (!telefonoEscrito)
      return erroresBase[r.id]
        ? error(erroresBase[r.id])
        : {
            id: r.id,
            estado: "sin_telefono",
            mensaje: "Sin teléfono: le compartes el código tú.",
            telefono: null,
          };
    const revisado = revisarTelefono(r.telefono);
    if (!revisado.ok) return error(revisado.error);
    const otro = numeros.findIndex((x, k) => k !== i && x === d);
    if (otro >= 0) return error(`Mismo teléfono que ${nombres[otro] || "otra persona"}.`);
    if (erroresBase[r.id]) return error(erroresBase[r.id]);
    return { id: r.id, estado: "bien", mensaje: "10 números ✓", telefono: revisado.telefono };
  });
  const errores = revision.filter((r) => r.estado === "error").length;
  const personas = revision.filter((r) => r.estado !== "vacio").length;
  return {
    renglones: revision,
    personas,
    errores,
    conTelefono: revision.filter((r) => r.estado === "bien").length,
    resumen: errores
      ? `Corrige ${errores} ${errores === 1 ? "renglón" : "renglones"} para continuar.`
      : null,
    listo: errores === 0 && personas > 0,
  };
}

/** «Vista previa (5)». */
export function textoVistaPrevia(personas: number): string {
  return `Vista previa (${personas})`;
}

/**
 * Los errores por renglón que devuelve la base («Renglón 3: el teléfono lleva 10 números»,
 * «Renglones 2 y 5: el mismo teléfono», «Persona 4: ese teléfono ya es de otra persona del
 * servicio»), con el número de renglón de la lista enviada (desde 1). Null si no es de renglón.
 */
export function erroresDeLaBase(error: string): { renglon: number; mensaje: string }[] | null {
  const dos = /^(?:Renglones|Personas) (\d+) y (\d+): (.+)$/.exec(error.trim());
  if (dos) {
    const mensaje = conMayuscula(dos[3]);
    return [
      { renglon: Number(dos[1]), mensaje },
      { renglon: Number(dos[2]), mensaje },
    ];
  }
  const uno = /^(?:Renglón|Persona) (\d+): (.+)$/.exec(error.trim());
  if (uno) return [{ renglon: Number(uno[1]), mensaje: conMayuscula(uno[2]) }];
  return null;
}

function conMayuscula(texto: string): string {
  const t = texto.trim().replace(/\.?$/, ".");
  return t.charAt(0).toUpperCase() + t.slice(1);
}

/** Nombres pegados (uno por renglón): solo los nombres, sin repetir los que ya están en la lista. */
export function nombresPegados(texto: string, yaEnLaLista: readonly string[]): string[] {
  const vistos = new Set(yaEnLaLista.map(nombreNormalizado).filter(Boolean));
  const salida: string[] = [];
  for (const crudo of texto.split(/\r?\n/)) {
    // Lo que se copia de Excel trae tabuladores: solo la primera columna es el nombre.
    const nombre = nombreLimpio(crudo.split("\t")[0] ?? "");
    const clave = nombreNormalizado(nombre);
    if (!nombre || vistos.has(clave)) continue;
    vistos.add(clave);
    salida.push(nombre);
  }
  return salida;
}

/**
 * El resumen de «Revisa antes de enviar» (maqueta 1A): «5 residentes · terminan el 31 ene 2027. A 3
 * se les enviará su código por Telegram; a 2 se lo compartes tú o imprimes su hoja.»
 */
export function resumenRevision(d: {
  /** «5 residentes · terminan el 31 ene 2027» (lo arma la pantalla con su grupo). */
  grupo: string;
  nuevas: number;
  conTelefono: number;
  telegram: boolean;
}): string {
  if (d.nuevas === 0) return "No hay nadie nuevo que agregar.";
  const sin = d.nuevas - (d.telegram ? d.conTelefono : 0);
  const partes: string[] = [];
  if (d.telegram && d.conTelefono)
    partes.push(
      `A ${d.conTelefono === d.nuevas ? (d.nuevas === 1 ? "esa persona" : `las ${d.nuevas}`) : d.conTelefono} se ${d.conTelefono === 1 ? "le enviará" : "les enviará"} su código por Telegram`,
    );
  if (sin)
    partes.push(
      `${partes.length ? "a" : "A"} ${sin === d.nuevas ? (d.nuevas === 1 ? "esa persona" : `las ${d.nuevas}`) : sin} se lo compartes tú o imprimes su hoja`,
    );
  return `${d.grupo}. ${partes.join("; ")}.`;
}

/** «5 residentes», «1 médico de base», «2 médicos», «3 asistentes». */
export function cuantasDeGrupo(n: number, singular: string, plural: string): string {
  return `${n} ${n === 1 ? singular : plural}`;
}
