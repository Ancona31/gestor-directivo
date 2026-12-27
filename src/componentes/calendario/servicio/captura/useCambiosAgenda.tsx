"use client";

import { useState, useTransition, type ReactNode } from "react";
import {
  useTarjetaDeChoque,
  type TarjetaDeChoque,
} from "@/app/(personal)/jefatura/_componentes/useTarjetaDeChoque";
import { Notificacion } from "@/componentes/ui";
import type { Resultado } from "@/lib/datos/jefatura/comun";
import type { Choque } from "@/lib/dominio/guardado";
import { guardarAccion } from "@/lib/navegacion/acciones";

export interface CambioAgenda<A extends unknown[], T> {
  /** Qué se guarda, por si se pierde la respuesta: «Guardar la ausencia». */
  nombre: string;
  accion: (...args: A) => Promise<Resultado<T>>;
  args: (clave: string) => [...NoInfer<A>];
  /** Falso si mandarlo dos veces no deja lo mismo que una. */
  repetible?: boolean;
  /** Lo que se avisa y, si se puede, cómo deshacerlo. */
  alGuardar: (valor: T) => { mensaje: string; deshacer?: () => void };
  /** La tarjeta si otra persona cambió lo mismo; nula, solo se avisa. */
  alChocar?: (choque: Choque) => TarjetaDeChoque | null;
  alFallar?: (error: string, choque?: Choque) => void;
  /** Falta que digan si se trata de esta persona; se pregunta en la hoja, sin aviso. */
  alConfirmar?: (persona: { id: string; nombre: string }) => void;
}

export type GuardarAgenda = <A extends unknown[], T>(cambio: CambioAgenda<A, T>) => void;

interface AvisoAgenda {
  n: number;
  titulo: string;
  error?: boolean;
  deshacer?: () => void;
}

/** Los guardados de la agenda: avisa lo que quedó con «Deshacer», o la tarjeta si otra persona lo cambió. */
export function useCambiosAgenda(): {
  guardarEnAgenda: GuardarAgenda;
  guardando: boolean;
  /** Va dentro de la hoja abierta, si hay una: fuera de ella no se podría tocar. */
  aviso: ReactNode;
  tarjeta: ReactNode;
} {
  const [guardando, iniciar] = useTransition();
  const [aviso, setAviso] = useState<AvisoAgenda | null>(null);
  const [visible, setVisible] = useState(false);
  const { abrir, tarjeta } = useTarjetaDeChoque();
  const avisar = (a: Omit<AvisoAgenda, "n">) => {
    setAviso((antes) => ({ ...a, n: (antes?.n ?? 0) + 1 }));
    setVisible(true);
  };

  const guardarEnAgenda: GuardarAgenda = (c) => {
    setVisible(false);
    guardarAccion(
      iniciar,
      { nombre: c.nombre, accion: c.accion, args: c.args, repetible: c.repetible ?? true },
      (r) => {
        if (r.ok) {
          const { mensaje, deshacer } = c.alGuardar(r.valor);
          return avisar({ titulo: mensaje, deshacer });
        }
        if (r.confirmar && c.alConfirmar) return c.alConfirmar(r.confirmar);
        const t = r.choque && c.alChocar?.(r.choque);
        if (r.choque && t) abrir(r.choque, t);
        else avisar({ titulo: r.error, error: true });
        c.alFallar?.(r.error, r.choque);
      },
    );
  };

  return {
    guardarEnAgenda,
    guardando,
    tarjeta,
    aviso: aviso ? (
      <Notificacion
        key={`aviso-${aviso.n}`}
        visible={visible}
        alCerrar={() => setVisible(false)}
        titulo={aviso.titulo}
        icono={aviso.error ? "atencion" : "exito"}
        tono={aviso.error ? "naranja" : "verde"}
        duracion={aviso.deshacer || aviso.error ? 7000 : 3000}
        accion={aviso.deshacer ? { etiqueta: "Deshacer", alElegir: aviso.deshacer } : undefined}
      />
    ) : null,
  };
}
