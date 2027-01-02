"use client";

import { useMemo, useRef, useState, type ReactNode } from "react";
import {
  BarraBusqueda,
  clases,
  ControlSegmentado,
  EnlaceTransicion,
  Hoja,
  Icono,
  Pantalla,
} from "@/componentes/ui";
import type { CensoDelDia, PacienteDelCenso } from "@/lib/datos/censo";
import {
  faltanDelIngreso,
  PREGUNTA_DE_PENDIENTE,
  tituloPorCompletar,
  umbralEsperaCama,
  type PendienteAbierto,
} from "@/lib/dominio/censo";
import type { RolPase } from "@/lib/dominio/pase/pase";
import {
  conLoDelCenso,
  diaLargo,
  FILTROS_DE_LISTA,
  filtroInicialDeHoy,
  porCompletarPasa,
  textoGuardia,
  type FiltroDeHoy,
  type LecturaPendientesDeHoy,
  type PedidoDeHoy,
} from "@/lib/dominio/pendientes-de-hoy";
import {
  armarVistaPendientes,
  rotuloAvance,
  type Avance,
  type VistaPendientes,
} from "@/lib/dominio/pendientes-vista";
import {
  RUTA_MODO_UNO_POR_UNO,
  RUTA_PASE_VISITA,
  RUTA_RESUMEN_PISO,
} from "@/lib/navegacion/bloques";
import { ProveedorPiso, usePiso } from "../_piso/contexto";
import { IngresosPorCompletar } from "../_piso/IngresosPorCompletar";
import { CERRADO } from "@/lib/dominio/pendientera/esperados";
import { useSeAsienta } from "../_piso/se-asienta";
import { usePorPaciente } from "../_piso/por-paciente";
import { leerAparte } from "@/lib/navegacion/fila";
import { loDelCenso } from "@/lib/dominio/lo-del-censo";
import { Carrusel, ListaPorTipo } from "./vista/Celular";
import { DosPaneles } from "./vista/Ipad";
import { Tablero } from "./vista/Escritorio";
import { CabeceraGrupo, CuerpoGrupo } from "./vista/GrupoPendientes";
import { ImpresasJuntas } from "./vista/ImpresasJuntas";
import { DocumentosPendientes } from "./vista/DocumentosPendientes";
import {
  ProveedorVista,
  useDisposicion,
  type DelCenso,
  type Disposicion,
  type ValorVista,
} from "./vista/contexto-vista";

/**
 * Pendientes (p3; maqueta aprobada por Ángel, dic 2026): UNA lista para el jefe, el médico de base
 * y los residentes (`app.pendientes_del_servicio`, 0976), hecha para andar en piso. Barra de avance
 * de la guardia siempre a la vista; «Por cama» o «Por tipo de pendiente»; filtros Todos, Míos y
 * Prioritarios; lo hecho y lo que ya no aplica plegado al pie de cada grupo; los egresados aparte.
 *  - Celular: tarjetas por cama que se deslizan de izquierda a derecha (por tipo, lista plegable).
 *  - iPad: dos paneles (camas o tipos a la izquierda; lo elegido a la derecha) y buscador.
 *  - Escritorio: tablero de tarjetas de la misma altura, plegar todo y atajos de teclado.
 * Cada renglón (maqueta aprobada, 26 dic): el círculo completa con un toque, para los tres roles, y
 * tocar la tarjeta la abre ahí mismo con sus fotos, Foto y Asignar. Completar, deshacer, asignar y la
 * foto son los del piso (`piso.resolver`, `piso.asignar`, `piso.abrirCamaraDe`); la pantalla se pone al día sola (en vivo del MarcoPiso).
 */
interface PropsPendientesDeHoy {
  /** La lista; con censo, aquí se le junta lo que trae de cada pendiente (`conLoDelCenso`). */
  lectura: LecturaPendientesDeHoy | null;
  /** El censo del día: de ahí sale la acción de cada renglón abierto (null si no se pudo leer). */
  censo: CensoDelDia | null;
  rol: RolPase;
  esJefe: boolean;
  filtroPedido: string | null;
  /** Residente: puede volver al modo pendientes. */
  conModo: boolean;
}

