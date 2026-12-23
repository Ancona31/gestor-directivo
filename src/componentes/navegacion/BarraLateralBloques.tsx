"use client";

import { usePathname } from "next/navigation";
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from "react";
import {
  Avatar,
  BotonPlegarBarra,
  clases,
  EnlaceTransicion,
  Icono,
  IconoRecuadro,
  MarcaAutoria,
  useDestinoPendiente,
  useNavegar,
  useTeclaMando,
  type DestinoNavegacion,
} from "@/componentes/ui";
import {
  ATAJO_CONFIGURACION,
  BLOQUE_DEL_PERSONAL,
  BLOQUES,
  BLOQUES_PRONTO,
  DESTINOS_CON_ATAJO,
  DESTINOS_CONFIGURACION,
  RUTA_CONFIGURACION,
  RUTA_ENTREGA_GUARDIA,
  RUTA_INICIO_JEFE,
  destinoActivo,
  destinosDe,
  nombreVista,
  seccionesDelPersonal,
  vistaDeRuta,
} from "@/lib/navegacion/bloques";
import { NOMBRE_PRODUCTO } from "@/lib/marca";
import { buscarAjustes, parte, parteDeRuta, PARTES } from "@/lib/navegacion/configuracion";
import { MARCADOR_BUSCAR } from "./BuscadorConfiguracion";
import { recordarUbicacion, useUbicacion } from "./ubicacion";
import { useEntregaAbierta } from "./ventana-entrega";

export interface PersonaMarco {
  nombre: string;
  /** "Jefe de servicio", "Residente", "Médico de base". */
  rol: string;
  esJefe: boolean;
  /** Dispositivo propio: el renglón de la persona abre "Mi acceso". */
  miAcceso: boolean;
  /** Tipo de personal (el modo pendientes es solo de residentes). */
  tipo?: "jefe" | "medico_base" | "residente" | null;
  /** Su foto de perfil (URL firmada de vida corta, 0809); sin ella, iniciales. */
  foto?: string | null;
}

export interface PropsBarraLateralBloques {
  /** Ruta de la pantalla (destino activo o una de sus subpáginas). */
  activo: string;
  servicio: string | null;
  persona: PersonaMarco | null;
  /** Número de avisos junto al engrane (solo el jefe; llega en streaming). */
  contador?: ReactNode;
  /** Valor a la derecha de un destino de Configuración, por href (p. ej. avisos pendientes). */
  cuentas?: Partial<Record<string, ReactNode>>;
  /** Ruta de "Mi acceso" (dispositivo propio). */
  rutaMiAcceso: string;
  /** Renglón de la persona ya armado (p. ej. en streaming); si falta, se arma con `persona`. */
  filaPersona?: ReactNode;
}

const FILA =
  // Como .sb-item de navegacion-bloques.html: 32 px y 13.5 px con puntero fino; 44 px táctil.
  "group flex min-h-toque w-full items-center gap-[9px] rounded-[9px] px-2 py-1 text-subencabezado tracking-[-0.01em] [@media(pointer:fine)]:min-h-8 [@media(pointer:fine)]:text-[0.84375rem] transition-colors duration-(--duracion-instante) plegada:justify-center plegada:gap-0 plegada:px-0";
const FILA_ELEGIDA = "bg-seleccion font-semibold text-acento-seleccion";
const FILA_NORMAL =
  "texto-sobre-vidrio font-medium text-texto active:bg-relleno [@media(hover:hover)]:hover:bg-relleno-suave";
const MOSAICO =
  "size-6! rounded-[7px]! [@media(pointer:fine)]:size-5! [@media(pointer:fine)]:rounded-[6px]! [&_svg]:size-[15px] [@media(pointer:fine)]:[&_svg]:size-3";
// Plegada, los textos quedan solo para lectores de pantalla (sr-only, no display:none: los
// enlaces conservan su nombre accesible) y cada ícono lleva su `title`.
const OCULTO_PLEGADA = "plegada:sr-only";
const ROTULO =
  "plegada:sr-only texto-sobre-vidrio px-2 pt-3.5 pb-[5px] text-[0.6875rem]/[0.8125rem] font-bold tracking-[0.05em] text-texto-secundario uppercase";

