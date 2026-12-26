"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { clases, EnlaceTransicion, Icono, type NombreIcono } from "@/componentes/ui";
import { TextoCama } from "@/componentes/censo/TextoCama";
import { lugarDelPaciente } from "@/lib/dominio/pendientes-de-hoy";
import { textoPlegados, type GrupoDeTipo, type GrupoDeVista } from "@/lib/dominio/pendientes-vista";
import { RenglonPendiente } from "./RenglonPendiente";
import { useVista } from "./contexto-vista";

/** Ícono y color de cada grupo de «Por tipo». */
const ICONO_TIPO: Record<GrupoDeTipo, { icono: NombreIcono; clase: string }> = {
  preparacion: { icono: "bisturi", clase: "bg-relleno text-sistema-morado" },
  laboratorios: { icono: "matraz", clase: "bg-acento-suave text-acento" },
  imagen: { icono: "radiografia", clase: "bg-relleno text-sistema-cian" },
  valoraciones: { icono: "estetoscopio", clase: "bg-naranja-suave text-naranja-texto" },
  curacion: { icono: "vendaje", clase: "bg-verde-suave text-verde-texto" },
  otros: { icono: "portapapeles", clase: "bg-relleno text-texto-secundario" },
};

/** La cama (con su punto rojo si tiene algo prioritario) o el ícono del tipo. */
export function InsigniaGrupo({ g, chica = false }: { g: GrupoDeVista; chica?: boolean }) {
  if (g.tipo) {
    const t = ICONO_TIPO[g.tipo];
    return (
      <span
        aria-hidden="true"
        className={clases(
          "inline-flex shrink-0 items-center justify-center rounded-[10px]",
          chica ? "size-8" : "size-10",
          t.clase,
        )}
      >
        <Icono nombre={t.icono} tamano={chica ? 18 : 21} grosor={1.9} />
      </span>
    );
  }
  const lugar = g.paciente ? lugarDelPaciente(g.paciente) : "—";
  return (
    <span
      className={clases(
        "relative inline-flex shrink-0 items-center justify-center rounded-[10px] px-1.5 font-[family-name:var(--font-redondeada)] font-bold tabular-nums",
        chica ? "h-8 min-w-11" : "h-11 min-w-12",
        g.completo
          ? "bg-superficie text-verde-texto"
          : g.paciente?.grave
            ? "bg-rojo-suave text-rojo-texto"
            : "bg-acento-suave text-acento",
      )}
    >
      <TextoCama
        cama={lugar}
        tamanos={{
          normal: chica ? "text-[0.9375rem]" : "text-[1.0625rem]",
          media: "text-[12px]",
          chica: "text-[10px]",
        }}
      />
      {g.prioritario ? (
        <span
          title="Tiene algo prioritario"
          className="absolute -top-0.5 -right-0.5 size-2 rounded-full bg-rojo ring-2 ring-superficie"
        />
      ) : null}
    </span>
  );
}

/** «Ficha ›»: la ficha del paciente de la cama (no la de un egresado). */
export function EnlaceFicha({ g }: { g: GrupoDeVista }) {
  if (!g.paciente || g.paciente.egresado) return null;
  return (
    <EnlaceTransicion
      href={`/censo?paciente=${encodeURIComponent(g.paciente.estanciaId)}`}
      transicion="avanzar"
      data-abrir-ficha={g.paciente.estanciaId}
      aria-label={`Abrir la ficha de ${g.paciente.nombre}`}
      className="boton-resorte -mr-2 inline-flex size-11 shrink-0 items-center justify-center rounded-full text-texto-terciario hover:text-acento"
    >
      <Icono nombre="chevron-derecha" tamano={18} grosor={2.4} />
    </EnlaceTransicion>
  );
}

/** «2 de 6» con su barrita, o «Completo» en verde. */
export function AvanceGrupo({ g, className }: { g: GrupoDeVista; className?: string }) {
  const { hechos, total, porcentaje } = g.avance;
  return (
    <span
      className={clases(
        "flex shrink-0 flex-col items-end gap-1 text-pie tabular-nums",
        g.completo ? "font-semibold text-verde-texto" : "text-texto-secundario",
        className,
      )}
      aria-label={g.completo ? "Completo" : `${hechos} de ${total} hechos`}
    >
      <span aria-hidden="true">{g.completo ? "Completo" : `${hechos} de ${total}`}</span>
      <span aria-hidden="true" className="h-1 w-13 overflow-hidden rounded-full bg-relleno">
        <span
          className={clases(
            "block h-full rounded-full transition-[width] duration-(--duracion-media) ease-out",
            g.completo ? "bg-verde" : "bg-acento-solido",
          )}
          style={{ width: `${porcentaje}%` }}
        />
      </span>
    </span>
  );
}

