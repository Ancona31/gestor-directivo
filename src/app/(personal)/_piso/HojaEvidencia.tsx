"use client";

/**
 * «Agregar evidencia» de cualquier pendiente (p9; Ángel, 16 dic: «a pesar de que sea con un toque,
 * debe de haber alguna cuestión para [anexar evidencia]… que no se pierda la función de agregar
 * evidencia… de la galería también»).
 *
 * Una hoja de acciones corta: «Tomar foto», «Elegir de la galería» y, en lo ya hecho, «Agregar
 * nota». La foto sigue el camino de siempre (`FotoDePendiente`: recorte y PDF ligado al pendiente;
 * la radiografía, como estudio). La nota se AÑADE al cierre con quién y cuándo
 * (app.fn_agregar_resultado_pendiente, 0671/0979): el cierre no se reescribe.
 *
 * La entrada de la cámara o la galería se crea dentro de esta hoja (abierta en el toque) y la hoja
 * se cierra enseguida: el <dialog> sigue montado, así que la foto elegida llega igual.
 */
import { useState } from "react";
import { HojaAcciones, type AccionHoja } from "@/componentes/ui";
import type { ObjetivoFoto, OrigenFoto } from "./FotoDePendiente";
import { HojaNota } from "./HojaNota";

export interface ObjetivoEvidencia extends ObjetivoFoto {
  /** Ya está hecho y quien mira completa: además de la foto, «Agregar nota». */
  conNota?: boolean;
}

export function HojaEvidencia({
  objetivo,
  abierto,
  alCerrar,
  alTomar,
  alGuardarNota,
}: {
  /** El último pedido (se conserva al cerrarse, para que la hoja se vaya con su contenido). */
  objetivo: ObjetivoEvidencia | null;
  abierto: boolean;
  alCerrar: () => void;
  /** Abre la cámara o la galería (dentro del toque). */
  alTomar: (o: ObjetivoFoto, origen: OrigenFoto) => void;
  /** Guarda la nota; devuelve un error o null. */
  alGuardarNota: (o: ObjetivoFoto, texto: string, clave: string) => Promise<string | null>;
}) {
  const [nota, setNota] = useState<{ o: ObjetivoEvidencia; clave: string } | null>(null);

  const acciones: AccionHoja[] = objetivo
    ? [
        {
          etiqueta: "Tomar foto",
          icono: "camara",
          alElegir: () => {
            alTomar(objetivo, "camara");
            alCerrar();
          },
        },
        {
          etiqueta: "Elegir de la galería",
          icono: "cuadricula",
          alElegir: () => {
            alTomar(objetivo, "galeria");
            alCerrar();
          },
        },
        ...(objetivo.conNota
          ? [
              {
                etiqueta: "Agregar nota",
                icono: "documento" as const,
                alElegir: () => {
                  setNota({ o: objetivo, clave: crypto.randomUUID() });
                  alCerrar();
                },
              },
            ]
          : []),
      ]
    : [];

  return (
    <>
      <HojaAcciones
        abierto={abierto && objetivo !== null}
        alCerrar={alCerrar}
        titulo="Agregar evidencia"
        mensaje={
          objetivo
            ? [objetivo.texto, objetivo.paciente].filter(Boolean).join(" · ") || undefined
            : undefined
        }
        acciones={acciones}
      />
      <HojaNota
        objetivo={nota}
        titulo="Agregar nota"
        etiqueta="Nota"
        alCerrar={() => setNota(null)}
        alGuardar={alGuardarNota}
      />
    </>
  );
}
