"use client";

/**
 * Foto del formato de alta voluntaria firmado (entrevista 3): OPCIONAL y nunca detiene el egreso.
 * Va en el resumen del egreso (cero toques si no se toma). Reusa los adjuntos del paciente: la foto
 * pasa por el recorte (solo el formato, enderezado), se comprime en el teléfono, se arma un PDF de
 * una página y se guarda como documento "Formato de alta voluntaria firmado" del internamiento
 * (bucket privado, URL firmada, cuota). Se sube ANTES de egresar: con el paciente ya egresado la
 * base no acepta adjuntos. Si falla, la foto se conserva y "Reintentar" sigue donde quedó.
 */
import { useRef, useState, type ChangeEvent } from "react";
import { Boton, TarjetaNota } from "@/componentes/ui";
import { RecorteDocumento } from "@/componentes/fotos/RecorteDocumento";
import { modoDeRecorte } from "@/lib/dominio/censo";
import { useFotoComoPdf } from "@/componentes/fotos/useFotoComoPdf";

export const TITULO_FORMATO_ALTA_VOLUNTARIA = "Formato de alta voluntaria firmado";

export function FotoFormato({ estanciaId }: { estanciaId: string }) {
  const camara = useRef<HTMLInputElement>(null);
  const galeria = useRef<HTMLInputElement>(null);
  const subida = useFotoComoPdf(estanciaId);
  const [problema, setProblema] = useState<string | null>(null);
  // Foto recién tomada, en el paso de recorte: lo que se guarda es solo el formato.
  const [recortar, setRecortar] = useState<File | null>(null);
  const { fase, progreso, error } = subida;

  const elegir = (e: ChangeEvent<HTMLInputElement>) => {
    const archivo = e.target.files?.[0];
    e.target.value = "";
    if (!archivo) return;
    if (!archivo.type.startsWith("image/")) {
      setProblema("Elige una foto.");
      return;
    }
    setProblema(null);
    setRecortar(archivo);
  };

  const ocupado = fase === "preparando" || fase === "subiendo";
  return (
    <div className="mt-4 flex flex-col gap-2">
      <input
        ref={camara}
        type="file"
        accept="image/*"
        capture="environment"
        className="sr-only"
        tabIndex={-1}
        aria-hidden="true"
        data-entrada="formato-alta-voluntaria"
        onChange={elegir}
      />
      <input
        ref={galeria}
        type="file"
        accept="image/*"
        className="sr-only"
        tabIndex={-1}
        aria-hidden="true"
        data-entrada="formato-alta-voluntaria-galeria"
        onChange={elegir}
      />
      <TarjetaNota
        icono={fase === "listo" ? "cheque" : "documento"}
        color={fase === "listo" ? "verde" : "gris"}
        titulo={fase === "listo" ? "Formato firmado guardado" : "Foto del formato firmado"}
      >
        <span className="text-pie text-texto-secundario" aria-live="polite">
          {fase === "listo"
            ? "Queda en los documentos del paciente."
            : fase === "subiendo"
              ? `Subiendo… ${Math.round(progreso * 100)} %`
              : fase === "preparando"
                ? "Preparando la foto…"
                : (error?.texto ?? problema ?? "Opcional; no detiene el egreso.")}
        </span>
      </TarjetaNota>
      {fase === "error" && error?.reintentable ? (
        <Boton
          variante="tintado"
          ancho="completo"
          onClick={() => void subida.guardar()}
          cargando={ocupado}
        >
          Reintentar
        </Boton>
      ) : null}
      {fase !== "listo" ? (
        <Boton
          variante={fase === "error" && error?.reintentable ? "gris" : "tintado"}
          icono="camara"
          ancho="completo"
          cargando={ocupado}
          textoCargando="Subiendo…"
          onClick={() => camara.current?.click()}
        >
          {fase === "error" ? "Tomar otra foto" : "Tomar foto del formato"}
        </Boton>
      ) : null}
      {fase !== "listo" && !ocupado ? (
        <Boton
          variante="plano"
          icono="cuadricula"
          ancho="completo"
          onClick={() => galeria.current?.click()}
        >
          Elegir de la galería
        </Boton>
      ) : null}
      <RecorteDocumento
        foto={recortar}
        titulo="Recortar el formato"
        modoInicial={modoDeRecorte("formato_egreso")}
        ladoSalida={1600}
        alUsar={(b) => {
          setRecortar(null);
          void subida.guardar(b, { titulo: TITULO_FORMATO_ALTA_VOLUNTARIA });
        }}
        alCancelar={() => setRecortar(null)}
      />
    </div>
  );
}
