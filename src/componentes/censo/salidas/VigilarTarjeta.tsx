"use client";

/**
 * «Qué vigilar» en la tarjeta de la entrega (entrevista del 2 dic, punto 10; 0330). Opcional y de
 * un toque: quien cierra la entrega toca «Qué vigilar» y se abre un campo corto con sugerencias
 * de un toque y texto libre. Cada sugerencia se guarda al tocarla; el texto, al dejar de escribir
 * o al salir del campo. Nunca bloquea «Siguiente». Quien recibe (y el historial) lo lee en la
 * misma tarjeta; si no dice nada, no ocupa lugar.
 */
import { useEffect, useId, useRef, useState } from "react";
import { clases, clasesControl, Icono } from "@/componentes/ui";
import type { VigilarEntrega } from "@/lib/dominio/censo";
import {
  MAX_TEXTO_VIGILAR,
  SUGERENCIAS_VIGILAR,
  alternarSugerencia,
  textoVigilar,
  vigilarConAlgo,
} from "./pantallas-entrega";
import { noSabemos } from "@/lib/navegacion/acciones";

type EstadoGuardado = "nada" | "guardando" | "guardado" | "error";

/** Espera antes de guardar lo que se escribe (sin bloquear: se puede seguir escribiendo). */
const ESPERA_TEXTO_MS = 700;