const leer = (estancias: string[]) => leerAparte("pendientesPorPaciente", { estancias });

export function PendientesDeHoy(pagina: PropsPendientesDeHoy) {
  const { censo, resto } = usePorPaciente(pagina.censo, pagina.lectura, leer);
  const lectura = useMemo(
    () => (censo && resto ? conLoDelCenso(resto, loDelCenso(censo.pacientes)) : resto),
    [censo, resto],
  );
  const props = { ...pagina, censo, lectura };
  return (
    <ProveedorPiso
      configLabs={censo?.configLabs}
      esJefe={props.esJefe}
      rol={props.rol}
      pacientes={censo?.pacientes ?? []}
      versionCenso={censo?.generadoEn}
      versionDatos={props.lectura?.generadoEn ?? censo?.generadoEn}
      cuotaAdjuntos={
        censo
          ? {
              archivos: censo.config.adjuntos_max_por_estancia,
              mb: censo.config.adjuntos_mb_por_estancia,
            }
          : undefined
      }
      umbralAntiguedad={censo?.config.alerta_pendiente_horas}
      umbralFuera={censo?.config.fuera_alerta_horas}
      umbralEspera={censo ? umbralEsperaCama(censo.config) : undefined}
    >
      <Vista {...props} />
    </ProveedorPiso>
  );
}

/** «62 a · Fractura de radio distal izquierdo»: corto, para el encabezado de la cama. */
function detalleDelCenso(p: PacienteDelCenso): string {
  const dx = (p.diagnostico.texto ?? p.diagnostico.descripcion ?? "").trim();
  return [`${p.paciente.edad} a`, dx].filter(Boolean).join(" · ");
}

/** Lo leído, para saber si una lectura solo confirma lo que se completó aquí. */
const partesDe = (l: PropsPendientesDeHoy["lectura"]) =>
  Object.fromEntries([
    ["", JSON.stringify(l?.pacientes)],
    ...(l?.pedidos ?? []).flatMap(({ fotos, ...p }) => [
      [`p:${p.id}`, `${p.estado === "abierto" ? "" : CERRADO}${JSON.stringify(p)}`] as const,
      [`f:${p.id}`, `${fotos ?? 0}`] as const,
    ]),
  ]);

