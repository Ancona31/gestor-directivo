"use client";

import { useState, type ReactNode } from "react";
import { Alerta, Boton, Lista } from "@/componentes/ui";
import type { EnlaceDeLaTele } from "@/lib/dominio/atencion";
import { copiarTexto } from "../../_acceso/Compartir";
import type { useCambios } from "../../jefatura/_componentes/useCambios";
import { direccionDeLaTele, direccionDelPaciente } from "./acciones";

/** Una dirección fija del servicio, la de la tele o la del paciente: se crea una vez, se copia y se cambia. */
export function DireccionFija({
  cual,
  titulo,
  pie,
  enlace,
  instruccion,
  sinCrear,
  botones,
  renovar,
  apagada = false,
  alCambiar,
  lista,
  nueva,
  cambios: { guardar: guardarCambio, ocupado },
}: {
  cual: "tele" | "paciente";
  titulo: string;
  pie: string;
  /** Null: no se pudo leer. */
  enlace: EnlaceDeLaTele | null;
  instruccion: string;
  /** Lo que se lee antes de crearla. */
  sinCrear: string;
  /** Lo primero que se hace con ella, además de copiarla. */
  botones: (url: string) => ReactNode;
  /** Cómo se dice cambiarla: el botón, la pregunta y su «sí». */
  renovar: { boton: string; pregunta: string; si: string };
  /** La página de los pacientes está apagada: no se copia ni se imprime; sí se renueva. */
  apagada?: boolean;
  /** Qué pasa con la de ahora, en la pregunta. */
  alCambiar: string;
  /** Lo que se avisa al crearla y al cambiarla. */
  lista: string;
  nueva: string;
  cambios: ReturnType<typeof useCambios>;
}) {
  const [cambiar, setCambiar] = useState(false);
  const hacer = (accion: "abrir" | "cambiar", mensaje: string) =>
    guardarCambio(
      () =>
        (cual === "tele" ? direccionDeLaTele : direccionDelPaciente)(accion, enlace?.id ?? null),
      () => ({ mensaje }),
      () => setCambiar(false),
    );
  const copiar = (url: string) =>
    guardarCambio(
      async () =>
        (await copiarTexto(url))
          ? { ok: true as const, valor: undefined }
          : { ok: false as const, error: "No se pudo copiar. Mantén presionada la dirección." },
      () => ({ mensaje: "Dirección copiada." }),
    );

  return (
    <>
      <Lista titulo={titulo} pie={apagada ? undefined : pie}>
        <li className="flex flex-col gap-3 p-4">
          {apagada ? (
            <>
              <p>Apagada. No va a abrir hasta que la enciendas.</p>
              {enlace?.id ? (
                <Boton
                  variante="gris"
                  tamano="compacto"
                  className="self-start"
                  onClick={() => setCambiar(true)}
                >
                  {renovar.boton}
                </Boton>
              ) : null}
            </>
          ) : enlace?.url ? (
            <>
              <p>{instruccion}</p>
              <p
                className="text-subencabezado text-texto-secundario select-all [overflow-wrap:anywhere]"
                data-direccion={cual}
              >
                {enlace.url}
              </p>
              <div className="flex flex-wrap gap-2">
                {botones(enlace.url)}
                <Boton
                  variante="tintado"
                  tamano="compacto"
                  icono="copiar"
                  onClick={() => copiar(enlace.url!)}
                >
                  Copiar
                </Boton>
                <Boton variante="gris" tamano="compacto" onClick={() => setCambiar(true)}>
                  {renovar.boton}
                </Boton>
              </div>
            </>
          ) : enlace?.id ? (
            <>
              <p>Esta dirección ya no se puede copiar. Cámbiala para tener otra.</p>
              <Boton tamano="compacto" className="self-start" onClick={() => setCambiar(true)}>
                {renovar.boton}
              </Boton>
            </>
          ) : enlace ? (
            <>
              <p>{sinCrear}</p>
              <Boton
                tamano="compacto"
                className="self-start"
                cargando={ocupado}
                onClick={() => hacer("abrir", lista)}
              >
                Crear la dirección
              </Boton>
            </>
          ) : (
            <p>No se pudo leer la dirección. Vuelve a abrir esta pantalla.</p>
          )}
        </li>
      </Lista>
      <Alerta
        abierto={cambiar}
        alCerrar={() => setCambiar(false)}
        titulo={renovar.pregunta}
        mensaje={alCambiar}
        acciones={[
          { etiqueta: "Cancelar", estilo: "cancelar", alElegir: () => setCambiar(false) },
          { etiqueta: renovar.si, estilo: "destructiva", alElegir: () => hacer("cambiar", nueva) },
        ]}
      />
    </>
  );
}
