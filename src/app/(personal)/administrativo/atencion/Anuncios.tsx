"use client";

import { useState, type ReactNode } from "react";
import { Anuncio } from "@/componentes/atencion/Anuncio";
import { ListaDeTurnos } from "@/componentes/atencion/ListaDeTurnos";
import { Boton, Interruptor, useVisto } from "@/componentes/ui";
import type { Resultado } from "@/lib/datos/jefatura/comun";
import { listaParaElJefe, type Anuncio as Datos, type Atencion } from "@/lib/dominio/atencion";
import { congelar } from "@/lib/dominio/guardado";
import type { useCambios } from "../../jefatura/_componentes/useCambios";
import { cambiarAnuncio, cambiarListaEnTele } from "./acciones";
import { EditarAnuncio, type AnuncioAbierto } from "./EditarAnuncio";

const SIN_DATOS = {};
const LISTA = "lista";

/** Lo que sale en la tele: la lista de turnos, que se llena sola, y los anuncios del jefe, cada uno prendido o apagado. */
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
  const { anuncios, listaSale } = atencion;
  const guardado = (id: string) =>
    id === LISTA ? listaSale : anuncios.find((a) => a.id === id)?.sale;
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
          id === LISTA ? await cambiarListaEnTele(envio) : await cambiarAnuncio({ id, ...envio }),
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

  const prendido = (id: string) => ({
    sale: tocado?.id === id ? tocado.sale : guardado(id) === true,
    ocupado,
    alPrender: (sale: boolean) => prender(id, sale),
  });

  return (
    <>
      <div className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,270px),1fr))] gap-3.5">
        <Tarjeta
          {...prendido(LISTA)}
          nombre="Lista de turnos"
          mini={(apagado) => (
            <Marco apagado={apagado}>
              <div className="lista-mini" aria-hidden="true">
                <ListaDeTurnos turnos={listaParaElJefe(atencion)} />
              </div>
            </Marco>
          )}
          pie={
            <div className="min-w-0 px-2.5 py-1.5 text-subencabezado leading-tight font-semibold">
              Lista de turnos
              <small className="block text-pie font-normal text-texto-secundario">
                Se llena sola
              </small>
            </div>
          }
        />
        {anuncios.map((a) => (
          <Tarjeta
            key={a.id}
            {...prendido(a.id)}
            nombre={a.contenido.titulo ?? "Imagen"}
            mini={(apagado) => <Miniatura contenido={a.contenido} apagado={apagado} />}
            alAbrir={() => setAbierto({ id: a.id, era: a.contenido })}
            pie={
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
              </>
            }
          />
        ))}
      </div>
      <EditarAnuncio abierto={abierto} alCerrar={() => setAbierto(null)} cambios={cambios} />
    </>
  );
}

function Tarjeta({
  nombre,
  mini,
  sale,
  ocupado,
  pie,
  alPrender,
  alAbrir,
}: {
  nombre: string;
  mini: (apagado: boolean) => ReactNode;
  sale: boolean;
  ocupado: boolean;
  pie: ReactNode;
  alPrender: (sale: boolean) => void;
  alAbrir?: () => void;
}) {
  return (
    <article className="esquina-continua overflow-hidden rounded-grupo bg-superficie">
      {alAbrir ? (
        <button
          type="button"
          className="block w-full text-left"
          aria-label={`Cambiar: ${nombre}`}
          onClick={alAbrir}
        >
          {mini(!sale)}
        </button>
      ) : (
        mini(!sale)
      )}
      <div className="flex min-h-13 items-center pr-3.5 pl-1.5">
        {pie}
        <label className="ml-auto flex min-h-toque shrink-0 cursor-pointer items-center gap-2.5 text-subencabezado font-medium">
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
  className,
}: {
  contenido: Datos;
  /** Una imagen que todavía no se guarda. */
  src?: string;
  apagado?: boolean;
  className?: string;
}) {
  return (
    <Marco apagado={apagado} className={className}>
      <div className="anuncio-mini">
        <Anuncio
          anuncio={contenido}
          src={src ?? `/api/atencion/anuncio?imagen=${contenido.imagen}`}
        />
      </div>
    </Marco>
  );
}

/** Con la forma de la tele. Apagado, se ve gris. */
const Marco = ({
  apagado,
  className = "aspect-16/10",
  children,
}: {
  apagado: boolean;
  className?: string;
  children: ReactNode;
}) => (
  <div
    className={`@container relative overflow-hidden ${className} ${apagado ? "opacity-40 grayscale" : ""}`}
  >
    {children}
  </div>
);
