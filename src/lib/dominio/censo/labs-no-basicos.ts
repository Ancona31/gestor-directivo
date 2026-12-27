/**
 * Los estudios que no son los cinco básicos (Hb, TP, plaquetas, glucosa, TSH), con su último valor: los
 * de 0710 (creatinina, INR…) y los escritos con su nombre (proBNP). Los enseñan el censo, su impreso y
 * la tarjeta del pase (pedido 98; Ángel, 26 dic): un paciente con ellos ya no dice «Sin laboratorios», y lo
 * que no tiene rango nunca dice «En rango». Puro.
 */
import {
  CONFIG_LABS_FABRICA,
  PARAMETROS,
  claveDeNombre,
  estadoValor,
  formatoValor,
  ultimoLab,
  unidadDe,
  type ClaveParametro,
  type ConfigLabs,
} from "../historico-labs";
import { RENGLONES_AMPLIADOS } from "./bateria";
import type { FilaCenso } from "./fila";

export interface LabNoBasico {
  /** «proBNP 1450 pg/mL». */
  texto: string;
  nombre: string;
  /** «1450 pg/mL». */
  valor: string;
  tomadoEn: string;
  /** Fuera del rango del servicio; sin rango, siempre false: no se juzga. */
  fuera: boolean;
}

export function labsNoBasicos(
  p: Partial<Pick<FilaCenso, "labs_ultimos" | "labs_personalizados">>,
  cfg: ConfigLabs = CONFIG_LABS_FABRICA,
  /** Los que ya salen en su propio lugar (los de la tarjeta del pase). */
  sin: readonly ClaveParametro[] = [],
): LabNoBasico[] {
  const r: LabNoBasico[] = [];
  const conRenglon = new Set<ClaveParametro>();
  for (const k of RENGLONES_AMPLIADOS) {
    const u = ultimoLab(p.labs_ultimos, k, cfg);
    if (!u) continue;
    conRenglon.add(k);
    if (sin.includes(k)) continue;
    const valor = [formatoValor(k, u.valor, cfg), unidadDe(k, cfg)].filter(Boolean).join(" ");
    r.push({
      texto: `${PARAMETROS[k].corto} ${valor}`,
      nombre: PARAMETROS[k].nombre,
      valor,
      tomadoEn: u.tomadoEn,
      fuera: estadoValor(k, u.valor, cfg) !== 0,
    });
  }
  for (const o of p.labs_personalizados?.ultimos ?? []) {
    const k = claveDeNombre(o.nombre);
    if (k && conRenglon.has(k)) continue;
    const valor = [o.valor, o.unidad].filter(Boolean).join(" ");
    r.push({
      texto: `${o.nombre} ${valor}`,
      nombre: o.nombre,
      valor,
      tomadoEn: o.tomado_en,
      fuera: false,
    });
  }
  return r.sort((a, b) => Date.parse(b.tomadoEn) - Date.parse(a.tomadoEn));
}
