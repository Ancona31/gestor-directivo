"use client";

/**
 * Foto del formato de alta voluntaria firmado (entrevista 3): OPCIONAL y nunca detiene el egreso.
 * Va en el resumen del egreso (cero toques si no se toma). Reusa los adjuntos del paciente: la foto
 * se comprime en el teléfono, se arma un PDF de una página y se guarda como documento
 * "Formato de alta voluntaria firmado" del internamiento (bucket privado, URL firmada, cuota). Se
 * sube ANTES de egresar: con el paciente ya egresado la base no acepta adjuntos.
 */
import { useRef, useState, type ChangeEvent } from "react";
import { Boton, TarjetaNota } from "@/componentes/ui";
import { comprimirFoto } from "@/lib/archivos/comprimir";
import {
  confirmarAdjuntoAccion,
  prepararAdjuntoAccion,
} from "@/app/(personal)/_piso/acciones-adjuntos";
import { subirConProgreso } from "@/app/(personal)/_piso/subida";

export const TITULO_FORMATO_ALTA_VOLUNTARIA = "Formato de alta voluntaria firmado";

type Fase = "idle" | "subiendo" | "listo" | "error";

export function FotoFormato({ estanciaId }: { estanciaId: string }) {
  const camara = useRef<HTMLInputElement>(null);
  const [fase, setFase] = useState<Fase>("idle");
  const [progreso, setProgreso] = useState(0);
  const [error, setError] = useState<string | null>(null);

  async function subir(archivo: File) {
    setError(null);
    setFase("subiendo");
    setProgreso(0);
    try {
      if (!archivo.type.startsWith("image/")) throw new Error("Elige una foto.");
      const jpeg = await comprimirFoto(archivo, { ladoMaximo: 1600, calidad: 0.72 });
      const { pdfDeJpegs } = await import("@/lib/archivos/pdf-fotos");
      const pdf = new Blob(
        [pdfDeJpegs([{ bytes: new Uint8Array(await jpeg.arrayBuffer()) }]) as BlobPart],
        { type: "application/pdf" },
      );
      const r = await prepararAdjuntoAccion(estanciaId, {
        tipo: "documento",
        mime: "application/pdf",
        bytes: pdf.size,
        titulo: TITULO_FORMATO_ALTA_VOLUNTARIA,
        paginas: 1,
      });
      if (!r.ok) throw new Error(r.error);
      await subirConProgreso(r.valor.urlFirmada, pdf, "application/pdf", setProgreso);
      const c = await confirmarAdjuntoAccion(r.valor.archivoId);
      if (!c.ok) throw new Error(c.error);
      setFase("listo");
    } catch (e) {
      setFase("error");
      setError(
        e instanceof Error && e.message && !/^Storage|interrump|cancel/i.test(e.message)
          ? e.message
          : "No se pudo subir la foto. Puedes egresar sin ella o intentar de nuevo.",
      );
    }
  }

  const elegir = (e: ChangeEvent<HTMLInputElement>) => {
    const archivo = e.target.files?.[0];
    e.target.value = "";
    if (archivo) void subir(archivo);
  };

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
              : (error ?? "Opcional; no detiene el egreso.")}
        </span>
      </TarjetaNota>
      {fase !== "listo" ? (
        <Boton
          variante="tintado"
          icono="camara"
          ancho="completo"
          cargando={fase === "subiendo"}
          textoCargando="Subiendo…"
          onClick={() => camara.current?.click()}
        >
          {fase === "error" ? "Intentar de nuevo" : "Tomar foto del formato"}
        </Boton>
      ) : null}
    </div>
  );
}
