"use client";

import { useState, type ReactNode } from "react";
import { Anuncio } from "@/componentes/atencion/Anuncio";
import { Boton, Interruptor, useVisto } from "@/componentes/ui";
import type { Resultado } from "@/lib/datos/jefatura/comun";
import { anuncioDelDia, type Anuncio as Datos, type Atencion } from "@/lib/dominio/atencion";
import { congelar } from "@/lib/dominio/guardado";
import type { useCambios } from "../../jefatura/_componentes/useCambios";
import { cambiarAnuncio, cambiarAnuncioDelDia } from "./acciones";
import { EditarAnuncio, type AnuncioAbierto } from "./EditarAnuncio";

const SIN_DATOS = {};
const DEL_DIA = "del-dia";

/** Lo que sale en la tele: el que se escribe solo y los del jefe, cada uno prendido o apagado. */
export function Anuncios({
  atencion,
  cambios,
  abierto,
  setAbierto,
}: {
  atencion: Atencion;
  cambios: ReturnType<typeof useCambios>;
  /** El que se escribe o se cambia; lo abre también «Nuevo anuncio», arriba. */
  abierto: AnuncioAbierto | null;
  setAbierto: (a: AnuncioAbierto | null) => void;
}) {
  const { guardar: guardarCambio, ocupado } = cambios;
  const { clave, soltarClave } = useVisto("anuncios", SIN_DATOS);
  // Lo que se acaba de tocar, mientras la base contesta y llega lo nuevo.
  const [tocado, setTocado] = useState<{ id: string; sale: boolean } | null>(null);
  const { anuncios, delDiaSale } = atencion;
  const guardado = (id: string) =>
    id === DEL_DIA ? delDiaSale : anuncios.find((a) => a.id === id)?.sale;
  if (tocado && guardado(tocado.id) === tocado.sale) setTocado(null);

  /** Contestó: volver a tocar es otro cambio, aunque sea el mismo. */
  const contesto = (r: Resultado) => {
    soltarClave();
    return r;
  };

  function prender(id: string, sale: boolean) {
    setTocado({ id, sale });
    const cambio = { nuevo: { sale }, visto: congelar({ sale: !sale }) };
    const envio = { ...cambio, clave: clave([id, cambio]) };
    guardarCambio(
      async () =>
        contesto(
          id === DEL_DIA
            ? await cambiarAnuncioDelDia(envio)
            : await cambiarAnuncio({ id, ...envio }),
        ),
      () => null,
      (ok) => {
        if (!ok) setTocado(null);
      },
    );
  }

  function borrar(id: string) {
    const envio = (retirado: boolean) => {
      const cambio = { nuevo: { retirado }, visto: congelar({ retirado: !retirado }) };
      return { id, ...cambio, clave: clave([id, cambio]) };
    };
    guardarCambio(
      async () => contesto(await cambiarAnuncio(envio(true))),
      () => ({
        mensaje: "Anuncio borrado.",
        deshacer: async () => contesto(await cambiarAnuncio(envio(false))),
      }),
    );
  }

  const tarjeta = (id: string, contenido: Datos, botones: ReactNode) => (
    <Tarjeta
      key={id}
      sale={tocado?.id === id ? tocado.sale : guardado(id) === true}
      ocupado={ocupado}
      contenido={contenido}
      botones={botones}
      alPrender={(sale) => prender(id, sale)}
      alAbrir={id === DEL_DIA ? undefined : () => setAbierto({ id, era: contenido })}
    />
  );

  return (
    <>
      <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,270px),1fr))] gap-3.5">
        {tarjeta(
          DEL_DIA,
          anuncioDelDia(atencion),
          <span className="px-2.5 text-subencabezado text-texto-secundario">Automático</span>,
        )}
        {anuncios.map((a) =>
          tarjeta(
            a.id,
            a.contenido,
            <>
              <Boton
                variante="plano"
                tamano="compacto"
                icono="lapiz"
                aria-label="Cambiar"
                onClick={() => setAbierto({ id: a.id, era: a.contenido })}
              />
              <Boton
                variante="plano"
                tamano="compacto"
                icono="basura"
                aria-label="Borrar"
                className="text-rojo-texto"
                disabled={ocupado}
                onClick={() => borrar(a.id)}
              />
            </>,
          ),
        )}
      </div>
      <EditarAnuncio abierto={abierto} alCerrar={() => setAbierto(null)} cambios={cambios} />
    </>
  );
}

function Tarjeta({
  contenido,
  sale,
  ocupado,
  botones,
  alPrender,
  alAbrir,
}: {
  contenido: Datos;
  sale: boolean;
  ocupado: boolean;
  botones: ReactNode;
  alPrender: (sale: boolean) => void;
  alAbrir?: () => void;
}) {
  const nombre = contenido.titulo ?? "Imagen";
  const mini = <Miniatura contenido={contenido} apagado={!sale} />;
  return (
    <article className="esquina-continua overflow-hidden rounded-grupo bg-superficie">
      {alAbrir ? (
        <button
          type="button"
          className="block w-full text-left"
          aria-label={`Cambiar: ${nombre}`}
          onClick={alAbrir}
        >
          {mini}
        </button>
      ) : (
        mini
      )}
      <div className="flex min-h-13 items-center pr-3.5 pl-1.5">
        {botones}
        <label className="ml-auto flex min-h-toque cursor-pointer items-center gap-2.5 text-subencabezado font-medium">
          <span aria-hidden="true">{sale ? "Sale en la tele" : "Apagado"}</span>
          <Interruptor
            etiquetaAccesible={`Sale en la tele: ${nombre}`}
            checked={sale}
            disabled={ocupado}
            onChange={(e) => alPrender(e.currentTarget.checked)}
          />
        </label>
      </div>
    </article>
  );
}

export function Miniatura({
  contenido,
  src,
  apagado = false,
  className = "aspect-16/10",
}: {
  contenido: Datos;
  /** Una imagen que todavía no se guarda. */
  src?: string;
  apagado?: boolean;
  className?: string;
}) {
  return (
    <div
      className={`@container relative overflow-hidden ${className} ${apagado ? "opacity-40 grayscale" : ""}`}
    >
      <div className="anuncio-mini">
        <Anuncio
          anuncio={contenido}
          src={src ?? `/api/atencion/anuncio?imagen=${contenido.imagen}`}
        />
      </div>
    </div>
  );
}