function Vista({ lectura, censo, rol, filtroPedido, conModo }: PropsPendientesDeHoy) {
  const piso = usePiso();
  const disp = useDisposicion();
  const [vista, setVista] = useState<VistaPendientes>("cama");
  const [busqueda, setBusqueda] = useState("");
  const [plegadas, setPlegadas] = useState<ReadonlySet<string>>(() => new Set());
  const [egresadosAbiertos, setEgresadosAbiertos] = useState(false);
  const [abierta, setAbierta] = useState<string | null>(null);
  const [filtro, setFiltro] = useState<FiltroDeHoy>(() =>
    filtroInicialDeHoy(
      rol,
      filtroPedido,
      lectura ? armarVistaPendientes(lectura).porFiltro.mios : 0,
    ),
  );

  // Lo completado con un toque se ve hecho en el acto (y cuenta en el avance) hasta la lectura nueva.
  const pedidos = useMemo<PedidoDeHoy[]>(
    () =>
      (lectura?.pedidos ?? []).map((p) => {
        // Una pregunta con sus opciones abiertas se queda en su lugar, aunque ya se haya contestado.
        const pregunta = PREGUNTA_DE_PENDIENTE[p.tipo];
        if (pregunta && piso.antecedentes.abierta(p.estanciaId, pregunta))
          return p.estado === "resuelto" ? { ...p, estado: "abierto" } : p;
        return p.estado === "abierto" && piso.oculto(p.id)
          ? { ...p, estado: "resuelto", decision: "hecho", cerradoEn: lectura!.generadoEn }
          : p;
      }),
    [lectura, piso],
  );
  const raiz = useRef<HTMLDivElement>(null);
  const { enSuLugar, props: asentada } = useSeAsienta(
    raiz,
    pedidos,
    piso.oculto,
    lectura,
    partesDe,
  );
  const disposicion: Disposicion = disp?.disposicion ?? "celular";
  const conBusqueda = disposicion !== "celular";
  const armada = useMemo(
    () =>
      lectura
        ? armarVistaPendientes(
            { pacientes: lectura.pacientes, pedidos, yo: lectura.yo },
            { vista, filtro, busqueda: conBusqueda ? busqueda : "", enSuLugar },
          )
        : null,
    [lectura, pedidos, vista, filtro, busqueda, conBusqueda, enSuLugar],
  );

  const delCenso = useMemo<DelCenso>(() => {
    const m = new Map<string, { p: PacienteDelCenso; x: PendienteAbierto }>();
    for (const p of censo?.pacientes ?? []) for (const x of p.pendientes) m.set(x.id, { p, x });
    return m;
  }, [censo]);
  const valor = useMemo<ValorVista>(() => {
    const pacientes = new Map((lectura?.pacientes ?? []).map((p) => [p.estanciaId, p]));
    const delCensoPorEstancia = new Map((censo?.pacientes ?? []).map((p) => [p.estancia_id, p]));
    return {
      fecha: lectura?.fecha ?? "",
      zona: lectura?.zona ?? null,
      generadoEn: lectura?.generadoEn || undefined,
      yo: lectura?.yo ?? null,
      delCenso,
      censoDe: (id) => delCensoPorEstancia.get(id),
      pacienteDe: (id) => pacientes.get(id),
      detalleDe: (id) => {
        const p = delCensoPorEstancia.get(id);
        return p ? detalleDelCenso(p) : null;
      },
      disposicion,
      abierta,
      abrir: setAbierta,
      enSuLugar,
    };
  }, [lectura, censo, delCenso, disposicion, abierta, enSuLugar]);

  // Ingresos por completar (lado y tratante no son pendientes): con «Todos» y, los propios, con
  // «Míos». No cuentan en el avance: son del ingreso, no renglones de la lista.
  const porCompletar = (censo?.pacientes ?? []).filter(
    (p) =>
      faltanDelIngreso(p).length > 0 &&
      porCompletarPasa(p.medico_tratante?.id, filtro, lectura?.yo),
  );
  const aLaVista = disposicion !== "celular" && !!disp?.horizontal;
  const internados = useMemo(
    () => pedidos.filter((p) => !valor.pacienteDe(p.estanciaId)?.egresado),
    [pedidos, valor],
  );
  const unoPorUno = conModo ? (
    <EnlaceTransicion
      href={RUTA_MODO_UNO_POR_UNO}
      transicion="volver"
      data-volver-modo=""
      className={clases(
        "boton-resorte relative inline-flex h-9 items-center gap-1.5 rounded-full px-3.5 text-subencabezado font-semibold whitespace-nowrap text-acento after:absolute after:-inset-1 after:content-['']",
        aLaVista ? "hover:bg-relleno" : "vidrio vidrio-barra texto-sobre-vidrio",
      )}
    >
      Uno por uno
    </EnlaceTransicion>
  ) : null;
  const documentos = armada ? (
    <DocumentosPendientes filtro={filtro} pedidos={internados} aLaVista={aLaVista} />
  ) : null;

  if (!lectura || !armada) {
    return (
      <Pantalla
        titulo="Pendientes"
        ancho="amplio"
        volver={{ href: RUTA_RESUMEN_PISO, etiqueta: "Resumen" }}
        acciones={unoPorUno}
      >
        <p role="alert" className="px-4 py-10 text-center text-cuerpo text-texto-secundario">
          No se pudieron leer los pendientes. Revisa la conexión y vuelve a intentarlo.
        </p>
      </Pantalla>
    );
  }

  const guardia = textoGuardia(lectura.guardia, lectura.fecha);
  const vacio = internados.length === 0;
  const subtitulo = (
    <span data-resumen-hoy="">
      {diaLargo(lectura.fecha)}
      {guardia && guardia !== "Esta guardia" ? ` · ${guardia}` : ""}
      {` · ${armada.porFiltro.todos} por hacer`}
      {disposicion === "escritorio"
        ? ` · ${armada.camas} ${armada.camas === 1 ? "cama" : "camas"}`
        : ""}
    </span>
  );
  const buscando = conBusqueda && busqueda.trim() !== "";
  const algunaAbierta = armada.grupos.some((g) => !plegadas.has(g.clave));
  const egresados = armada.egresados.length ? (
    <button
      type="button"
      onClick={() => setEgresadosAbiertos(true)}
      data-egresados-hoy=""
      className="boton-resorte mx-auto mt-3 inline-flex min-h-11 items-center gap-1 rounded-full px-4 text-subencabezado text-texto-secundario hover:bg-relleno"
    >
      Egresados hoy · {armada.egresados.length}
      <Icono nombre="chevron-derecha" tamano={14} grosor={2.4} />
    </button>
  ) : null;

  return (
    <ProveedorVista value={valor}>
      <Pantalla
        titulo="Pendientes"
        ancho="amplio"
        volver={{ href: RUTA_RESUMEN_PISO, etiqueta: "Resumen" }}
        compactoEscritorio
        subtitulo={subtitulo}
        aLaDerecha={
          conBusqueda && !vacio ? (
            <div data-buscador="" className="flex items-center gap-2">
              <BarraBusqueda
                valor={busqueda}
                alCambiar={setBusqueda}
                marcador="Buscar cama, paciente o pendiente"
                etiqueta="Buscar cama, paciente o pendiente"
                className="min-w-48 flex-1"
              />
            </div>
          ) : undefined
        }
        acciones={
          <>
            {/* A la vista va junto a los controles de la lista; sin lista, aquí. */}
            {aLaVista && !vacio ? null : unoPorUno}
            {documentos}
          </>
        }
      >
        <div
          ref={raiz}
          {...asentada}
          className="@container flex flex-col gap-3 pb-8"
          data-pendientes-de-hoy=""
        >
          {porCompletar.length ? (
            <section
              aria-label="Ingresos por completar"
              data-ingresos-por-completar={porCompletar.length}
              className="esquina-continua flex flex-col gap-2 rounded-grupo bg-superficie px-4 py-3"
            >
              <h2 className="text-subencabezado font-semibold text-texto">
                {tituloPorCompletar(porCompletar.length)}
              </h2>
              <IngresosPorCompletar pacientes={porCompletar} />
            </section>
          ) : null}
          {vacio ? (
            <Vacio />
          ) : (
            <>
              <div
                className={clases(
                  "flex flex-col gap-3",
                  disposicion !== "celular" && "flex-row flex-wrap items-center gap-x-3 gap-y-2.5",
                )}
              >
                <BarraAvance
                  avance={armada.avance}
                  rotulo={rotuloAvance(filtro)}
                  enLinea={disposicion === "escritorio"}
                  enFila={disposicion !== "celular"}
                />
                <ControlSegmentado
                  etiqueta="Modo de vista"
                  valor={vista}
                  alCambiar={(v) => setVista(v === "tipo" ? "tipo" : "cama")}
                  opciones={[
                    { valor: "cama", etiqueta: "Por cama" },
                    { valor: "tipo", etiqueta: "Por tipo" },
                  ]}
                  className={disposicion === "celular" ? "w-full" : "w-60 shrink-0"}
                  anchoCompleto={disposicion === "celular"}
                />
                <Pastillas
                  filtro={filtro}
                  porFiltro={armada.porFiltro}
                  alElegir={(f) => setFiltro(f)}
                />
                {disposicion === "escritorio" ? (
                  <button
                    type="button"
                    data-plegar-todo={algunaAbierta ? "plegar" : "desplegar"}
                    onClick={() =>
                      setPlegadas(
                        algunaAbierta ? new Set(armada.grupos.map((g) => g.clave)) : new Set(),
                      )
                    }
                    disabled={buscando}
                    className={clases(
                      "boton-resorte ml-auto inline-flex h-9 items-center rounded-full px-3.5 text-subencabezado font-semibold text-acento disabled:opacity-40",
                      algunaAbierta ? "hover:bg-relleno" : "bg-relleno",
                    )}
                  >
                    {algunaAbierta ? "Plegar todo" : "Desplegar todo"}
                  </button>
                ) : null}
                {aLaVista && disposicion !== "escritorio" ? unoPorUno : null}
              </div>
              {disposicion === "escritorio" ? (
                <Atajos
                  coincidencias={
                    buscando
                      ? armada.grupos.reduce((n, g) => n + g.abiertos.length + g.cerrados.length, 0)
                      : null
                  }
                  busqueda={busqueda.trim()}
                  extra={unoPorUno}
                />
              ) : null}

              <ImpresasJuntas />
              {armada.grupos.length === 0 ? (
                <div className="flex flex-col items-center gap-1 px-6 py-10 text-center">
                  <b className="text-titulo-3 text-texto">Nada aquí</b>
                  <p className="text-subencabezado text-texto-secundario">
                    {buscando
                      ? "Nada coincide con la búsqueda."
                      : filtro === "mios"
                        ? "Nada asignado a ti ni de tus pacientes."
                        : filtro === "prioritarios"
                          ? "Nada prioritario."
                          : "No hay pendientes con este filtro."}
                  </p>
                </div>
              ) : disposicion === "celular" ? (
                vista === "cama" ? (
                  <Carrusel key={filtro} grupos={armada.grupos} />
                ) : (
                  <ListaPorTipo grupos={armada.grupos} />
                )
              ) : disposicion === "ipad" ? (
                <DosPaneles
                  consulta={`${filtro} ${busqueda}`}
                  grupos={armada.grupos}
                  vista={vista}
                  pie={egresados}
                />
              ) : (
                <Tablero
                  grupos={armada.grupos}
                  vista={vista}
                  plegadas={plegadas}
                  buscando={buscando}
                  alPlegar={(clave) =>
                    setPlegadas((s) => {
                      const n = new Set(s);
                      if (n.has(clave)) n.delete(clave);
                      else n.add(clave);
                      return n;
                    })
                  }
                />
              )}
              {disposicion !== "ipad" || armada.grupos.length === 0 ? egresados : null}
            </>
          )}
        </div>
        <Hoja
          abierto={egresadosAbiertos}
          alCerrar={() => setEgresadosAbiertos(false)}
          titulo="Egresados hoy"
          descripcion="Fuera de la lista principal. Lo que se hizo en esta guardia queda en su ficha."
          tamano="mediano"
        >
          <div className="flex flex-col gap-3" data-lista-egresados="">
            {armada.egresados.map((g) => (
              <section
                key={g.clave}
                aria-label={g.titulo}
                className="esquina-continua overflow-hidden rounded-grupo bg-superficie-hundida"
              >
                <CabeceraGrupo g={g} chica />
                <CuerpoGrupo g={g} />
              </section>
            ))}
          </div>
        </Hoja>
      </Pantalla>
    </ProveedorVista>
  );
}

