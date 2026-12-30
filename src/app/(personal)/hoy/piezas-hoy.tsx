"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import {
  anotarReanudar,
  clases,
  EnlaceTransicion,
  Icono,
  IconoRecuadro,
  leerBorradores,
  type ColorSistema,
  type NombreIcono,
} from "@/componentes/ui";
import { borradoresVisibles, espacioIngreso } from "@/componentes/censo/ingreso/borrador-ingreso";
import type { PacienteDelCenso } from "@/lib/datos/censo";
import type { BorradorAMedias, TarjetaAhora } from "@/lib/dominio/hoy/ahora";
import { buscarPacientes } from "@/lib/dominio/hoy/piso";
import { camaAjena, formatoDiagnostico } from "@/lib/dominio/censo";
import { CajaCama, fechaCorta, hora } from "../_piso/piezas";
import { SinToquesDePaso } from "../_piso/recien-movido";
import {
  motivoDeSuspension,
  textoReprogramada,
  type SuspensionDelPiso,
} from "@/lib/dominio/hoy/tablero";
import { acusarEntregaAccion } from "@/app/(personal)/censo/[estancia]/acciones-salidas";
import { siFallaLaAccion } from "@/lib/navegacion/acciones";
import { RUTA_ENTREGA_POR_RECIBIR } from "@/lib/dominio/entrega";

// ── Sección ────────────────────────────────────────────────────────────────────
export function Seccion({
  titulo,
  aparte,
  clave,
  id,
  children,
  className,
}: {
  titulo: string;
  aparte?: ReactNode;
  clave: string;
  id?: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section
      id={id}
      data-seccion={clave}
      aria-label={titulo}
      className={clases("flex min-w-0 scroll-mt-4 flex-col gap-2.5 lg:gap-2", className)}
    >
      <h2 className="flex flex-wrap items-baseline gap-x-2 px-1 text-titulo-3 font-bold text-texto lg:text-encabezado">
        {titulo}
        {aparte ? (
          <span className="text-pie font-normal text-texto-secundario">{aparte}</span>
        ) : null}
      </h2>
      {children}
    </section>
  );
}

export const TARJETA = "esquina-continua min-w-0 rounded-grupo bg-superficie";

/** «Recibido» (0330): un toque, sin salir de Hoy; la base dice quién puede y hasta cuándo. */
function useRecibir() {
  const router = useRouter();
  const [recibiendo, setRecibiendo] = useState(false);
  const [errorRecibir, setErrorRecibir] = useState<string | null>(null);
  async function recibir(entregaId: string) {
    if (recibiendo) return;
    setRecibiendo(true);
    setErrorRecibir(null);
    const r = await acusarEntregaAccion(entregaId).catch(siFallaLaAccion(() => null));
    if (r?.ok) {
      router.refresh();
      return;
    }
    setRecibiendo(false);
    setErrorRecibir(r?.error ?? "No hubo conexión. Toca «Recibido» de nuevo.");
    if (r?.codigo === "regla") router.refresh();
  }
  return { recibiendo, errorRecibir, recibir };
}

/**
 * La entrega tardía de la guardia anterior, en «Requiere atención» (1403): mientras «Ahora» dice que
 * toca entregar la propia, se lee o se recibe desde aquí.
 */
export function AccionesPorRecibir({ entregaId }: { entregaId: string }) {
  const { recibiendo, errorRecibir, recibir } = useRecibir();
  const clase =
    "boton-resorte inline-flex h-9 items-center gap-1.5 rounded-full bg-acento-suave px-3.5 text-subencabezado font-semibold text-acento lg:h-7 lg:text-pie";
  return (
    <>
      <button
        type="button"
        data-recibido=""
        disabled={recibiendo}
        aria-busy={recibiendo || undefined}
        onClick={() => void recibir(entregaId)}
        className={clase}
      >
        <Icono nombre="cheque" tamano={15} grosor={2.4} />
        {recibiendo ? "Guardando…" : "Recibido"}
      </button>
      <EnlaceTransicion href={RUTA_ENTREGA_POR_RECIBIR} transicion="presentar" className={clase}>
        Ver la entrega
      </EnlaceTransicion>
      {errorRecibir ? (
        <span role="alert" className="w-full text-subencabezado text-rojo-texto lg:text-pie">
          {errorRecibir}
        </span>
      ) : null}
    </>
  );
}

