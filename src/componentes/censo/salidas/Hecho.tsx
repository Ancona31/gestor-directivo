"use client";

/**
 * Lo que queda después de guardar un embudo de salida: qué pasó, en una línea, con "Deshacer"
 * cuando la base lo permite, y en unos segundos regresa solo a donde estaba (tocar la pantalla
 * detiene la cuenta). Sin diálogos. La defunción va en tono sobrio (gris, sin palomita verde).
 */
import { useEffect, useState, useTransition } from "react";
import { Aviso, Boton, CuadroIcono, type ColorSistema, type NombreIcono } from "@/componentes/ui";

export interface PropsHecho {
  titulo: string;
  detalle?: string;
  icono?: NombreIcono;
  color?: ColorSistema;
  /** "Deshacer" (la acción devuelve error en texto si no se pudo). */
  deshacer?: { etiqueta?: string; hacer: () => Promise<string | null> } | null;
  /** Texto tras deshacer ("Sigue en el censo"). */
  textoDeshecho?: string;
  alTerminar: () => void;
  segundos?: number;
  /** Más acciones (p. ej. "Egresar ahora" tras la salida por alta). */
  acciones?: React.ReactNode;
}

export function Hecho({
  titulo,
  detalle,
  icono = "cheque",
  color = "verde",
  deshacer,
  textoDeshecho = "Se deshizo.",
  alTerminar,
  segundos = 6,
  acciones,
}: PropsHecho) {
  const [pausa, setPausa] = useState(false);
  const [deshecho, setDeshecho] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [deshaciendo, iniciar] = useTransition();

  useEffect(() => {
    if (pausa || deshaciendo) return;
    const t = window.setTimeout(alTerminar, (deshecho ? 3 : segundos) * 1000);
    return () => window.clearTimeout(t);
  }, [pausa, deshaciendo, deshecho, segundos, alTerminar]);

  return (
    <div
      className="mx-auto flex w-full max-w-md flex-1 animate-aparecer flex-col justify-center gap-5 px-4 py-10"
      onPointerDown={() => setPausa(true)}
    >
      <div className="flex flex-col items-center gap-3 text-center">
        <CuadroIcono
          icono={deshecho ? "deshacer" : icono}
          color={deshecho ? "azul" : color}
          tamano="enorme"
        />
        <h1 className="text-titulo-1 text-texto" data-prueba="resultado-salida" role="status">
          {deshecho ? textoDeshecho : titulo}
        </h1>
        {detalle && !deshecho ? (
          <p className="text-cuerpo text-texto-secundario">{detalle}</p>
        ) : null}
        {!pausa ? (
          <p className="text-pie text-texto-terciario">En unos segundos regresas.</p>
        ) : null}
      </div>
      {error ? (
        <Aviso tono="error" anunciar="urgente" titulo="No se deshizo">
          {error}
        </Aviso>
      ) : null}
      <div className="flex flex-col gap-2.5">
        {acciones && !deshecho ? acciones : null}
        <Boton tamano="grande" ancho="completo" onClick={alTerminar}>
          Listo
        </Boton>
        {deshacer && !deshecho ? (
          <Boton
            variante="plano"
            ancho="completo"
            icono="deshacer"
            cargando={deshaciendo}
            textoCargando="Deshaciendo…"
            onClick={() =>
              iniciar(async () => {
                setPausa(true);
                setError(null);
                const e = await deshacer.hacer().catch(() => "No hubo conexión. Intenta de nuevo.");
                if (e) setError(e);
                else {
                  setDeshecho(true);
                  setPausa(false);
                }
              })
            }
          >
            {deshacer.etiqueta ?? "Deshacer"}
          </Boton>
        ) : null}
      </div>
    </div>
  );
}
