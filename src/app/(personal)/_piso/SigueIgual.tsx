"use client";

/**
 * «Sigue igual» de un toque en la lista «Sin actualizar hoy» (entrevista del 2-dic, punto 8;
 * mesa de Piso, propuesta 9): marca al paciente como revisado sin cambios hoy, con quién y cuándo
 * (la base, 0340), y deja la barra «Sigue» con «Deshacer». Queda registrado como «un toque» para
 * medir cuántas actualizaciones del día fueron así, por persona y guardia, sin pedirle nada a
 * nadie. Lo demás (mejoró, empeoró, ya puede irse) sigue en «Actualizar hoy» de su ficha.
 */
import { useEffect, useTransition } from "react";
import { Icono } from "@/componentes/ui";
import {
  anularActualizacionAccion,
  sigueIgualAccion,
} from "@/app/(personal)/censo/[estancia]/acciones-salidas";
import { marcarSigueIgual, mostrarSigue, useMarcadoSigueIgual } from "./barra-sigue";
import { usePiso } from "./contexto";
import { guardarAccion, noSabemos } from "@/lib/navegacion/acciones";

export function BotonSigueIgual({ estanciaId, nombre }: { estanciaId: string; nombre: string }) {
  const piso = usePiso();
  const marcado = useMarcadoSigueIgual(estanciaId);
  const [ocupado, iniciar] = useTransition();
  // Lo marcado aquí vale mientras el renglón exista (al llegar los datos nuevos, se va).
  useEffect(() => () => marcarSigueIgual(estanciaId, false), [estanciaId]);

  if (marcado)
    return (
      <span
        role="status"
        className="inline-flex h-9 shrink-0 items-center gap-1 rounded-full px-2.5 text-subencabezado font-semibold text-verde-texto"
      >
        <Icono nombre="cheque" tamano={16} grosor={2.6} />
        Sigue igual
      </span>
    );

  return (
    <button
      type="button"
      disabled={ocupado}
      aria-label={`Sigue igual: ${nombre}`}
      onClick={() => {
        // Se ve hecho al instante; si la base no lo guarda, regresa el botón.
        marcarSigueIgual(estanciaId, true);
        guardarAccion(
          iniciar,
          {
            nombre: `Sigue igual · ${nombre}`,
            accion: sigueIgualAccion,
            args: (clave) => [estanciaId, clave],
            repetible: true,
          },
          (r) => {
            if (!r.ok) {
              marcarSigueIgual(estanciaId, false);
              piso.avisar({
                titulo: r.error,
                icono: "atencion",
                tono: "rojo",
              });
              return;
            }
            const id = r.valor.actualizacionId;
            mostrarSigue({
              titulo: r.valor.repetida ? "Ya estaba actualizado hoy" : "Sigue igual",
              detalle: `${nombre} · revisado hoy, sin cambios`,
              estanciaId,
              excluir: ["actualizar_hoy"],
              deshacer: r.valor.repetida
                ? null
                : {
                    hacer: async () => {
                      const d = await anularActualizacionAccion(estanciaId, id).catch(noSabemos);
                      if (!d.ok) return d.error;
                      marcarSigueIgual(estanciaId, false);
                      return null;
                    },
                  },
              textoDeshecho: `Falta la actualización de hoy · ${nombre}`,
            });
          },
          () => marcarSigueIgual(estanciaId, false),
        );
      }}
      className="boton-resorte inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full bg-acento-suave px-3.5 text-subencabezado font-semibold text-acento disabled:opacity-50"
    >
      Sigue igual
    </button>
  );
}