function BarraAvance({
  avance,
  rotulo,
  enLinea,
  enFila,
}: {
  avance: Avance;
  rotulo: string;
  enLinea: boolean;
  /** Comparte renglón con los controles (iPad y escritorio). */
  enFila: boolean;
}) {
  const completa = avance.porcentaje === 100 && avance.total > 0;
  const numero = (
    <span className="text-subencabezado whitespace-nowrap text-texto-secundario tabular-nums">
      <strong className="text-cuerpo font-bold text-texto">{avance.hechos}</strong> de{" "}
      {avance.total} · {avance.porcentaje} %
    </span>
  );
  const barra = (
    <div
      role="progressbar"
      aria-label={rotulo}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={avance.porcentaje}
      aria-valuetext={`${avance.hechos} de ${avance.total} hechos`}
      className={clases("h-2 overflow-hidden rounded-full bg-relleno", enLinea && "flex-1")}
    >
      <div
        className={clases(
          "h-full rounded-full transition-[width] duration-(--duracion-media) ease-out",
          completa ? "bg-verde" : "bg-acento-solido",
        )}
        style={{ width: `${avance.porcentaje}%` }}
      />
    </div>
  );
  return (
    <div
      data-avance=""
      className={clases(
        "esquina-continua min-w-0 rounded-[14px] bg-superficie px-3.5",
        enLinea ? "flex items-center gap-3.5 py-2" : "flex flex-col gap-2 py-3",
        enFila && "flex-[1_1_22rem]",
      )}
    >
      {enLinea ? (
        <>
          <b className="text-subencabezado font-semibold whitespace-nowrap text-texto">{rotulo}</b>
          {barra}
          {numero}
        </>
      ) : (
        <>
          <div className="flex items-baseline justify-between gap-2">
            <b className="text-subencabezado font-semibold text-texto">{rotulo}</b>
            {numero}
          </div>
          {barra}
        </>
      )}
    </div>
  );
}