/** Lo que va bajo el nombre: el detalle del paciente o las camas del tipo. */
export function DetalleGrupo({ g }: { g: GrupoDeVista }) {
  const v = useVista();
  if (g.tipo) return <>{`${g.camas.length === 1 ? "Cama" : "Camas"} ${g.camas.join(", ")}`}</>;
  return <>{g.paciente ? (v.detalleDe(g.paciente.estanciaId) ?? "") : ""}</>;
}

/**
 * Encabezado de un grupo. Con `alPlegar` es un botón (plegar / desplegar) con su chevrón; sin él,
 * un encabezado fijo (carrusel del celular, panel del iPad). El nombre se lee completo, en los
 * renglones que ocupe; con letra muy grande, el avance baja a su propio renglón.
 */
export function CabeceraGrupo({
  g,
  abierto = true,
  alPlegar,
  chica = false,
  extra,
}: {
  g: GrupoDeVista;
  abierto?: boolean;
  alPlegar?: () => void;
  chica?: boolean;
  extra?: ReactNode;
}) {
  const contenido = (
    <>
      <InsigniaGrupo g={g} chica={chica} />
      <span className="min-w-0 flex-1 text-left @max-[17rem]/grupo:basis-[calc(100%-4rem)]">
        <b
          data-nombre-grupo=""
          className={clases(
            "block font-semibold text-pretty wrap-anywhere text-texto",
            chica ? "text-subencabezado" : "text-cuerpo",
          )}
        >
          {g.titulo}
        </b>
        <span className="block truncate text-pie text-texto-secundario">
          <DetalleGrupo g={g} />
        </span>
      </span>
      <AvanceGrupo g={g} className="@max-[17rem]/grupo:mr-auto @max-[17rem]/grupo:items-start" />
      {extra}
    </>
  );
  const clase = clases(
    "@container/grupo block w-full border-b-[0.5px] border-separador",
    g.completo && "bg-verde-suave",
  );
  const fila = clases(
    "flex items-center gap-2.5 @max-[17rem]/grupo:flex-wrap",
    chica ? "min-h-13 px-3 py-2" : "min-h-[4.5rem] px-4 py-3",
  );
  if (!alPlegar)
    return (
      <div className={clase}>
        <div className={fila}>{contenido}</div>
      </div>
    );
  return (
    <button
      type="button"
      onClick={alPlegar}
      aria-expanded={abierto}
      data-plegar-grupo={g.clave}
      className={clases(
        clase,
        "boton-resorte text-left",
        !abierto && "border-b-0",
        !g.completo && "hover:bg-superficie-hundida",
      )}
    >
      <span className={fila}>
        {contenido}
        <Icono
          nombre="chevron-abajo"
          tamano={16}
          grosor={2.6}
          className={clases(
            "shrink-0 text-texto-terciario transition-transform duration-(--duracion-rapida)",
            !abierto && "-rotate-90",
          )}
        />
      </span>
    </button>
  );
}

/**
 * Lo de adentro de un grupo: lo que falta arriba (o «Todo hecho») y, al pie, «N hechos · N ya no
 * aplica», que despliega lo cerrado. `deslizable` (escritorio): lo de arriba se desplaza dentro de
 * la tarjeta, con un degradado cuando hay más, y el renglón de hechos se queda al pie.
 */
