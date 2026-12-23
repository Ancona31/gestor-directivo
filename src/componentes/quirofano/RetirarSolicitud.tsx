"use client";

import { useId, useState } from "react";
import { Aviso, Boton } from "@/componentes/ui";
import {
  MOTIVO_RETIRO_MAX,
  MOTIVOS_RETIRO,
  motivoDeRetiro,
} from "@/lib/dominio/quirofano/solicitud-externa";

export interface PropsRetirarSolicitud {
  paciente: string;
  /** Quien retira: el médico que la mandó o la jefatura (cambia el texto de lo que pasa). */
  quien: "medico" | "jefatura";
  /** Manda el retiro; devuelve el error en llano o null si salió. */
  alRetirar: (motivo: string) => Promise<string | null>;
  alCancelar: () => void;
}

/**
 * Confirmación de «Retirar solicitud» (QX; decisión del jefe, 11 dic): lista de ajustes dentro del
 * mismo detalle (sin otra hoja encima). Motivo obligatorio de un toque, como el motivo de la maqueta
 * («Otro» abre el campo); «Retirar» se enciende en cuanto hay motivo. Dos toques desde el detalle:
 * el motivo y «Retirar».
 */
export function RetirarSolicitud({
  paciente,
  quien,
  alRetirar,
  alCancelar,
}: PropsRetirarSolicitud) {
  const [elegido, setElegido] = useState<string | null>(null);
  const [otro, setOtro] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const idOtro = useId();
  const motivo = motivoDeRetiro(elegido, otro);

  async function retirar() {
    if (!motivo || enviando) return;
    setEnviando(true);
    setError(null);
    const e = await alRetirar(motivo);
    setEnviando(false);
    if (e) setError(e);
  }

  return (
    <section
      className="qx flex flex-col"
      aria-label={`Retirar la solicitud de ${paciente}`}
      data-retirar=""
    >
      <div className="qx-gt">
        Motivo<span className="qx-obl">obligatorio</span>
      </div>
      <div className="qx-grp">
        <div className="qx-set" data-columna="">
          <div className="qx-quick" role="group" aria-label="Motivo">
            {[...MOTIVOS_RETIRO, "Otro"].map((m) => (
              <button
                key={m}
                type="button"
                aria-pressed={elegido === m}
                data-motivo={m}
                onClick={() => {
                  setElegido(m);
                  setError(null);
                }}
              >
                {m}
              </button>
            ))}
          </div>
        </div>
        {elegido === "Otro" ? (
          <label className="qx-set" htmlFor={idOtro}>
            <span className="qx-k">¿Cuál?</span>
            <input
              id={idOtro}
              autoFocus
              data-motivo-otro=""
              className="min-h-[34px] w-full min-w-0 flex-[1_1_180px] rounded-[9px] bg-relleno px-2.5 text-subencabezado text-texto outline-none focus-visible:outline-2 focus-visible:outline-foco"
              placeholder="Escribe el motivo"
              maxLength={MOTIVO_RETIRO_MAX}
              value={otro}
              onChange={(e) => setOtro(e.target.value)}
            />
          </label>
        ) : null}
      </div>
      <p className="mx-2 mt-2 text-pie text-texto-secundario">
        {quien === "medico"
          ? "Sale de la cola de la jefatura. Queda registrado cuándo y por qué; si hace falta, lo vuelves a solicitar."
          : "Sale de la cola y el médico que la mandó la ve «Retirada». Queda registrado quién, cuándo y por qué."}
      </p>
      {error ? (
        <div className="mt-2">
          <Aviso tono="error" anunciar="urgente">
            {error}
          </Aviso>
        </div>
      ) : null}
      <div className="mt-3 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Boton variante="gris" onClick={alCancelar} disabled={enviando}>
          Cancelar
        </Boton>
        <Boton
          variante="peligro"
          disabled={!motivo || enviando}
          onClick={retirar}
          data-confirmar-retiro=""
        >
          {enviando ? "Retirando…" : "Retirar"}
        </Boton>
      </div>
    </section>
  );
}