function Pastillas({
  filtro,
  porFiltro,
  alElegir,
}: {
  filtro: FiltroDeHoy;
  porFiltro: Record<FiltroDeHoy, number>;
  alElegir: (f: FiltroDeHoy) => void;
}) {
  return (
    <div role="group" aria-label="Qué pendientes" className="flex flex-wrap gap-2">
      {FILTROS_DE_LISTA.map((f) => {
        const activo = f.valor === filtro;
        return (
          <button
            key={f.valor}
            type="button"
            aria-pressed={activo}
            data-filtro={f.valor}
            aria-label={`${f.etiqueta}: ${porFiltro[f.valor]} por hacer`}
            onClick={() => alElegir(f.valor)}
            className={clases(
              "boton-resorte inline-flex min-h-10 items-center gap-1.5 rounded-full px-3.5 text-subencabezado font-semibold",
              activo
                ? "bg-texto text-fondo"
                : "bg-superficie text-texto shadow-[0_0_0_0.5px_var(--color-separador)]",
            )}
          >
            {f.etiqueta}
            <span
              className={clases(
                "font-normal tabular-nums",
                activo ? "opacity-70" : "text-texto-secundario",
              )}
            >
              {porFiltro[f.valor]}
            </span>
          </button>
        );
      })}
    </div>
  );
}

