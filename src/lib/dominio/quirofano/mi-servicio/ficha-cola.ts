import { fechaDiaMes } from "../dia";
import { NOMBRE_REQUISITO } from "../mesa/configuracion";
import type { ItemColaMs, PuntoFichaCola } from "./tipos";

/**
 * Los detalles de una cirugía desde la cola «Por programar» (Ángel, 29-dic; 1496): el protocolo punto por punto, como lo decide la
 * base. Aquí solo se escribe.
 */

export interface RenglonFichaCola {
  clave: PuntoFichaCola["punto"] | "donadores";
  nombre: string;
  estado: "si" | "falta" | "no_pide";
  texto: string;
}

const NOMBRE: Record<PuntoFichaCola["punto"], string> = {
  laboratorios: NOMBRE_REQUISITO.labs,
  vpo: NOMBRE_REQUISITO.vpo,
  vpa: NOMBRE_REQUISITO.vpa,
  otro: "Otros estudios",
};

function textoDePunto(p: PuntoFichaCola, hoy: string): string {
  if (p.estado === "no_pide") return "No se le pide";
  if (p.estado === "si")
    return p.vence
      ? `Vigente hasta el ${fechaDiaMes(p.vence)}`
      : p.fecha
        ? `Del ${fechaDiaMes(p.fecha)}`
        : "Completo";
  if (p.textos.length) return p.textos.join(" · ");
  if (p.vence && p.vence <= hoy)
    return `${p.punto === "laboratorios" ? "Vencieron" : "Venció"} el ${fechaDiaMes(p.vence)}`;
  return "Falta";
}

const paquetes = (n: number) => `${n} ${n === 1 ? "paquete" : "paquetes"}`;

/** Los donadores solo faltan si se pidió sangre; basta uno (la misma regla de la mesa). */
function donadores(i: ItemColaMs, sangre: number | null): RenglonFichaCola {
  const n = i.protocolo.donadores;
  const base = { clave: "donadores", nombre: "Donadores" } as const;
  const hay = n === 1 ? "1 donador" : `${n} donadores`;
  if (n >= 1)
    return {
      ...base,
      estado: "si",
      texto: sangre ? `${hay} · se pidieron ${paquetes(sangre)}` : hay,
    };
  if (!sangre) return { ...base, estado: "no_pide", texto: "No se pidió sangre" };
  return {
    ...base,
    estado: "falta",
    texto: `${sangre === 1 ? "Se pidió" : "Se pidieron"} ${paquetes(sangre)} · ningún donador`,
  };
}

/** Punto por punto; null si la copia guardada todavía no lo trae. */
export function protocoloDeLaCola(i: ItemColaMs, hoy: string): RenglonFichaCola[] | null {
  if (!i.ficha?.puntos) return null;
  return [
    ...i.ficha.puntos.map((p) => ({
      clave: p.punto,
      nombre: NOMBRE[p.punto],
      estado: p.estado,
      texto: textoDePunto(p, hoy),
    })),
    donadores(i, i.ficha.sangre),
  ];
}

/** «Protocolo: faltan 2» · «Protocolo completo». */
export function tituloProtocolo(renglones: readonly RenglonFichaCola[]): string {
  const n = renglones.filter((r) => r.estado === "falta").length;
  return n ? `Protocolo: ${n === 1 ? "falta 1" : `faltan ${n}`}` : "Protocolo completo";
}

/** «9783507358 · 1F1979OR». */
export const afiliacionDeLaCola = (i: ItemColaMs) =>
  [i.paciente.nss, i.ficha?.agregado].filter(Boolean).join(" · ");