function iniciales(texto: string): string {
  const palabras = texto
    .split(/\s+/)
    .filter((p) => p.length > 2 || /^[A-ZÁÉÍÓÚÑ]/.test(p))
    .filter((p) => !/^(de|del|la|las|los|y)$/i.test(p));
  return (
    palabras
      .slice(0, 2)
      .map((p) => p[0])
      .join("")
      .toUpperCase() || "GD"
  );
}

function Seccion({
  titulo,
  destinos,
  actual,
  cuentas,
  mando,
}: {
  titulo: string;
  destinos: DestinoNavegacion[];
  actual: string | null;
  cuentas?: Partial<Record<string, ReactNode>>;
  mando: string;
}) {
  return (
    <div className="flex flex-col plegada:not-first:mt-2 plegada:not-first:pt-2 plegada:not-first:shadow-[inset_0_0.5px_0_var(--color-separador)]">
      <p className={ROTULO}>{titulo}</p>
      <ul role="list" className="flex list-none flex-col gap-px pl-0">
        {destinos.map((d) => {
          const elegido = d.href === actual;
          return (
            <li key={d.href}>
              <EnlaceTransicion
                href={d.href}
                transicion={d.transicion ?? "pestana"}
                aria-current={elegido ? "page" : undefined}
                aria-keyshortcuts={d.atajo ? `Meta+${d.atajo} Control+${d.atajo}` : undefined}
                title={d.atajo ? `${d.etiqueta} (${mando}${d.atajo})` : d.etiqueta}
                className={clases(FILA, elegido ? FILA_ELEGIDA : FILA_NORMAL)}
              >
                <IconoRecuadro icono={d.icono} color={d.color ?? "azul"} className={MOSAICO} />
                <span className={clases("min-w-0 flex-1 truncate", OCULTO_PLEGADA)}>
                  {d.etiqueta}
                </span>
                {cuentas?.[d.href] ? (
                  <span className={clases("inline-flex shrink-0 items-center", OCULTO_PLEGADA)}>
                    {cuentas[d.href]}
                  </span>
                ) : null}
              </EnlaceTransicion>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/**
 * Los bloques que aún no existen (decisión 29 del 2 dic): a la vista, atenuados, con «pronto» y sin
 * llevar a ningún lado. No son enlaces ni botones: nada que tocar.
 */
function BloquesPronto() {
  if (!BLOQUES_PRONTO.length) return null;
  return (
    <div className="flex flex-col plegada:hidden">
      <p className={ROTULO}>Otros bloques</p>
      <ul
        role="list"
        aria-label="Bloques en construcción"
        className="flex list-none flex-col gap-px pl-0"
      >
        {BLOQUES_PRONTO.map((b) => (
          <li
            key={b.clave}
            data-bloque-pronto={b.clave}
            aria-label={`${b.etiqueta}: pronto`}
            className={clases(FILA, "cursor-default font-medium text-texto-terciario select-none")}
          >
            <Icono nombre={b.icono} tamano={15} className="mx-[3px] [@media(pointer:fine)]:mx-px" />
            <span className="texto-sobre-vidrio min-w-0 flex-1 truncate">{b.etiqueta}</span>
            <small className="texto-sobre-vidrio text-[0.6875rem] font-semibold">pronto</small>
          </li>
        ))}
      </ul>
    </div>
  );
}

/**
 * Las siete partes de Configuración con «Buscar en configuración» arriba (maqueta
 * configuracion-organizacion.html, ventana de escritorio). Con algo escrito, la lista se vuelve los
 * ajustes que coinciden: cada uno lleva a su parte. Plegada la barra, solo los íconos de las partes.
 */
function PartesConfiguracion({
  marcado,
  cuentas,
  mando,
}: {
  marcado: string;
  cuentas?: Partial<Record<string, ReactNode>>;
  mando: string;
}) {
  const [consulta, setConsulta] = useState("");
  const hallados = buscarAjustes(consulta, 10);
  const actual = parteDeRuta(marcado);
  const rotulos: Partial<Record<string, ReactNode>> = { ...cuentas };
  for (const p of PARTES)
    if (p.rotulo)
      rotulos[p.href] = (
        <small className="texto-sobre-vidrio text-[0.6875rem] font-semibold text-texto-terciario">
          {p.rotulo}
        </small>
      );
  return (
    <>
      <div role="search" className="px-1 pt-2.5 plegada:hidden">
        <label className="relative flex h-8 items-center rounded-[9px] bg-relleno">
          <span className="sr-only">{MARCADOR_BUSCAR}</span>
          <Icono
            nombre="lupa"
            tamano={14}
            grosor={2.4}
            className="pointer-events-none absolute left-2 text-texto-secundario"
          />
          <input
            type="search"
            value={consulta}
            placeholder={MARCADOR_BUSCAR}
            autoComplete="off"
            enterKeyHint="search"
            onChange={(e) => setConsulta(e.currentTarget.value)}
            onKeyDown={(e) => {
              if (e.key === "Escape") setConsulta("");
            }}
            className="h-full min-w-0 flex-1 appearance-none bg-transparent pr-2 pl-7 text-[0.8125rem] text-texto outline-none placeholder:text-texto-secundario [&::-webkit-search-cancel-button]:appearance-none"
          />
        </label>
      </div>
      {consulta.trim() ? (
        <div className="flex flex-col plegada:hidden" aria-live="polite">
          <p className={ROTULO}>Ajustes</p>
          {hallados.length ? (
            <ul role="list" className="flex list-none flex-col gap-px pl-0">
              {hallados.map((a) => (
                <li key={`${a.titulo}|${a.href}`}>
                  <EnlaceTransicion
                    href={a.href}
                    transicion="pestana"
                    onClick={() => setConsulta("")}
                    className={clases(FILA, FILA_NORMAL, "items-start py-1.5")}
                  >
                    <IconoRecuadro
                      icono={parte(a.parte).icono}
                      color={parte(a.parte).color}
                      className={clases(MOSAICO, "mt-px")}
                    />
                    <span className="flex min-w-0 flex-1 flex-col">
                      <span className="line-clamp-2">{a.titulo}</span>
                      <small className="truncate text-[0.6875rem] font-normal text-texto-secundario">
                        {a.donde}
                      </small>
                    </span>
                  </EnlaceTransicion>
                </li>
              ))}
            </ul>
          ) : (
            <p className="texto-sobre-vidrio px-2 py-1 text-[0.8125rem] text-texto-secundario">
              Nada coincide con «{consulta.trim()}».
            </p>
          )}
        </div>
      ) : null}
      <div className={consulta.trim() ? "hidden plegada:block" : undefined}>
        <Seccion
          titulo="Configuración"
          destinos={DESTINOS_CONFIGURACION}
          actual={actual ? parte(actual).href : null}
          cuentas={rotulos}
          mando={mando}
        />
      </div>
    </>
  );
}

/**
 * Barra lateral de vidrio de la navegación por bloques (escritorio y tableta). Arriba el servicio;
 * en medio los destinos de la vista activa (el bloque, Inicio o Configuración; quien no es jefe ve
 * una sección por bloque con lo que su rol tiene autorizado); al fondo el
 * engrane de Configuración (solo el jefe, en cualquier bloque) y la persona.
 * Atajos: ⌘/Ctrl 1…4 van a Hoy, Censo, Ingresar y Entrega desde cualquier pantalla; ⌘, abre
 * Configuración (jefe). La Entrega (destino y ⌘4) solo existe de las 05:00 a la hora de corte.
 */
export function BarraLateralBloques({
  activo,
  servicio,
  persona,
  contador,
  cuentas,
  rutaMiAcceso,
  filaPersona,
}: PropsBarraLateralBloques) {
  const navegar = useNavegar();
  const mando = useTeclaMando();
  const ruta = usePathname();
  const vista = vistaDeRuta(activo);
  const etiquetaVista = nombreVista(vista);
  const esJefe = persona?.esJefe ?? false;
  const volver = useUbicacion();
  // El destino pedido se marca en el acto, antes de que llegue la pantalla (servidor lento o
  // ruta aún sin precargar): el clic siempre tiene respuesta. La vista (secciones) no cambia.
  const pendiente = useDestinoPendiente();
  const marcado = pendiente ?? activo;
  // Fuera de la ventana de la entrega (05:00 a la hora de corte) su destino no se ve (punto 3).
  const entregaAbierta = useEntregaAbierta();
  const delPiso = (ds: DestinoNavegacion[]) =>
    destinosDe(ds, persona?.tipo, esJefe).filter(
      (d) => entregaAbierta || d.href !== RUTA_ENTREGA_GUARDIA,
    );

  // Recuerda la pantalla de trabajo para "Volver a …" desde Configuración.
  useEffect(() => {
    if (!esJefe || vista.tipo === "configuracion") return;
    recordarUbicacion({ etiqueta: etiquetaVista, href: `${ruta}${window.location.search}` });
  }, [esJefe, vista.tipo, etiquetaVista, ruta]);

  // Atajos de teclado. El escuchador se registra UNA vez y antes de pintar (layout), y lee lo
  // vigente de una referencia: antes se quitaba y volvía a poner tras cada navegación (efecto
  // pasivo, después del pintado) y un atajo pulsado en ese hueco se perdía.
  const vigente = useRef({
    activo,
    esJefe,
    navegar,
    configuracion: vista.tipo === "configuracion",
    entregaAbierta,
  });
  useLayoutEffect(() => {
    vigente.current = {
      activo,
      esJefe,
      navegar,
      configuracion: vista.tipo === "configuracion",
      entregaAbierta,
    };
  });
  useLayoutEffect(() => {
    const alTeclear = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || e.altKey || e.shiftKey) return;
      if (window.matchMedia("(max-width: 767px)").matches) return;
      const v = vigente.current;
      if (v.esJefe && e.key === ATAJO_CONFIGURACION) {
        e.preventDefault();
        if (!v.configuracion) v.navegar(RUTA_CONFIGURACION, "pestana");
        return;
      }
      const n = Number(e.key);
      const d = DESTINOS_CON_ATAJO.find((x) => x.atajo === n);
      if (!d || (d.href === RUTA_ENTREGA_GUARDIA && !v.entregaAbierta)) return;
      e.preventDefault();
      if (d.href !== v.activo) v.navegar(d.href, d.transicion ?? "pestana");
    };
    window.addEventListener("keydown", alTeclear);
    return () => window.removeEventListener("keydown", alTeclear);
  }, []);

  let medio: ReactNode;
  // Configuración (siete partes): solo el jefe y su suplente. El resto del personal que abre
  // /configuracion (su «Mi cuenta») conserva la barra de su bloque.
  if (vista.tipo === "configuracion" && esJefe) {
    medio = (
      <>
        <EnlaceTransicion
          href={volver.href}
          transicion="volver"
          title={`Volver a ${volver.etiqueta}`}
          className="texto-sobre-vidrio mt-1 flex min-h-[30px] items-center gap-1.5 rounded-[9px] px-2 py-0.5 text-[0.8125rem] font-semibold text-acento-seleccion plegada:min-h-toque plegada:justify-center plegada:px-0 [@media(hover:hover)]:hover:bg-relleno-suave [@media(pointer:fine)]:plegada:min-h-8"
        >
          <Icono nombre="chevron-derecha" tamano={15} grosor={2.4} className="rotate-180" />
          <span className={OCULTO_PLEGADA}>Volver a {volver.etiqueta}</span>
        </EnlaceTransicion>
        <PartesConfiguracion marcado={marcado} cuentas={cuentas} mando={mando} />
      </>
    );
  } else if (vista.tipo === "inicio") {
    medio = (
      <>
        <Seccion
          titulo="Inicio"
          destinos={[
            {
              href: RUTA_INICIO_JEFE,
              etiqueta: "Tablero del servicio",
              icono: "casa",
              color: "azul",
            },
          ]}
          actual={marcado.split(/[?#]/)[0] === RUTA_INICIO_JEFE ? RUTA_INICIO_JEFE : null}
          mando={mando}
        />
        {/* Inicio lleva directo a los destinos de cada bloque (un clic a Hoy, Censo e Ingresar;
            y a Quirófano desde 0850). */}
        {BLOQUES.map((b) => (
          <Seccion
            key={b.clave}
            titulo={b.etiqueta}
            destinos={delPiso(b.destinos)}
            actual={pendiente ? destinoActivo(b.destinos, pendiente) : null}
            mando={mando}
          />
        ))}
        <BloquesPronto />
      </>
    );
  } else if (!esJefe && persona) {
    // Médicos de base, residentes y la computadora del piso: una sección por bloque, cada una con
    // lo que su rol tiene autorizado (decisión del jefe, 11 dic). Así entran a Quirófano y vuelven
    // a Piso desde la barra; el jefe cambia de bloque con su selector de arriba.
    medio = (
      <>
        {seccionesDelPersonal(persona.tipo).map(({ bloque, destinos }) => (
          <Seccion
            key={bloque.clave}
            titulo={bloque.etiqueta}
            destinos={delPiso(destinos)}
            actual={destinoActivo(destinos, marcado)}
            mando={mando}
          />
        ))}
      </>
    );
  } else {
    // Mientras carga quien no es jefe, /configuracion (su «Mi cuenta») muestra la barra del Piso.
    const bloque = vista.tipo === "bloque" ? vista.bloque : BLOQUE_DEL_PERSONAL;
    medio = (
      <Seccion
        titulo={bloque.etiqueta}
        destinos={delPiso(bloque.destinos)}
        actual={destinoActivo(bloque.destinos, marcado)}
        mando={mando}
      />
    );
  }

  const enConfiguracion = vista.tipo === "configuracion" && esJefe;

  return (
    <nav
      aria-label="Secciones"
      style={{ viewTransitionName: "barra-lateral" }}
      data-barra-lateral=""
      className={clases(
        "vidrio vidrio-pestanas esquina-continua fixed z-30 hidden w-(--ancho-barra-lateral) flex-col rounded-[1.375rem] px-2.5 pt-3 pb-2.5 md:flex",
        // Plegada: tira de íconos con filas de 48 px de ancho (≥ 44 px táctiles).
        "plegada:px-1.5",
        "transition-[width,padding] duration-(--duracion-media) ease-(--ease-salida)",
      )}
    >
      <div className="flex items-center gap-2.5 px-1.5 pb-1.5 plegada:justify-center plegada:px-0">
        <span
          aria-hidden="true"
          className="mosaico inline-flex size-[26px] shrink-0 items-center justify-center rounded-full text-[0.6875rem] font-bold plegada:hidden"
          style={{ "--mosaico": "var(--color-sistema-indigo)" } as CSSProperties}
        >
          {iniciales(servicio ?? NOMBRE_PRODUCTO)}
        </span>
        <span className={clases("flex min-w-0 flex-1 flex-col", OCULTO_PLEGADA)}>
          <b className="texto-sobre-vidrio line-clamp-2 text-[0.875rem]/[1.0625rem] font-bold tracking-[-0.02em] text-texto">
            {servicio ?? NOMBRE_PRODUCTO}
          </b>
          {/* Con el botón de plegar al lado ya no cabe «Datos de prueba · Jefatura» en un renglón:
              pasa al segundo en lugar de quedar en «…». */}
          <small className="texto-sobre-vidrio flex items-start gap-1 text-[0.75rem]/[1rem] text-texto-secundario">
            <Icono
              nombre="atencion"
              tamano={11}
              grosor={2.4}
              className="mt-[0.15625rem] shrink-0 text-amarillo-texto"
            />
            <span className="min-w-0">Datos de prueba{esJefe ? " · Jefatura" : ""}</span>
          </small>
        </span>
        <BotonPlegarBarra className="-my-1 -mr-1 plegada:m-0" />
      </div>

      <div className="-mx-1 flex min-h-0 flex-1 flex-col overflow-y-auto px-1 pb-1.5 [scrollbar-width:none]">
        {medio}
      </div>

      <div className="flex flex-col gap-0.5 pt-2 shadow-[inset_0_0.5px_0_var(--color-separador)]">
        {esJefe ? (
          <EnlaceTransicion
            href={RUTA_CONFIGURACION}
            transicion="pestana"
            aria-current={enConfiguracion ? "page" : undefined}
            aria-keyshortcuts={`Meta+${ATAJO_CONFIGURACION} Control+${ATAJO_CONFIGURACION}`}
            title={`Configuración (${mando}${ATAJO_CONFIGURACION})`}
            data-engrane
            className={clases(FILA, enConfiguracion ? FILA_ELEGIDA : FILA_NORMAL)}
          >
            <Icono
              nombre="engrane"
              tamano={15}
              className={enConfiguracion ? "text-acento-seleccion" : "text-texto-secundario"}
            />
            <span className={clases("min-w-0 flex-1 truncate", OCULTO_PLEGADA)}>Configuración</span>
            {contador ? (
              <span className={clases("inline-flex shrink-0 items-center", OCULTO_PLEGADA)}>
                {contador}
              </span>
            ) : null}
          </EnlaceTransicion>
        ) : null}
        {filaPersona ??
          (persona ? <FilaPersona persona={persona} rutaMiAcceso={rutaMiAcceso} /> : null)}
        {/* La marca no cabe en 60 px: plegada se quita (vuelve al desplegar). */}
        <MarcaAutoria lugar="lateral" className="plegada:hidden" />
      </div>
    </nav>
  );
}

/** Renglón de la persona al pie de la barra (con "Mi acceso" en un dispositivo propio). */
export function FilaPersona({
  persona,
  rutaMiAcceso = "/mi-acceso",
}: {
  persona: Pick<PersonaMarco, "nombre" | "rol" | "miAcceso" | "foto">;
  rutaMiAcceso?: string;
}) {
  const contenido = (
    <>
      <Avatar
        texto={iniciales(persona.nombre)}
        semilla={persona.nombre}
        tamano="chico"
        foto={persona.foto}
        className="size-[26px]! text-[0.6875rem]!"
      />
      <span className={clases("flex min-w-0 flex-1 flex-col", OCULTO_PLEGADA)}>
        <b className="texto-sobre-vidrio truncate text-[0.8125rem] font-semibold text-texto">
          {persona.nombre}
        </b>
        <span className="texto-sobre-vidrio truncate text-[0.78125rem] text-texto-secundario">
          {persona.rol}
        </span>
      </span>
    </>
  );
  const base =
    "flex items-center gap-[9px] rounded-[9px] px-2 pt-1.5 pb-0.5 plegada:justify-center plegada:gap-0 plegada:px-0";
  return persona.miAcceso ? (
    <EnlaceTransicion
      href={rutaMiAcceso}
      aria-label={`${persona.nombre}: Mi acceso`}
      title={`${persona.nombre} · ${persona.rol}`}
      className={clases(
        base,
        "pb-1.5 active:bg-relleno [@media(hover:hover)]:hover:bg-relleno-suave",
      )}
    >
      {contenido}
      <Icono
        nombre="candado"
        tamano={14}
        className="shrink-0 text-texto-secundario plegada:hidden"
      />
    </EnlaceTransicion>
  ) : (
    <div className={base} title={`${persona.nombre} · ${persona.rol}`}>
      {contenido}
    </div>
  );
}
