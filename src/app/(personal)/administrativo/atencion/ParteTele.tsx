"use client";

import { useState } from "react";
import { Alerta, Boton, clasesBoton, Lista } from "@/componentes/ui";
import { Anuncio } from "@/componentes/atencion/Anuncio";
import { anuncioDelDia, type Atencion, type EnlaceDeLaTele } from "@/lib/dominio/atencion";
import { copiarTexto } from "../../_acceso/Compartir";
import type { useCambios } from "../../jefatura/_componentes/useCambios";
import { direccionDeLaTele } from "./acciones";

/** La tele de la sala: lo que sale solo y la dirección fija con que se abre. */
export function ParteTele({
  atencion,
  tele,
  cambios: { guardar: guardarCambio, ocupado },
}: {
  atencion: Atencion;
  /** Null: no se pudo leer. */
  tele: EnlaceDeLaTele | null;
  cambios: ReturnType<typeof useCambios>;
}) {
  const [cambiar, setCambiar] = useState(false);
  const mover = (accion: "abrir" | "cambiar", mensaje: string) =>
    guardarCambio(
      () => direccionDeLaTele(accion, tele?.id ?? null),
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
    <div className="grid items-start gap-4 md:grid-cols-[minmax(270px,1fr)_minmax(0,1.6fr)]">
      <figure className="esquina-continua overflow-hidden rounded-grupo bg-superficie">
        <div className="@container relative aspect-16/10">
          <div className="absolute inset-0 text-[1.75cqw]">
            <Anuncio anuncio={anuncioDelDia(atencion)} />
          </div>
        </div>
        <figcaption className="flex justify-between gap-3 px-4 py-3 text-subencabezado">
          <span>Sale en la tele</span>
          <span className="text-texto-secundario">Automático</span>
        </figcaption>
      </figure>
      <Lista
        titulo="Dirección de la tele"
        pie="Enseña solo el número, el nombre y una inicial. Quien tenga la dirección puede verla; si la cambias, la anterior deja de enseñar."
      >
        <li className="flex flex-col gap-3 p-4">
          {tele?.url ? (
            <>
              <p>
                Conecta una computadora a la tele, abre ahí esta dirección y ponla en pantalla
                completa con F11. Se actualiza sola.
              </p>
              <p
                className="text-subencabezado text-texto-secundario select-all [overflow-wrap:anywhere]"
                data-direccion-tele=""
              >
                {tele.url}
              </p>
              <div className="flex flex-wrap gap-2">
                <a
                  href={tele.url}
                  target="_blank"
                  rel="noreferrer"
                  className={clasesBoton({ tamano: "compacto" })}
                >
                  Abrir en la tele
                </a>
                <Boton
                  variante="tintado"
                  tamano="compacto"
                  icono="copiar"
                  onClick={() => copiar(tele.url!)}
                >
                  Copiar
                </Boton>
                <Boton variante="gris" tamano="compacto" onClick={() => setCambiar(true)}>
                  Cambiar dirección
                </Boton>
              </div>
            </>
          ) : tele?.id ? (
            <>
              <p>Esta dirección ya no se puede copiar. Cámbiala para tener otra.</p>
              <Boton tamano="compacto" className="self-start" onClick={() => setCambiar(true)}>
                Cambiar dirección
              </Boton>
            </>
          ) : tele ? (
            <>
              <p>
                Es siempre la misma, así que solo se pone una vez en la computadora conectada a la
                tele.
              </p>
              <Boton
                tamano="compacto"
                className="self-start"
                cargando={ocupado}
                onClick={() => mover("abrir", "Lista la dirección de la tele.")}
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
        mensaje="La de ahora deja de enseñar los turnos. Hay que abrir la nueva en la tele."
        acciones={[
          { etiqueta: "Cancelar", estilo: "cancelar", alElegir: () => setCambiar(false) },
          {
            etiqueta: "Cambiar",
            estilo: "destructiva",
            alElegir: () => mover("cambiar", "Dirección nueva. Ábrela en la tele."),
          },
        ]}
      />
    </div>
  );
}
