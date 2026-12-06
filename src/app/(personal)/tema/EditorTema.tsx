"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";
import { Aviso, Boton, ControlSegmentado, Icono, Pantalla } from "@/componentes/ui";
import {
  APARIENCIA_DE_FABRICA,
  DESCRIPCION_TEMAS,
  INTENSIDAD_MAX,
  INTENSIDAD_MIN,
  INTENSIDAD_PASO,
  TEMAS_CLARO,
  ajustarIntensidad,
  esApariencia,
  esDeFabrica,
  mismaPreferencia,
  type PreferenciaApariencia,
  type TemaClaro,
} from "@/lib/apariencia/apariencia";
import {
  aplicarConTransicion,
  aplicarEnDocumento,
  escribirCookieApariencia,
} from "@/lib/apariencia/cliente";
import { guardarApariencia } from "@/lib/servidor/apariencia";
import { SelectorEfectos } from "./SelectorEfectos";
import { siFallaLaAccion } from "@/lib/navegacion/acciones";

/** Espera tras el último cambio antes de guardar (el deslizador manda muchos). */
const ESPERA_GUARDAR_MS = 450;

const OPCIONES_APARIENCIA = [
  { valor: "clara", etiqueta: "Claro" },
  { valor: "oscura", etiqueta: "Oscuro" },
  { valor: "automatica", etiqueta: "Automático" },
];

type Estado = "listo" | "guardando" | "guardado" | "error";

/**
 * Tema de cada persona: apariencia (claro, oscuro o automático), color del modo claro (cuatro
 * muestras grandes con vista previa viva de la interfaz) e intensidad (40 a 140 %). Todo se
 * aplica al instante en toda la pantalla y se guarda solo, sin botón: volver a tocar la opción
 * anterior es el deshacer. En la computadora compartida del piso no se edita (de fábrica).
 */
export function EditorTema({
  inicial,
  editable,
  volver,
}: {
  inicial: PreferenciaApariencia;
  editable: boolean;
  volver: { href: string; etiqueta: string };
}) {
  const [pref, setPref] = useState(inicial);
  const [estado, setEstado] = useState<Estado>("listo");
  const [error, setError] = useState<string | null>(null);
  const temporizador = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Guardados en fila: el último que se pidió es el último que llega (también a la cookie).
  const cola = useRef<Promise<unknown>>(Promise.resolve());
  const guardada = useRef(inicial);

  useEffect(
    () => () => {
      if (temporizador.current) clearTimeout(temporizador.current);
    },
    [],
  );

  function programarGuardado(p: PreferenciaApariencia) {
    if (temporizador.current) clearTimeout(temporizador.current);
    temporizador.current = setTimeout(() => {
      if (mismaPreferencia(p, guardada.current)) {
        setEstado("guardado");
        return;
      }
      setEstado("guardando");
      cola.current = cola.current.then(async () => {
        const r = await guardarApariencia(p).catch(siFallaLaAccion(() => null));
        if (r?.ok) {
          guardada.current = r.preferencia;
          setError(null);
          setEstado("guardado");
        } else {
          setError(
            r?.error ??
              "No se pudo guardar el tema. Se ve así en este dispositivo; vuelve a intentarlo.",
          );
          setEstado("error");
        }
      });
    }, ESPERA_GUARDAR_MS);
  }

  function elegir(siguiente: PreferenciaApariencia, transicion: boolean) {
    if (!editable || mismaPreferencia(siguiente, pref)) return;
    setPref(siguiente);
    escribirCookieApariencia(siguiente);
    if (transicion) aplicarConTransicion(siguiente);
    else aplicarEnDocumento(siguiente);
    programarGuardado(siguiente);
  }

  const estiloIntensidad = { "--k": String(pref.intensidad / 100) } as CSSProperties;

  return (
    <Pantalla titulo="Tema" volver={volver}>
      <div className="flex flex-col gap-8 pb-10">
        {!editable ? (
          <Aviso tono="info" titulo="En la computadora del piso se usa el tema de fábrica">
            Cada quien cambia el suyo desde su teléfono o su computadora: Mi acceso › Tema.
          </Aviso>
        ) : null}

        <section aria-labelledby="tema-apariencia" className="flex flex-col gap-2">
          <h2
            id="tema-apariencia"
            className="px-4 text-pie font-semibold tracking-[0.02em] text-texto-secundario uppercase"
          >
            Apariencia
          </h2>
          <ControlSegmentado
            etiqueta="Apariencia"
            opciones={OPCIONES_APARIENCIA}
            valor={pref.apariencia}
            alCambiar={(v) => {
              if (esApariencia(v)) elegir({ ...pref, apariencia: v }, true);
            }}
            anchoCompleto
            className={editable ? undefined : "pointer-events-none opacity-50"}
          />
          <p className="px-4 text-pie text-texto-secundario">
            Cada color trae su pareja clara y oscura. Automático sigue al sistema.
          </p>
        </section>

        <section aria-labelledby="tema-color" className="flex flex-col gap-3">
          <h2
            id="tema-color"
            className="px-4 text-pie font-semibold tracking-[0.02em] text-texto-secundario uppercase"
          >
            Color
          </h2>
          <div
            role="radiogroup"
            aria-labelledby="tema-color"
            className="grid grid-cols-2 gap-3 sm:grid-cols-4"
            style={estiloIntensidad}
          >
            {TEMAS_CLARO.map((t) => (
              <MuestraTema
                key={t}
                tema={t}
                elegido={pref.tema === t}
                deshabilitado={!editable}
                alElegir={() => elegir({ ...pref, tema: t }, true)}
              />
            ))}
          </div>
        </section>

        <section
          aria-labelledby="tema-intensidad"
          className="esquina-continua flex flex-col gap-2 rounded-grupo bg-superficie px-4 pt-3 pb-4"
        >
          <div className="flex items-baseline justify-between gap-3">
            <label
              id="tema-intensidad"
              htmlFor="tema-intensidad-control"
              className="text-cuerpo font-semibold text-texto"
            >
              Intensidad del color
            </label>
            <output
              htmlFor="tema-intensidad-control"
              className="text-cuerpo text-texto-secundario tabular-nums"
              data-intensidad={pref.intensidad}
            >
              {pref.intensidad} %
            </output>
          </div>
          <input
            id="tema-intensidad-control"
            type="range"
            min={INTENSIDAD_MIN}
            max={INTENSIDAD_MAX}
            step={INTENSIDAD_PASO}
            value={pref.intensidad}
            disabled={!editable}
            aria-valuetext={`${pref.intensidad} por ciento`}
            onChange={(e) =>
              elegir({ ...pref, intensidad: ajustarIntensidad(Number(e.target.value)) }, false)
            }
            className="deslizador-intensidad h-toque w-full"
            style={
              {
                "--avance": `${((pref.intensidad - INTENSIDAD_MIN) / (INTENSIDAD_MAX - INTENSIDAD_MIN)) * 100}%`,
              } as CSSProperties
            }
          />
          <div className="flex justify-between text-leyenda text-texto-secundario tabular-nums">
            <span>{INTENSIDAD_MIN} %</span>
            <span>100 %</span>
            <span>{INTENSIDAD_MAX} %</span>
          </div>
        </section>

        <SelectorEfectos />

        <div className="flex flex-col items-center gap-3">
          <Boton
            variante="gris"
            tamano="normal"
            ancho="completo"
            disabled={!editable || esDeFabrica(pref)}
            onClick={() => elegir(APARIENCIA_DE_FABRICA, true)}
          >
            Volver al de fábrica
          </Boton>
          <p
            role="status"
            aria-live="polite"
            className="min-h-[1.125rem] text-center text-pie text-texto-secundario"
            data-estado-tema={estado}
          >
            {estado === "guardando"
              ? "Guardando…"
              : estado === "guardado"
                ? "Guardado. Te sigue en tus dispositivos."
                : editable
                  ? "Se guarda solo y te sigue en tus dispositivos."
                  : null}
          </p>
          {error ? (
            <Aviso tono="error" anunciar="urgente" className="w-full">
              {error}
            </Aviso>
          ) : null}
        </div>
      </div>
    </Pantalla>
  );
}

