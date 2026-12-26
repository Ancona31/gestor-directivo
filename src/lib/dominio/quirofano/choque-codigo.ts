/**
 * El código de la operación o del diagnóstico que otra persona ya puso (1461): qué se vio al abrir y cómo se dice. Puro.
 */
import { congelar, type DatoCambiado, type Visto } from "@/lib/dominio/guardado";
import { CAPTURA_VACIA, type CapturaCodigos, type FaltaCodigo } from "./codigo-al-programar";

/** Con los nombres que usa la base. null: al abrir no tenía código. */
export interface CodigosVistos {
  operacion?: { codigo: string; texto: string | null } | null;
  diagnostico?: { codigo: string; texto: string | null } | null;
}
interface Codigos {
  operacion?: { codigo: string; complemento: string } | null;
  diagnostico?: { codigo: string; complemento: string } | null;
}

/** Solo se pide lo que falta: lo que se manda, al abrir no estaba. */
export const vistoSinCodigo = (d: Codigos): Visto<CodigosVistos> =>
  congelar<CodigosVistos>({
    ...(d.operacion ? { operacion: null } : {}),
    ...(d.diagnostico ? { diagnostico: null } : {}),
  });

/** Forma de un «visto» que llega de la pantalla. */
export const codigosVistosValidos = (v: unknown): v is Visto<CodigosVistos> =>
  !!v &&
  typeof v === "object" &&
  !Array.isArray(v) &&
  Object.keys(v).every((k) => k === "operacion" || k === "diagnostico");

/** «47.01 · Apendicectomía laparoscópica · Por laparoscopia»; sin el nombre si el catálogo no lo dio. */
function escribir(
  x: { codigo?: unknown; texto?: unknown } | null | undefined,
  nombres: Record<string, string>,
) {
  const nombre = typeof x?.codigo === "string" ? nombres[x.codigo] : undefined;
  return [x?.codigo, nombre, x?.texto].filter((t) => typeof t === "string" && t).join(" · ");
}

/** El código que otra persona puso y se dejó, ya escrito. */
export type CodigosDejados = Partial<Record<keyof FaltaCodigo, string>>;

/** «Dejar el de ahora»: sale lo que se escribió de ese dato y queda dicho el de ahora; lo del otro dato sigue. */
export function dejarCodigo(
  x: { codigos: CapturaCodigos; dejados: CodigosDejados },
  c: DatoCambiado,
  nombres: Record<string, string> = {},
) {
  const dato = c.dato === "operacion" ? "operacion" : "diagnostico";
  const ahora = escribir(c.ahora as { codigo?: unknown; texto?: unknown } | null, nombres);
  return {
    codigos: { ...x.codigos, [dato]: CAPTURA_VACIA[dato] },
    dejados: ahora ? { ...x.dejados, [dato]: ahora } : x.dejados,
  };
}

/** Lo que falta todavía, sin lo que ya tiene. */
export const faltaTrasDejar = (falta: FaltaCodigo, dejados: CodigosDejados): FaltaCodigo => ({
  operacion: falta.operacion && !dejados.operacion,
  diagnostico: falta.diagnostico && !dejados.diagnostico,
});

export function textosDeCodigo(
  c: DatoCambiado,
  mio: Codigos,
  { nombres = {}, descripcion }: { nombres?: Record<string, string>; descripcion?: string } = {},
) {
  const operacion = c.dato === "operacion";
  const m = operacion ? mio.operacion : mio.diagnostico;
  const ahora = c.ahora as { codigo?: unknown; texto?: unknown } | null;
  return {
    titulo: operacion ? "La operación ya tiene código" : "El diagnóstico ya tiene código",
    ahora: escribir(ahora, nombres) || "Sin código",
    tuyo: escribir(m ? { codigo: m.codigo, texto: m.complemento } : null, nombres),
    alAbrir: "Al abrir no tenía código",
    textoDejar: "Dejar el de ahora",
    textoPoner: "Poner el mío",
    descripcion,
  };
}
