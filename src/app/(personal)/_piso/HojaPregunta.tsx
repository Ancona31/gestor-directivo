"use client";

import { useState } from "react";
import { Boton, Modal } from "@/componentes/ui";
import {
  OpcionesAntecedente,
  TEXTO_PREGUNTA,
} from "@/componentes/censo/ingreso/OpcionesAntecedente";
import { textoAnotado, type Anotado, type PreguntaAntecedente } from "@/lib/dominio/censo";
import { useAntecedente } from "./antecedentes";
import { ConfirmarQuitar, SinGuardar } from "./AntecedenteSinGuardar";

export interface PreguntaAbierta {
  estanciaId: string;
  pregunta: PreguntaAntecedente;
  /** El pendiente que se cierra con la respuesta (sin él, solo se anota el dato). */
  pendienteId: string | null;
  paciente?: string;
}

/**
 * Contestar una pregunta del ingreso donde no cabe en su renglón (Hoy, el pase, uno por uno y el botón azul de la
 * ficha): la hoja de opciones del ingreso, que abre con lo ya anotado. Se guarda como en el renglón
 * (`useAntecedente`): cada toque suma y se guarda; «Sin alergias conocidas», «No, ninguna», «No toma» o un
 * anticoagulante además cierran la hoja; quitar se confirma con la lista a la vista.
 */
export function HojaPregunta({
  abierta,
  anotadoDe,
  alCerrar,
}: {
  abierta: PreguntaAbierta | null;
  /** Lo que el paciente tiene anotado ahora. */
  anotadoDe: (p: PreguntaAbierta) => Anotado;
  alCerrar: (de: PreguntaAbierta) => void;
}) {
  // La última abierta se conserva mientras la hoja sale (su animación de cierre).
  const [ultima, setUltima] = useState<PreguntaAbierta | null>(abierta);
  if (abierta && abierta !== ultima) setUltima(abierta);
  const p = abierta ?? ultima;
  if (!p) return null;
  return (
    <Contenido
      key={`${p.estanciaId}:${p.pregunta}`}
      p={p}
      abierta={abierta !== null}
      anotado={anotadoDe(p)}
      alCerrar={() => alCerrar(p)}
    />
  );
}

function Contenido({
  p,
  abierta,
  anotado,
  alCerrar,
}: {
  p: PreguntaAbierta;
  abierta: boolean;
  anotado: Anotado;
  alCerrar: () => void;
}) {
  const a = useAntecedente({ ...p, anotado, aLaVista: abierta, alTerminar: alCerrar });
  const cerrar = () => {
    a.soltar();
    alCerrar();
  };
  // Sin contestar todavía, marcar algo o «Listo» es lo que la contesta; cerrar con la cruz, no. El botón y el renglón
  // de lo anotado están desde el principio: al guardarse la primera, las opciones no se mueven bajo el dedo.
  const conListo = p.pregunta !== "anticoagulante";
  return (
    <Modal
      abierto={abierta}
      alCerrar={cerrar}
      titulo={TEXTO_PREGUNTA[p.pregunta]}
      descripcion={p.paciente}
      tamano="chico"
      acciones={
        conListo ? (
          <Boton
            disabled={a.hay === null}
            onClick={() => {
              a.cerrar();
              alCerrar();
            }}
          >
            Listo
          </Boton>
        ) : undefined
      }
    >
      <div className="flex flex-col gap-1 pb-2" data-hoja-pregunta={p.pregunta}>
        <p
          className="min-h-[2lh] px-1 pb-1 text-subencabezado text-texto-secundario"
          data-hoja-anotado=""
        >
          {a.hay === null ? (
            "Sin contestar"
          ) : (
            <>
              {a.preguntaAbierta && !a.guardando ? "Por confirmar: " : "Anotado: "}
              <b className="font-semibold text-texto">{textoAnotado(p.pregunta, a.hay)}</b>
            </>
          )}
        </p>
        {p.pregunta === "anticoagulante" ? (
          <OpcionesAntecedente
            pregunta="anticoagulante"
            valor={a.hay === null ? null : (a.hay[0] ?? "no")}
            alElegir={(x) =>
              a.hacer(x === "no" ? { tipo: "ninguna" } : { tipo: "agregar", valor: x })
            }
          />
        ) : (
          <OpcionesAntecedente
            pregunta={p.pregunta}
            valor={a.hay}
            alElegirNinguna={() => a.hacer({ tipo: "ninguna" })}
            alCambiar={(lista) => {
              const nueva = lista.find((x) => !a.hay?.includes(x));
              const quitada = a.hay?.find((x) => !lista.includes(x));
              if (nueva) a.hacer({ tipo: "agregar", valor: nueva });
              else if (quitada) a.hacer({ tipo: "quitar", valor: quitada });
            }}
          />
        )}
        {a.sinGuardar ? (
          <SinGuardar
            que={a.sinGuardar}
            motivo={a.motivo}
            pregunta={p.pregunta}
            alReintentar={a.reintentar}
            alDescartar={a.descartar}
          />
        ) : null}
        {a.confirma ? (
          <ConfirmarQuitar
            pregunta={p.pregunta}
            confirma={a.confirma}
            alQuitar={a.confirmar}
            alDejar={a.dejar}
          />
        ) : null}
      </div>
    </Modal>
  );
}
