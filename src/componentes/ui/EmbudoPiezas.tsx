"use client";

/**
 * Piezas del embudo guiado (maqueta aprobada docs/maquetas/embudos-ingreso.html), genéricas:
 *
 *   OpcionEmbudo        opción grande de un toque (avanza sola); con ícono, letra o etiqueta
 *                       ("Sugerido"); tamaños normal (64 px), alta (96) y chica (56).
 *   GrupoOpcionesEmbudo rejilla de opciones (1 o 2 columnas) con su encabezado discreto.
 *   CasillaEmbudo       casilla de opción múltiple: solo la casilla y el texto, sin color.
 *   CasillasConNinguna  "No, ninguna" (un toque) + "Sí: marca las que tenga" + Listo.
 *   TecladoNumerico     cifra grande, unidad y teclas de 56 px; dígitos, punto y Borrar del
 *                       teclado físico; nota discreta junto al valor (el "menor que" espera a
 *                       que se deje de teclear, para no alarmar con el "1" de "12.1").
 *   CampoEmbudo         campo grande con validación en vivo (borde y pista ok/aviso/error).
 *   SegmentosCampo      cómo va cada parte de un dato (p. ej. agregado: 1 a 6 · M o F …).
 *   TarjetaNota         aviso neutro con ícono (p. ej. "Reingreso").
 *   BloqueRiesgo        el ÚNICO bloque rojo: riesgo real, aparece una vez con una sacudida.
 *   BotonPie            botones del pie: principal (azul), "Después" y plano.
 *   CapaProceso         capa oscura encima de la pantalla mientras algo trabaja (leer foto).
 *   Resumen: FichaResumen, EstadoResumen, GrupoResumen, FilaResumen (cada renglón vuelve a su
 *            paso; etiqueta "Pendiente" neutra u "Obligatorio" roja), PendientesResumen,
 *            AlertaEnLinea (alergia/anticoagulante: ícono rojo + texto, sin bloque).
 *   TarjetaEleccion     tarjeta modal centrada con opciones grandes (la del botón +).
 */
import { BarraProgreso } from "./BarraProgreso";
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type CSSProperties,
  type InputHTMLAttributes,
  type ReactNode,
} from "react";
import { Aviso } from "./Aviso";
import { IndicadorActividad } from "./Boton";
import { clases } from "./clases";
import { useDentroDeEmbudo } from "./EmbudoGuiado";
import { Icono, type NombreIcono } from "./Icono";
import type { ColorSistema } from "./Lista";
import { TarjetaModal } from "./TarjetaModal";

const sombraCelda = "shadow-[0_0_0_0.5px_var(--vidrio-canto),0_4px_14px_-10px_var(--sombra-2)]";
const celda = clases("esquina-continua bg-superficie", sombraCelda);

/** Cuadro de color con ícono (como los de Ajustes de iOS). */
export function CuadroIcono({
  icono,
  color = "azul",
  tamano = "grande",
  children,
}: {
  icono?: NombreIcono;
  color?: ColorSistema;
  tamano?: "chico" | "normal" | "grande" | "enorme";
  children?: ReactNode;
}) {
  const medidas = {
    chico: "size-6 rounded-[7px]",
    normal: "size-[30px] rounded-[8px]",
    grande: "size-11 rounded-[12px]",
    enorme: "size-[72px] rounded-[20px]",
  }[tamano];
  const icon = { chico: 15, normal: 18, grande: 26, enorme: 40 }[tamano];
  return (
    <span
      aria-hidden="true"
      className={clases(
        "mosaico esquina-continua inline-grid shrink-0 place-items-center",
        medidas,
      )}
      style={{ "--mosaico": `var(--color-sistema-${color})` } as CSSProperties}
    >
      {icono ? (
        <Icono nombre={icono} tamano={icon} grosor={tamano === "enorme" ? 1.9 : 2.2} />
      ) : null}
      {children}
    </span>
  );
}

// ── Opciones ──────────────────────────────────────────────────────────────────
export interface PropsOpcionEmbudo extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, "title"> {
  titulo: ReactNode;
  descripcion?: ReactNode;
  icono?: NombreIcono;
  color?: ColorSistema;
  /** Letra grande en lugar de ícono (p. ej. D, I, B para el lado). */
  letra?: string;
  seleccionada?: boolean;
  /** Etiqueta neutra a la derecha (p. ej. "Sugerido"). */
  etiqueta?: ReactNode;
  tamano?: "normal" | "alta" | "chica";
}

