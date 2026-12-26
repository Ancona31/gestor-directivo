"use client";

import type { ReactNode } from "react";
import { Boton, clases } from "@/componentes/ui";
import {
  ANTECEDENTES,
  fichasDe,
  textoAnotado,
  type Anotado,
  type PreguntaAntecedente,
} from "@/lib/dominio/censo";
import { useAntecedente } from "./antecedentes";
import { ConfirmarQuitar, SinGuardar } from "./AntecedenteSinGuardar";
import { Quieto } from "./Quieto";

export interface PropsRenglonAntecedente {
  estanciaId: string;
  pregunta: PreguntaAntecedente;
  paciente?: string;
  /** Su «Preguntar …» abierto, si lo hay. */
  pendienteId: string | null;
  anotado: Anotado;
  /** Detalle escrito de la crónica «otra». */
  otra?: string | null;
  /** «Alergias» en la ficha; «Preguntar alergias» en Pendientes. */
  titulo: ReactNode;
  /** Bajo la respuesta: quién la pidió, desde cuándo. */
  detalle?: ReactNode;
  /** Antes del título (la marca del renglón de Pendientes). */
  inicio?: ReactNode;
  /** Botones propios del renglón (clip, asignar, ⋯). */
  extremo?: ReactNode;
  /** Pendientes en computadora: letra y altos de su lista. */
  compacto?: boolean;
  /** Falso si su sección está plegada. */
  aLaVista?: boolean;
}

/**
 * Una pregunta del ingreso contestada en su renglón (maqueta aprobada, 26-dic-2026): «Ninguna» o «No» con un toque;
 * «Sí» abre las opciones debajo y cada una se guarda al tocarla. Quitar se confirma aquí mismo.
 */
export function RenglonAntecedente({
  estanciaId,
  pregunta,
  paciente,
  pendienteId,
  anotado,
  otra,
  titulo,
  detalle,
  inicio,
  extremo,
  compacto = false,
  aLaVista,
}: PropsRenglonAntecedente) {
  const a = useAntecedente({ estanciaId, pregunta, paciente, pendienteId, anotado, aLaVista });
  const t = ANTECEDENTES[pregunta];
  const porConfirmar = a.preguntaAbierta && a.hay !== null && !a.guardando;
  const porContestar = a.hay === null || porConfirmar;
  const nombre = t.titulo.toLowerCase();
  const conInicio = inicio !== undefined;
  return (
    <div
      data-antecedente={pregunta}
      data-abierta={a.abierta ? "" : undefined}
      aria-busy={a.guardando || undefined}
      className="flex min-w-0 flex-1 flex-col"
    >
      <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1.5">
        <div className="flex min-w-0 flex-[1_1_12rem] items-start gap-1">
          {inicio}
          <div className="flex min-w-0 flex-1 flex-col">
            <div className={clases("text-texto", compacto ? "text-subencabezado" : "text-cuerpo")}>
              {titulo}
            </div>
            <span
              aria-live="polite"
              data-antecedente-anotado=""
              className={clases(
                "text-pie font-semibold wrap-anywhere",
                a.hay?.length && pregunta === "alergias"
                  ? "text-rojo-texto"
                  : porContestar
                    ? "text-naranja-texto"
                    : "text-verde-texto",
              )}
            >
              {porConfirmar ? "Por confirmar: " : ""}
              {a.sinContestar ? "Sin contestar" : textoAnotado(pregunta, a.hay, otra)}
            </span>
            {detalle ? <div className="text-pie text-texto-secundario">{detalle}</div> : null}
          </div>
        </div>
        {/* Con sus botones propios o abierto, en su propia línea: junto al título lo encimaban a 390 px. */}
        <div
          className={clases(
            "flex flex-wrap items-center gap-2",
            extremo || a.abierta ? "basis-full" : null,
            conInicio && "pl-11",
          )}
        >
          {a.abierta || !porContestar ? (
            <Boton
              variante="plano"
              tamano={compacto ? "compacto" : "normal"}
              className="px-3!"
              aria-expanded={a.abierta}
              data-antecedente-foco=""
              aria-label={`${a.abierta ? "Listo" : "Cambiar"}: ${nombre}`}
              onClick={a.abierta ? a.cerrar : a.abrir}
            >
              {a.abierta ? "Listo" : "Cambiar"}
            </Boton>
          ) : (
            <>
              <Boton
                variante="tintado"
                tamano={compacto ? "compacto" : "normal"}
                aria-label={`${t.no}: ${nombre}`}
                onClick={() => a.hacer({ tipo: "ninguna" })}
              >
                {t.no}
              </Boton>
              <Boton
                variante="gris"
                tamano={compacto ? "compacto" : "normal"}
                aria-expanded={false}
                data-antecedente-foco=""
                aria-label={`Sí: ${nombre}`}
                data-accion-hoy={compacto ? "antecedente" : undefined}
                onClick={a.abrir}
              >
                Sí
              </Boton>
            </>
          )}
          {extremo ? <span className="ml-auto shrink-0">{extremo}</span> : null}
        </div>
      </div>
      {a.abierta ? (
        <Quieto>
          <div
            role="group"
            aria-label={`Opciones: ${nombre}`}
            data-antecedente-opciones=""
            className={clases(
              "flex animate-[aparecer_var(--duracion-media)_var(--ease-resorte)] flex-wrap gap-2 pt-2.5 pb-1 motion-reduce:animate-none",
              conInicio && "pl-11",
            )}
          >
            {fichasDe(pregunta, a.hay).map((f) => (
              <button
                key={f.valor ?? "ninguna"}
                type="button"
                aria-pressed={f.marcada}
                onClick={() => {
                  if (f.valor === null) {
                    if (!f.marcada || a.preguntaAbierta) a.hacer({ tipo: "ninguna" });
                  } else if (!f.marcada) a.hacer({ tipo: "agregar", valor: f.valor });
                  // El anticoagulante se cambia por otro o por «No»: tocar el que toma no lo quita.
                  else if (pregunta !== "anticoagulante")
                    a.hacer({ tipo: "quitar", valor: f.valor });
                }}
                className={clases(
                  "boton-resorte inline-flex max-w-full items-center rounded-full border-[1.5px] px-3.5 text-subencabezado font-semibold wrap-anywhere",
                  compacto ? "min-h-9 pointer-coarse:min-h-11" : "min-h-11",
                  f.marcada
                    ? "border-acento bg-acento-suave text-acento"
                    : "border-transparent bg-relleno text-texto",
                )}
              >
                {f.titulo}
              </button>
            ))}
          </div>
        </Quieto>
      ) : null}
      {a.sinGuardar ? (
        <div className={clases("pt-1.5 pb-1", conInicio && "pl-11")}>
          <SinGuardar
            que={a.sinGuardar}
            motivo={a.motivo}
            pregunta={pregunta}
            alReintentar={a.reintentar}
            alDescartar={a.descartar}
          />
        </div>
      ) : null}
      {a.confirma ? (
        <div className={clases("pt-1.5 pb-1", conInicio && "pl-11")}>
          <ConfirmarQuitar
            pregunta={pregunta}
            confirma={a.confirma}
            alQuitar={a.confirmar}
            alDejar={a.dejar}
          />
        </div>
      ) : null}
    </div>
  );
}
