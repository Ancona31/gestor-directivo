"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { Aviso } from "./Aviso";
import { Boton } from "./Boton";
import { Campo } from "./Campo";
import { clases } from "./clases";
import {
  avanzar,
  deserializarEstado,
  esFechaValida,
  irAPaso,
  minimoFecha,
  limpiarRespuestas,
  pasosVisibles,
  progreso,
  primerPasoInvalido,
  responder,
  retroceder,
  serializarEstado,
  type EstadoEmbudo,
  type PasoEmbudo,
  type Respuestas,
  type ValorRespuesta,
} from "./embudo-logica";
import { GrupoOpciones } from "./GrupoOpciones";
import { Icono } from "./Icono";

export interface PropsEmbudo {
  /** Identificador estable: se usa como llave de sessionStorage ("embudo:<id>"). */
  id: string;
  titulo: string;
  pasos: PasoEmbudo[];
  /** Recibe solo las respuestas de pasos visibles. Si lanza error, se conserva lo capturado. */
  alTerminar: (respuestas: Respuestas) => void | Promise<void>;
  /** Muestra una pantalla final para revisar antes de guardar. Por omisión true. */
  conResumen?: boolean;
  textoTerminar?: string;
  /** Milisegundos entre elegir y avanzar en pasos de elección única. */
  esperaAutoavance?: number;
  respuestasIniciales?: Respuestas;
  /**
   * Asistente de pantalla completa (como los de iOS): barra superior con
   * "Cancelar" y el paso, progreso discreto y botones fijos al pie.
   */
  pantallaCompleta?: boolean;
  /** Muestra "Cancelar" arriba a la izquierda (solo pantalla completa). */
  alCancelar?: () => void;
}

const inicial = (respuestas: Respuestas = {}): EstadoEmbudo => ({ indice: 0, respuestas });

function leer(llave: string): string | null {
  try {
    return window.sessionStorage.getItem(llave);
  } catch {
    return null;
  }
}
function escribir(llave: string, valor: string | null) {
  try {
    if (valor === null) window.sessionStorage.removeItem(llave);
    else window.sessionStorage.setItem(llave, valor);
  } catch {
    // Navegación privada o almacenamiento bloqueado: el embudo funciona igual, solo no recuerda.
  }
}

function textoRespuesta(paso: PasoEmbudo, valor: ValorRespuesta | undefined): string {
  if (valor === undefined || (Array.isArray(valor) && valor.length === 0) || valor === "")
    return "Sin respuesta";
  if (paso.tipo === "unica" || paso.tipo === "multiple") {
    const lista = Array.isArray(valor) ? valor : [valor];
    return lista.map((v) => paso.opciones.find((o) => o.valor === v)?.etiqueta ?? v).join(", ");
  }
  if (paso.tipo === "numero" && paso.sufijo) return `${valor} ${paso.sufijo}`;
  if (paso.tipo === "fecha" && typeof valor === "string" && esFechaValida(valor)) {
    const [a, m, d] = valor.split("-").map(Number);
    return new Date(Date.UTC(a, m - 1, d)).toLocaleDateString("es-MX", {
      weekday: "long",
      day: "numeric",
      month: "long",
      year: "numeric",
      timeZone: "UTC",
    });
  }
  return Array.isArray(valor) ? valor.join(", ") : valor;
}

/**
 * Formulario de una pregunta por pantalla. Barra de progreso, Atrás/Siguiente,
 * avance automático al tocar una opción en pasos de elección única, y lo
 * capturado sobrevive a una recarga (sessionStorage).
 */