export function OpcionEmbudo({
  titulo,
  descripcion,
  icono,
  color = "azul",
  letra,
  seleccionada = false,
  etiqueta,
  tamano = "normal",
  className,
  ...resto
}: PropsOpcionEmbudo) {
  return (
    <button
      type="button"
      aria-pressed={seleccionada}
      data-resorte
      className={clases(
        celda,
        "relative flex w-full items-center rounded-[20px] text-left transition-[box-shadow,background-color] duration-200",
        tamano === "chica"
          ? "min-h-14 gap-3 py-2 pr-3 pl-2.5"
          : clases("gap-3.5 py-2.5 pr-3.5 pl-3", tamano === "alta" ? "min-h-24" : "min-h-16"),
        seleccionada &&
          "bg-[color-mix(in_srgb,var(--color-acento-solido)_8%,var(--color-superficie))] shadow-[inset_0_0_0_2.5px_var(--color-acento-solido),0_4px_14px_-10px_var(--sombra-2)]",
        className,
      )}
      {...resto}
    >
      {letra ? (
        <CuadroIcono color={color} tamano="grande">
          <span className="text-[20px] leading-none font-bold tracking-[-0.02em]">{letra}</span>
        </CuadroIcono>
      ) : icono ? (
        <CuadroIcono
          icono={icono}
          color={color}
          tamano={tamano === "chica" ? "normal" : "grande"}
        />
      ) : null}
      <span className="min-w-0 flex-1">
        <b
          className={clases(
            "block font-semibold tracking-[-0.02em] break-words hyphens-auto",
            tamano === "chica" ? "text-[16px] leading-5" : "text-[17px] leading-[21px]",
          )}
        >
          {titulo}
        </b>
        {descripcion ? (
          <small className="mt-0.5 block text-pie leading-[17px] text-texto-secundario">
            {descripcion}
          </small>
        ) : null}
      </span>
      {etiqueta ? <EtiquetaNeutra>{etiqueta}</EtiquetaNeutra> : null}
      <Icono nombre="chevron-derecha" tamano={18} className="text-texto-cuaternario" />
    </button>
  );
}

export function EtiquetaNeutra({ children }: { children: ReactNode }) {
  return (
    <span className="inline-flex h-[22px] shrink-0 items-center rounded-[6px] bg-relleno px-[7px] text-[12px] font-semibold whitespace-nowrap text-texto-secundario">
      {children}
    </span>
  );
}

export function EncabezadoGrupo({ children }: { children: ReactNode }) {
  return <p className="mx-1.5 mt-2.5 text-pie font-semibold text-texto-secundario">{children}</p>;
}

export function GrupoOpcionesEmbudo({
  titulo,
  columnas = 1,
  children,
  etiqueta,
}: {
  titulo?: ReactNode;
  columnas?: 1 | 2 | 4;
  children: ReactNode;
  /** Nombre del grupo para el lector de pantalla si no hay título visible. */
  etiqueta?: string;
}) {
  return (
    <>
      {titulo ? <EncabezadoGrupo>{titulo}</EncabezadoGrupo> : null}
      <div
        role="group"
        aria-label={etiqueta ?? (typeof titulo === "string" ? titulo : undefined)}
        className={clases(
          "grid gap-2.5",
          columnas === 2 && "grid-cols-2",
          columnas === 4 && "grid-cols-4 gap-2",
        )}
      >
        {children}
      </div>
    </>
  );
}

export function CasillaEmbudo({
  titulo,
  descripcion,
  marcada,
  className,
  ...resto
}: { titulo: ReactNode; descripcion?: ReactNode; marcada: boolean } & Omit<
  ButtonHTMLAttributes<HTMLButtonElement>,
  "title"
>) {
  return (
    <button
      type="button"
      aria-pressed={marcada}
      data-resorte
      className={clases(
        celda,
        "flex min-h-14 w-full items-center gap-2.5 rounded-[20px] py-2 pr-3 pl-3 text-left transition-[box-shadow,background-color] duration-200",
        marcada &&
          "bg-[color-mix(in_srgb,var(--color-acento-solido)_8%,var(--color-superficie))] shadow-[inset_0_0_0_2.5px_var(--color-acento-solido),0_4px_14px_-10px_var(--sombra-2)]",
        className,
      )}
      {...resto}
    >
      <span
        aria-hidden="true"
        className={clases(
          "grid size-6 shrink-0 place-items-center rounded-[7px] transition-[background-color,box-shadow] duration-200",
          marcada
            ? "bg-acento-solido text-sobre-acento"
            : "text-transparent shadow-[inset_0_0_0_2px_var(--color-texto-cuaternario)]",
        )}
      >
        <Icono nombre="cheque" tamano={15} grosor={3} />
      </span>
      <span className="min-w-0 flex-1">
        <b className="block text-[16px] leading-5 font-semibold tracking-[-0.02em]">{titulo}</b>
        {descripcion ? (
          <small className="mt-0.5 block text-pie text-texto-secundario">{descripcion}</small>
        ) : null}
      </span>
    </button>
  );
}

export interface OpcionCasilla {
  valor: string;
  titulo: string;
  descripcion?: string;
}

/**
 * "No, ninguna" en un toque (avanza) o marcar varias y "Listo". `valor`: null = sin contestar,
 * [] = ninguna, [..] = las marcadas.
 */
