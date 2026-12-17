import {
  useId,
  type CSSProperties,
  type InputHTMLAttributes,
  type MouseEventHandler,
  type ReactNode,
} from "react";
import { clases } from "./clases";
import { Icono, type NombreIcono } from "./Icono";
import { EnlaceTransicion, type TipoTransicion } from "./navegacion-transicion";

export type ColorSistema =
  | "azul"
  | "verde"
  | "indigo"
  | "naranja"
  | "rosa"
  | "morado"
  | "rojo"
  | "turquesa"
  | "amarillo"
  | "gris";

/** Recuadro de color con ícono blanco, como en Ajustes (.mosaico: degradado y canto de luz). Decorativo. */
export function IconoRecuadro({
  icono,
  color = "azul",
  className,
}: {
  icono: NombreIcono;
  color?: ColorSistema;
  className?: string;
}) {
  return (
    <span
      aria-hidden="true"
      className={clases(
        "mosaico esquina-continua inline-flex size-[30px] shrink-0 items-center justify-center rounded-[8px]",
        className,
      )}
      style={{ "--mosaico": `var(--color-sistema-${color})` } as CSSProperties}
    >
      <Icono nombre={icono} tamano={18} grosor={2.2} />
    </span>
  );
}

export interface PropsLista {
  /** Encabezado de la sección (pequeño, gris, en mayúsculas). */
  titulo?: ReactNode;
  /** Texto al pie de la sección (explicación breve). */
  pie?: ReactNode;
  /** agrupada: tarjeta inset con esquinas grandes · plana: de borde a borde. */
  estilo?: "agrupada" | "plana";
  /** Acción a la derecha del encabezado (p. ej. "Editar"). */
  accion?: ReactNode;
  className?: string;
  children: ReactNode;
  "aria-label"?: string;
}

/**
 * Lista agrupada de iOS ("inset grouped"). Sus hijos son FilaLista o FilaCampo.
 * Los separadores tienen sangría y desaparecen en la última fila.
 */
export function Lista({
  titulo,
  pie,
  estilo = "agrupada",
  accion,
  className,
  children,
  ...resto
}: PropsLista) {
  const id = useId();
  return (
    <section
      className={clases("flex min-w-0 flex-col", className)}
      aria-labelledby={titulo ? id : undefined}
      aria-label={resto["aria-label"]}
    >
      {titulo || accion ? (
        <div className="flex items-end justify-between gap-3 px-4 pb-1.5">
          {titulo ? (
            <h3
              id={id}
              className="text-pie font-semibold tracking-[0.02em] text-texto-secundario uppercase"
            >
              {titulo}
            </h3>
          ) : (
            <span />
          )}
          {accion}
        </div>
      ) : null}
      <ul
        role="list"
        className={clases(
          "flex list-none flex-col bg-superficie pl-0",
          estilo === "agrupada"
            ? "esquina-continua overflow-hidden rounded-grupo"
            : "border-y border-separador",
        )}
      >
        {children}
      </ul>
      {pie ? <p className="px-4 pt-1.5 text-pie text-texto-secundario">{pie}</p> : null}
    </section>
  );
}

export interface PropsFilaLista {
  titulo: ReactNode;
  /** Segunda línea gris (subtítulo). */
  detalle?: ReactNode;
  /** Valor a la derecha en gris (p. ej. "Activado", "12 g/dL"). */
  valor?: ReactNode;
  icono?: NombreIcono;
  colorIcono?: ColorSistema;
  /** Elemento propio a la izquierda (avatar, semáforo) en vez del ícono. */
  inicio?: ReactNode;
  /** Control a la derecha (Interruptor, Stepper, insignia). */
  accesorio?: ReactNode;
  /**
   * Botón propio a la derecha, FUERA de la fila tocable (no anidado en su botón): p. ej. las
   * opciones de un pendiente cuya fila se resuelve con un toque.
   */
  extremo?: ReactNode;
  /** Muestra ">" al final. Por omisión, sí cuando la fila navega. */
  chevron?: boolean;
  href?: string;
  /** Animación de la navegación al tocar la fila. */
  transicion?: TipoTransicion;
  onClick?: MouseEventHandler<HTMLButtonElement>;
  /** Texto en rojo y sin chevron (acciones destructivas). */
  destructiva?: boolean;
  /** Fila de acción centrada en azul ("Agregar…"). */
  accion?: boolean;
  seleccionada?: boolean;
  deshabilitada?: boolean;
  /** Para lectores de pantalla cuando el contenido visual no basta. */
  etiqueta?: string;
  /** id del renglón (ancla para llevar el foco a él). */
  id?: string;
  className?: string;
}