export function Embudo({
  id,
  titulo,
  pasos,
  alTerminar,
  conResumen = true,
  textoTerminar = "Guardar",
  esperaAutoavance = 220,
  respuestasIniciales,
  pantallaCompleta = false,
  alCancelar,
}: PropsEmbudo) {
  const llave = `embudo:${id}`;
  const [estado, setEstado] = useState<EstadoEmbudo>(() => inicial(respuestasIniciales));
  const [error, setError] = useState<string | null>(null);
  // null al montar: la primera pregunta no se desliza (la pantalla ya llega con su propia transición).
  const [direccion, setDireccion] = useState<"adelante" | "atras" | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [errorEnvio, setErrorEnvio] = useState<string | null>(null);
  const restaurado = useRef(false);
  const temporizador = useRef<number | null>(null);
  const encabezado = useRef<HTMLHeadingElement>(null);
  const contenedor = useRef<HTMLDivElement>(null);
  const indicePrevio = useRef(estado.indice);

  // Restaurar lo capturado tras una recarga (solo en el navegador, después de hidratar).
  useEffect(() => {
    const guardado = deserializarEstado(leer(llave), pasos);
    restaurado.current = true;
    if (guardado) {
      indicePrevio.current = guardado.indice;
      // sessionStorage solo existe en el navegador: leerlo al montar evita un desfase de hidratación.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setEstado(guardado);
    }
    // Solo al montar: los pasos cambian de identidad en cada render del padre.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [llave]);

  useEffect(() => {
    if (restaurado.current) escribir(llave, serializarEstado(estado));
  }, [estado, llave]);

  // Al cambiar de paso: si hay campo de texto, el foco va ahí (abre el teclado);
  // si no, a la pregunta para que el lector de pantalla la anuncie.
  useEffect(() => {
    if (indicePrevio.current !== estado.indice) {
      const campo = contenedor.current?.querySelector<HTMLElement>(
        "input:not([type=radio]):not([type=checkbox]), textarea",
      );
      (campo ?? encabezado.current)?.focus();
    }
    indicePrevio.current = estado.indice;
  }, [estado.indice]);

  useEffect(
    () => () => {
      if (temporizador.current !== null) window.clearTimeout(temporizador.current);
    },
    [],
  );

  const visibles = pasosVisibles(pasos, estado.respuestas);
  const total = visibles.length;
  const enResumen = estado.indice >= total;
  const paso = enResumen ? null : visibles[estado.indice];
  const fraccion = progreso(estado, total);

  function cancelarAutoavance() {
    if (temporizador.current !== null) {
      window.clearTimeout(temporizador.current);
      temporizador.current = null;
    }
  }

  function siguiente() {
    cancelarAutoavance();
    const r = avanzar(pasos, estado);
    setError(r.error);
    if (!r.error) {
      setDireccion("adelante");
      if (!conResumen && r.estado.indice >= pasosVisibles(pasos, r.estado.respuestas).length) {
        void terminar(r.estado.respuestas);
        return;
      }
      setEstado(r.estado);
    }
  }

  function atras() {
    cancelarAutoavance();
    setError(null);
    setDireccion("atras");
    setEstado((e) => retroceder(e));
  }

  function cambiarRespuesta(valor: ValorRespuesta) {
    if (!paso) return;
    setError(null);
    setEstado((e) => responder(e, paso.id, valor));
  }

  function elegirConToque(valor: string) {
    if (!paso || paso.tipo !== "unica") return;
    cancelarAutoavance();
    const conRespuesta = responder(estado, paso.id, valor);
    temporizador.current = window.setTimeout(() => {
      temporizador.current = null;
      const r = avanzar(pasos, conRespuesta);
      if (r.error) return;
      setDireccion("adelante");
      if (!conResumen && r.estado.indice >= pasosVisibles(pasos, r.estado.respuestas).length) {
        void terminar(r.estado.respuestas);
        return;
      }
      setEstado(r.estado);
    }, esperaAutoavance);
  }

  async function terminar(respuestas: Respuestas) {
    const invalido = primerPasoInvalido(pasos, respuestas);
    if (invalido >= 0) {
      setEstado({ indice: invalido, respuestas });
      setError("Falta responder esta pregunta.");
      return;
    }
    setEnviando(true);
    setErrorEnvio(null);
    try {
      await alTerminar(limpiarRespuestas(pasos, respuestas));
      escribir(llave, null);
      setDireccion("adelante");
      setEstado(inicial(respuestasIniciales));
    } catch (e) {
      setEstado((actual) => ({ ...actual, respuestas }));
      setErrorEnvio(
        e instanceof Error && e.message
          ? e.message
          : "No sabemos si se guardó. Lo capturado sigue aquí; revísalo antes de repetir.",
      );
    } finally {
      setEnviando(false);
    }
  }

  function alEnviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    if (enResumen) void terminar(estado.respuestas);
    else siguiente();
  }

  const valorActual = paso ? estado.respuestas[paso.id] : undefined;
  const esUltimo = !enResumen && estado.indice === total - 1;
  const etiquetaSiguiente = enResumen
    ? textoTerminar
    : esUltimo
      ? conResumen
        ? "Revisar"
        : textoTerminar
      : "Siguiente";

  return (
    <form
      onSubmit={alEnviar}
      noValidate
      className={clases(
        "mx-auto flex w-full flex-col",
        pantallaCompleta ? "min-h-dvh max-w-2xl" : "max-w-xl",
      )}
      aria-label={titulo}
    >
      <div
        className={clases(
          "flex flex-col gap-2",
          pantallaCompleta
            ? "borde-desplazamiento sticky top-0 z-10 -mx-4 px-4 pt-[var(--zona-superior)] sm:mx-0 sm:px-0"
            : "pb-4",
        )}
      >
        <div
          className={clases(
            "grid grid-cols-[1fr_auto_1fr] items-center gap-3",
            pantallaCompleta && "h-[3.25rem]",
          )}
        >
          <div className="flex justify-start">
            {pantallaCompleta && alCancelar ? (
              <button
                type="button"
                onClick={alCancelar}
                className="-ml-2 min-h-toque rounded-full px-2 text-cuerpo text-acento active:opacity-50"
              >
                Cancelar
              </button>
            ) : (
              <p className="text-pie font-semibold text-texto-secundario">
                {pantallaCompleta ? "" : titulo}
              </p>
            )}
          </div>
          <p
            className="text-pie font-semibold text-texto-secundario tabular-nums"
            aria-live="polite"
          >
            {enResumen ? "Revisión" : `${estado.indice + 1} de ${total}`}
          </p>
          <span />
        </div>
        <div
          role="progressbar"
          aria-label="Avance del formulario"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(fraccion * 100)}
          className="h-1 w-full overflow-hidden rounded-full bg-relleno"
        >
          <div
            className="h-full w-full origin-left rounded-full bg-acento-solido transition-transform duration-(--duracion-lenta) ease-resorte"
            style={{ transform: `scaleX(${fraccion})` }}
          />
        </div>
      </div>

      <div
        ref={contenedor}
        key={paso?.id ?? "resumen"}
        className={clases(
          "flex min-h-[16rem] flex-col gap-6",
          pantallaCompleta && "flex-1 pt-8",
          direccion === "adelante"
            ? "animate-paso-adelante"
            : direccion === "atras"
              ? "animate-paso-atras"
              : null,
        )}
      >
        {paso ? (
          <>
            <div className="flex flex-col gap-1.5 px-1">
              <h2 ref={encabezado} tabIndex={-1} className="text-titulo-1 text-texto outline-none">
                {paso.pregunta}
              </h2>
              {paso.ayuda ? (
                <p className="text-subencabezado text-texto-secundario">{paso.ayuda}</p>
              ) : null}
              {paso.obligatorio === false ? (
                <p className="text-subencabezado text-texto-secundario">
                  Opcional: puedes dejarlo en blanco.
                </p>
              ) : null}
            </div>

            {paso.tipo === "unica" || paso.tipo === "multiple" ? (
              paso.tipo === "unica" ? (
                <GrupoOpciones
                  etiqueta={paso.pregunta}
                  etiquetaOculta
                  nombre={`${llave}-${paso.id}`}
                  opciones={paso.opciones}
                  columnas={paso.columnas}
                  valor={typeof valorActual === "string" ? valorActual : null}
                  alCambiar={cambiarRespuesta}
                  alElegirConToque={elegirConToque}
                  error={error}
                />
              ) : (
                <GrupoOpciones
                  multiple
                  etiqueta={paso.pregunta}
                  etiquetaOculta
                  nombre={`${llave}-${paso.id}`}
                  opciones={paso.opciones}
                  columnas={paso.columnas}
                  valor={Array.isArray(valorActual) ? valorActual : []}
                  alCambiar={cambiarRespuesta}
                  error={error}
                />
              )
            ) : paso.tipo === "numero" ? (
              <Campo
                variante="numero"
                etiqueta={paso.pregunta}
                etiquetaOculta
                sufijo={paso.sufijo}
                min={paso.minimo}
                max={paso.maximo}
                step={paso.decimales ? "any" : 1}
                inputMode={paso.decimales ? "decimal" : "numeric"}
                value={typeof valorActual === "string" ? valorActual : ""}
                onChange={(e) => cambiarRespuesta(e.currentTarget.value)}
                error={error}
              />
            ) : paso.tipo === "fecha" ? (
              <Campo
                type="date"
                etiqueta={paso.pregunta}
                etiquetaOculta
                min={minimoFecha(paso, estado.respuestas)}
                max={paso.maximo}
                value={typeof valorActual === "string" ? valorActual : ""}
                onChange={(e) => cambiarRespuesta(e.currentTarget.value)}
                error={error}
              />
            ) : paso.area ? (
              <Campo
                variante="area"
                etiqueta={paso.pregunta}
                etiquetaOculta
                placeholder={paso.marcador}
                value={typeof valorActual === "string" ? valorActual : ""}
                onChange={(e) => cambiarRespuesta(e.currentTarget.value)}
                error={error}
                rows={4}
              />
            ) : (
              <Campo
                etiqueta={paso.pregunta}
                etiquetaOculta
                placeholder={paso.marcador}
                autoComplete={paso.autocompletar ?? "off"}
                value={typeof valorActual === "string" ? valorActual : ""}
                onChange={(e) => cambiarRespuesta(e.currentTarget.value)}
                error={error}
              />
            )}
          </>
        ) : (
          <>
            <h2
              ref={encabezado}
              tabIndex={-1}
              className="px-1 text-titulo-1 text-texto outline-none"
            >
              Revisa antes de guardar
            </h2>
            <dl className="esquina-continua flex flex-col overflow-hidden rounded-grupo bg-superficie">
              {visibles.map((p) => (
                <div
                  key={p.id}
                  className="relative flex items-center gap-3 py-2.5 pr-2 pl-4 after:absolute after:right-0 after:bottom-0 after:left-4 after:h-px after:bg-separador last:after:hidden"
                >
                  <div className="flex min-w-0 flex-1 flex-col">
                    <dt className="text-pie text-texto-secundario">{p.pregunta}</dt>
                    <dd className="text-cuerpo break-words text-texto tabular-nums">
                      {textoRespuesta(p, estado.respuestas[p.id])}
                    </dd>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setDireccion("atras");
                      setEstado((e) => irAPaso(pasos, e, p.id));
                    }}
                    className="inline-flex min-h-toque shrink-0 items-center rounded-full px-3 text-cuerpo text-acento active:opacity-50"
                  >
                    Cambiar<span className="sr-only">: {p.pregunta}</span>
                  </button>
                </div>
              ))}
            </dl>
            {errorEnvio ? (
              <Aviso tono="error" titulo="No se terminó" anunciar="urgente">
                {errorEnvio}
              </Aviso>
            ) : null}
          </>
        )}
      </div>

      {error && paso ? (
        <p className="sr-only" role="alert">
          {error}
        </p>
      ) : null}

      <div
        className={clases(
          "flex gap-3 pt-3",
          pantallaCompleta
            ? "borde-pie sticky bottom-0 -mx-4 mt-auto px-4 pb-[max(1rem,env(safe-area-inset-bottom))] sm:mx-0 sm:px-0"
            : "mt-6",
        )}
      >
        {estado.indice > 0 ? (
          <Boton
            variante="gris"
            tamano="grande"
            onClick={atras}
            disabled={enviando}
            icono="flecha-izquierda"
            aria-label="Atrás"
          >
            <span className="hidden min-[400px]:inline">Atrás</span>
          </Boton>
        ) : null}
        <Boton
          type="submit"
          tamano="grande"
          ancho="completo"
          className="flex-1"
          cargando={enviando}
          textoCargando="Guardando…"
          iconoFinal={enResumen || (esUltimo && !conResumen) ? "cheque" : "flecha-derecha"}
        >
          {etiquetaSiguiente}
        </Boton>
      </div>
      {!enResumen ? (
        <p className="mt-3 flex items-center justify-center gap-1.5 pb-2 text-pie text-texto-secundario">
          <Icono nombre="info" tamano={14} />
          Lo que escribas se guarda en este dispositivo si recargas la página.
        </p>
      ) : null}
    </form>
  );
}