export function CasillasConNinguna({
  ninguna,
  encabezado,
  opciones,
  valor,
  alElegirNinguna,
  alCambiar,
  columnas = 2,
  idPrefijo,
}: {
  ninguna: { titulo: string; descripcion?: string; icono?: NombreIcono; color?: ColorSistema };
  encabezado: string;
  opciones: readonly OpcionCasilla[];
  valor: readonly string[] | null;
  alElegirNinguna: () => void;
  alCambiar: (valor: string[]) => void;
  columnas?: 1 | 2;
  idPrefijo?: string;
}) {
  const marcadas = valor ?? [];
  return (
    <>
      <GrupoOpcionesEmbudo etiqueta={ninguna.titulo}>
        <OpcionEmbudo
          id={idPrefijo ? `${idPrefijo}-ninguna` : undefined}
          titulo={ninguna.titulo}
          descripcion={ninguna.descripcion}
          icono={ninguna.icono ?? "cheque"}
          color={ninguna.color ?? "verde"}
          seleccionada={valor !== null && valor.length === 0}
          onClick={alElegirNinguna}
        />
      </GrupoOpcionesEmbudo>
      <GrupoOpcionesEmbudo titulo={encabezado} columnas={columnas}>
        {opciones.map((o) => (
          <CasillaEmbudo
            key={o.valor}
            id={idPrefijo ? `${idPrefijo}-${o.valor}` : undefined}
            titulo={o.titulo}
            descripcion={o.descripcion}
            marcada={marcadas.includes(o.valor)}
            onClick={() =>
              alCambiar(
                marcadas.includes(o.valor)
                  ? marcadas.filter((x) => x !== o.valor)
                  : [...marcadas, o.valor],
              )
            }
          />
        ))}
      </GrupoOpcionesEmbudo>
    </>
  );
}

// ── Teclado numérico grande ───────────────────────────────────────────────────
export interface JuicioValor {
  /** Se pinta en rojo (fuera de rango). */
  fuera: boolean;
  /** Nota discreta junto al valor. */
  texto: string;
}

const TECLAS = ["1", "2", "3", "4", "5", "6", "7", "8", "9", ".", "0", "borrar"] as const;

/** Aplica una tecla al texto del valor: máximo `decimales` y 5 enteros. */
export function aplicarTecla(texto: string, tecla: string, decimales: number): string {
  if (tecla === "borrar") return texto.slice(0, -1);
  if (tecla === ".") {
    if (!decimales || texto.includes(".")) return texto;
    return (texto || "0") + ".";
  }
  if (!/^[0-9]$/.test(tecla)) return texto;
  const base = texto === "0" ? "" : texto;
  const [enteros, fraccion] = base.split(".");
  if (fraccion !== undefined && fraccion.length >= decimales) return texto;
  if (fraccion === undefined && enteros.length >= 5) return texto;
  return base + tecla;
}

export function valorDeTexto(texto: string): number | null {
  if (!texto || texto === ".") return null;
  const v = Number.parseFloat(texto);
  return Number.isFinite(v) ? v : null;
}

