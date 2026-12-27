"use client";

/**
 * Captura de laboratorios por batería (docs/decisiones/2026-11-30-prueba-jefe-otro-servicio-labs-programar.md,
 * §2): arriba la fecha de la toma, una sola vez y elegida por la persona ("Hoy", "Ayer", "Antier",
 * "Otra fecha"; la hora es opcional); abajo los laboratorios habituales, donde solo se escriben
 * valores con el teclado numérico del teléfono y Enter/Siguiente salta al siguiente renglón; los
 * vacíos no se guardan; "Agregar otro" para uno fuera de la lista (nombre, valor y unidad).
 *
 * Es controlado: el borrador vive en quien lo usa (embudo de ingreso, completar protocolo, ficha),
 * que también decide cuándo y cómo se guarda (una sola operación: app.fn_capturar_bateria).
 * Nada de fecha por omisión: sin elegirla, la pantalla no deja guardar.
 */
import { useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { useCuidarDia, useReloj, useUltimo, type Reloj } from "@/componentes/RelojDelHospital";
import { Icono, clases } from "@/componentes/ui";
import { fechaEnZona } from "@/lib/dominio/fechas";
import {
  ETIQUETA_ATAJO,
  RENGLONES_FIJOS,
  atajoDeFecha,
  fechaDeAtajo,
  DIAS_MAXIMOS_TOMA,
  filtrarSugerencias,
  limpiarNumero,
  numeroDeTexto,
  preguntaDelOtro,
  restarDias,
  textoCorto,
  textoFecha,
  unidadesDe,
  valorNumerico,
  type AtajoFecha,
  type BorradorBateria,
  type FijoBateria,
  type OtroBateria,
  type SugerenciaLaboratorio,
} from "@/lib/dominio/censo";

export interface JuicioRenglon {
  fuera: boolean;
  /** Amarillo (la glucosa en alerta, 0711): no bloquea. */
  alerta?: boolean;
  texto: string;
}

export interface PropsCapturaBateria {
  valor: BorradorBateria;
  alCambiar: (cambio: (b: BorradorBateria) => BorradorBateria) => void;
  /** Renglones fijos a mostrar, en orden (los habituales del servicio). */
  renglones: readonly FijoBateria[];
  /** Nombre propio de un renglón ("Hb posquirúrgica"). */
  nombres?: Partial<Record<FijoBateria, string>>;
  /** Marca discreta "Falta" (lo que pide el protocolo). */
  faltan?: readonly FijoBateria[];
  /** Nota bajo el renglón (fuera de corte, plaquetas en miles…). */
  juzgar?: (k: FijoBateria, v: number) => JuicioRenglon | null;
  /** Para "Agregar otro": lo usado en el servicio. */
  sugerencias?: readonly SugerenciaLaboratorio[];
  /** Enter en el último renglón. */
  alTerminar?: () => void;
  /** Fecha mínima del selector (DIAS_MAXIMOS_TOMA antes del ingreso: dos años). */
  ingresoEn?: string;
  /** Sin "Agregar otro" (p. ej. si la pantalla no lo admite). */
  sinOtros?: boolean;
  /** Mensaje de error (la fecha falta, un valor fuera de rango…). */
  error?: string | null;
  /** Lo que va debajo de la lista (foto de la hoja, nota). */
  pie?: ReactNode;
  /**
   * La fecha ya se eligió en la pantalla anterior («Sí, ¿de cuándo son?»): no se vuelve a
   * preguntar (D9); queda «Tomados el …» con «Cambiar».
   */
  fechaYaElegida?: boolean;
  /**
   * Renglones opcionales debajo de los habituales (0710: INR, TTPa, creatinina, PCR y
   * procalcitonina). Enter en los habituales no pasa por ellos: el flujo de siempre no gana toques.
   */
  ampliados?: readonly FijoBateria[];
  /** Unidad propia de un renglón (la PCR, la del servicio). */
  unidades?: Partial<Record<FijoBateria, string>>;
  /** Entre el día y los renglones: lo pedido que hay que aclarar (pedido 98). */
  preguntas?: ReactNode;
  /** Quien la usa enseña también los renglones de `asignados` (la ficha y lo pedido). */
  masRenglones?: boolean;
}

const nuevoId = () =>
  typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `o-${Math.random().toString(36).slice(2)}`;

export function CapturaBateria({
  valor: b,
  alCambiar,
  renglones,
  nombres,
  faltan,
  juzgar,
  sugerencias = [],
  alTerminar,
  ingresoEn,
  sinOtros = false,
  error,
  pie,
  fechaYaElegida = false,
  ampliados = [],
  unidades,
  preguntas,
  masRenglones = false,
}: PropsCapturaBateria) {
  const base = useId();
  const lista = useRef<HTMLDivElement>(null);
  /**
   * Foco que se debe poner en cuanto se pinte lo que se acaba de cambiar (el renglón nuevo de
   * «Agregar otro», o el primer renglón vacío tras elegir el día). Va en un efecto de diseño, en el
   * mismo cuadro del toque, y no en un temporizador: con el teléfono ocupado el temporizador
   * llegaba tarde y le quitaba el foco al campo donde ya se estaba escribiendo (el valor caía en
   * el nombre: e2e/censo-adjuntos «laboratorios»).
   */
  const [enfocar, setEnfocar] = useState<{ otro: string } | "vacio" | null>(null);
  useLayoutEffect(() => {
    if (!enfocar) return;
    const raiz = lista.current;
    const destino =
      enfocar === "vacio"
        ? Array.from(
            raiz?.querySelectorAll<HTMLInputElement>("input[data-bateria-campo]") ?? [],
          ).find((i) => !i.value)
        : raiz?.querySelector<HTMLInputElement>(`[data-otro="${enfocar.otro}"] input`);
    // Aún no está en pantalla (quien controla el borrador no ha pintado): se espera al siguiente.
    if (enfocar !== "vacio" && !destino) return;
    destino?.focus({ preventScroll: true });
    setEnfocar(null);
  }, [enfocar, b]);
  // D9: con la fecha elegida antes, los atajos solo vuelven a la vista con «Cambiar».
  const [cambiarFecha, setCambiarFecha] = useState(false);
  const fechaOculta = fechaYaElegida && (!!b.fecha || b.atajo === "otra") && !cambiarFecha;
  const reloj = useReloj();
  const hoy = reloj.hoy;
  const minimo = ingresoEn
    ? restarDias(fechaEnZona(new Date(ingresoEn), reloj.zona), DIAS_MAXIMOS_TOMA)
    : undefined;
  const atajo: AtajoFecha | null = b.fecha
    ? b.atajo === "otra"
      ? "otra"
      : atajoDeFecha(b.fecha, reloj.ahora(), reloj.zona)
    : b.atajo;

  /** Enter: al siguiente campo de la lista; en el último, termina. Los opcionales, entre ellos. */
  function siguiente(desde: HTMLElement) {
    const selector = desde.hasAttribute("data-bateria-ampliado")
      ? "input[data-bateria-ampliado]"
      : "input[data-bateria-campo]";
    const campos = Array.from(lista.current?.querySelectorAll<HTMLInputElement>(selector) ?? []);
    const i = campos.indexOf(desde as HTMLInputElement);
    if (i >= 0 && i < campos.length - 1) campos[i + 1].focus();
    else alTerminar?.();
  }
  const alTecla = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") {
      e.preventDefault();
      siguiente(e.currentTarget);
    }
  };

  function elegir(a: AtajoFecha) {
    alCambiar((x) => conAtajo(x, a, reloj));
    // La fecha ya está: al primer renglón vacío.
    if (a !== "otra") setEnfocar("vacio");
  }

  const cambiarOtro = (id: string, cambio: Partial<OtroBateria>) =>
    alCambiar((x) => ({
      ...x,
      otros: x.otros.map((o) => (o.id === id ? { ...o, ...cambio } : o)),
    }));

  /** Un renglón numérico (habitual u opcional). */
  function renglon(k: FijoBateria, primerVacio: boolean, ampliado: boolean) {
    const R = RENGLONES_FIJOS[k];
    const texto = b.valores[k] ?? "";
    const v = numeroDeTexto(texto);
    const juicio = v !== null && juzgar ? juzgar(k, v) : null;
    const id = `${base}-${k}`;
    return (
      <li
        key={k}
        data-renglon={k}
        className="relative flex flex-col px-4 py-2 after:absolute after:right-0 after:bottom-0 after:left-4 after:h-px after:bg-separador after:content-[''] last:after:hidden"
      >
        <div className="flex min-h-11 items-center gap-3">
          <label htmlFor={id} className="flex min-w-0 flex-1 flex-col">
            <span className="truncate text-cuerpo text-texto">{nombres?.[k] ?? R.nombre}</span>
            {faltan?.includes(k) ? (
              <span className="text-leyenda text-texto-secundario">Falta para el protocolo</span>
            ) : null}
          </label>
          <input
            id={id}
            {...(ampliado ? { "data-bateria-ampliado": k } : { "data-bateria-campo": k })}
            data-autofocus={primerVacio ? "" : undefined}
            inputMode="decimal"
            enterKeyHint="next"
            autoComplete="off"
            placeholder="—"
            value={texto}
            onChange={(e) => {
              const t = limpiarNumero(e.target.value);
              alCambiar((x) => ({ ...x, valores: { ...x.valores, [k]: t } }));
            }}
            onKeyDown={alTecla}
            aria-describedby={juicio ? `${id}-nota` : undefined}
            className="h-10 w-24 rounded-[10px] bg-relleno px-3 text-right text-cuerpo font-semibold tabular-nums text-texto outline-none placeholder:font-normal placeholder:text-texto-cuaternario focus:shadow-[0_0_0_3px_var(--color-foco)]"
          />
          <span className="w-14 shrink-0 text-pie text-texto-secundario">
            {unidades?.[k] ?? R.unidad}
          </span>
        </div>
        {juicio ? (
          <p
            id={`${id}-nota`}
            data-juicio={juicio.fuera ? "fuera" : juicio.alerta ? "alerta" : undefined}
            className={clases(
              "-mt-0.5 pb-0.5 text-leyenda",
              juicio.fuera
                ? "text-rojo-texto"
                : juicio.alerta
                  ? "text-amarillo-texto"
                  : "text-texto-secundario",
            )}
          >
            {juicio.texto}
          </p>
        ) : null}
      </li>
    );
  }

  return (
    <div className="flex flex-col gap-4" data-bateria>
      <section aria-labelledby={`${base}-fecha`} className="flex flex-col gap-2">
        <h3
          id={`${base}-fecha`}
          className={clases(
            "px-1 text-pie font-semibold text-texto-secundario",
            fechaOculta && atajo !== "otra" && "sr-only",
          )}
        >
          Fecha de la toma
        </h3>
        {fechaOculta ? null : (
          <AtajosFecha etiquetadoPor={`${base}-fecha`} marcado={atajo} alElegir={elegir} />
        )}
        {atajo === "otra" ? (
          <label className="flex min-h-11 items-center gap-3 rounded-[12px] bg-superficie px-3 esquina-continua">
            <span className="text-subencabezado text-texto-secundario">Día</span>
            <input
              type="date"
              aria-label="Día de la toma"
              data-bateria-dia
              value={b.fecha ?? ""}
              max={hoy}
              min={minimo}
              autoFocus={!b.fecha}
              data-autofocus={!b.fecha ? "" : undefined}
              onChange={(e) => {
                const v = e.target.value;
                alCambiar((x) => ({ ...x, atajo: "otra", fecha: v || null }));
              }}
              className="min-w-0 flex-1 border-0 bg-transparent text-cuerpo text-texto outline-none"
            />
          </label>
        ) : null}
        <div className="flex min-h-8 flex-wrap items-center gap-x-3 gap-y-1 px-1">
          <span className="text-pie text-texto-secundario" aria-live="polite">
            {b.fecha
              ? `Tomados el ${textoFecha(b.fecha)}${b.hora ? ` a las ${b.hora}` : ""}`
              : "Elige el día en que se tomaron"}
          </span>
          {fechaOculta ? (
            <button
              type="button"
              data-cambiar-fecha=""
              onClick={() => setCambiarFecha(true)}
              className="boton-resorte min-h-8 py-1 text-pie text-acento"
            >
              Cambiar fecha
            </button>
          ) : null}
          {b.hora === null ? (
            <button
              type="button"
              onClick={() => alCambiar((x) => ({ ...x, hora: "" }))}
              className="boton-resorte min-h-8 py-1 text-pie text-acento"
            >
              Agregar hora
            </button>
          ) : (
            <span className="inline-flex max-w-full min-w-0 items-center gap-1.5">
              <input
                type="time"
                aria-label="Hora de la toma (opcional)"
                value={b.hora}
                autoFocus={b.hora === ""}
                onChange={(e) => {
                  const v = e.target.value;
                  alCambiar((x) => ({ ...x, hora: v }));
                }}
                className="h-8 w-[7.5rem] min-w-0 rounded-[8px] bg-relleno px-2 text-pie text-texto outline-none"
              />
              <button
                type="button"
                aria-label="Quitar la hora"
                onClick={() => alCambiar((x) => ({ ...x, hora: null }))}
                className="boton-resorte inline-flex size-8 items-center justify-center rounded-full text-texto-secundario"
              >
                <Icono nombre="cruz" tamano={14} grosor={2.2} />
              </button>
            </span>
          )}
        </div>
      </section>

      {preguntas}

      <div ref={lista} className="flex flex-col gap-3">
        <ul
          aria-label="Laboratorios"
          hidden={renglones.length === 0}
          className={clases(
            "esquina-continua overflow-hidden rounded-[14px] bg-superficie",
            renglones.length === 0 && "hidden",
          )}
        >
          {renglones.map((k, i) => {
            // Con la fecha ya elegida, el embudo lleva el foco al primer renglón vacío (de lo
            // que falta para el protocolo, si se marcó).
            const vacio = (x: FijoBateria) => !(b.valores[x] ?? "").trim();
            const candidatos = faltan?.some((x) => renglones.includes(x) && vacio(x))
              ? renglones.filter((x) => faltan.includes(x))
              : renglones;
            const primerVacio = !!b.fecha && candidatos.find(vacio) === renglones[i];
            return renglon(k, primerVacio, false);
          })}
        </ul>
        {ampliados.length > 0 ? (
          <section aria-labelledby={`${base}-mas`} className="flex flex-col gap-1.5">
            <h3 id={`${base}-mas`} className="px-1 text-pie font-semibold text-texto-secundario">
              También, si vienen en la hoja
            </h3>
            <ul
              aria-label="Más laboratorios (opcionales)"
              data-bateria-ampliados=""
              className="esquina-continua overflow-hidden rounded-[14px] bg-superficie"
            >
              {ampliados.map((k) => renglon(k, false, true))}
            </ul>
          </section>
        ) : null}
        {b.otros.map((o, i) => (
          <OtroRenglon
            key={o.id}
            o={o}
            n={i + 1}
            sugerencias={sugerencias}
            alCambiar={(c) => cambiarOtro(o.id, c)}
            alQuitar={() =>
              alCambiar((x) => ({ ...x, otros: x.otros.filter((y) => y.id !== o.id) }))
            }
            alTecla={alTecla}
            admite={(k) => masRenglones || renglones.includes(k) || ampliados.includes(k)}
            alPasar={(k) =>
              alCambiar((x) => ({
                ...x,
                valores: { ...x.valores, [k]: x.valores[k]?.trim() || limpiarNumero(o.valor) },
                otros: x.otros.filter((y) => y.id !== o.id),
                asignados: { ...x.asignados, [k]: o.de ?? null },
              }))
            }
          />
        ))}
        {sinOtros ? null : (
          <button
            type="button"
            onClick={() => {
              const id = nuevoId();
              alCambiar((x) => ({
                ...x,
                otros: [...x.otros, { id, nombre: "", valor: "", unidad: "" }],
              }));
              setEnfocar({ otro: id });
            }}
            className="boton-resorte inline-flex min-h-11 items-center gap-2 self-start rounded-full px-2 text-subencabezado font-medium text-acento"
          >
            <Icono nombre="mas" tamano={16} grosor={2.4} />
            Agregar otro
          </button>
        )}
      </div>
      {error ? (
        <p role="alert" className="px-1 text-pie font-medium text-rojo-texto">
          {error}
        </p>
      ) : null}
      {pie}
    </div>
  );
}

