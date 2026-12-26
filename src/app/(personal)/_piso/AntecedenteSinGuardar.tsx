"use client";

import { useEffect, useRef, useSyncExternalStore } from "react";
import { Boton } from "@/componentes/ui";
import { ANTECEDENTES, textoConfirmar, type PreguntaAntecedente } from "@/lib/dominio/censo";
import { quienYCuando } from "@/lib/dominio/guardado";
import {
  alCambiarSinRespuesta,
  enviosSinRespuesta,
  sinEnviosEnElServidor,
} from "@/lib/navegacion/acciones";
import { nombrar, sinRenglon, type Confirmacion } from "./cola-de-antecedentes";
import { antecedentes, useVistaDeAntecedentes } from "./en-camino";

/** Lo que falta por guardar o confirmar y no tiene su renglón a la vista (AvisosDeGuardado.tsx). */
export function useAntecedentesSinRenglon() {
  const vista = useVistaDeAntecedentes();
  const envios = useSyncExternalStore(
    alCambiarSinRespuesta,
    enviosSinRespuesta,
    sinEnviosEnElServidor,
  );
  return sinRenglon(
    vista,
    envios.map((x) => x.id),
  );
}

/** El mismo aviso del renglón, en cualquier pantalla y con el nombre de SU paciente. */
export function AntecedenteSinRenglon({
  de: { estanciaId, pregunta, paciente = "Paciente" },
  s: { cola, confirma, motivo },
}: ReturnType<typeof useAntecedentesSinRenglon>[number]) {
  return confirma ? (
    <ConfirmarQuitar
      paciente={paciente}
      pregunta={pregunta}
      confirma={confirma}
      alQuitar={() => antecedentes.confirmar(estanciaId, pregunta)}
      alDejar={() => antecedentes.dejar(estanciaId, pregunta)}
    />
  ) : (
    <SinGuardar
      que={nombrar(pregunta, cola)}
      motivo={motivo}
      paciente={paciente}
      pregunta={pregunta}
      alReintentar={() => antecedentes.seguir(estanciaId, pregunta)}
      alDescartar={() => antecedentes.descartar(estanciaId, pregunta)}
    />
  );
}

function DeQuienEs({ paciente, pregunta }: { paciente?: string; pregunta: PreguntaAntecedente }) {
  return paciente ? (
    <span className="block text-pie text-texto-secundario">
      {ANTECEDENTES[pregunta].titulo} · {paciente}
    </span>
  ) : null;
}

/** Lo que se tocó y no se ha podido guardar, por su nombre, hasta que se guarde o se descarte. */
export function SinGuardar({
  que,
  motivo,
  paciente,
  pregunta,
  alReintentar,
  alDescartar,
}: {
  que: string;
  /** Por qué, si el servidor lo dijo. */
  motivo: string | null;
  /** De quién es, donde no se ve su renglón. */
  paciente?: string;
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
        <DeQuienEs paciente={paciente} pregunta={pregunta} />
        <b className="font-semibold">Falta guardar: {que}</b>
        {motivo ? <span className="block text-pie text-texto-secundario">{motivo}</span> : null}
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
  paciente,
  pregunta,
  confirma,
  alQuitar,
  alDejar,
}: {
  /** De quién es, donde no se ve su renglón. */
  paciente?: string;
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
        <DeQuienEs paciente={paciente} pregunta={pregunta} />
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