export function TecladoNumerico({
  valor,
  alCambiar,
  unidad,
  decimales = 0,
  juzgar,
  esperarAlBajar = false,
  mostrarNotaYa = false,
  alEnter,
  aviso,
  etiqueta,
}: {
  /** Texto tal como se teclea ("12.1"). */
  valor: string;
  alCambiar: (texto: string) => void;
  unidad: string;
  decimales?: number;
  /** Nota y rojo según el valor; null = sin nota. */
  juzgar?: (v: number) => JuicioValor | null;
  /** Umbral "menor que": la nota de fuera de rango espera 650 ms a que se deje de teclear. */
  esperarAlBajar?: boolean;
  /** Pinta la nota ya (al tocar Siguiente con un valor fuera de rango). */
  mostrarNotaYa?: boolean;
  alEnter?: () => void;
  /** Bloque de riesgo real (BloqueRiesgo) debajo de la cifra. */
  aviso?: ReactNode;
  /** Nombre del valor para el lector ("Hemoglobina"). */
  etiqueta: string;
}) {
  const dentro = useDentroDeEmbudo();
  const v = valorDeTexto(valor);
  const juicio = v !== null && juzgar ? juzgar(v) : null;
  const [visible, setVisible] = useState<string | null>(null);
  const [tecleado, setTecleado] = useState(false);

  // La nota de "menor que" no se juzga mientras se teclea (no alarmar con el "1" de "12.1").
  useEffect(() => {
    if (!juicio?.fuera || !esperarAlBajar || mostrarNotaYa || !tecleado) return;
    const t = window.setTimeout(() => setVisible(valor), 650);
    return () => window.clearTimeout(t);
  }, [valor, juicio?.fuera, esperarAlBajar, mostrarNotaYa, tecleado]);
  const fueraVisible =
    !!juicio?.fuera && (!esperarAlBajar || mostrarNotaYa || !tecleado || visible === valor);

  const ref = useRef({ valor, alCambiar, decimales, alEnter });
  useEffect(() => {
    ref.current = { valor, alCambiar, decimales, alEnter };
  });
  const pulsar = (tecla: string) => {
    setTecleado(true);
    const r = ref.current;
    const nuevo = aplicarTecla(r.valor, tecla, r.decimales);
    if (nuevo !== r.valor) r.alCambiar(nuevo);
  };

  // Teclado físico: dígitos, punto o coma, Borrar y Enter. Se registra antes de pintar
  // (layout): con un efecto pasivo, lo tecleado justo al cambiar de paso se perdía.
  useLayoutEffect(() => {
    if (!dentro) return;
    const alTeclear = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t?.closest("input, textarea, select, [contenteditable='true']")) return;
      if (e.altKey || e.ctrlKey || e.metaKey) return;
      if (/^[0-9]$/.test(e.key) || e.key === "." || e.key === ",") {
        e.preventDefault();
        pulsar(e.key === "," ? "." : e.key);
      } else if (e.key === "Backspace") {
        e.preventDefault();
        pulsar("borrar");
      } else if (e.key === "Enter" && ref.current.alEnter) {
        if (t?.closest("button")) return;
        e.preventDefault();
        ref.current.alEnter();
      }
    };
    window.addEventListener("keydown", alTeclear);
    return () => window.removeEventListener("keydown", alTeclear);
  }, [dentro]);

  const nota = juicio && (fueraVisible || !juicio.fuera) ? juicio : null;
  return (
    <>
      <div
        className={clases(
          celda,
          "flex min-h-[84px] items-baseline justify-center gap-2 rounded-[22px] p-2.5",
        )}
      >
        <output
          aria-label={etiqueta}
          aria-live="polite"
          className={clases(
            "text-[52px] leading-[62px] font-bold tracking-[-0.03em] tabular-nums",
            !valor && "text-texto-cuaternario",
            fueraVisible && "text-rojo-texto",
          )}
          data-medir="valor-teclado"
        >
          {valor || "—"}
        </output>
        <span className="text-[18px] font-semibold text-texto-secundario">{unidad}</span>
      </div>
      <p
        aria-live="polite"
        className={clases(
          "mx-1.5 flex min-h-5 items-start justify-center gap-1.5 text-center text-subencabezado",
          nota?.fuera ? "font-semibold text-rojo-texto" : "text-texto-secundario",
        )}
      >
        {nota ? (
          <>
            {nota.fuera ? <Icono nombre="info" tamano={15} className="mt-0.5" /> : null}
            {nota.texto}
          </>
        ) : null}
      </p>
      {aviso}
      <div className="grid grid-cols-3 gap-2" role="group" aria-label={`Teclado de ${etiqueta}`}>
        {TECLAS.map((t) => (
          <button
            key={t}
            type="button"
            data-resorte
            data-tecla={t}
            disabled={t === "." && !decimales}
            onClick={() => pulsar(t)}
            aria-label={t === "borrar" ? "Borrar" : t === "." ? "Punto decimal" : t}
            className={clases(
              "grid min-h-14 place-items-center rounded-[16px] text-[26px] font-semibold tabular-nums active:bg-superficie-presionada disabled:opacity-30",
              t === "." || t === "borrar" ? "bg-relleno text-texto-secundario" : clases(celda),
            )}
          >
            {t === "borrar" ? <Icono nombre="tecla-borrar" tamano={26} /> : t}
          </button>
        ))}
      </div>
    </>
  );
}

// ── Campo con validación en vivo ──────────────────────────────────────────────
export type TonoCampo = "ok" | "aviso" | "error" | null;

export interface PropsCampoEmbudo extends Omit<
  InputHTMLAttributes<HTMLInputElement>,
  "value" | "onChange" | "className"
> {
  etiqueta: string;
  /** La etiqueta se ve arriba (revisar) o solo la lee el lector (un campo por pantalla). */
  etiquetaVisible?: boolean;
  valor: string;
  alCambiar: (texto: string) => void;
  /** Filtra lo tecleado (solo dígitos, mayúsculas…). */
  limpiar?: (texto: string) => string;
  tono?: TonoCampo;
  pista?: ReactNode;
  monoespaciado?: boolean;
  mayusculas?: boolean;
  icono?: NombreIcono;
  enfocar?: boolean;
  alEnter?: () => void;
  /** Para medir campos escritos en las pruebas. */
  nombreCampo?: string;
  debajo?: ReactNode;
  /**
   * Tope de caracteres a la vista («5/8» dentro del campo, en naranja al llegar): fija `maxLength`.
   * Para textos que se leen en un recuadro chico (la cama: 8, 0500).
   */
  contador?: number;
  /** Un texto largo: se lee completo y el campo crece hacia abajo. */
  crece?: boolean;
}