// ── Tarjeta «Ahora» ────────────────────────────────────────────────────────────
/**
 * La única tarjeta que manda en Hoy: un botón relleno con lo que sigue (escalera de
 * `tarjetaAhora`). Lo demás de la pantalla informa.
 */
export function TarjetaAhoraVista({
  t,
  alAbrirFicha,
  alAbrirLista,
  suave,
}: {
  t: TarjetaAhora;
  alAbrirFicha: (estanciaId: string) => void;
  /** Abre una lista de Resumen de piso (lo atorado del jefe). */
  alAbrirLista?: (clave: string) => void;
  /**
   * El botón no se rellena: el jefe la ve en lectura (su acción principal está en el tablero) y el
   * residente con pendientes ya tiene el suyo en «Ir a Pendientes».
   */
  suave?: boolean;
}) {
  // Nunca un botón que no hace nada: una lista sin quien la abra no se ofrece.
  const b = t.boton?.destino.tipo === "lista" && !alAbrirLista ? null : t.boton;
  const { recibiendo, errorRecibir, recibir } = useRecibir();
  const claseBoton = clases(
    "boton-resorte inline-flex h-11 shrink-0 items-center justify-center gap-1.5 rounded-full px-5 lg:self-start lg:min-w-40 xl:self-auto text-encabezado font-semibold lg:h-9 lg:px-4 lg:text-subencabezado",
    suave ? "bg-acento-suave text-acento" : "bg-acento-solido text-sobre-acento",
  );
  const icono: NombreIcono =
    t.escalon === "entrega"
      ? "portapapeles"
      : t.escalon === "a_medias"
        ? "lapiz"
        : t.escalon === "mis_pacientes"
          ? "personas"
          : t.escalon === "atorado"
            ? "reloj"
            : t.escalon === "al_corriente"
              ? "cheque"
              : "bandera";
  return (
    <section
      data-ahora={t.escalon}
      aria-label={t.rotulo}
      className={clases(
        TARJETA,
        "flex flex-col gap-3 px-4 py-3.5 lg:py-3 xl:flex-row xl:items-center xl:gap-4 xl:py-2.5",
      )}
    >
      <div className="flex min-w-0 flex-1 items-start gap-3">
        <IconoRecuadro
          icono={icono}
          color={t.escalon === "al_corriente" ? "verde" : "azul"}
          className="mt-0.5"
        />
        <div className="flex min-w-0 flex-col">
          <span className="text-pie font-semibold text-texto-secundario">{t.rotulo}</span>
          <span className="text-encabezado font-semibold text-texto text-pretty">{t.titulo}</span>
          {t.detalle ? (
            <span className="text-subencabezado text-texto-secundario">{t.detalle}</span>
          ) : null}
          {errorRecibir ? (
            <span role="alert" className="text-subencabezado text-rojo-texto">
              {errorRecibir}
            </span>
          ) : null}
        </div>
      </div>
      {b ? (
        b.destino.tipo === "mis_pacientes" ? (
          // El censo con «Mis pacientes» puesto (e4): solo un indicador en la URL, ningún id.
          <EnlaceTransicion href="/censo?mios=1" transicion="pestana" className={claseBoton}>
            {b.texto}
          </EnlaceTransicion>
        ) : b.destino.tipo === "recibir" ? (
          <button
            type="button"
            data-recibido=""
            className={claseBoton}
            disabled={recibiendo}
            aria-busy={recibiendo || undefined}
            onClick={() => b.destino.tipo === "recibir" && recibir(b.destino.entregaId)}
          >
            {recibiendo ? "Guardando…" : b.texto}
          </button>
        ) : b.destino.tipo === "ruta" ? (
          <EnlaceTransicion
            href={b.destino.href}
            transicion="presentar"
            onClick={() => {
              const r = b.destino.tipo === "ruta" ? b.destino.reanudar : null;
              if (r) anotarReanudar(r.ruta, r.id);
            }}
            className={claseBoton}
          >
            {b.texto}
          </EnlaceTransicion>
        ) : (
          <button
            type="button"
            className={claseBoton}
            data-destino={b.destino.tipo}
            onClick={() => {
              const d = b.destino;
              if (d.tipo === "ficha") alAbrirFicha(d.estanciaId);
              else if (d.tipo === "lista") alAbrirLista?.(d.clave);
            }}
          >
            {b.texto}
          </button>
        )
      ) : null}
    </section>
  );
}

