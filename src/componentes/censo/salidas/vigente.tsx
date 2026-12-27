"use client";

/**
 * Lo que el paciente tiene ahora, según la última lectura de la pantalla. Con «atrás» el embudo se enseña con lo de antes y se
 * relee en su lugar (AlVolver.tsx): si algo cambió, EmbudoPasos lo dice y no guarda sobre lo que nadie vio.
 */
import { createContext, useContext, useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { esperarLoDeAhora } from "@/app/(personal)/_piso/actualizando";
import { escribirDatoDeCama } from "@/lib/dominio/censo";
import type { CamaVista, EstadoVisto, GraveVisto } from "@/lib/dominio/censo";

export interface Vigente {
  cama: CamaVista;
  estado: EstadoVisto;
  grave: GraveVisto;
  /** Sus ids, los abiertos. */
  pendientes: readonly string[];
}
export type DatoVigente = keyof Vigente;
/** Lo que revisa un embudo que no compara nada al guardar. */
const TODO_LO_QUE_CUENTA: readonly DatoVigente[] = ["cama", "estado", "pendientes"];

const Contexto = createContext<Vigente | null>(null);

export function ProveedorVigente({
  ahora,
  children,
}: {
  ahora: Vigente | null;
  children: ReactNode;
}) {
  return <Contexto value={ahora}>{children}</Contexto>;
}

/** Como lo titula la tarjeta de choque. */
const YA_CAMBIO: Record<DatoVigente, string> = {
  cama: "Ya lo cambiaron de cama",
  estado: "Ya cambió su estado",
  grave: "Ya cambiaron si está grave",
  pendientes: "Cambiaron sus pendientes",
};

function decirAhora(d: DatoVigente, v: Vigente): string {
  if (d !== "pendientes") return `Ahora: ${escribirDatoDeCama(d, v[d])}`;
  const n = v.pendientes.length;
  return n === 0 ? "Ahora: ninguno abierto" : `Ahora: ${n} ${n === 1 ? "abierto" : "abiertos"}`;
}

/** Para comparar. Los pendientes, sin su orden: marcar uno como prioritario los reacomoda y no cambia cuáles son. */
export function firmaDe(v: Vigente, d: DatoVigente): string {
  return JSON.stringify(d === "pendientes" ? [...v.pendientes].sort() : v[d]);
}

/** Lo que cambió desde que se abrió, con lo que hay ahora. */
export function loQueCambio(
  alAbrir: Vigente | null,
  ahora: Vigente | null,
  datos: readonly DatoVigente[],
): { dato: DatoVigente; titulo: string; ahora: string }[] {
  if (!alAbrir || !ahora) return [];
  return datos
    .filter((d) => firmaDe(alAbrir, d) !== firmaDe(ahora, d))
    .map((d) => ({
      dato: d,
      titulo: YA_CAMBIO[d],
      ahora: decirAhora(d, ahora),
    }));
}

/** Un cambio cuenta como visto si la pantalla ya lo enseñó este rato, sin nada contestado. */
const PARA_VERLO_MS = 1_000;
const TOPE_LECTURA_MS = 8_000;

export const SIN_LEER =
  "No se pudo leer cómo está ahora el paciente. No se guardó nada: revisa la conexión e intenta de nuevo.";
export const CAMBIO_AL_ELEGIR =
  "Algo del paciente cambió mientras elegías. No se guardó nada: revísalo y vuelve a tocar.";

/**
 * `contestando`: ya hay algo elegido, o se está guardando. `visto`: el dato que el embudo compara al guardar; se pone al día solo
 * cuando el cambio ya se vio, y si no, la base avisa y se elige en la tarjeta.
 */
export function useVigente({
  contestando,
  avisa,
  visto,
}: {
  contestando: boolean;
  avisa?: readonly DatoVigente[];
  visto?: { valor: object; ahora: object; alDia: () => void };
}) {
  const ahora = useContext(Contexto);
  const datos =
    avisa ??
    (visto
      ? [...new Set<DatoVigente>(["cama", ...(Object.keys(visto.valor) as DatoVigente[])])]
      : TODO_LO_QUE_CUENTA);
  const firma = JSON.stringify(ahora && datos.map((d) => firmaDe(ahora, d)));
  const [alAbrir] = useState(ahora);
  const ultima = useRef(firma);
  const vista = useRef(firma);
  const montado = useRef(false);
  /** Ya se le dijo que no se guardó: lo que llegue con esa respuesta no se pregunta otra vez. */
  const avisado = useRef(false);
  const alDia = useRef(visto?.alDia);
  useEffect(() => {
    ultima.current = firma;
    alDia.current = visto?.alDia;
  });
  useEffect(() => {
    montado.current = true;
    return () => void (montado.current = false);
  }, []);

  const atrasado = !!visto && JSON.stringify(visto.valor) !== JSON.stringify(visto.ahora);
  const deAhora = visto ? JSON.stringify(visto.ahora) : "";
  useEffect(() => {
    if (contestando) return;
    const t = window.setTimeout(() => {
      vista.current = firma;
      if (atrasado) alDia.current?.();
    }, PARA_VERLO_MS);
    return () => window.clearTimeout(t);
  }, [contestando, firma, atrasado, deAhora]);

  const compara = !!visto;
  return {
    cambios: loQueCambio(alAbrir, ahora, datos),
    /** null: se puede guardar. Si no, por qué no. */
    revisar: async (): Promise<string | null> => {
      if (!(await esperarLoDeAhora(TOPE_LECTURA_MS))) return SIN_LEER;
      // La lectura trajo otra pantalla (ya egresó, ya se contestó): eso es lo que se ve.
      if (!montado.current) return CAMBIO_AL_ELEGIR;
      const nuevo = ultima.current !== vista.current && !avisado.current;
      vista.current = ultima.current;
      avisado.current = false;
      return nuevo && !compara ? CAMBIO_AL_ELEGIR : null;
    },
    seRechazo: () => void (avisado.current = true),
  };
}