export function CampoEmbudo({
  etiqueta,
  etiquetaVisible = false,
  valor,
  alCambiar,
  limpiar,
  tono = null,
  pista,
  monoespaciado,
  mayusculas,
  icono,
  enfocar,
  alEnter,
  nombreCampo,
  debajo,
  contador,
  crece,
  id,
  ...resto
}: PropsCampoEmbudo) {
  const lleva = [...valor].length;
  const idCampo = id ?? `campo-${nombreCampo ?? etiqueta}`.replace(/\s+/g, "-").toLowerCase();
  return (
    <div className="flex flex-col gap-1.5">
      <label
        htmlFor={idCampo}
        className={
          etiquetaVisible
            ? "mx-1.5 -mb-0.5 text-pie font-semibold text-texto-secundario"
            : "sr-only"
        }
      >
        {etiqueta}
      </label>
      <div
        className={clases(
          celda,
          "flex min-h-[60px] items-center gap-2.5 rounded-[18px] px-4 text-texto-secundario focus-within:shadow-[0_0_0_3px_var(--color-foco)]",
          tono === "ok" &&
            "shadow-[inset_0_0_0_1.5px_color-mix(in_srgb,var(--color-verde)_70%,transparent)]",
          tono === "aviso" &&
            "shadow-[inset_0_0_0_1.5px_color-mix(in_srgb,var(--color-sistema-naranja)_75%,transparent)]",
          tono === "error" &&
            "shadow-[inset_0_0_0_1.5px_color-mix(in_srgb,var(--color-rojo)_70%,transparent)]",
        )}
      >
        {icono ? <Icono nombre={icono} tamano={20} /> : null}
        {crece ? (
          <textarea
            id={idCampo}
            value={valor}
            // Donde el navegador no crece con el texto, un alto que lo deja leer completo.
            rows={Math.ceil(lleva / 30) || 1}
            maxLength={resto.maxLength}
            data-campo={nombreCampo}
            autoComplete="off"
            onChange={(e) => alCambiar(e.target.value)}
            style={resto.style}
            className="min-w-0 flex-1 resize-none border-0 bg-transparent py-4 text-[22px] font-medium tracking-[-0.01em] text-texto outline-none [field-sizing:content]"
          />
        ) : (
          <input
            id={idCampo}
            value={valor}
            data-autofocus={enfocar ? "" : undefined}
            data-campo={nombreCampo}
            autoComplete="off"
            spellCheck={false}
            aria-invalid={tono === "error" || undefined}
            aria-describedby={pista ? `${idCampo}-pista` : undefined}
            onChange={(e) => {
              const limpio = limpiar ? limpiar(e.target.value) : e.target.value;
              alCambiar(limpio);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter" && alEnter) {
                e.preventDefault();
                alEnter();
              }
            }}
            className={clases(
              "h-[58px] min-w-0 flex-1 border-0 bg-transparent text-[22px] font-medium tracking-[-0.01em] text-texto outline-none placeholder:text-texto-cuaternario",
              monoespaciado && "tracking-[0.06em] tabular-nums",
              mayusculas && "uppercase",
            )}
            {...(contador ? { maxLength: contador } : {})}
            {...resto}
          />
        )}
        {contador ? (
          <span
            data-contador={nombreCampo ?? ""}
            title={`Hasta ${contador} caracteres`}
            className={clases(
              "shrink-0 text-pie font-semibold tabular-nums",
              lleva >= contador ? "text-naranja-texto" : "text-texto-terciario",
            )}
          >
            {lleva}/{contador}
            <span className="sr-only"> caracteres, hasta {contador}</span>
          </span>
        ) : null}
      </div>
      {pista ? (
        <p
          id={`${idCampo}-pista`}
          aria-live="polite"
          className={clases(
            "mx-1.5 flex items-center gap-1.5 text-subencabezado",
            tono === "ok"
              ? "text-verde-texto"
              : tono === "aviso"
                ? "text-naranja-texto"
                : tono === "error"
                  ? "text-rojo-texto"
                  : "text-texto-secundario",
          )}
        >
          {pista}
        </p>
      ) : null}
      {debajo}
    </div>
  );
}

export function SegmentosCampo({
  segmentos,
}: {
  segmentos: readonly { texto: string; estado: "ok" | "mal" | "" }[];
}) {
  return (
    <div className="grid grid-cols-[auto_auto_1fr_auto] gap-1.5" aria-hidden="true">
      {segmentos.map((s) => (
        <span
          key={s.texto}
          className={clases(
            "rounded-[10px] px-2.5 py-1.5 text-center text-pie font-semibold whitespace-nowrap",
            s.estado === "ok"
              ? "bg-verde-suave text-verde-texto"
              : s.estado === "mal"
                ? "bg-rojo-suave text-rojo-texto"
                : "bg-relleno text-texto-secundario",
          )}
        >
          {s.texto}
        </span>
      ))}
    </div>
  );
}

export function TarjetaNota({
  icono = "reloj",
  color = "azul",
  titulo,
  children,
}: {
  icono?: NombreIcono;
  color?: ColorSistema;
  titulo: ReactNode;
  children?: ReactNode;
}) {
  return (
    <div
      role="status"
      className={clases(
        celda,
        "flex items-start gap-3 rounded-[16px] px-3.5 py-3 text-subencabezado",
      )}
    >
      <CuadroIcono icono={icono} color={color} tamano="chico" />
      <div>
        <b className="block text-[15px] font-semibold">{titulo}</b>
        {children}
      </div>
    </div>
  );
}

/**
 * Riesgo real (glucosa > 190, TSH > 10, Hb posquirúrgica < 8): el bloque del momento de riesgo
 * del sistema (`Aviso` llamativo en rojo: aparece UNA vez, sin pulso). No bloquea.
 */