/** "Hoy", "Ayer", "Antier", "Otra fecha": un toque, sin ninguno elegido de antemano. */
export function AtajosFecha({
  marcado,
  alElegir,
  etiquetadoPor,
  etiqueta,
}: {
  marcado: AtajoFecha | null;
  alElegir: (a: AtajoFecha) => void;
  etiquetadoPor?: string;
  etiqueta?: string;
}) {
  const { cuidar, olvidar } = useCuidarDia();
  const elegirAhora = useUltimo(alElegir);
  const [falla, setFalla] = useState<string | null>(null);
  const elegir = (a: AtajoFecha) => {
    setFalla(null);
    if (a === "otra") {
      olvidar();
      alElegir(a);
    } else cuidar(() => elegirAhora(a), setFalla);
  };
  const opciones = (
    <div
      role="radiogroup"
      aria-labelledby={etiquetadoPor}
      aria-label={etiquetadoPor ? undefined : (etiqueta ?? "Fecha de la toma")}
      className="grid grid-cols-4 gap-1.5"
    >
      {(["hoy", "ayer", "antier", "otra"] as const).map((a) => {
        const sel = marcado === a;
        return (
          <button
            key={a}
            type="button"
            role="radio"
            aria-checked={sel}
            data-atajo={a}
            onClick={() => elegir(a)}
            className={clases(
              "boton-resorte esquina-continua min-h-11 rounded-[12px] px-1 text-subencabezado font-semibold transition-[background-color,color] duration-150",
              sel
                ? "bg-acento-solido text-sobre-acento"
                : "bg-relleno text-texto hover:bg-relleno-fuerte",
            )}
          >
            {ETIQUETA_ATAJO[a]}
          </button>
        );
      })}
    </div>
  );
  return (
    <>
      {opciones}
      {falla ? (
        <p role="alert" className="mt-1.5 px-1 text-pie text-rojo-texto">
          {falla}
        </p>
      ) : null}
    </>
  );
}

