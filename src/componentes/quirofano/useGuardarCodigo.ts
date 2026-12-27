"use client";

import type { DatoCambiado, Visto } from "@/lib/dominio/guardado";
import {
  codigoDeAhora,
  textosDeCodigo,
  vistoSinCodigo,
  type CodigosDejados,
  type CodigosVistos,
} from "@/lib/dominio/quirofano/choque-codigo";
import {
  codigosParaProgramar,
  type CapturaCodigos,
  type FaltaCodigo,
} from "@/lib/dominio/quirofano/codigo-al-programar";
import type { Resultado } from "@/lib/dominio/quirofano/guardar-sin-pisar";
import { useChoque } from "./useChoque";

type Datos = ReturnType<typeof codigosParaProgramar> & {
  visto: Visto<CodigosVistos>;
  clave: string;
};

/**
 * El código de la operación y el del diagnóstico, sin pisar el que otra persona ya puso. Al dejar uno se guarda el otro.
 * Si se pierde la respuesta se repite con la misma clave (la base contesta lo mismo); si tampoco llega, no se sabe.
 */
export function useGuardarCodigo(zona?: string | null) {
  const { guardar, tarjeta } = useChoque(zona);

  async function guardarCodigo<R extends Exclude<Resultado, null> & { mensaje?: string }>({
    de,
    falta,
    codigos,
    descripcion,
    ajeno = false,
    completar,
    alDejar,
  }: {
    /** De qué cirugía. */
    de: unknown;
    falta: FaltaCodigo;
    codigos: CapturaCodigos;
    descripcion?: string;
    /** La cirugía es de otro servicio: su código no se corrige desde aquí. */
    ajeno?: boolean;
    /** null: se perdió la respuesta. */
    completar: (d: Datos) => Promise<R | null>;
    /** Se dejó el de ahora en ese dato. */
    alDejar?: (dato: DatoCambiado, nombres?: Record<string, string>) => void;
  }): Promise<
    | { fin: "listo"; dejado: boolean }
    /** `ahora`: el que ya tiene, y lo escrito sigue sin guardar. */
    | { fin: "cerro"; dejado: boolean; ahora: CodigosDejados }
    | { fin: "no_se_sabe"; dejado: boolean }
    /** `cambio`: apagado, otra persona ya lo cambió; hay que volver a leer. */
    | { fin: "error"; mensaje: string; dejado: boolean; cambio: boolean }
  > {
    let queda = falta;
    let dejado = false;
    // Lo dejó y ahora no hay ninguno: sigue faltando.
    let sinNada = false;
    const paso = () => {
      const datos = codigosParaProgramar(queda, codigos);
      return {
        envio: [de, datos],
        lanzar: async (visto: Visto<CodigosVistos>, clave: string): Promise<R | null> => {
          const uno = () => completar({ ...datos, visto, clave });
          return (await uno()) ?? (await uno());
        },
        textos: (d: DatoCambiado, _visto: CodigosVistos, nombres?: Record<string, string>) =>
          textosDeCodigo(d, datos, { nombres, descripcion, ajeno }),
      };
    };
    const r = await guardar({
      ...paso(),
      visto: vistoSinCodigo(codigosParaProgramar(falta, codigos)),
      alDejar: (d, nombres) => {
        if (d.ahora) dejado = true;
        else sinNada = true;
        alDejar?.(d, nombres);
        queda = { ...queda, [d.dato]: false };
        return queda.operacion || queda.diagnostico ? paso() : null;
      },
    });
    if (!r) return { fin: "no_se_sabe", dejado };
    if (!sinNada && (r.ok || r.dejo)) return { fin: "listo", dejado };
    if (r.ok) return { fin: "cerro", dejado, ahora: {} };
    if (r.choque && r.choque.tipo !== "egresado")
      return { fin: "cerro", dejado, ahora: codigoDeAhora(r.choque.datos[0], r.nombres) };
    return {
      fin: "error",
      mensaje: r.mensaje ?? "",
      dejado,
      cambio: r.codigo === "conflicto",
    };
  }
  return { guardarCodigo, tarjeta };
}