export function BloqueRiesgo({
  titulo,
  subtitulo,
  detalle,
}: {
  titulo: string;
  subtitulo?: string;
  detalle?: string;
}) {
  return (
    <div data-riesgo>
      <Aviso tono="error" llamativo anunciar="urgente" titulo={titulo}>
        {subtitulo ? <p className="font-semibold">{subtitulo}</p> : null}
        {detalle ? <p>{detalle}</p> : null}
      </Aviso>
    </div>
  );
}

export function BotonPie({
  variante = "principal",
  children,
  icono,
  cargando,
  className,
  ...resto
}: {
  variante?: "principal" | "despues" | "plano";
  icono?: NombreIcono;
  cargando?: boolean;
  children: ReactNode;
} & ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      type="button"
      aria-busy={cargando || undefined}
      disabled={resto.disabled || cargando}
      className={clases(
        "boton-resorte esquina-continua inline-flex min-h-14 items-center justify-center gap-2 rounded-[18px] text-cuerpo font-semibold transition-opacity disabled:opacity-40 aria-busy:opacity-100",
        variante === "principal" && "flex-1 bg-acento-solido px-5 text-sobre-acento",
        variante === "despues" && clases("shrink px-[18px] text-texto-secundario", celda),
        variante === "plano" && clases("flex-1 px-5 text-acento", celda),
        className,
      )}
      {...resto}
    >
      {cargando ? (
        <IndicadorActividad />
      ) : icono ? (
        <Icono nombre={icono} tamano={variante === "despues" ? 16 : 19} grosor={2.2} />
      ) : null}
      {children}
    </button>
  );
}

/**
 * Capa oscura de proceso sobre el embudo ("Leyendo cartilla…"). Con `progreso` (0–100) muestra
 * una barra con porcentaje en lugar del indicador giratorio (p. ej. la primera descarga del
 * lector); `acciones` van debajo (p. ej. "Escribir a mano", "Reintentar").
 */