/**
 * El atajo que se ve marcado: el del día guardado, no el que se tocó (a la medianoche, lo de «Hoy»
 * pasa a «Ayer»). Null sin día.
 */
export function atajoMarcado(b: BorradorBateria, reloj: Reloj): AtajoFecha | null {
  if (b.atajo === "otra") return "otra";
  return b.fecha ? atajoDeFecha(b.fecha, reloj.ahora(), reloj.zona) : null;
}

/**
 * Cambio de fecha por atajo sobre un borrador ("otra" conserva el día si ya era otra). El día es el
 * del hospital según el servidor, en el momento del toque.
 */
export function conAtajo(
  x: BorradorBateria,
  a: AtajoFecha,
  reloj: Pick<Reloj, "ahora" | "zona">,
): BorradorBateria {
  return a === "otra"
    ? { ...x, atajo: "otra", fecha: x.atajo === "otra" ? x.fecha : null }
    : { ...x, atajo: a, fecha: fechaDeAtajo(a, reloj.ahora(), reloj.zona) };
}

const CHIP_UNIDAD =
  "boton-resorte inline-flex min-h-11 items-center rounded-full bg-relleno px-3.5 text-pie font-medium text-texto";

/** Un estudio con su nombre, valor y unidad; pregunta la unidad o cuál es, si no está claro. */
export function OtroRenglon({
  o,
  n,
  sugerencias,
  alCambiar,
  alQuitar,
  alTecla,
  admite,
  alPasar,
}: {
  o: OtroBateria;
  n: number;
  sugerencias: readonly SugerenciaLaboratorio[];
  alCambiar: (c: Partial<OtroBateria>) => void;
  /** Sin él, el renglón no se puede quitar. */
  alQuitar?: () => void;
  alTecla: (e: React.KeyboardEvent<HTMLInputElement>) => void;
  admite: (k: FijoBateria) => boolean;
  /** Era un estudio con renglón: su número va ahí. */
  alPasar: (k: FijoBateria) => void;
}) {
  const seParece = preguntaDelOtro(o);
  const coincidencias = (o.nombre ? filtrarSugerencias(sugerencias, o.nombre) : [...sugerencias])
    .filter((s) => s.nombre.toLowerCase() !== (textoCorto(o.nombre) ?? "").toLowerCase())
    .slice(0, 4);
  const campo =
    "h-10 min-w-0 rounded-[10px] bg-relleno px-3 text-subencabezado text-texto outline-none placeholder:text-texto-cuaternario focus:shadow-[0_0_0_3px_var(--color-foco)]";
  // Lo que se pidió con su texto (pedido 98): el nombre arriba, completo; un número sin unidad la pide.
  const pedido = o.de !== undefined;
  const faltaUnidad =
    pedido && !o.unidad.trim() && !o.sinUnidad && valorNumerico(textoCorto(o.valor) ?? "") !== null;
  return (
    <div
      data-otro={o.id}
      role="group"
      aria-label={pedido ? `Resultado de ${o.nombre || o.de}` : `Otro laboratorio ${n}`}
      className="esquina-continua flex flex-col gap-2 rounded-[14px] bg-superficie p-3"
    >
      <div
        className={clases(
          "grid items-center gap-1.5",
          pedido
            ? "grid-cols-[minmax(0,1fr)_minmax(0,1fr)_2rem]"
            : "grid-cols-[minmax(0,1fr)_5.5rem_4.5rem_2rem]",
        )}
      >
        <input
          aria-label="Nombre del laboratorio"
          data-bateria-campo="nombre"
          placeholder="Nombre"
          autoComplete="off"
          enterKeyHint="next"
          maxLength={60}
          value={o.nombre}
          onChange={(e) => alCambiar({ nombre: e.target.value })}
          onKeyDown={alTecla}
          className={clases(campo, pedido && "col-span-2 font-semibold")}
        />
        <input
          aria-label="Valor"
          data-bateria-campo="valor"
          placeholder="Valor"
          autoComplete="off"
          enterKeyHint="next"
          maxLength={40}
          value={o.valor}
          onChange={(e) => alCambiar({ valor: e.target.value })}
          onKeyDown={alTecla}
          className={clases(campo, "text-right tabular-nums", pedido && "order-1 font-semibold")}
        />
        <input
          aria-label="Unidad"
          data-bateria-campo="unidad"
          placeholder="Unidad"
          autoComplete="off"
          enterKeyHint="next"
          maxLength={20}
          value={o.unidad}
          onChange={(e) => alCambiar({ unidad: e.target.value })}
          onKeyDown={alTecla}
          className={clases(campo, pedido && "order-1")}
        />
        {alQuitar ? (
          <button
            type="button"
            aria-label={`Quitar ${textoCorto(o.nombre) ?? "este laboratorio"}`}
            onClick={alQuitar}
            className="boton-resorte inline-flex size-8 items-center justify-center rounded-full text-texto-secundario"
          >
            <Icono nombre="cruz" tamano={14} grosor={2.2} />
          </button>
        ) : (
          <span />
        )}
      </div>
      {seParece.length ? (
        <div
          className="flex flex-wrap items-center gap-1.5"
          role="group"
          aria-label={`¿Qué resultado es ${o.nombre}?`}
        >
          <span className="text-pie text-texto-secundario">¿Qué resultado es?</span>
          {seParece.filter(admite).map((k) => (
            <button key={k} type="button" onClick={() => alPasar(k)} className={CHIP_UNIDAD}>
              {RENGLONES_FIJOS[k].nombre}
            </button>
          ))}
          <button
            type="button"
            onClick={() => alCambiar({ confirmado: textoCorto(o.nombre) ?? "" })}
            className={CHIP_UNIDAD}
          >
            Otro estudio
          </button>
        </div>
      ) : faltaUnidad ? (
        <div
          className="flex flex-wrap items-center gap-1.5"
          role="group"
          aria-label={`¿En qué unidad viene ${o.nombre}?`}
        >
          <span className="text-pie text-texto-secundario">¿En qué unidad?</span>
          {unidadesDe(o.nombre).map((u) => (
            <button
              key={u}
              type="button"
              onClick={() => alCambiar({ unidad: u })}
              className={CHIP_UNIDAD}
            >
              {u}
            </button>
          ))}
          <button
            type="button"
            onClick={() => alCambiar({ sinUnidad: true })}
            className={CHIP_UNIDAD}
          >
            Sin unidad
          </button>
        </div>
      ) : null}
      {!pedido && coincidencias.length > 0 ? (
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Usados en el servicio">
          {coincidencias.map((s) => (
            <button
              key={s.nombre}
              type="button"
              onClick={() => alCambiar({ nombre: s.nombre, unidad: o.unidad || (s.unidad ?? "") })}
              className="boton-resorte inline-flex h-8 items-center rounded-full bg-relleno px-3 text-pie text-texto"
            >
              {s.nombre}
              {s.unidad ? <span className="ml-1 text-texto-secundario">{s.unidad}</span> : null}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