/**
 * Muestra grande tocable: la interfaz en miniatura (ambiente, barra lateral de vidrio con la
 * fila elegida, tarjeta blanca con su sombra, textos y semánticos) pintada con los tokens de ESE
 * tema (data-tema en la caja) y la intensidad actual. Decorativa para lectores de pantalla: el
 * nombre lo dice el botón.
 */
function MuestraTema({
  tema,
  elegido,
  deshabilitado,
  alElegir,
}: {
  tema: TemaClaro;
  elegido: boolean;
  deshabilitado: boolean;
  alElegir: () => void;
}) {
  const { nombre, detalle } = DESCRIPCION_TEMAS[tema];
  return (
    <button
      type="button"
      role="radio"
      aria-checked={elegido}
      aria-label={`${nombre}: ${detalle}`}
      data-muestra-tema={tema}
      disabled={deshabilitado}
      onClick={alElegir}
      className="boton-resorte group flex min-w-0 flex-col gap-2 rounded-[18px] p-1.5 text-left disabled:opacity-60"
    >
      <span
        data-tema={tema}
        aria-hidden="true"
        className="muestra-tema"
        data-elegida={elegido ? "" : undefined}
      >
        <span className="muestra-tema-lateral">
          <span className="muestra-tema-fila" data-sel="">
            <i className="muestra-tema-mosaico bg-[#007aff]" />
            Hoy
          </span>
          <span className="muestra-tema-fila">
            <i className="muestra-tema-mosaico bg-[#34c759]" />
            Censo
          </span>
          <span className="muestra-tema-fila">
            <i className="muestra-tema-mosaico bg-[#5856d6]" />
            Ingresar
          </span>
        </span>
        <span className="muestra-tema-tarjeta">
          <b>12</b>
          <small>pacientes</small>
          <em>2 graves</em>
          <span className="muestra-tema-boton" />
        </span>
        <span className="muestra-tema-tarjeta muestra-tema-tarjeta-2">
          <small>Por egresar</small>
          <em data-tono="verde">3 hoy</em>
        </span>
        {elegido ? (
          <span className="muestra-tema-marca">
            <Icono nombre="cheque" tamano={13} grosor={3} />
          </span>
        ) : null}
      </span>
      {/* La pareja: el mismo tema de día y de noche. */}
      <span aria-hidden="true" className="flex gap-1.5 px-1">
        <span data-tema={tema} data-modo="claro" className="muestra-tema muestra-tema-mini" />
        <span data-tema={tema} data-modo="oscuro" className="muestra-tema muestra-tema-mini" />
      </span>
      <span className="flex min-w-0 flex-col px-1">
        <span className="truncate text-subencabezado font-semibold text-texto">{nombre}</span>
        <span className="line-clamp-2 text-pie text-texto-secundario">{detalle}</span>
      </span>
    </button>
  );
}