export function CapaProceso({
  texto,
  detalle,
  progreso,
  acciones,
}: {
  texto: string;
  detalle?: string;
  progreso?: number;
  acciones?: ReactNode;
}) {
  return (
    <div
      role="status"
      className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-4 bg-[#05070a] px-8 text-center text-white"
    >
      {progreso === undefined ? (
        <span className="grid size-16 place-items-center rounded-full bg-white/10">
          <IndicadorActividad className="size-8" />
        </span>
      ) : null}
      <p className="text-encabezado text-white/90">{texto}</p>
      {progreso !== undefined ? (
        <BarraProgreso valor={progreso} etiqueta={texto} tono="oscuro" className="max-w-xs" />
      ) : null}
      {detalle ? <p className="text-pie text-white/70">{detalle}</p> : null}
      {acciones ? <div className="flex w-full max-w-xs flex-col gap-2">{acciones}</div> : null}
    </div>
  );
}

/**
 * Sugerencias de un toque para un texto libre (recomendación de la valoración, motivo de grave…):
 * cada una se agrega al texto; se puede escribir encima.
 */
export function SugerenciasTexto({
  sugerencias,
  valor,
  alCambiar,
  etiqueta = "Sugerencias",
}: {
  sugerencias: readonly string[];
  valor: string;
  alCambiar: (texto: string) => void;
  etiqueta?: string;
}) {
  return (
    <div role="group" aria-label={etiqueta} className="flex flex-wrap gap-2">
      {sugerencias.map((t) => {
        const puesta = valor.split(/\s*·\s*/).includes(t);
        return (
          <button
            key={t}
            type="button"
            data-resorte
            aria-pressed={puesta}
            onClick={() =>
              alCambiar(
                puesta
                  ? valor
                      .split(/\s*·\s*/)
                      .filter((x) => x && x !== t)
                      .join(" · ")
                  : [valor.trim(), t].filter(Boolean).join(" · "),
              )
            }
            className={clases(
              "inline-flex min-h-11 items-center rounded-full px-3.5 text-subencabezado font-semibold transition-colors",
              puesta ? "bg-acento-solido text-sobre-acento" : "bg-relleno text-texto",
            )}
          >
            {t}
          </button>
        );
      })}
    </div>
  );
}

/** Lista breve de una portada de sección (camas · nombres), o "Nada que … en esta sección". */
export function ListaPortada({
  renglones,
  vacio,
}: {
  renglones: readonly string[];
  vacio: string;
}) {
  return (
    <p className="mx-1 text-subencabezado leading-[22px] text-texto-secundario tabular-nums">
      {renglones.length
        ? renglones.map((r, i) => (
            <span key={`${r}-${i}`} className="block">
              {r}
            </span>
          ))
        : vacio}
    </p>
  );
}

/**
 * Tarjeta de lectura: un paciente presentado en texto, para leerse en voz alta (entrega de
 * guardia). Arriba la cama y el nombre; abajo párrafos (el primero en negritas).
 */
export function TarjetaLectura({
  cama,
  nombre,
  detalle,
  alertas,
  parrafos,
  pie,
}: {
  cama: ReactNode;
  nombre: string;
  detalle?: string;
  alertas?: ReactNode;
  parrafos: readonly string[];
  /** Bajo el texto (p. ej. la tira de estudios: "Ver imagen · Rx de muñeca"). */
  pie?: ReactNode;
}) {
  return (
    <article className={clases(celda, "flex flex-col gap-3 rounded-[22px] p-4")}>
      <header className="flex items-center gap-3">
        <span className="grid size-12 shrink-0 place-items-center rounded-[14px] bg-relleno text-[15px] font-bold tabular-nums">
          {cama}
        </span>
        <div className="min-w-0">
          <b className="block text-[19px] font-bold tracking-[-0.025em]">{nombre}</b>
          {detalle ? <span className="text-pie text-texto-secundario">{detalle}</span> : null}
        </div>
      </header>
      {alertas ? <div className="flex flex-wrap gap-x-3 gap-y-1">{alertas}</div> : null}
      <div className="flex flex-col gap-1.5">
        {parrafos.map((p, i) => (
          <p
            key={i}
            className={clases(
              "text-[19px] leading-[26px] tracking-[-0.02em] text-texto",
              i === 0 && "font-semibold",
            )}
          >
            {p}
          </p>
        ))}
      </div>
      {pie}
    </article>
  );
}

// ── Resumen ───────────────────────────────────────────────────────────────────
export function AlertaEnLinea({
  tipo,
  children,
}: {
  tipo: "alergia" | "anticoagulante";
  children: ReactNode;
}) {
  return (
    <span className="inline-flex items-center gap-[3px] text-pie font-semibold whitespace-nowrap text-rojo-texto">
      <Icono
        nombre={tipo === "alergia" ? "escudo" : "gota"}
        tamano={12}
        grosor={2.4}
        className="text-clinica"
      />
      {children}
    </span>
  );
}

export function FichaResumen({
  titulo,
  linea,
  alertas,
}: {
  titulo: ReactNode;
  linea?: ReactNode;
  alertas?: ReactNode;
}) {
  return (
    <div className={clases(celda, "rounded-[22px] px-4 py-3.5")}>
      <h3 className="text-titulo-2 tracking-[-0.03em]">{titulo}</h3>
      {linea ? (
        <p className="mt-0.5 text-subencabezado text-texto-secundario tabular-nums">{linea}</p>
      ) : null}
      {alertas ? <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1">{alertas}</div> : null}
    </div>
  );
}

export function EstadoResumen({
  color,
  titulo,
  detalle,
}: {
  color: "verde" | "amarillo" | "rojo" | "gris";
  titulo: ReactNode;
  detalle?: ReactNode;
}) {
  const punto = {
    verde: "bg-sistema-verde",
    amarillo: "bg-sistema-amarillo",
    rojo: "bg-sistema-rojo",
    gris: "bg-sistema-gris",
  }[color];
  return (
    <div
      data-estado-resumen={color}
      className={clases(
        celda,
        "mt-3 flex items-start gap-2.5 rounded-[18px] px-3.5 py-3 text-subencabezado",
      )}
    >
      <span aria-hidden="true" className={clases("mt-1.5 size-2 shrink-0 rounded-full", punto)} />
      <div>
        <b className="font-semibold">{titulo}</b>
        {detalle ? <small className="block text-pie text-texto-secundario">{detalle}</small> : null}
      </div>
    </div>
  );
}

export function GrupoResumen({ titulo, children }: { titulo: ReactNode; children: ReactNode }) {
  return (
    <section>
      <h4 className="mx-1.5 mt-[18px] mb-2 text-pie font-semibold text-texto-secundario">
        {titulo}
      </h4>
      <div className={clases(celda, "overflow-hidden rounded-[20px]")}>{children}</div>
    </section>
  );
}

export function FilaResumen({
  clave,
  valor,
  detalle,
  tono,
  etiqueta,
  ...resto
}: {
  clave: string;
  valor: ReactNode;
  detalle?: ReactNode;
  /** «amarillo»: la glucosa en alerta (0711). */
  tono?: "rojo" | "amarillo" | "apagado";
  /** Máximo una etiqueta: "pendiente" (neutra) u "obligatorio" (roja, exige acción). */
  etiqueta?: "pendiente" | "obligatorio" | null;
} & ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      type="button"
      data-resorte
      className="relative flex min-h-14 w-full items-center gap-2.5 py-2 pr-2.5 pl-3.5 text-left active:bg-superficie-presionada [&+&]:before:absolute [&+&]:before:top-0 [&+&]:before:right-0 [&+&]:before:left-3.5 [&+&]:before:h-px [&+&]:before:bg-separador [&+&]:before:content-['']"
      {...resto}
    >
      <span className="w-28 shrink-0 text-[14px] leading-[18px] text-texto-secundario">
        {clave}
      </span>
      <span
        className={clases(
          "min-w-0 flex-1 text-[15px] leading-[19px] font-semibold [overflow-wrap:anywhere]",
          tono === "rojo" && "text-rojo-texto",
          tono === "amarillo" && "text-amarillo-texto",
          tono === "apagado" && "font-medium text-texto-cuaternario",
        )}
      >
        {valor}
        {detalle ? (
          <small className="block text-[12.5px] leading-4 font-medium text-texto-secundario">
            {detalle}
          </small>
        ) : null}
      </span>
      {etiqueta === "obligatorio" ? (
        <span className="inline-flex h-[22px] shrink-0 items-center rounded-[6px] bg-rojo-suave px-[7px] text-[12px] font-semibold text-rojo-texto">
          Obligatorio
        </span>
      ) : etiqueta === "pendiente" ? (
        <EtiquetaNeutra>Pendiente</EtiquetaNeutra>
      ) : null}
      {resto.disabled ? null : (
        <>
          <span className="sr-only">. Cambiar</span>
          <Icono nombre="chevron-derecha" tamano={16} className="text-texto-cuaternario" />
        </>
      )}
    </button>
  );
}

export function PendientesResumen({
  pendientes,
  yaCreados = false,
}: {
  pendientes: readonly { texto: string; icono?: NombreIcono }[];
  /** Después de guardar (aterrizaje del ingreso): «Quedaron 6 pendientes», no «Se crearán» (D10). */
  yaCreados?: boolean;
}) {
  const n = pendientes.length;
  return (
    <section>
      <h4 className="mx-1.5 mt-[18px] mb-2 text-pie font-semibold text-texto-secundario">
        {n === 0
          ? "Pendientes"
          : yaCreados
            ? n === 1
              ? "Quedó 1 pendiente"
              : `Quedaron ${n} pendientes`
            : n === 1
              ? "Se creará 1 pendiente"
              : `Se crearán ${n} pendientes`}
      </h4>
      <ul className={clases(celda, "overflow-hidden rounded-[20px]")}>
        {(pendientes.length
          ? pendientes
          : [{ texto: "Sin pendientes", icono: "cheque" as const }]
        ).map((p) => (
          <li
            key={p.texto}
            className="relative flex min-h-11 items-center gap-2.5 px-3.5 py-1.5 text-subencabezado [&+&]:before:absolute [&+&]:before:top-0 [&+&]:before:right-0 [&+&]:before:left-[42px] [&+&]:before:h-px [&+&]:before:bg-separador [&+&]:before:content-['']"
          >
            <Icono nombre={p.icono ?? "reloj"} tamano={18} className="text-texto-secundario" />
            {p.texto}
          </li>
        ))}
      </ul>
    </section>
  );
}

// ── Tarjeta de elección (botón +) ─────────────────────────────────────────────
export interface OpcionTarjeta {
  valor: string;
  titulo: string;
  descripcion?: string;
  icono: NombreIcono;
  color: ColorSistema;
}

export function TarjetaEleccion({
  abierto,
  alCerrar,
  titulo,
  subtitulo,
  icono = "mas",
  opciones,
  alElegir,
  antes,
}: {
  abierto: boolean;
  alCerrar: () => void;
  titulo: string;
  subtitulo?: string;
  icono?: NombreIcono;
  opciones: readonly OpcionTarjeta[];
  alElegir: (valor: string) => void;
  /** Algo arriba de las opciones (p. ej. un borrador para retomar). */
  antes?: ReactNode;
}) {
  return (
    <TarjetaModal
      abierto={abierto}
      alCerrar={alCerrar}
      aria-labelledby="tarjeta-eleccion-titulo"
      ancho={520}
    >
      <div className="flex items-center gap-3 px-5 pt-5 pb-3">
        <CuadroIcono icono={icono} color="azul" tamano="grande" />
        <div className="min-w-0 flex-1">
          <h2 id="tarjeta-eleccion-titulo" className="text-titulo-3 text-texto">
            {titulo}
          </h2>
          {subtitulo ? (
            <p className="text-subencabezado text-texto-secundario">{subtitulo}</p>
          ) : null}
        </div>
        <button
          type="button"
          onClick={alCerrar}
          aria-label="Cancelar"
          className="vidrio vidrio-barra boton-resorte inline-flex size-11 items-center justify-center rounded-full text-texto"
        >
          <Icono nombre="cruz" tamano={18} grosor={2.4} />
        </button>
      </div>
      <div className="flex flex-col gap-2.5 overflow-y-auto px-5 pb-5" data-desplazable>
        {antes}
        <div className="grid grid-cols-2 gap-2.5">
          {opciones.map((o) => (
            <button
              key={o.valor}
              type="button"
              data-resorte
              data-valor={o.valor}
              onClick={() => alElegir(o.valor)}
              className={clases(
                celda,
                "flex min-h-[124px] flex-col items-start justify-between gap-3 rounded-[22px] p-3.5 text-left",
              )}
            >
              <CuadroIcono icono={o.icono} color={o.color} tamano="grande" />
              <span>
                <b className="block text-[17px] leading-[21px] font-semibold tracking-[-0.02em]">
                  {o.titulo}
                </b>
                {o.descripcion ? (
                  <small className="mt-0.5 block text-[12.5px] leading-4 font-medium text-texto-secundario">
                    {o.descripcion}
                  </small>
                ) : null}
              </span>
            </button>
          ))}
        </div>
      </div>
    </TarjetaModal>
  );
}
