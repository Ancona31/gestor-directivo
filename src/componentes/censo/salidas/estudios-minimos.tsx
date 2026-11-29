"use client";

/**
 * Versión MÍNIMA y provisional de la "tira de estudios" y del visor de adjuntos, solo para la
 * entrega de guardia. Los componentes compartidos los construye otro escritor en
 * src/componentes/censo/ (rama f1-censo-pantallas-3); en el merge final se sustituyen en
 * `montaje-estudios.ts` sin tocar la entrega. La interfaz es la acordada:
 *   <TiraEstudios estanciaId adjuntos onAbrir />  y  <VisorAdjunto adjunto alCerrar />
 *
 * Nada se descarga al abrir la entrega: la tira solo muestra los datos (modalidad, región,
 * título) y la imagen o el PDF se piden al tocar, con una URL firmada de 60 s cuya apertura
 * queda registrada en auditoria.lecturas.
 */
import { useEffect, useState } from "react";
import { Boton, Icono } from "@/componentes/ui";
import { textoAdjunto, type Adjunto } from "@/lib/dominio/censo";
import { abrirAdjuntoAccion } from "@/app/(personal)/censo/[estancia]/acciones-salidas";

const MODALIDAD_CORTA = { rx: "Rx", tac: "TAC", rm: "RM", otro: "Estudio" } as const;

/** "Rx · Muñeca izquierda AP" (la tira es angosta); el visor usa el texto completo. */
function textoCorto(a: Adjunto): string {
  if (a.tipo === "documento") return textoAdjunto(a);
  const m = MODALIDAD_CORTA[a.modalidad ?? "otro"];
  return a.descripcion ? `${m} · ${a.descripcion}` : m;
}

export interface PropsTiraEstudios {
  estanciaId: string;
  adjuntos: readonly Adjunto[];
  onAbrir: (adjunto: Adjunto) => void;
}

/** Una línea compacta bajo el texto: "Ver imagen · Rx de muñeca", "Ver documento · …". */
export function TiraEstudios({ estanciaId, adjuntos, onAbrir }: PropsTiraEstudios) {
  if (!adjuntos.length) return null;
  return (
    <div
      role="group"
      aria-label="Estudios y documentos"
      data-tira-estudios={estanciaId}
      className="flex flex-wrap gap-2"
    >
      {adjuntos.map((a) => (
        <button
          key={a.id}
          type="button"
          data-resorte
          onClick={() => onAbrir(a)}
          className="inline-flex min-h-11 max-w-full items-center gap-2 rounded-full bg-relleno px-3.5 text-subencabezado font-semibold text-acento"
        >
          <Icono nombre={a.tipo === "documento" ? "documento" : "radiografia"} tamano={16} />
          <span className="truncate">
            {a.tipo === "documento" ? "Ver documento" : "Ver imagen"} · {textoCorto(a)}
          </span>
        </button>
      ))}
    </div>
  );
}

export interface PropsVisorAdjunto {
  adjunto: Adjunto;
  alCerrar: () => void;
}

/** Visor encima de la pantalla actual (no cambia de paso ni el progreso). */
export function VisorAdjunto({ adjunto, alCerrar }: PropsVisorAdjunto) {
  const [estado, setEstado] = useState<
    { fase: "cargando" } | { fase: "lista"; url: string } | { fase: "error"; texto: string }
  >({ fase: "cargando" });
  useEffect(() => {
    let vigente = true;
    abrirAdjuntoAccion(adjunto.archivo_id)
      .then((r) => {
        if (!vigente) return;
        setEstado(r.ok ? { fase: "lista", url: r.valor.url } : { fase: "error", texto: r.error });
      })
      .catch(() => vigente && setEstado({ fase: "error", texto: "No hubo conexión." }));
    return () => {
      vigente = false;
    };
  }, [adjunto.archivo_id]);
  const titulo = textoAdjunto(adjunto);
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={titulo}
      data-visor-adjunto
      className="absolute inset-0 z-20 flex flex-col bg-[#05070a] text-white"
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          e.stopPropagation();
          e.preventDefault();
          alCerrar();
        }
      }}
    >
      <div className="flex items-center gap-3 px-4 pt-[max(env(safe-area-inset-top),12px)] pb-3">
        <p className="min-w-0 flex-1 truncate text-encabezado">{titulo}</p>
        <Boton variante="vidrio" tamano="compacto" onClick={alCerrar} autoFocus>
          Cerrar
        </Boton>
      </div>
      <div className="relative flex min-h-0 flex-1 items-center justify-center p-2">
        {estado.fase === "cargando" ? (
          <p role="status" className="text-pie text-white/70">
            Abriendo…
          </p>
        ) : estado.fase === "error" ? (
          <p role="alert" className="px-6 text-center text-subencabezado text-white/85">
            No se pudo abrir. {estado.texto}
          </p>
        ) : adjunto.tipo === "documento" ? (
          <iframe title={titulo} src={estado.url} className="size-full rounded-[12px] bg-white" />
        ) : (
          // eslint-disable-next-line @next/next/no-img-element -- URL firmada de corta vida: sin optimizador
          <img src={estado.url} alt={titulo} className="max-h-full max-w-full object-contain" />
        )}
      </div>
    </div>
  );
}
