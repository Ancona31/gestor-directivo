"use client";

import { useState } from "react";
import { Boton, Campo } from "@/componentes/ui";
import type { SuplenteDeFuera } from "@/lib/dominio/agenda";
import { textoDelAl } from "@/lib/dominio/agenda-calendario";
import { fueraListo } from "@/lib/dominio/agenda-captura";
import { Nota } from "./partes";

/** Lo que se escribe del suplente de fuera y, si esa matrícula ya se usó, de quién es. */
export function useDeFuera() {
  const [escrito, setEscrito] = useState<SuplenteDeFuera>({ nombre: "", matricula: "" });
  const [yaEs, setYaEs] = useState<{ id: string; nombre: string } | null>(null);
  return {
    escrito,
    listo: fueraListo(escrito),
    escribir: (que: Partial<SuplenteDeFuera>) => {
      setEscrito((e) => ({ ...e, ...que }));
      setYaEs(null);
    },
    yaEs,
    preguntar: setYaEs,
  };
}

/** Nombre y matrícula del suplente de fuera. Se da de alta al guardar la ausencia, solo por esas fechas. */
export function CamposDeFuera({
  fuera,
  fechas,
  ocupado,
  alConfirmar,
}: {
  fuera: ReturnType<typeof useDeFuera>;
  fechas: { desde: string; hasta: string };
  ocupado: boolean;
  /** Dijo que es la misma persona. */
  alConfirmar: (misma: string) => void;
}) {
  const { escrito, escribir, yaEs } = fuera;
  return (
    <div className="ca-fuera">
      <div>
        <Campo
          etiqueta="Nombre"
          placeholder="Dr. Prueba"
          value={escrito.nombre}
          maxLength={120}
          autoComplete="off"
          autoCapitalize="words"
          enterKeyHint="next"
          onChange={(e) => escribir({ nombre: e.currentTarget.value })}
        />
        <Campo
          etiqueta="Matrícula"
          placeholder="00000000"
          value={escrito.matricula}
          maxLength={20}
          inputMode="numeric"
          autoComplete="off"
          enterKeyHint="done"
          onChange={(e) => escribir({ matricula: e.currentTarget.value })}
        />
      </div>
      <p className="ca-leve">
        Médico de base {textoDelAl(fechas.desde, fechas.hasta)}. Su acceso se cierra solo.
      </p>
      {yaEs ? (
        <>
          <Nota tono="naranja" icono="persona">
            Esa matrícula ya se usó aquí: {yaEs.nombre}
          </Nota>
          <Boton variante="secundario" cargando={ocupado} onClick={() => alConfirmar(yaEs.id)}>
            Es la misma persona
          </Boton>
        </>
      ) : null}
    </div>
  );
}
