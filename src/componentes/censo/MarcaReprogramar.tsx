"use client";

/**
 * «Se sugiere reprogramar»: un programado al que después le salió algo serio (no apto, grave, valor
 * rojo). Sigue «Programado» (es un hecho; Ángel, 6 dic); el aviso se calcula al leer.
 *
 * Ángel: «¿por qué no lo pones como una burbuja mejor? Que salga en la tarjeta y salga una burbuja
 * arriba… y uno la pueda cerrar. Porque si la pones con un punto microscópico que nadie pele, nadie
 * lo va a ver». Entonces:
 *  · `BurbujaReprogramar`: la burbuja arriba de la tarjeta, con su motivo y «Cerrar».
 *  · Al cerrarla queda la señal persistente `MarcaReprogramar` («Reprogramar», con la misma burbuja
 *    de los íconos del censo al tocarla) para que no se pierda.
 *  · El cierre es de quien mira (en su dispositivo) y por motivo: si aparece un motivo nuevo, vuelve
 *    a salir. No borra el aviso para los demás.
 */
import { useSyncExternalStore } from "react";
import { BurbujaIcono, Icono } from "@/componentes/ui";

const CLAVE = (estanciaId: string) => `argus:reprogramar-cerrada:${estanciaId}`;
const avisar = new Set<() => void>();

function leerCerrada(estanciaId: string): string | null {
  try {
    return window.localStorage.getItem(CLAVE(estanciaId));
  } catch {
    return null;
  }
}

function cerrar(estanciaId: string, texto: string) {
  try {
    window.localStorage.setItem(CLAVE(estanciaId), texto);
  } catch {
    /* sin almacenamiento: se cierra solo en esta vista */
  }
  avisar.forEach((f) => f());
}

function suscribir(f: () => void) {
  avisar.add(f);
  window.addEventListener("storage", f);
  return () => {
    avisar.delete(f);
    window.removeEventListener("storage", f);
  };
}

/** ¿Quien mira ya cerró la burbuja con ESTE motivo? (En el servidor, no: sale.) */
export function useReprogramarCerrada(estanciaId: string, texto: string | null | undefined) {
  const cerrada = useSyncExternalStore(
    suscribir,
    () => leerCerrada(estanciaId),
    () => null,
  );
  return Boolean(texto) && cerrada === texto;
}

/** La señal persistente: «Reprogramar»; al tocarla, la burbuja con el motivo. */
export function MarcaReprogramar({
  texto,
  dentroDeControl = false,
  className = "",
}: {
  texto: string | null | undefined;
  dentroDeControl?: boolean;
  className?: string;
}) {
  if (!texto) return null;
  return (
    <BurbujaIcono
      titulo="Se sugiere reprogramar"
      texto={texto.replace(/^Se sugiere reprogramar: /, "")}
      dentroDeControl={dentroDeControl}
      datos={{ "data-sugerir-reprogramar": "" }}
    >
      <span
        className={`inline-flex shrink-0 items-center gap-1 rounded-[7px] bg-naranja-suave px-2 text-pie leading-[22px] font-semibold text-naranja-texto ${className}`}
      >
        <Icono nombre="atencion" tamano={12} grosor={2.4} />
        Reprogramar
      </span>
    </BurbujaIcono>
  );
}

/**
 * «Sin protocolo completo» (camino 2, 0641): la marca visible en el renglón y la tarjeta; al tocarla,
 * lo que falta (de la base).
 */
export function MarcaSinProtocolo({
  leyenda,
  faltan,
  dentroDeControl = false,
}: {
  leyenda: string | null | undefined;
  faltan: readonly string[];
  dentroDeControl?: boolean;
}) {
  if (!leyenda) return null;
  return (
    <BurbujaIcono
      titulo={leyenda}
      lista={faltan}
      dentroDeControl={dentroDeControl}
      datos={{ "data-marca-sin-protocolo": "" }}
    >
      <span className="inline-flex shrink-0 items-center rounded-[7px] bg-naranja-suave px-2 text-pie leading-[22px] font-semibold text-naranja-texto">
        Sin protocolo completo
      </span>
    </BurbujaIcono>
  );
}

/**
 * La burbuja arriba de la tarjeta: «Se sugiere reprogramar: <motivo>» y «Cerrar». Cerrada (por quien
 * mira, para ese motivo), deja la señal persistente.
 */
export function BurbujaReprogramar({
  estanciaId,
  texto,
}: {
  estanciaId: string;
  texto: string | null | undefined;
}) {
  const cerrada = useReprogramarCerrada(estanciaId, texto);
  if (!texto) return null;
  if (cerrada) return <MarcaReprogramar texto={texto} className="self-start" />;
  return (
    <div
      role="status"
      data-burbuja-reprogramar=""
      className="vidrio vidrio-menu esquina-continua flex items-start gap-2 rounded-[12px] py-2 pr-1 pl-3 text-pie leading-snug text-texto shadow-flotante"
    >
      <span className="mt-0.5 text-naranja-texto">
        <Icono nombre="atencion" tamano={15} grosor={2.4} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block font-semibold">Se sugiere reprogramar</span>
        <span className="block text-texto-secundario">
          {texto.replace(/^Se sugiere reprogramar: /, "")}
        </span>
      </span>
      <button
        type="button"
        aria-label="Cerrar el aviso de reprogramar"
        onClick={(e) => {
          e.stopPropagation();
          cerrar(estanciaId, texto);
        }}
        className="boton-resorte inline-flex size-8 shrink-0 items-center justify-center rounded-full text-texto-secundario"
      >
        <Icono nombre="cruz" tamano={14} grosor={2.4} />
      </button>
    </div>
  );
}
