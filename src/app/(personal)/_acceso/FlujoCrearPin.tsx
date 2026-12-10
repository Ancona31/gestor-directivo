"use client";

import { useRef, useState, useTransition } from "react";
import { MENSAJE_PIN_NO_COINCIDE, problemaPinNuevo } from "@/lib/acceso/pin";
import { CasillasPin } from "./CasillasPin";

/**
 * Crear un PIN de 6 (maqueta de Acceso, C1 y E): se escribe, se rechaza al instante si es fácil
 * de adivinar (src/lib/acceso/pin.ts), se escribe otra vez y, si coinciden, `alGuardar` lo manda
 * al servidor (que lo vuelve a revisar). Cada paso se envía solo al sexto número.
 *
 * Lo usan la bienvenida (primer ingreso con código), el código de PIN de la jefatura y el olvido
 * con huella. Lo que sigue después (la foto de la tanda 3, la huella, «Listo») lo decide quien lo
 * usa con `alGuardar`.
 */
export function FlujoCrearPin({
  alGuardar,
  ayuda = "Evita números seguidos o repetidos.",
}: {
  /** Guarda el PIN ya confirmado; devuelve el error para mostrar, o null si quedó. */
  alGuardar: (pin: string) => Promise<string | null>;
  ayuda?: string;
}) {
  const [etapa, setEtapa] = useState<"primero" | "otra_vez">("primero");
  const [valor, setValor] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [ocupado, iniciar] = useTransition();
  const primero = useRef("");

  function completar(v: string) {
    if (etapa === "primero") {
      const problema = problemaPinNuevo(v);
      if (problema) {
        setValor("");
        setError(problema);
        return;
      }
      primero.current = v;
      setError(null);
      setValor("");
      setEtapa("otra_vez");
      return;
    }
    if (v !== primero.current) {
      primero.current = "";
      setValor("");
      setEtapa("primero");
      setError(MENSAJE_PIN_NO_COINCIDE);
      return;
    }
    iniciar(async () => {
      const e = await alGuardar(v);
      if (e) {
        primero.current = "";
        setValor("");
        setEtapa("primero");
        setError(e);
      }
    });
  }

  return (
    <div className="flex flex-col gap-4">
      <CasillasPin
        key={etapa}
        etiqueta={etapa === "primero" ? "PIN nuevo" : "Escríbelo otra vez"}
        valor={valor}
        alCambiar={(v) => {
          setValor(v);
          if (v) setError(null);
        }}
        alCompletar={completar}
        ocupado={ocupado}
        error={Boolean(error)}
        mensaje={ocupado ? "Guardando…" : error}
      />
      <p className="text-center text-pie text-texto-secundario">{ayuda}</p>
    </div>
  );
}
