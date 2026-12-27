"use client";

import { useState, type ReactNode } from "react";
import { Alerta, Boton, Lista } from "@/componentes/ui";
import type { Resultado } from "@/lib/datos/jefatura/comun";
import type { AccionTele, EnlaceDeLaTele } from "@/lib/dominio/atencion";
import { copiarTexto } from "../../_acceso/Compartir";
import type { useCambios } from "../../jefatura/_componentes/useCambios";

/** Una dirección fija del servicio, la de la tele o la del paciente: se crea una vez, se copia y se cambia. */
export function DireccionFija({
  cual,
  titulo,
  pie,
  enlace,
  mover,
  instruccion,
  sinCrear,
  botones,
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
  mover: (accion: AccionTele, visto: string | null) => Promise<Resultado<EnlaceDeLaTele>>;
  instruccion: string;
  /** Lo que se lee antes de crearla. */
  sinCrear: string;
  /** Lo primero que se hace con ella, además de copiarla. */
  botones: (url: string) => ReactNode;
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
      () => mover(accion, enlace?.id ?? null),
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
      <Lista titulo={titulo} pie={pie}>
        <li className="flex flex-col gap-3 p-4">
          {enlace?.url ? (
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
                  Cambiar dirección
                </Boton>
              </div>
            </>
          ) : enlace?.id ? (
            <>
              <p>Esta dirección ya no se puede copiar. Cámbiala para tener otra.</p>
              <Boton tamano="compacto" className="self-start" onClick={() => setCambiar(true)}>
                Cambiar dirección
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
        titulo="¿Cambiar la dirección?"
        mensaje={alCambiar}
        acciones={[
          { etiqueta: "Cancelar", estilo: "cancelar", alElegir: () => setCambiar(false) },
          { etiqueta: "Cambiar", estilo: "destructiva", alElegir: () => hacer("cambiar", nueva) },
        ]}
      />
    </>
  );
}
