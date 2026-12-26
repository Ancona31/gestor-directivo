"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { Boton, clases } from "@/componentes/ui";
import {
  ANTECEDENTES,
  fichasDe,
  textoAnotado,
  textoConfirmar,
  type Anotado,
  type PreguntaAntecedente,
} from "@/lib/dominio/censo";
import { quienYCuando } from "@/lib/dominio/guardado";
import { useAntecedente, type Confirmacion } from "./antecedentes";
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
}: PropsRenglonAntecedente) {
  const a = useAntecedente({ estanciaId, pregunta, paciente, pendienteId, anotado });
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
              {/* Su pregunta se cerró con «No aplica»: nadie la contestó, y no se dice que no. */}
              {a.hay === null && !a.preguntaAbierta
                ? "Sin contestar"
                : textoAnotado(pregunta, a.hay, otra)}
            </span>
            {detalle ? <div className="text-pie text-texto-secundario">{detalle}</div> : null}
          </div>
          {extremo}
        </div>
        <div className={clases("flex flex-wrap items-center gap-2", conInicio && "pl-11")}>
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

/** Lo que se tocó y no se ha podido guardar, por su nombre, hasta que se guarde o se descarte. */
export function SinGuardar({
  que,
  pregunta,
  alReintentar,
  alDescartar,
}: {
  que: string;
  pregunta: PreguntaAntecedente;
  alReintentar: () => void;
  alDescartar: () => void;
}) {
  const nombre = ANTECEDENTES[pregunta].titulo.toLowerCase();
  return (
    <div
      role="status"
      data-sin-guardar=""
      className="esquina-continua flex flex-col gap-2.5 rounded-2xl bg-naranja-suave px-3.5 py-3"
    >
      <p className="text-subencabezado wrap-anywhere text-texto">
        <b className="font-semibold">Falta guardar: {que}</b>
      </p>
      <div className="flex flex-wrap gap-2">
        <Boton aria-label={`Guardar otra vez: ${nombre}`} onClick={alReintentar}>
          Guardar otra vez
        </Boton>
        <Boton
          variante="tintado"
          className="bg-superficie!"
          aria-label={`Descartar lo que falta: ${nombre}`}
          onClick={alDescartar}
        >
          Descartar
        </Boton>
      </div>
    </div>
  );
}

/** «¿Quitar «Penicilina»?», con lo que ya tiene. El foco va a «Dejarla»: nada se quita sin querer. */
export function ConfirmarQuitar({
  pregunta,
  confirma,
  alQuitar,
  alDejar,
}: {
  pregunta: PreguntaAntecedente;
  confirma: Confirmacion;
  alQuitar: () => void;
  alDejar: () => void;
}) {
  const t = textoConfirmar(pregunta, confirma.hay, confirma.cambio);
  const de = confirma.de ? quienYCuando(confirma.de) : "";
  const ref = useRef<HTMLDivElement>(null);
  // Se acerca a la vista un momento después: un segundo toque rápido no debe caer en otra opción.
  useEffect(() => {
    ref.current?.querySelector<HTMLElement>("[data-dejar]")?.focus({ preventScroll: true });
    const quieto = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const reloj = setTimeout(
      () => ref.current?.scrollIntoView({ block: "nearest", behavior: quieto ? "auto" : "smooth" }),
      400,
    );
    return () => clearTimeout(reloj);
  }, [confirma.cambio]);
  return (
    <div
      ref={ref}
      role="alertdialog"
      aria-label={t.pregunta}
      data-confirmar-quitar=""
      className="esquina-continua flex animate-[aparecer_var(--duracion-media)_var(--ease-resorte)] flex-col gap-2.5 rounded-2xl bg-rojo-suave px-3.5 py-3 motion-reduce:animate-none"
    >
      <p className="text-subencabezado wrap-anywhere text-texto">
        <b className="font-semibold">{t.pregunta}</b>
        <br />
        {t.yaTiene}
        {de ? <span className="block text-pie text-texto-secundario">{de}</span> : null}
      </p>
      <div className="flex flex-wrap gap-2">
        <Boton variante="peligro" onClick={alQuitar}>
          {t.quitar}
        </Boton>
        <Boton variante="tintado" className="bg-superficie!" data-dejar="" onClick={alDejar}>
          {t.dejar}
        </Boton>
      </div>
    </div>
  );
}