/** Fila de una Lista: ícono en recuadro, título, detalle, valor, accesorio y chevron. */
export function FilaLista({
  titulo,
  detalle,
  valor,
  icono,
  colorIcono,
  inicio,
  accesorio,
  extremo,
  chevron,
  href,
  transicion = "avanzar",
  onClick,
  destructiva,
  accion,
  seleccionada,
  deshabilitada,
  etiqueta,
  id,
  className,
}: PropsFilaLista) {
  const interactiva = Boolean(href || onClick);
  const conChevron = chevron ?? (interactiva && !destructiva && !accion);
  const conInicio = Boolean(icono || inicio);
  const contenido = (
    <>
      {inicio ?? (icono ? <IconoRecuadro icono={icono} color={colorIcono} /> : null)}
      <span
        className={clases(
          "flex min-w-0 flex-1 flex-col py-[11px]",
          accion && "items-center text-center",
        )}
      >
        <span
          className={clases(
            "text-cuerpo escritorio:text-subencabezado",
            destructiva ? "text-rojo-texto" : accion ? "text-acento" : "text-texto",
            seleccionada && "font-semibold",
          )}
        >
          {titulo}
        </span>
        {detalle ? (
          <span className="text-subencabezado text-texto-secundario escritorio:text-pie">
            {detalle}
          </span>
        ) : null}
      </span>
      {valor !== undefined && valor !== null ? (
        <span className="max-w-[50%] shrink-0 truncate text-cuerpo text-texto-secundario tabular-nums escritorio:text-subencabezado">
          {valor}
        </span>
      ) : null}
      {accesorio ? <span className="flex shrink-0 items-center">{accesorio}</span> : null}
      {seleccionada ? (
        <Icono nombre="cheque" tamano={20} grosor={2.6} className="text-acento" />
      ) : null}
      {conChevron ? (
        <Icono
          nombre="chevron-derecha"
          tamano={17}
          grosor={2.6}
          className="-mr-1 text-texto-cuaternario"
        />
      ) : null}
    </>
  );
  const clasesFila = clases(
    "flex w-full min-h-fila items-center gap-3 px-4 text-left escritorio:min-h-12 escritorio:px-3.5",
    Boolean(extremo) && "min-w-0 flex-1 pr-1 escritorio:pr-1",
    interactiva &&
      "cursor-pointer active:bg-resaltado [@media(hover:hover)]:hover:bg-superficie-presionada/60",
    "focus-visible:outline-3 focus-visible:-outline-offset-3 focus-visible:outline-foco",
    deshabilitada && "pointer-events-none opacity-40",
  );
  return (
    <li
      id={id}
      className={clases(
        "relative",
        Boolean(extremo) && "flex items-center",
        // Separador con sangría hasta el texto, como en iOS.
        "after:absolute after:right-0 after:bottom-0 after:h-(--grosor-linea) after:bg-separador after:content-[''] last:after:hidden",
        conInicio
          ? "after:left-[3.6rem] escritorio:after:left-14"
          : "after:left-4 escritorio:after:left-3.5",
        className,
      )}
    >
      {href ? (
        <EnlaceTransicion
          href={href}
          transicion={transicion}
          className={clasesFila}
          aria-label={etiqueta}
          aria-current={seleccionada ? "page" : undefined}
        >
          {contenido}
        </EnlaceTransicion>
      ) : onClick ? (
        <button
          type="button"
          onClick={onClick}
          className={clasesFila}
          aria-label={etiqueta}
          aria-pressed={seleccionada}
          disabled={deshabilitada}
        >
          {contenido}
        </button>
      ) : (
        <div className={clasesFila} aria-label={etiqueta}>
          {contenido}
        </div>
      )}
      {extremo ? <span className="flex shrink-0 items-center pr-2">{extremo}</span> : null}
    </li>
  );
}

export interface PropsFilaCampo extends Omit<InputHTMLAttributes<HTMLInputElement>, "className"> {
  etiqueta: string;
  /** Unidad a la derecha del valor (p. ej. "g/dL"). */
  sufijo?: string;
  error?: string;
  /** Pista bajo el campo (p. ej. un contador «4 de 10 dígitos»); el error manda sobre ella. */
  ayuda?: string | null;
  /** «ok»: la pista va en verde con su marca («NSS completo»). */
  tonoAyuda?: "ok" | null;
}

/** Campo dentro de una Lista, como en Ajustes: etiqueta a la izquierda, valor editable a la derecha. */
export function FilaCampo({
  etiqueta,
  sufijo,
  error,
  ayuda,
  tonoAyuda,
  id: idDado,
  ...resto
}: PropsFilaCampo) {
  const idAuto = useId();
  const id = idDado ?? idAuto;
  return (
    <li className="relative after:absolute after:right-0 after:bottom-0 after:left-4 after:h-(--grosor-linea) after:bg-separador after:content-[''] last:after:hidden">
      <label
        htmlFor={id}
        className="flex min-h-fila cursor-text items-center gap-3 px-4 has-focus-visible:bg-superficie-presionada/40"
      >
        <span className="shrink-0 text-cuerpo text-texto">{etiqueta}</span>
        <input
          {...resto}
          id={id}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${id}-error` : ayuda ? `${id}-ayuda` : undefined}
          className="min-w-0 flex-1 bg-transparent py-[11px] text-right text-cuerpo text-texto-secundario tabular-nums outline-none placeholder:text-texto-terciario focus:text-texto"
        />
        {sufijo ? (
          <span className="shrink-0 text-cuerpo text-texto-secundario">{sufijo}</span>
        ) : null}
      </label>
      {error ? (
        <p
          id={`${id}-error`}
          className="flex items-center gap-1.5 px-4 pb-2 text-pie text-rojo-texto"
        >
          <Icono nombre="error" tamano={15} />
          {error}
        </p>
      ) : ayuda ? (
        <p
          id={`${id}-ayuda`}
          className={clases(
            "flex items-center gap-1.5 px-4 pb-2 text-pie",
            tonoAyuda === "ok" ? "text-verde-texto" : "text-texto-secundario",
          )}
        >
          {tonoAyuda === "ok" ? <Icono nombre="cheque" tamano={15} /> : null}
          {ayuda}
        </p>
      ) : null}
    </li>
  );
}