const ATAJOS: [string[], string][] = [
  [["↑", "↓"], "moverse"],
  [["Espacio"], "completar"],
  [["Intro"], "abrir"],
  [["F"], "foto"],
  [["/"], "buscar"],
  [["Esc"], "salir"],
];

function Atajos({
  coincidencias,
  busqueda,
  extra,
}: {
  coincidencias: number | null;
  busqueda: string;
  extra?: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-center gap-x-3.5 gap-y-1 text-pie text-texto-terciario">
      {coincidencias !== null ? (
        <span className="font-semibold text-texto-secundario" role="status">
          {coincidencias} {coincidencias === 1 ? "coincidencia" : "coincidencias"} con «{busqueda}»
        </span>
      ) : null}
      {ATAJOS.map(([teclas, que]) => (
        <span key={que} className="inline-flex items-center gap-1">
          {teclas.map((t) => (
            <kbd
              key={t}
              className="rounded-md border-[0.5px] border-separador bg-superficie px-1.5 text-leyenda font-semibold text-texto-secundario"
            >
              {t}
            </kbd>
          ))}
          {que}
        </span>
      ))}
      {extra ? <span className="ml-auto">{extra}</span> : null}
    </div>
  );
}

function Vacio() {
  return (
    <div className="flex flex-col items-center gap-2 px-6 py-12 text-center" data-hoy-vacio="">
      <Icono
        nombre="portapapeles"
        tamano={52}
        grosor={1.5}
        className="mb-2 text-texto-secundario"
      />
      <p className="text-titulo-3 font-bold text-texto">No hay pendientes</p>
      <p className="max-w-sm text-subencabezado text-texto-secundario">
        Lo que se pida en el pase de visita (o en cualquier ficha) y lo que Argus deja solo
        (preparar una cirugía, un laboratorio grave) aparece aquí, y se queda palomeado cuando se
        hace.
      </p>
      <EnlaceTransicion
        href={RUTA_PASE_VISITA}
        transicion="presentar"
        data-ir-al-pase=""
        className="boton-resorte mt-3 inline-flex min-h-toque items-center gap-2 rounded-full bg-acento-solido px-5 text-cuerpo font-semibold text-sobre-acento"
      >
        <Icono nombre="estetoscopio" tamano={18} grosor={2.2} />
        Ir al pase de visita
      </EnlaceTransicion>
    </div>
  );
}