export function VigilarTarjeta({
  valor,
  editable,
  alGuardar,
}: {
  valor: VigilarEntrega | null | undefined;
  /** Solo quien cierra la entrega, dentro del horario y antes de cerrarla (lo dice la base). */
  editable: boolean;
  /** Guarda y devuelve lo que quedó (o un error para decirlo). */
  alGuardar?: (v: {
    etiquetas: string[];
    texto: string | null;
  }) => Promise<{ ok: true; valor: VigilarEntrega } | { ok: false; error: string }>;
}) {
  const id = useId();
  const [abierto, setAbierto] = useState(() => vigilarConAlgo(valor));
  const [etiquetas, setEtiquetas] = useState<string[]>(() => valor?.etiquetas ?? []);
  const [texto, setTexto] = useState(() => valor?.texto ?? "");
  const [estado, setEstado] = useState<EstadoGuardado>("nada");
  const [error, setError] = useState<string | null>(null);
  // Al volver con «atrás» llega primero lo de antes y luego lo guardado: mientras nadie escriba aquí, se sigue lo que llega.
  const [llego, setLlego] = useState(valor);
  const [tocada, setTocada] = useState(false);
  if (JSON.stringify(llego) !== JSON.stringify(valor)) {
    setLlego(valor);
    if (!tocada) {
      setEtiquetas(valor?.etiquetas ?? []);
      setTexto(valor?.texto ?? "");
      if (vigilarConAlgo(valor)) setAbierto(true);
    }
  }
  const turno = useRef(0);
  const temporizador = useRef<number | null>(null);
  const campo = useRef<HTMLInputElement | null>(null);

  // Lo escrito que aún espera se guarda también si la tarjeta se va sin soltar el campo (Safari no lo
  // suelta al tocar «Siguiente»): siempre en este paciente.
  const porGuardar = useRef<(() => void) | null>(null);
  useEffect(() => {
    const yaMismo = () => {
      if (temporizador.current) window.clearTimeout(temporizador.current);
      temporizador.current = null;
      porGuardar.current?.();
    };
    // Al cambiar de app o cerrar la página no hay otro momento.
    const alOcultarse = () => {
      if (document.visibilityState === "hidden") yaMismo();
    };
    document.addEventListener("visibilitychange", alOcultarse);
    window.addEventListener("pagehide", yaMismo);
    return () => {
      document.removeEventListener("visibilitychange", alOcultarse);
      window.removeEventListener("pagehide", yaMismo);
      yaMismo();
    };
  }, []);

  if (!editable) {
    if (!vigilarConAlgo(valor)) return null;
    return (
      <p
        data-vigilar-lectura=""
        className="esquina-continua flex items-start gap-2 rounded-[14px] bg-naranja-suave px-3 py-2.5 text-pie text-texto"
      >
        <Icono
          nombre="actividad"
          tamano={15}
          grosor={2.3}
          className="mt-0.5 shrink-0 text-naranja-texto"
        />
        <span className="min-w-0">
          <b className="font-semibold text-naranja-texto">Vigilar: </b>
          {textoVigilar(valor)}
          {valor?.por ? <span className="text-texto-secundario"> · {valor.por}</span> : null}
        </span>
      </p>
    );
  }

  async function guardar(siguiente: { etiquetas: string[]; texto: string }) {
    porGuardar.current = null;
    if (!alGuardar) return;
    const n = ++turno.current;
    setEstado("guardando");
    setError(null);
    const r = await alGuardar({
      etiquetas: siguiente.etiquetas,
      texto: siguiente.texto.trim() || null,
    }).catch(noSabemos);
    // Un toque más reciente manda: la respuesta vieja no pisa lo nuevo.
    if (n !== turno.current) return;
    if (r.ok) setEstado("guardado");
    else {
      setEstado("error");
      setError(r.error);
    }
  }

  const tocar = (s: string) => {
    // Va con lo escrito hasta aquí: lo que esperaba guardarse llevaba las sugerencias de antes.
    if (temporizador.current) window.clearTimeout(temporizador.current);
    temporizador.current = null;
    const nuevas = alternarSugerencia(etiquetas, s);
    setTocada(true);
    setEtiquetas(nuevas);
    void guardar({ etiquetas: nuevas, texto });
  };
  const escribir = (v: string) => {
    const t = v.slice(0, MAX_TEXTO_VIGILAR);
    setTocada(true);
    setTexto(t);
    if (temporizador.current) window.clearTimeout(temporizador.current);
    porGuardar.current = () => void guardar({ etiquetas, texto: t });
    temporizador.current = window.setTimeout(() => {
      temporizador.current = null;
      void guardar({ etiquetas, texto: t });
    }, ESPERA_TEXTO_MS);
  };
  const alSalir = () => {
    if (!temporizador.current) return;
    window.clearTimeout(temporizador.current);
    temporizador.current = null;
    void guardar({ etiquetas, texto });
  };

  if (!abierto)
    return (
      <button
        type="button"
        data-vigilar-abrir=""
        onClick={() => {
          setAbierto(true);
          // El teclado no se abre solo: lo común es una sugerencia de un toque.
        }}
        className={clases(
          "boton-resorte inline-flex h-9 items-center gap-1.5 self-start rounded-full px-3.5",
          "bg-naranja-suave text-subencabezado font-semibold text-naranja-texto active:brightness-95",
        )}
      >
        <Icono nombre="actividad" tamano={16} grosor={2.3} />
        Qué vigilar
        <span className="font-normal text-texto-secundario">· opcional</span>
      </button>
    );

  return (
    <section
      data-vigilar=""
      aria-labelledby={`${id}-t`}
      className="esquina-continua flex flex-col gap-2.5 rounded-[16px] bg-naranja-suave p-3"
    >
      <div className="flex items-center justify-between gap-2">
        <h3
          id={`${id}-t`}
          className="flex items-center gap-1.5 text-subencabezado font-semibold text-naranja-texto"
        >
          <Icono nombre="actividad" tamano={16} grosor={2.3} />
          Qué vigilar
        </h3>
        <span
          data-vigilar-estado={estado}
          role="status"
          aria-live="polite"
          className={clases(
            "text-pie",
            estado === "error" ? "font-semibold text-rojo-texto" : "text-texto-secundario",
          )}
        >
          {estado === "guardando"
            ? "Guardando…"
            : estado === "guardado"
              ? "Guardado"
              : estado === "error"
                ? (error ?? "No se guardó")
                : "Opcional"}
        </span>
      </div>
      <div className="flex flex-wrap gap-1.5" role="group" aria-label="Sugerencias">
        {SUGERENCIAS_VIGILAR.map((s) => {
          const puesto = etiquetas.includes(s);
          return (
            <button
              key={s}
              type="button"
              aria-pressed={puesto}
              data-sugerencia-vigilar={s}
              onClick={() => tocar(s)}
              className={clases(
                "boton-resorte inline-flex min-h-9 items-center gap-1 rounded-full px-3 text-pie font-semibold",
                "transition-[background-color,color] duration-(--duracion-rapida)",
                puesto
                  ? "bg-naranja text-sobre-naranja"
                  : "bg-superficie text-texto shadow-[0_0_0_0.5px_var(--vidrio-canto)]",
              )}
            >
              {puesto ? <Icono nombre="cheque" tamano={13} grosor={2.6} /> : null}
              {s}
            </button>
          );
        })}
      </div>
      <label htmlFor={`${id}-c`} className="sr-only">
        Otra cosa que vigilar
      </label>
      <input
        ref={campo}
        id={`${id}-c`}
        data-vigilar-texto=""
        type="text"
        enterKeyHint="done"
        autoComplete="off"
        maxLength={MAX_TEXTO_VIGILAR}
        value={texto}
        placeholder="Otra cosa (opcional)"
        onChange={(e) => escribir(e.target.value)}
        onBlur={alSalir}
        onKeyDown={(e) => {
          if (e.key === "Enter") campo.current?.blur();
        }}
        className={clasesControl}
      />
    </section>
  );
}