// ── Lo dejado a medias en este aparato ─────────────────────────────────────────
/** Versión de los borradores de los embudos de salida (EmbudoPasos, VERSION_BORRADOR_SALIDA). */
const VERSION_SALIDAS = 1;

/**
 * El borrador más reciente de quien mira en ESTE aparato (sessionStorage): el ingreso o un embudo
 * de salida. Solo se lee en el navegador (después de hidratar).
 */
export function useBorradorAMedias(personalId: string | null): BorradorAMedias | null {
  const [b, setB] = useState<BorradorAMedias | null>(null);
  useEffect(() => {
    const candidatos: BorradorAMedias[] = [];
    for (const x of borradoresVisibles(espacioIngreso(personalId))) {
      candidatos.push({
        titulo: "Ingreso a medias",
        detalle: x.detalle,
        href: `/censo/ingresar?retomar=${encodeURIComponent(x.id)}`,
        actualizado: x.actualizado,
      });
    }
    for (const x of leerBorradores(`salidas:${personalId ?? "jefe"}`, VERSION_SALIDAS)) {
      const i = x.id.indexOf(":");
      const clave = x.id.slice(0, i);
      const estancia = x.id.slice(i + 1);
      if (!/^[a-z-]+$/.test(clave) || !/^[0-9a-f-]{36}$/i.test(estancia)) continue;
      const ruta = `/censo/${estancia}/${clave}`;
      candidatos.push({
        titulo: `${x.titulo.replace(/^Borrador · /, "")} a medias`,
        detalle: x.detalle,
        href: ruta,
        reanudar: { ruta, id: x.id },
        actualizado: x.actualizado,
      });
    }
    candidatos.sort((a, c) => c.actualizado - a.actualizado);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- sessionStorage solo existe en el navegador
    setB(candidatos[0] ?? null);
  }, [personalId]);
  return b;
}

// ── Buscador de paciente ───────────────────────────────────────────────────────
const AYUDA_LARGA = "Buscar paciente: nombre, NSS o cama";
/**
 * Nombre, NSS o cama; los resultados salen justo debajo del campo (arriba de la pantalla, sobre el
 * teclado) y un toque abre la ficha.
 */
