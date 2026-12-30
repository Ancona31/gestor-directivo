"use client";

import { useState, type ReactNode } from "react";
import { FilaLista, Lista } from "@/componentes/ui";
import { Pregunta } from "../../jefatura/_componentes/Pregunta";
import { useCambios } from "../../jefatura/_componentes/useCambios";
import {
  useGuardadosDePersona,
  type PersonaConDatos,
} from "../../jefatura/_componentes/useGuardadosDePersona";

/**
 * «Matrícula» en Mi cuenta del jefe: el mismo campo y el mismo guardado que en las fichas de los demás. La del
 * suplente es la de su ficha de médico de base, así que no se puede dejar vacía; la del jefe, sí.
 */
export function MiMatricula({
  persona,
  hoy,
  children,
}: {
  persona: PersonaConDatos;
  hoy: string;
  /** Su nombre, el primer renglón de la misma lista. */
  children: ReactNode;
}) {
  const { guardar, ocupado, avisos, error, limpiar } = useCambios();
  const [abierta, setAbierta] = useState<{ guardar: (valor: string | null) => void } | null>(null);
  const { dato, tarjeta } = useGuardadosDePersona({
    cambios: { guardar, limpiar },
    guardias: [],
    hoy,
    cerrarPregunta: () => setAbierta(null),
  });
  return (
    <>
      {avisos}
      <Lista>
        {children}
        <FilaLista
          titulo="Matrícula"
          valor={persona.matricula ?? "Sin matrícula"}
          onClick={() => setAbierta({ guardar: dato(persona, "matricula", "Matrícula") })}
        />
      </Lista>
      <Pregunta
        abierta={abierta !== null}
        titulo="Matrícula"
        descripcion={persona.nombre}
        definicion={
          abierta && {
            tipo: "texto",
            valor: persona.matricula ?? "",
            teclado: "numeric",
            marcador: "Solo números",
          }
        }
        vaciable={persona.tipo === "jefe"}
        alCerrar={() => setAbierta(null)}
        alGuardar={(v) => abierta?.guardar(v === null ? null : String(v))}
        guardando={ocupado}
        error={error}
      />
      {tarjeta}
    </>
  );
}