export function CuerpoGrupo({
  g,
  conPaciente = false,
  deslizable = false,
  activo,
  alElegir,
}: {
  g: GrupoDeVista;
  conPaciente?: boolean;
  deslizable?: boolean;
  activo?: string | null;
  alElegir?: (id: string) => void;
}) {
  const v = useVista();
  const [cerradosAbiertos, setCerradosAbiertos] = useState(false);
  const plegados = textoPlegados(g);
  const lista = (ps: GrupoDeVista["abiertos"], cerrados = false) => (
    <ul
      role="list"
      className={clases(
        "list-none pl-0",
        v.disposicion === "escritorio"
          ? "flex flex-col gap-px"
          : "divide-y-[0.5px] divide-separador",
        cerrados && "border-t-[0.5px] border-separador",
      )}
      data-cerrados={cerrados ? "" : undefined}
    >
      {ps.map((p) => (
        <RenglonPendiente
          key={p.pedidoId}
          p={p}
          conPaciente={conPaciente}
          activo={activo === p.id}
          alElegir={alElegir}
        />
      ))}
    </ul>
  );
  const arriba = g.abiertos.length ? (
    lista(g.abiertos)
  ) : (
    <p
      className={clases(
        "flex items-center justify-center gap-1.5 px-4 py-6 text-subencabezado font-medium",
        g.completo ? "text-verde-texto" : "text-texto-secundario",
        deslizable && !cerradosAbiertos && "flex-1",
      )}
      data-todo-hecho=""
    >
      {g.completo ? (
        <>
          <Icono nombre="cheque" tamano={16} grosor={2.6} />
          Todo hecho
        </>
      ) : (
        "Nada por hacer"
      )}
    </p>
  );
  const cerrados = cerradosAbiertos && g.cerrados.length ? lista(g.cerrados, true) : null;
  const pie = plegados ? (
    <button
      type="button"
      onClick={() => setCerradosAbiertos((x) => !x)}
      aria-expanded={cerradosAbiertos}
      data-plegados=""
      className={clases(
        "boton-resorte flex w-full shrink-0 items-center gap-2 border-t-[0.5px] border-separador text-left text-pie text-texto-secundario",
        deslizable ? "min-h-9 px-3" : "min-h-12 px-4",
      )}
    >
      <span className="flex-1">
        {g.hechos ? <span className="text-verde-texto">{plegados.split(" · ")[0]}</span> : null}
        {g.hechos && g.noAplica ? " · " : ""}
        {g.noAplica ? `${g.noAplica} ya no aplica` : ""}
      </span>
      <Icono
        nombre="chevron-derecha"
        tamano={14}
        grosor={2.4}
        className={clases(
          "text-texto-terciario transition-transform duration-(--duracion-rapida)",
          cerradosAbiertos && "rotate-90",
        )}
      />
    </button>
  ) : null;

  if (!deslizable)
    return (
      <>
        {arriba}
        {pie}
        {cerrados}
      </>
    );
  return (
    <>
      <Deslizable desplazarA={cerradosAbiertos}>
        {arriba}
        {cerrados}
      </Deslizable>
      {pie}
    </>
  );
}

/** Desplazamiento dentro de la tarjeta, con un degradado al pie cuando hay más abajo. */
function Deslizable({ children, desplazarA }: { children: ReactNode; desplazarA: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  const [hayMas, setHayMas] = useState(false);
  const medir = useCallback(() => {
    const d = ref.current;
    if (d) setHayMas(d.scrollHeight - d.scrollTop - d.clientHeight > 8);
  }, []);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    medir();
    const o = new ResizeObserver(medir);
    o.observe(d);
    for (const h of Array.from(d.children)) o.observe(h);
    return () => o.disconnect();
  }, [medir, children]);
  useEffect(() => {
    const d = ref.current;
    const c = d?.querySelector("[data-cerrados]");
    if (!d || !desplazarA || !(c instanceof HTMLElement)) return;
    const quieto = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    d.scrollTo({ top: Math.max(0, c.offsetTop - 8), behavior: quieto ? "auto" : "smooth" });
  }, [desplazarA]);
  return (
    <div
      ref={ref}
      onScroll={medir}
      data-deslizable=""
      className="relative flex min-h-0 flex-1 flex-col overflow-x-hidden overflow-y-auto overscroll-contain px-1 pt-1 pb-1.5 [scrollbar-width:thin]"
    >
      {children}
      <div
        aria-hidden="true"
        className={clases(
          "pointer-events-none sticky -bottom-1.5 -mt-8 h-8 shrink-0 bg-linear-to-b from-transparent to-superficie to-85% transition-opacity duration-(--duracion-rapida)",
          hayMas ? "opacity-100" : "opacity-0",
        )}
      />
    </div>
  );
}