export function BuscadorPaciente({
  pacientes,
  alElegir,
  className,
}: {
  pacientes: readonly PacienteDelCenso[];
  alElegir: (estanciaId: string) => void;
  className?: string;
}) {
  const [q, setQ] = useState("");
  const [abierto, setAbierto] = useState(false);
  const caja = useRef<HTMLDivElement>(null);
  // Si el campo se angosta (escritorio, cuando el encabezado no cabe), la ayuda corta: nunca cortada.
  const campo = useRef<HTMLInputElement>(null);
  const [corto, setCorto] = useState(false);
  useEffect(() => {
    const el = campo.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const lienzo = document.createElement("canvas").getContext("2d");
    const medir = () => {
      const st = getComputedStyle(el);
      const libre = el.clientWidth - parseFloat(st.paddingLeft) - parseFloat(st.paddingRight);
      if (!lienzo || libre <= 0) return;
      lienzo.font = `${st.fontWeight} ${st.fontSize} ${st.fontFamily}`;
      setCorto(lienzo.measureText(AYUDA_LARGA).width > libre);
    };
    const ro = new ResizeObserver(medir);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const resultados = buscarPacientes(pacientes, q);
  const mostrar = abierto && q.trim() !== "";
  useEffect(() => {
    if (!abierto) return;
    const fuera = (e: PointerEvent) => {
      if (!caja.current?.contains(e.target as Node)) setAbierto(false);
    };
    document.addEventListener("pointerdown", fuera);
    return () => document.removeEventListener("pointerdown", fuera);
  }, [abierto]);
  const elegir = (id: string) => {
    setQ("");
    setAbierto(false);
    (document.activeElement as HTMLElement | null)?.blur?.();
    alElegir(id);
  };
  return (
    <div
      ref={caja}
      role="search"
      data-buscador-paciente=""
      className={clases("relative", className)}
    >
      <label className="relative flex h-10 items-center rounded-full bg-relleno lg:h-9">
        <span className="sr-only">Buscar paciente por nombre, NSS o cama</span>
        <Icono
          nombre="lupa"
          tamano={17}
          grosor={2.3}
          className="pointer-events-none absolute left-3 text-texto-secundario"
        />
        <input
          type="search"
          enterKeyHint="search"
          autoComplete="off"
          value={q}
          ref={campo}
          placeholder={corto ? "Buscar paciente" : AYUDA_LARGA}
          onChange={(e) => {
            setQ(e.currentTarget.value);
            setAbierto(true);
          }}
          onFocus={(e) => {
            setAbierto(true);
            // En el teléfono el campo sube arriba: los resultados quedan sobre el teclado.
            if (window.matchMedia("(max-width: 1023px)").matches)
              e.currentTarget.scrollIntoView({ block: "start", behavior: "smooth" });
          }}
          onKeyDown={(e) => {
            if (e.key === "Escape") {
              setQ("");
              e.currentTarget.blur();
              setAbierto(false);
            } else if (e.key === "Enter" && resultados[0]) {
              elegir(resultados[0].estancia_id);
            }
          }}
          className="h-full w-full min-w-0 scroll-mt-28 rounded-full bg-transparent pr-3 pl-9 text-cuerpo text-texto outline-none placeholder:text-texto-secundario lg:pr-2 lg:text-subencabezado"
        />
      </label>
      {mostrar ? (
        <div
          data-resultados-busqueda=""
          className="esquina-continua absolute inset-x-0 top-full z-30 mt-1.5 max-h-[45dvh] overflow-y-auto rounded-grupo bg-superficie shadow-[0_12px_32px_-12px_rgb(0_0_0/0.35),0_0_0_0.5px_var(--color-separador)]"
        >
          {resultados.length === 0 ? (
            <p className="px-4 py-3 text-subencabezado text-texto-secundario">
              Nadie coincide con «{q.trim()}».
            </p>
          ) : (
            <SinToquesDePaso datos={pacientes}>
              <ul role="list" className="flex list-none flex-col pl-0">
                {resultados.map((p) => (
                  <li key={p.estancia_id}>
                    <button
                      type="button"
                      onClick={() => elegir(p.estancia_id)}
                      className="flex w-full items-center gap-3 px-3 py-2 text-left [@media(hover:hover)]:hover:bg-relleno"
                    >
                      <CajaCama
                        cama={p.cama}
                        ajena={camaAjena(p)}
                        fuera={!!p.fuera}
                        espera={p.espera_cama}
                        tamano="chico"
                      />
                      <span className="flex min-w-0 flex-col">
                        <span className="truncate text-encabezado font-semibold text-texto">
                          {p.paciente.nombre}
                        </span>
                        <span className="truncate text-pie text-texto-secundario">
                          {[
                            p.paciente.nss ? `NSS ${p.paciente.nss}` : null,
                            formatoDiagnostico(p.diagnostico),
                          ]
                            .filter(Boolean)
                            .join(" · ")}
                        </span>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </SinToquesDePaso>
          )}
        </div>
      ) : null}
    </div>
  );
}

// ── Renglón de «Requiere atención» ─────────────────────────────────────────────
export function RenglonAtencion({
  icono,
  color,
  titulo,
  tono,
  detalle,
  acciones,
  alTocar,
  clave,
  etiqueta,
  urgente,
}: {
  /** Nombre accesible del renglón tocable («Pacientes graves: 2»). */
  etiqueta?: string;
  icono: NombreIcono;
  color: ColorSistema;
  titulo: ReactNode;
  /** Solo lo que pide una acción lleva color en el título (presupuesto de color). */
  tono?: "rojo" | "naranja" | null;
  detalle?: ReactNode;
  acciones?: ReactNode;
  alTocar?: () => void;
  clave: string;
  /** Cuenta como urgente en la línea de la sección (S1): su título plegado va en rojo. */
  urgente?: boolean;
}) {
  const cuerpo = (
    <>
      <IconoRecuadro
        icono={icono}
        color={color}
        className="mt-0.5 lg:size-6! lg:rounded-[7px]! lg:[&_svg]:size-3.5"
      />
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span
          className={clases(
            "text-encabezado font-semibold lg:text-subencabezado",
            tono === "rojo"
              ? "text-rojo-texto"
              : tono === "naranja"
                ? "text-naranja-texto"
                : "text-texto",
          )}
        >
          {titulo}
        </span>
        {detalle ? (
          <span className="text-subencabezado text-texto-secundario lg:text-pie">{detalle}</span>
        ) : null}
      </span>
      {alTocar && !acciones ? (
        <Icono
          nombre="chevron-derecha"
          tamano={14}
          grosor={2.4}
          className="mt-1 shrink-0 text-texto-terciario"
        />
      ) : null}
    </>
  );
  return (
    <li
      data-atencion={clave}
      data-urgente={urgente ? "" : undefined}
      className="relative flex flex-col px-3.5 py-3 after:absolute after:right-0 after:bottom-0 after:left-3.5 after:h-px after:bg-separador after:content-[''] last:after:hidden lg:px-3 lg:py-1.5"
    >
      {alTocar ? (
        <button
          type="button"
          onClick={alTocar}
          aria-label={etiqueta}
          className="flex w-full items-start gap-3 text-left"
        >
          {cuerpo}
        </button>
      ) : (
        <div className="flex items-start gap-3">{cuerpo}</div>
      )}
      {acciones ? (
        <div className="mt-2 flex flex-wrap gap-1.5 pl-[42px] lg:mt-1 lg:pl-9">{acciones}</div>
      ) : null}
    </li>
  );
}

// ── Cirugía suspendida o cancelada (bloque de Quirófano) ─────────────────────────
/**
 * Una cirugía del día que se suspendió o canceló: sigue en su día, atenuada (nombre y
 * procedimiento con un tachado ligero) y con su etiqueta, el motivo completo (pasa a otro renglón,
 * nunca se corta), el día al que se reprogramó si ya, y quién y cuándo en tercer plano. Abre la
 * ficha como los demás renglones; sin acciones (suspender y reprogramar son de Quirófano).
 */
export function RenglonSuspendida({
  s,
  cama,
  hoy,
  alAbrir,
}: {
  s: SuspensionDelPiso;
  /** La cama como la escriben los demás renglones («302», «URG»). */
  cama: string;
  /** El día de la lectura (AAAA-MM-DD). */
  hoy: string;
  alAbrir: () => void;
}) {
  const reprogramada = textoReprogramada(s, hoy);
  const quien = [s.por, `${fechaCorta(s.registradaEn)} ${hora(s.registradaEn)}`]
    .filter(Boolean)
    .join(" · ");
  return (
    <button
      type="button"
      data-suspendida={s.tipo}
      data-estancia={s.estanciaId}
      onClick={alAbrir}
      className="flex min-w-0 flex-col text-left text-subencabezado text-texto-secundario lg:text-pie"
    >
      <span className="min-w-0">
        <b className="mr-1.5 font-bold text-texto-secundario tabular-nums">{cama}</b>
        <span className="line-through decoration-texto-terciario decoration-1">
          {s.nombre}
          {s.procedimiento ? ` · ${s.procedimiento}` : null}
        </span>{" "}
        <span
          className={clases(
            "ml-0.5 inline-block rounded-full px-1.5 align-[1px] text-[11px] leading-[17px] font-semibold whitespace-nowrap",
            s.tipo === "suspendida"
              ? "bg-naranja-suave text-naranja-texto"
              : "bg-relleno text-texto-secundario",
          )}
        >
          {s.tipo === "suspendida" ? "Suspendida" : "Cancelada"}
        </span>
      </span>
      <span data-motivo="" className="block text-texto">
        {motivoDeSuspension(s)}
        {reprogramada ? (
          <span data-reprogramada="" className="font-semibold text-acento">
            {" "}
            {reprogramada}
          </span>
        ) : null}
      </span>
      <span className="block text-pie text-texto-terciario lg:text-[11.5px]">{quien}</span>
    </button>
  );
}
