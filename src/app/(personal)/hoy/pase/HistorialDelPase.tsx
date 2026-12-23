"use client";

/**
 * Historial del internamiento en el pase (p16; maqueta aprobada). Reemplaza «Lo último» (que traía
 * hasta 10 hechos de 14 días, resumidos): TODO el internamiento, por día (lo más reciente arriba),
 * desplazable y con filtros por tipo. Cada entrada se abre con quién, cuándo, la nota, el resultado
 * y sus fotos (que se amplían en el visor único de siempre); a lo cerrado se le agrega evidencia y
 * lo recién hecho se deshace con las reglas de la base (quien lo cerró, 10 minutos).
 *
 * En la computadora va en un panel fijo a la derecha de la tarjeta (Variante 1); en el teléfono y el
 * iPad, en la pestaña «Historial». La base lo da completo y por páginas (1001,
 * `app.historial_de_estancia`): al llegar al final de lo cargado se pide la página que sigue. Lo
 * ocurrido después del último pase lleva un punto azul.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { Boton, clases, FilaLista, Icono, Lista, Modal, type NombreIcono } from "@/componentes/ui";
import { VisorFotos } from "@/componentes/censo/fotos/Galeria";
import { ProveedorImagenes } from "@/componentes/censo/fotos/imagenes";
import { textoAdjunto, textoPendiente, type RenglonHistorial } from "@/lib/dominio/censo";
import { cuadrosDeFotos } from "@/lib/dominio/evolucion-fotos";
import type { ClaveParametro } from "@/lib/dominio/historico-labs";
import {
  armarHistorialPase,
  cuentasPorFiltro,
  filtrarHistorial,
  FILTROS_HISTORIAL,
  type EntradaHistorial,
  type FiltroHistorial,
  type TipoEntrada,
} from "@/lib/dominio/pase/historial";
import type { PacienteDelCenso } from "@/lib/datos/censo";
import { diaDeGuardiaEn } from "@/lib/dominio/corte-guardia";
import { paredEnZona } from "@/lib/dominio/fechas";
import { usePiso } from "../../_piso/contexto";
import { DetallePendiente } from "../../_piso/HistorialPendientes";
import { HistoricoLaboratorios } from "../../_piso/HistoricoLaboratorios";
import { useHistorialCompleto } from "./datos-historial";
import { EstadoLectura } from "./ResultadosDelPase";

const ICONO: Record<TipoEntrada, NombreIcono> = {
  pend: "cheque",
  lab: "matraz",
  img: "radiografia",
  val: "estetoscopio",
  qx: "tijeras",
  mov: "cama",
};

const COLOR: Record<TipoEntrada, string> = {
  pend: "bg-acento-suave text-acento",
  lab: "bg-[color-mix(in_srgb,var(--color-sistema-morado)_16%,transparent)] text-sistema-morado",
  img: "bg-[color-mix(in_srgb,var(--color-sistema-cian)_18%,transparent)] text-sistema-cian",
  val: "bg-naranja-suave text-naranja-texto",
  qx: "bg-rojo-suave text-rojo-texto",
  mov: "bg-relleno text-texto-secundario",
};

const NOMBRE_TIPO: Record<TipoEntrada, string> = {
  pend: "Pendiente",
  lab: "Laboratorio",
  img: "Imagen o documento",
  val: "Valoración",
  qx: "Cirugía",
  mov: "Movimiento",
};

export function SeccionHistorial({
  estanciaId,
  paciente,
  cama,
  ingresoEn,
  actual,
  hoy,
  diaPared,
  zona,
  enPanel,
  alGrafica,
}: {
  estanciaId: string;
  paciente: string;
  cama: string | null;
  ingresoEn: string;
  actual: boolean;
  /** Día de guardia (para «hoy» de las fotos). */
  hoy: string;
  /** Día de pared de hoy en la zona de la unidad. */
  diaPared: string;
  zona: string | null;
  /** En el panel de la computadora (los días se quedan arriba al desplazar). */
  enPanel: boolean;
  alGrafica: (clave: ClaveParametro | null) => void;
}) {
  const piso = usePiso();
  const { historial, cargando, releer, cargarMas } = useHistorialCompleto(estanciaId);
  const [filtro, setFiltro] = useState<FiltroHistorial>("todo");
  const [abierta, setAbierta] = useState<EntradaHistorial | null>(null);
  const [visor, setVisor] = useState<string | null>(null);
  const dias = useMemo(
    () =>
      historial
        ? armarHistorialPase(historial.entradas, {
            ingresoEn: historial.meta?.ingresoEn ?? ingresoEn,
            zona,
            hoy: diaPared,
            config: historial.meta?.config,
            ultimoPase: historial.meta?.ultimoPase,
          })
        : [],
    [historial, ingresoEn, zona, diaPared],
  );
  // «Cargar más» al desplazarse: cuando el final de lo cargado entra a la vista (también con un
  // filtro que deja pocas entradas), se pide la página que sigue.
  const fin = useRef<HTMLDivElement>(null);
  const haySiguiente = Boolean(historial?.siguiente);
  const cargandoMas = historial?.cargandoMas ?? false;
  const conError = Boolean(historial?.error);
  useEffect(() => {
    const el = fin.current;
    if (!el || !actual || !haySiguiente || cargandoMas || conError) return;
    const o = new IntersectionObserver(
      (xs) => {
        if (xs.some((x) => x.isIntersecting)) cargarMas();
      },
      { rootMargin: "0px 0px 320px 0px" },
    );
    o.observe(el);
    return () => o.disconnect();
  }, [actual, haySiguiente, cargandoMas, conError, cargarMas]);
  const cuentas = useMemo(() => cuentasPorFiltro(dias), [dias]);
  const visibles = useMemo(() => filtrarHistorial(dias, filtro), [dias, filtro]);
  const sueltos = useMemo(
    () => dias.flatMap((d) => d.entradas.flatMap((e) => (e.adjunto ? [e.adjunto] : []))).reverse(),
    [dias],
  );
  const cuadros = useMemo(
    () =>
      cuadrosDeFotos(sueltos, { hoy, zona }).map((c) => ({
        ...c,
        arriba: textoAdjunto(c.adjunto),
      })),
    [sueltos, hoy, zona],
  );
  if (!historial || (!historial.meta && historial.error))
    return (
      <EstadoLectura
        cargando={cargando}
        error={historial?.error ?? null}
        alReintentar={releer}
        que="el historial"
      />
    );
  const total = cuentas.todo;
  const abrir = (e: EntradaHistorial) => {
    if (e.adjunto) setVisor(e.adjunto.id);
    else setAbierta(e);
  };
  return (
    <ProveedorImagenes activo={actual}>
      <div data-historial-pase="" className="flex min-w-0 flex-col">
        <div
          role="group"
          aria-label="Filtrar historial"
          data-filtros-historial=""
          className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pt-0.5 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        >
          {FILTROS_HISTORIAL.map((f) => (
            <button
              key={f.clave}
              type="button"
              tabIndex={actual ? 0 : -1}
              aria-pressed={filtro === f.clave}
              data-filtro-historial={f.clave}
              onClick={() => setFiltro(f.clave)}
              className={clases(
                "boton-resorte inline-flex min-h-8 shrink-0 items-center gap-1.5 rounded-full px-3 text-pie font-medium whitespace-nowrap",
                filtro === f.clave ? "bg-texto text-fondo" : "bg-relleno text-texto",
              )}
            >
              {f.etiqueta}
              <span
                className={clases(
                  "text-leyenda tabular-nums",
                  filtro === f.clave ? "opacity-70" : "text-texto-terciario",
                )}
              >
                {cuentas[f.clave]}
              </span>
            </button>
          ))}
        </div>
        {visibles.length === 0 ? (
          <p className="py-3 text-subencabezado text-texto-secundario">
            Nada de este tipo en el internamiento.
          </p>
        ) : null}
        {visibles.map((d) => (
          <section key={d.dia} aria-label={d.etiqueta} data-dia-historial={d.dia} className="mt-2">
            <h4
              className={clases(
                "flex items-baseline justify-between gap-2 bg-superficie py-1.5 text-subencabezado font-bold text-texto",
                enPanel && "sticky top-0 z-[1]",
              )}
            >
              {d.etiqueta}
              <span className="text-pie font-medium text-texto-terciario">
                día {d.numero}
                {d.ingreso ? " · ingreso" : ""}
                {d.cirugia ? " · cirugía" : ""}
              </span>
            </h4>
            <ul>
              {d.entradas.map((e, i) => (
                <li key={e.clave} className="relative">
                  {i < d.entradas.length - 1 ? (
                    <i
                      aria-hidden="true"
                      className="absolute top-10 -bottom-1 left-[15.5px] w-[1.5px] bg-separador"
                    />
                  ) : null}
                  <button
                    type="button"
                    tabIndex={actual ? 0 : -1}
                    data-entrada-historial={e.tipo}
                    onClick={() => abrir(e)}
                    className="grid w-full grid-cols-[32px_minmax(0,1fr)_auto] items-start gap-2.5 rounded-[10px] py-[7px] pr-1 text-left hover:bg-relleno"
                  >
                    <span
                      aria-hidden="true"
                      className={clases(
                        "relative inline-flex size-8 items-center justify-center rounded-[9px]",
                        COLOR[e.tipo],
                      )}
                    >
                      <Icono nombre={ICONO[e.tipo]} tamano={16} grosor={1.9} />
                    </span>
                    <span className="min-w-0">
                      <b
                        className={clases(
                          "block text-subencabezado leading-tight",
                          e.noAplica
                            ? "font-medium text-texto-secundario"
                            : "font-semibold text-texto",
                        )}
                      >
                        {e.titulo}
                      </b>
                      {e.detalle || e.fotos ? (
                        <small
                          className={clases(
                            "mt-px block text-pie leading-snug",
                            e.fuera ? "font-semibold text-rojo-texto" : "text-texto-secundario",
                          )}
                        >
                          {[
                            e.detalle,
                            e.fotos && !/foto/.test(e.detalle ?? "") && !e.adjunto
                              ? e.fotos === 1
                                ? "1 foto"
                                : `${e.fotos} fotos`
                              : null,
                          ]
                            .filter(Boolean)
                            .join(" · ")}
                        </small>
                      ) : null}
                      {e.por || e.pidio ? (
                        <small className="block truncate text-pie text-texto-terciario">
                          {[e.por, e.pidio && e.pidio !== e.por ? `pidió ${e.pidio}` : null]
                            .filter(Boolean)
                            .join(" · ")}
                        </small>
                      ) : null}
                    </span>
                    <span className="flex items-center gap-1 pt-0.5 text-pie text-texto-terciario tabular-nums">
                      {e.nuevo ? (
                        <i
                          aria-label="Nuevo desde el último pase"
                          data-entrada-nueva=""
                          className="size-2 rounded-full bg-sistema-azul"
                        />
                      ) : null}
                      {e.hora}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        ))}
        <div ref={fin} data-fin-historial="" className="mt-2 flex flex-col items-center gap-1.5">
          {haySiguiente ? (
            <Boton
              variante="plano"
              tamano="compacto"
              cargando={cargandoMas}
              onClick={cargarMas}
              data-cargar-mas-historial=""
            >
              {conError ? "Reintentar" : "Cargar más"}
            </Boton>
          ) : null}
          {conError && historial.meta ? (
            <p className="text-pie text-rojo-texto">{historial.error}</p>
          ) : null}
          <p className="text-center text-pie text-texto-terciario">
            {total} {total === 1 ? "registro" : "registros"}
            {haySiguiente ? " cargados" : ""} · {dias[0]?.numero ?? 1}{" "}
            {(dias[0]?.numero ?? 1) === 1 ? "día" : "días"} de estancia
            {cargando ? " · actualizando…" : ""}
          </p>
        </div>
      </div>
      <DetallePendiente
        r={abierta?.renglon ?? null}
        alCerrar={() => setAbierta(null)}
        estanciaId={estanciaId}
        paciente={paciente}
        alCambiar={releer}
        reloj={{ hoy, zona }}
        alAgregarEvidencia={(r: RenglonHistorial) =>
          piso.evidencia({
            pendienteId: r.id,
            estanciaId,
            tipo: r.tipo,
            texto: textoPendiente(r),
            paciente,
            conNota: piso.completa,
          })
        }
      />
      <HojaEntrada
        e={abierta && !abierta.renglon ? abierta : null}
        alCerrar={() => setAbierta(null)}
        paciente={paciente}
        cama={cama}
        alGrafica={(k) => {
          setAbierta(null);
          alGrafica(k);
        }}
      />
      <VisorFotos
        cuadros={cuadros}
        abierto={visor}
        alCerrar={() => setVisor(null)}
        alCambiar={setVisor}
        esJefe={piso.esJefe}
        alAnular={releer}
        nombre={`Estudios de ${paciente}`}
      />
    </ProveedorImagenes>
  );
}

/** El detalle de una toma, una cirugía o un movimiento. */
function HojaEntrada({
  e,
  alCerrar,
  paciente,
  cama,
  alGrafica,
}: {
  e: EntradaHistorial | null;
  alCerrar: () => void;
  paciente: string;
  cama: string | null;
  alGrafica: (clave: ClaveParametro | null) => void;
}) {
  return (
    <Modal
      abierto={e !== null}
      alCerrar={alCerrar}
      titulo={e?.titulo ?? ""}
      descripcion={`${e ? NOMBRE_TIPO[e.tipo] : ""} · ${cama ? `cama ${cama} · ` : ""}${paciente}`}
      tamano="chico"
      acciones={
        e?.toma ? (
          <Boton variante="tintado" icono="grafica" onClick={() => alGrafica(null)}>
            Ver gráfica
          </Boton>
        ) : undefined
      }
    >
      {e ? (
        <div className="flex flex-col gap-3 pb-1" data-hoja-entrada={e.tipo}>
          <Lista>
            <FilaLista
              titulo="Cuándo"
              valor={`${e.dia.split("-").reverse().join("/")} ${e.hora}`}
            />
            {e.por ? <FilaLista titulo={e.toma ? "Capturó" : "Quién"} valor={e.por} /> : null}
            {e.pidio ? <FilaLista titulo="Lo pidió" valor={e.pidio} /> : null}
            {e.detalle && !e.toma ? (
              <FilaLista
                titulo="Detalle"
                detalle={<span className="select-text">{e.detalle}</span>}
              />
            ) : null}
          </Lista>
          {e.toma ? (
            <Lista titulo="Valores">
              {e.toma.valores.map((v) => (
                <FilaLista
                  key={v.nombre}
                  titulo={v.nombre}
                  valor={
                    <span
                      className={clases(
                        "tabular-nums",
                        v.fuera ? "font-bold text-rojo-texto" : "text-texto",
                      )}
                      data-fuera={v.fuera ? "" : undefined}
                    >
                      {v.texto}
                    </span>
                  }
                />
              ))}
            </Lista>
          ) : null}
        </div>
      ) : null}
    </Modal>
  );
}

/**
 * El historial en el panel fijo de la derecha (computadora, Variante 1): se desplaza por dentro,
 * con los días arriba al desplazar. Las gráficas se abren aquí mismo.
 */
export function PanelHistorial({
  p,
  ahora,
  zona,
}: {
  p: PacienteDelCenso;
  ahora: string;
  zona: string | null;
}) {
  const [historico, setHistorico] = useState<ClaveParametro | null | false>(false);
  return (
    <aside
      aria-label={`Historial de ${p.paciente.nombre}`}
      data-panel-historial=""
      className="esquina-continua sticky top-[calc(var(--zona-superior)+1rem)] flex max-h-[calc(100dvh-var(--zona-superior)-2rem)] w-[clamp(17rem,30%,22rem)] shrink-0 flex-col self-start overflow-hidden rounded-[20px] bg-superficie lg:top-4 lg:max-h-[calc(100dvh-2rem)]"
    >
      <h2 className="shrink-0 px-4 pt-3.5 pb-1 text-encabezado font-bold text-texto">
        Historial del internamiento
      </h2>
      {/* Se enfoca con H (o Tab) y ↑ ↓ lo desplazan sin cambiar de paciente. */}
      <div
        tabIndex={0}
        data-caja-desplaza=""
        data-desplaza-historial=""
        className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 pb-3 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-acento-solido"
      >
        <SeccionHistorial
          estanciaId={p.estancia_id}
          paciente={p.paciente.nombre}
          cama={p.cama}
          ingresoEn={p.ingreso_en}
          actual
          hoy={diaDeGuardiaEn(ahora, zona)}
          diaPared={paredEnZona(new Date(ahora), zona).slice(0, 10)}
          zona={zona}
          enPanel
          alGrafica={setHistorico}
        />
      </div>
      {historico !== false ? (
        <HistoricoLaboratorios
          abierto
          alCerrar={() => setHistorico(false)}
          estanciaId={p.estancia_id}
          inicial={historico}
          paciente={{ nombre: p.paciente.nombre, cama: p.cama }}
        />
      ) : null}
    </aside>
  );
}
