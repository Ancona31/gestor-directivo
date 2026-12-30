import type { ItemColaMs } from "./tipos";

/**
 * «Programar sin protocolo quirúrgico» en la cola (1510; pedido 2026-12-30-143): cómo se reconoce, cómo se encuentra a quien llega
 * de Piso y qué se lee en su renglón.
 */

/** En Piso dejaron que se programe así: no lleva motivo, y el material que falte se avisa sin detener. */
export const esDirecta = (i: Pick<ItemColaMs, "sinProtocolo">) =>
  !!i.sinProtocolo && i.sinProtocolo.motivo === null;

/** Es de `?programar=<cirugía o paciente>`: la suspendida se busca también por su paciente. */
export function esLaQueLlega(i: Pick<ItemColaMs, "ref" | "estanciaId">, id: string): boolean {
  const x = id.toLowerCase();
  return i.ref.id.toLowerCase() === x || i.estanciaId?.toLowerCase() === x;
}

const ORDINAL = ["Segunda", "Tercera", "Cuarta", "Quinta"];

/** «Segunda cirugía» si ya se operó en este internamiento; null si es la primera. */
export function textoOtraCirugia(i: Pick<ItemColaMs, "cirugiasPrevias">): string | null {
  const n = i.cirugiasPrevias ?? 0;
  return n < 1 ? null : `${ORDINAL[n - 1] ?? `${n + 1}.ª`} cirugía`;
}

/** Lo que dicen sus detalles de por qué va sin protocolo completo. */
export function textoSinProtocolo(s: NonNullable<ItemColaMs["sinProtocolo"]>): string {
  if (s.motivo !== null) return `Se programa sin protocolo completo: ${s.motivo}`;
  const falta = s.falta.length
    ? ` Faltaba: ${s.falta.map((x) => x.replace(/^Faltan? /, "")).join(" · ")}.`
    : "";
  return `Se programa sin protocolo completo${s.quien ? `, por decisión de ${s.quien}` : ""}.${falta}`;
}
