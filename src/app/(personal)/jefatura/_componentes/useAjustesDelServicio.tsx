"use client";

import type { ReactNode } from "react";
import { useVisto } from "@/componentes/ui";
import { textosDelChoque } from "@/lib/acceso/guardado-datos";
import {
  escribirDatoDelServicio,
  NOMBRES_DEL_SERVICIO,
  type DatosDelServicio,
} from "@/lib/dominio/configuracion";
import { congelar, vistoTrasChoque, type Choque, type Visto } from "@/lib/dominio/guardado";
import type { AjusteGuardado } from "@/lib/datos/jefatura/operaciones";
import { guardarAjustesDelServicio } from "../acciones";
import type { useCambios } from "./useCambios";
import { loPusisteALas, useTarjetaDeChoque } from "./useTarjetaDeChoque";

interface Ajuste {
  nuevo: DatosDelServicio;
  /** Los mismos datos, como se veían al abrir. */
  visto: Visto<DatosDelServicio>;
  mensaje: string;
  /** false también si chocó. */
  alTerminar?: (ok: boolean) => void;
  /** Se va a enseñar la tarjeta. */
  alChocar?: () => void;
  /** «Dejar lo de ahora»: quita de la pantalla lo que se escribió. */
  dejar?: () => void;
  /** «Poner lo mío», si no es volver a mandar lo mismo sobre lo que hay ahora. */
  alPoner?: (choque: Choque) => Pick<Ajuste, "nuevo" | "visto"> | null;
}

const SIN_DATOS = {};

/**
 * Guardar camas, umbrales y horario de la jefatura con la regla de «esto es lo que vi» (1410): la clave contra
 * repetidos, la tarjeta si otra persona cambió antes el mismo dato y «Deshacer», que solo regresa lo propio.
 */
export function useAjustesDelServicio({
  guardar: guardarCambio,
  limpiar,
}: Pick<ReturnType<typeof useCambios>, "guardar" | "limpiar">): {
  guardarAjuste: (a: Ajuste) => void;
  tarjeta: ReactNode;
} {
  const { clave, soltarClave } = useVisto("ajustes", SIN_DATOS);
  const { abrir, tarjeta } = useTarjetaDeChoque(limpiar);
  const textos = (choque: Choque, mio: DatosDelServicio, visto: DatosDelServicio) => ({
    descripcion: "Configuración del servicio",
    ...textosDelChoque(choque, {
      nombres: NOMBRES_DEL_SERVICIO,
      escribir: escribirDatoDelServicio,
      mio,
      visto,
    }),
  });

  function guardarAjuste(a: Ajuste) {
    const { nuevo, visto } = a;
    let choco = false;
    guardarCambio<AjusteGuardado | null>(
      async () => {
        const r = await guardarAjustesDelServicio(nuevo, { visto, clave: clave({ nuevo, visto }) });
        // Ya no hay un dato que enseñar: se dice el error y volver a tocar es otro guardado.
        if (!r.ok && r.viejo) soltarClave();
        if (r.ok || !r.choque) return r;
        choco = true;
        const choque = r.choque;
        a.alChocar?.();
        abrir(choque, {
          modo: "elegir",
          ...textos(choque, nuevo, visto),
          alPoner: () => {
            soltarClave(choque);
            const otro = a.alPoner?.(choque) ?? { nuevo, visto: vistoTrasChoque(visto, choque) };
            guardarAjuste({ ...a, ...otro });
          },
          alDejar: a.dejar,
        });
        return { ok: true, valor: null };
      },
      (r) => {
        if (!r) return null;
        soltarClave();
        const suya = crypto.randomUUID();
        const cuandoTuyo = loPusisteALas();
        return {
          mensaje: a.mensaje,
          // Si ya estaba igual, no hay nada propio que deshacer.
          deshacer: r.igual
            ? undefined
            : async () => {
                const d = await guardarAjustesDelServicio(r.antes, {
                  visto: congelar(nuevo),
                  clave: suya,
                });
                if (!d.ok && d.choque)
                  abrir(d.choque, {
                    modo: "deshacer",
                    ...textos(d.choque, nuevo, r.antes),
                    cuandoTuyo,
                  });
                return d;
              },
        };
      },
      (ok) => a.alTerminar?.(ok && !choco),
    );
  }

  return { guardarAjuste, tarjeta };
}
