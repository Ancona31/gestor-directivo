"use client";

/**
 * Renglón opcional "Foto de la hoja" de una batería (ficha y embudo de ingreso). La foto NUNCA
 * sustituye la captura (agregado del dueño, 30 nov): solo se ofrece cuando la batería ya tiene al
 * menos un valor escrito, y la base lo exige igual (app.fn_reservar_hoja_laboratorio y el
 * disparador de adjuntos, 0157). La foto no cierra el pendiente de laboratorios, no completa el
 * protocolo ni cuenta para la vigencia: eso solo lo hacen los valores.
 *
 * No suma toques a quien no la usa: es un renglón quieto bajo los valores.
 */
import { useEffect, useState } from "react";
import { Icono } from "@/componentes/ui";

export const TEXTO_HOJA_SIN_VALORES = "Escribe al menos un valor para adjuntar la hoja";

export function FotoHoja({
  hoja,
  hayValores,
  alTomar,
  alGaleria,
  alQuitar,
}: {
  /** La foto ya recortada que espera al guardado. */
  hoja: Blob | null;
  /** La batería tiene al menos un valor escrito (fijo o agregado). */
  hayValores: boolean;
  alTomar: () => void;
  /** La foto de la hoja desde la galería (p9; también pasa por el recorte). */
  alGaleria?: () => void;
  alQuitar: () => void;
}) {
  const [vista, setVista] = useState<string | null>(null);
  useEffect(() => {
    if (!hoja) return;
    const url = URL.createObjectURL(hoja);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- URL del blob, solo en el navegador
    setVista(url);
    return () => {
      URL.revokeObjectURL(url);
      setVista(null);
    };
  }, [hoja]);
  const lista = Boolean(hoja) && hayValores;
  return (
    <div
      data-foto-hoja={lista ? "lista" : hayValores ? "disponible" : "sin-valores"}
      className="flex min-h-11 items-center gap-3 rounded-[14px] bg-superficie px-3 py-2 esquina-continua"
    >
      {lista && vista ? (
        // eslint-disable-next-line @next/next/no-img-element -- vista previa local (blob:)
        <img
          src={vista}
          alt="Hoja de laboratorio recortada"
          className="h-12 w-9 rounded-[4px] object-cover"
        />
      ) : (
        <Icono nombre="camara" tamano={18} className="text-texto-secundario" />
      )}
      <span className="min-w-0 flex-1 text-subencabezado text-texto">
        {lista ? "Foto de la hoja lista" : "Foto de la hoja"}
        <span className="block text-leyenda text-texto-secundario">
          {lista
            ? "Se guarda como PDF junto a esta toma"
            : hayValores
              ? "Opcional · se guarda como PDF"
              : `Opcional · ${TEXTO_HOJA_SIN_VALORES.toLowerCase()}`}
        </span>
      </span>
      {hoja ? (
        <button
          type="button"
          onClick={alQuitar}
          className="boton-resorte min-h-9 px-2 text-subencabezado text-acento"
        >
          Quitar
        </button>
      ) : (
        <span className="flex shrink-0 items-center">
          <button
            type="button"
            onClick={alTomar}
            disabled={!hayValores}
            className="boton-resorte min-h-9 px-2 text-subencabezado font-medium text-acento disabled:text-texto-terciario"
          >
            Tomar foto
          </button>
          {alGaleria ? (
            <button
              type="button"
              onClick={alGaleria}
              disabled={!hayValores}
              data-galeria-hoja=""
              className="boton-resorte min-h-9 px-2 text-subencabezado font-medium text-acento disabled:text-texto-terciario"
            >
              Galería
            </button>
          ) : null}
        </span>
      )}
    </div>
  );
}
