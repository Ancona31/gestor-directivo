"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { armarPedido, type PedidoPendiente } from "@/lib/dominio/censo";
import { guardarAccion, type PedidoDeAccion } from "@/lib/navegacion/acciones";
import { leerSenales, OPCIONES_EN_VIVO } from "@/lib/navegacion/momento-seguro";
import type { Resultado } from "./acciones";
import { enCamino } from "./en-camino";
import type { NuevoEnCamino } from "./pendientes-en-camino";

/**
 * Agregar un pendiente, igual desde cualquier hoja: se manda y la hoja se cierra al momento
 * (`alMomento`), o se espera a la base (`esperando`) cuando la hoja encadena otro paso que necesita
 * que el pendiente ya exista.
 */
type Datos = Pick<
  NuevoEnCamino<unknown[], unknown>,
  "estanciaId" | "paciente" | "prioritario" | "antes" | "regresar" | "alReintentar"
>;
export interface EnvioDePendiente {
  /** Dice por qué no salió (sin red), o null: salió y su renglón ya se pinta. */
  alMomento: (d: Datos) => string | null;
  esperando: (
    iniciar: (f: () => Promise<void>) => void,
    alTerminar: (r: { ok: true; id: string | null } | { ok: false; error: string }) => void,
  ) => void;
}

export function envioDe<A extends unknown[], T>(
  que: PedidoPendiente,
  pedido: PedidoDeAccion<A, Resultado<T>>,
  /** Dice que ya quedó y devuelve su id, si la base lo dio. */
  alGuardar: (valor: T) => string | null,
  alVencerLaSesion: (r: Resultado<T>) => void,
): EnvioDePendiente {
  return {
    alMomento(d) {
      const armado = armarPedido(que);
      if (!armado.ok) return armado.error;
      const { tipo, descripcion } = armado.valor;
      return enCamino.mandar({
        ...d,
        tipo,
        descripcion,
        // Con el nombre del paciente: el aviso puede salir cuando ya se ve otro.
        pedido: { ...pedido, nombre: `${pedido.nombre} · ${descripcion} · ${d.paciente}` },
        alGuardar: (r) => (r.ok ? alGuardar(r.valor) : null),
        alRechazar: (r) => {
          if (!r.ok && r.sesionVencida) alVencerLaSesion(r);
        },
      });
    },
    esperando(iniciar, alTerminar) {
      guardarAccion(iniciar, pedido, (r) => {
        if (r.ok) return alTerminar({ ok: true, id: alGuardar(r.valor) });
        if (r.sesionVencida) alVencerLaSesion(r);
        alTerminar({ ok: false, error: r.error });
      });
    },
  };
}

/** Una hoja que se va cerrando ya no estorba. */
const PARA_REGRESAR = {
  ...OPCIONES_EN_VIVO,
  noCuentaNiLoDeAdentro: "dialog[data-cerrando], dialog[inert]",
};
/** ¿Se puede abrir una hoja sin quitarle a la persona lo que está haciendo? */
function sinEstorbar(): boolean {
  const s = leerSenales(document, PARA_REGRESAR);
  return s.dialogosAbiertos + s.camposAMedioEscribir + s.capturasEnCurso + s.arrastresEnCurso === 0;
}

/**
 * Lo escrito que regresa a su hoja si no se guardó: solo si se sigue viendo a ese paciente y no se
 * está haciendo otra cosa. Si no, lo dice el aviso, con el nombre del paciente.
 */
export function useRegreso<B>(abierto: boolean, estanciaId: string | null) {
  const [regreso, setRegreso] = useState<{
    id: string;
    borrador: B;
    motivo: string | null;
  } | null>(null);
  const ahora = useRef<{ libre: boolean; estanciaId: string | null }>({
    libre: false,
    estanciaId: null,
  });
  const ocupada = abierto || regreso !== null;
  useEffect(() => {
    ahora.current = { libre: !ocupada, estanciaId };
    return () => {
      ahora.current = { libre: false, estanciaId: null };
    };
  }, [ocupada, estanciaId]);

  const regresarCon = useCallback(
    (de: string, borrador: B) => ({
      regresar: (id: string, motivo: string | null) => {
        if (!ahora.current.libre || ahora.current.estanciaId !== de || !sinEstorbar()) return false;
        setRegreso({ id, borrador, motivo });
        return true;
      },
      alReintentar: () => setRegreso(null),
    }),
    [],
  );
  /** La hoja se cierra o se manda otra vez: lo que había regresado ya no espera. */
  const soltar = useCallback(() => {
    if (regreso) enCamino.descartar(regreso.id);
    setRegreso(null);
  }, [regreso]);
  return { regreso, regresarCon, soltar };
}
