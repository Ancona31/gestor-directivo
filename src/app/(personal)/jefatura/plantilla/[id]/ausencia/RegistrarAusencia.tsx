"use client";

import { RUTA_GUARDIAS } from "@/lib/navegacion/configuracion";
import { useState, useTransition } from "react";
import {
  Aviso,
  Embudo,
  EnlaceTransicion,
  Icono,
  clasesBoton,
  useNavegar,
  type PasoEmbudo,
} from "@/componentes/ui";
import type { DatosAusenciaAgenda } from "@/lib/dominio/agenda";
import { clavesDeGuardado, congelar } from "@/lib/dominio/guardado";
import { periodo, TIPOS_AUSENCIA, type TipoAusencia } from "@/lib/dominio/plantilla";
import { quitarAusencia } from "../../../../administrativo/acciones";
import { guardarAusenciaNueva } from "../../../acciones";
import { noSabemos } from "@/lib/navegacion/acciones";

/**
 * Ausencia en tres preguntas: tipo, desde y hasta. Mientras dure, el médico de base no entra al
 * rol de médico tratante; al volver retoma su lugar.
 */
export function RegistrarAusencia({
  persona,
  hoy,
  desdeGuardias = false,
  volverA,
}: {
  persona: { id: string; nombre: string; esBase: boolean };
  hoy: string;
  /** Se abrió desde Guardias: al terminar vuelve ahí. */
  desdeGuardias?: boolean;
  /** A dónde volver al terminar o cancelar (la ficha de Configuración, entrega 2A). */
  volverA?: string;
}) {
  const navegar = useNavegar();
  const [listo, setListo] = useState<{
    id: string;
    texto: string;
    datos: DatosAusenciaAgenda;
  } | null>(null);
  const [claves] = useState(() => clavesDeGuardado());
  const [claveDeshacer] = useState(() => crypto.randomUUID());
  const [deshecho, setDeshecho] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [deshaciendo, iniciar] = useTransition();
  const volver = volverA
    ? volverA
    : desdeGuardias
      ? RUTA_GUARDIAS
      : `${persona.esBase ? "/jefatura/plantilla" : "/jefatura/residentes"}?persona=${persona.id}`;
  const anio = Number(hoy.slice(0, 4));

  const pasos: PasoEmbudo[] = [
    {
      id: "tipo",
      tipo: "unica",
      pregunta: `¿Por qué se ausenta ${persona.nombre}?`,
      opciones: (Object.entries(TIPOS_AUSENCIA) as [TipoAusencia, string][]).map(
        ([valor, etiqueta]) => ({
          valor,
          etiqueta,
        }),
      ),
    },
    {
      id: "desde",
      tipo: "fecha",
      pregunta: "¿Desde qué día?",
      ayuda: "Ya viene puesto hoy; cámbialo si empieza otro día.",
    },
    {
      id: "hasta",
      tipo: "fecha",
      pregunta: "¿Hasta qué día?",
      ayuda: "Incluye ese día. Al día siguiente vuelve al rol.",
      minimo: (r) => (typeof r.desde === "string" ? r.desde : undefined),
    },
  ];

  if (listo) {
    return (
      <div className="mx-auto flex min-h-dvh w-full max-w-md animate-aparecer flex-col items-center justify-center gap-4 text-center">
        <span className="flex size-20 items-center justify-center rounded-full bg-verde text-sobre-verde">
          <Icono nombre={deshecho ? "flecha-izquierda" : "cheque"} tamano={44} grosor={3} />
        </span>
        <h1 className="text-titulo-1 text-texto">
          {deshecho ? "Ausencia quitada" : "Ausencia guardada"}
        </h1>
        <p className="text-cuerpo text-texto-secundario">
          {deshecho
            ? `${persona.nombre} sigue disponible.`
            : `${persona.nombre}: ${listo.texto}.${persona.esBase ? " Mientras tanto no recibe pacientes del rol." : ""}`}
        </p>
        {error ? (
          <Aviso tono="error" anunciar="urgente">
            {error}
          </Aviso>
        ) : null}
        <div className="mt-4 flex w-full flex-col gap-2.5">
          <EnlaceTransicion
            href={volver}
            transicion="despedir"
            className={clasesBoton({ tamano: "grande", ancho: "completo" })}
          >
            {desdeGuardias
              ? "Volver a Guardias y rotación"
              : persona.esBase
                ? "Volver a Médicos de base"
                : "Volver a Residentes"}
          </EnlaceTransicion>
          {!deshecho ? (
            <button
              type="button"
              disabled={deshaciendo}
              onClick={() =>
                iniciar(async () => {
                  setError(null);
                  const r = await quitarAusencia(listo.id, {
                    visto: congelar(listo.datos),
                    clave: claveDeshacer,
                  }).catch(noSabemos);
                  if (r.ok) setDeshecho(true);
                  else setError(r.error);
                })
              }
              className={clasesBoton({ variante: "plano", ancho: "completo" })}
            >
              {deshaciendo ? "Deshaciendo…" : "Deshacer"}
            </button>
          ) : null}
        </div>
      </div>
    );
  }

  return (
    <Embudo
      id={`jefatura-ausencia-${persona.id}`}
      titulo={`Ausencia de ${persona.nombre}`}
      pasos={pasos}
      pantallaCompleta
      respuestasIniciales={{ desde: hoy }}
      textoTerminar="Guardar ausencia"
      alCancelar={() => navegar(volver, "despedir")}
      alTerminar={async (r) => {
        const desde = String(r.desde);
        const hasta = String(r.hasta);
        const tipo = r.tipo as TipoAusencia;
        const datos = { tipo, desde, hasta };
        const resultado = await guardarAusenciaNueva(
          { personaId: persona.id, ...datos },
          claves.clave(datos),
        ).catch(noSabemos);
        if (!resultado.ok) throw new Error(resultado.error);
        setListo({
          id: resultado.valor.id,
          datos: { ...datos, suplente: null, cubre: [] },
          texto: `${TIPOS_AUSENCIA[tipo].toLowerCase()} ${periodo(desde, hasta, anio)}`,
        });
      }}
    />
  );
}
