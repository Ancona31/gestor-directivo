"use client";

import { textoSeRepite } from "@/lib/dominio/pendientes-recurrentes";
import { useMemo, useState } from "react";
import { clases, ControlSegmentado, EnlaceTransicion, Icono, Pantalla } from "@/componentes/ui";
import { TextoCama } from "@/componentes/censo/TextoCama";
import type { CensoDelDia, PacienteDelCenso } from "@/lib/datos/censo";
import { rutaFichaPendiente, umbralEsperaCama, type PendienteAbierto } from "@/lib/dominio/censo";
import { accionDeRenglon, type RolPase } from "@/lib/dominio/pase/pase";
import {
  armarPendientesDeHoy,
  diaLargo,
  FILTROS_DE_LISTA,
  filtroInicialDeHoy,
  lugarDelPaciente,
  quienCorto,
  resumenDeHoy,
  situacionDe,
  textoCierre,
  textoGuardia,
  textoPedido,
  textoQuienPidio,
  tiempoDelPedido,
  type FiltroDeHoy,
  type GrupoDeHoy,
  type LecturaPendientesDeHoy,
  type PedidoDeHoy,
  type Situacion,
} from "@/lib/dominio/pendientes-de-hoy";
import {
  RUTA_MODO_UNO_POR_UNO,
  RUTA_PASE_VISITA,
  RUTA_RESUMEN_PISO,
} from "@/lib/navegacion/bloques";
import { contextoPendiente, ProveedorPiso, usePiso } from "../_piso/contexto";
import { LineaResultado } from "../_piso/ResultadoDePendiente";
import { ImprimirPendientesDeHoy } from "./ImprimirPendientesDeHoy";

/**
 * Pendientes (p3; nació como «Pendientes de hoy», docs/especificacion/origen/pendientes-de-hoy.md):
 * UNA lista para el jefe, el médico de base y los residentes. Todo lo abierto por paciente y cama,
 * con quién lo pidió (o «Automático») y qué guardia lo dejó; lo hecho en esta guardia se queda
 * palomeado con quién y a qué hora. Filtros de un toque: Todos, Míos, Prioritarios.
 * Desde un renglón se abre la ficha y, donde ya existe, se completa con el mismo mecanismo del
 * piso (`piso.resolver` y los embudos), sin cierres nuevos. Sirve a todo el personal: el médico de
 * base abre en «Mis pacientes» si tiene alguno (como el pase de visita).
 */
export interface PropsPendientesDeHoy {
  lectura: LecturaPendientesDeHoy | null;
  /** El censo del día: de ahí sale la acción de cada renglón abierto (null si no se pudo leer). */
  censo: CensoDelDia | null;
  rol: RolPase;
  esJefe: boolean;
  filtroPedido: string | null;
  /** Residente: puede volver al modo pendientes. */
  conModo: boolean;
}

export function PendientesDeHoy(props: PropsPendientesDeHoy) {
  const { censo } = props;
  return (
    <ProveedorPiso
      configLabs={censo?.configLabs}
      esJefe={props.esJefe}
      rol={props.rol}
      pacientes={censo?.pacientes ?? []}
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

function Vista({ lectura, censo, rol, filtroPedido, conModo }: PropsPendientesDeHoy) {
  const base = useMemo(() => (lectura ? armarPendientesDeHoy(lectura) : null), [lectura]);
  const [filtro, setFiltro] = useState<FiltroDeHoy>(() =>
    filtroInicialDeHoy(rol, filtroPedido, base?.porFiltro.mios ?? 0),
  );
  const lista = useMemo(
    () => (lectura ? armarPendientesDeHoy(lectura, { filtro }) : null),
    [lectura, filtro],
  );
  // El renglón vigente de cada pedido abierto, tal como lo trae el censo (con su solicitud, su
  // hilo y su paciente): con eso se decide la acción, igual que en la tarjeta del pase.
  const delCenso = useMemo(() => {
    const m = new Map<string, { p: PacienteDelCenso; x: PendienteAbierto }>();
    for (const p of censo?.pacientes ?? []) for (const x of p.pendientes) m.set(x.id, { p, x });
    return m;
  }, [censo]);

  const acciones = (
    <>
      {conModo ? (
        <EnlaceTransicion
          href={RUTA_MODO_UNO_POR_UNO}
          transicion="volver"
          data-volver-modo=""
          className="vidrio vidrio-barra boton-resorte texto-sobre-vidrio relative inline-flex h-9 items-center gap-1.5 rounded-full px-3.5 text-subencabezado font-semibold text-acento after:absolute after:-inset-1 after:content-['']"
        >
          Uno por uno
        </EnlaceTransicion>
      ) : null}
      {lista ? <ImprimirPendientesDeHoy filtro={filtro} /> : null}
    </>
  );

  if (!lectura || !lista || !base) {
    return (
      <Pantalla
        titulo="Pendientes"
        ancho="amplio"
        volver={{ href: RUTA_RESUMEN_PISO, etiqueta: "Resumen" }}
        acciones={acciones}
      >
        <p role="alert" className="px-4 py-10 text-center text-cuerpo text-texto-secundario">
          No se pudieron leer los pendientes. Revisa la conexión y vuelve a intentarlo.
        </p>
      </Pantalla>
    );
  }

  const guardia = textoGuardia(lectura.guardia, lista.fecha);
  const vacio = base.grupos.length === 0;
  return (
    <Pantalla
      titulo="Pendientes"
      ancho="amplio"
      volver={{ href: RUTA_RESUMEN_PISO, etiqueta: "Resumen" }}
      acciones={acciones}
      subtitulo={
        <span data-resumen-hoy="">
          {diaLargo(lista.fecha)}
          {guardia && guardia !== "Esta guardia" ? ` · ${guardia}` : ""}
          {` · ${resumenDeHoy(lista.cuentas)}`}
        </span>
      }
    >
      <div className="flex flex-col gap-5 pb-8" data-pendientes-de-hoy="">
        {vacio ? null : (
          <ControlSegmentado
            etiqueta="Qué pendientes"
            valor={filtro}
            alCambiar={(v) =>
              setFiltro(FILTROS_DE_LISTA.find((f) => f.valor === v)?.valor ?? "todos")
            }
            opciones={FILTROS_DE_LISTA.map((f) => ({
              valor: f.valor,
              etiqueta: `${f.etiqueta} ${base.porFiltro[f.valor]}`,
              etiquetaAccesible: `${f.etiqueta}: ${base.porFiltro[f.valor]} por hacer`,
            }))}
            className="max-w-md"
            anchoCompleto
          />
        )}

        {vacio ? (
          <div
            className="flex flex-col items-center gap-2 px-6 py-12 text-center"
            data-hoy-vacio=""
          >
            <Icono
              nombre="portapapeles"
              tamano={52}
              grosor={1.5}
              className="mb-2 text-texto-secundario"
            />
            <p className="text-titulo-3 font-bold text-texto">No hay pendientes</p>
            <p className="max-w-sm text-subencabezado text-texto-secundario">
              Lo que se pida en el pase de visita (o en cualquier ficha) y lo que Argus deja solo
              (preparar una cirugía, un laboratorio grave) aparece aquí, y se queda palomeado cuando
              se hace.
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
        ) : (
          <Seccion
            titulo="Por paciente"
            datos="lista"
            grupos={lista.grupos}
            vacia={
              filtro === "mios"
                ? "Nada asignado a ti ni de tus pacientes."
                : filtro === "prioritarios"
                  ? "Nada prioritario."
                  : "No hay pendientes."
            }
            lista={lista}
            delCenso={delCenso}
          />
        )}
      </div>
    </Pantalla>
  );
}

type DelCenso = Map<string, { p: PacienteDelCenso; x: PendienteAbierto }>;

function Seccion({
  titulo,
  cuenta,
  datos,
  grupos,
  vacia,
  lista,
  delCenso,
}: {
  titulo: string;
  cuenta?: string;
  datos: string;
  grupos: GrupoDeHoy[];
  vacia: string;
  lista: { fecha: string; zona: string | null };
  delCenso: DelCenso;
}) {
  return (
    <section aria-label={titulo} data-seccion-hoy={datos} className="flex flex-col gap-2">
      <h2 className="flex items-baseline gap-2 px-1 text-titulo-3 font-bold text-texto">
        {titulo}
        {cuenta ? (
          <span className="text-subencabezado font-normal text-texto-secundario">{cuenta}</span>
        ) : null}
      </h2>
      {grupos.length ? (
        <div className="grid gap-3 lg:grid-cols-2 lg:items-start">
          {grupos.map((g) => (
            <Grupo key={g.paciente.estanciaId} g={g} lista={lista} delCenso={delCenso} />
          ))}
        </div>
      ) : (
        <p className="px-1 text-subencabezado text-texto-secundario">{vacia}</p>
      )}
    </section>
  );
}

function Grupo({
  g,
  lista,
  delCenso,
}: {
  g: GrupoDeHoy;
  lista: { fecha: string; zona: string | null };
  delCenso: DelCenso;
}) {
  const { paciente } = g;
  const lugar = lugarDelPaciente(paciente);
  const ficha = paciente.egresado
    ? null
    : `/censo?paciente=${encodeURIComponent(paciente.estanciaId)}`;
  return (
    <article
      data-grupo-hoy={paciente.estanciaId}
      className="esquina-continua overflow-hidden rounded-grupo bg-superficie"
    >
      <header className="flex items-center gap-2.5 border-b-[0.5px] border-separador px-3.5 py-2.5">
        <span
          className={clases(
            "inline-flex min-w-11 justify-center rounded-[7px] px-1.5 py-0.5 font-[family-name:var(--font-redondeada)] font-bold tabular-nums",
            paciente.grave ? "bg-rojo-suave text-rojo-texto" : "bg-relleno text-texto",
          )}
        >
          <TextoCama
            cama={lugar}
            tamanos={{ normal: "text-[0.8125rem]", media: "text-[11px]", chica: "text-[9.5px]" }}
          />
        </span>
        <span className="min-w-0 flex-1">
          <b className="block truncate text-subencabezado text-texto">{paciente.nombre}</b>
          <small className="block text-pie text-texto-secundario tabular-nums">
            {g.pendientes
              ? `${g.pendientes} de ${g.pedidos.length} sin hacer`
              : g.pedidos.every((p) => situacionDe(p) !== "hecho")
                ? "Nada por hacer"
                : "Todo hecho"}
          </small>
        </span>
        {ficha ? (
          <EnlaceTransicion
            href={ficha}
            transicion="avanzar"
            data-abrir-ficha={paciente.estanciaId}
            aria-label={`Abrir la ficha de ${paciente.nombre}`}
            className="boton-resorte inline-flex h-9 items-center gap-0.5 rounded-full px-2.5 text-subencabezado font-semibold text-acento"
          >
            Ficha
            <Icono nombre="chevron-derecha" tamano={14} grosor={2.4} />
          </EnlaceTransicion>
        ) : null}
      </header>
      <ul role="list" className="list-none pl-0">
        {g.pedidos.map((p, i) => (
          <Renglon
            key={p.pedidoId}
            p={p}
            primero={i === 0}
            lista={lista}
            vigente={delCenso.get(p.id) ?? null}
            ficha={
              ficha ? rutaFichaPendiente({ estancia_id: p.estanciaId, pendiente_id: p.id }) : null
            }
          />
        ))}
      </ul>
    </article>
  );
}

const CLASE_BOTON =
  "boton-resorte inline-flex h-8 shrink-0 items-center rounded-full bg-acento-suave px-3 text-pie font-semibold text-acento";

function Marca({ s }: { s: Situacion }) {
  if (s === "hecho")
    return (
      <span
        aria-hidden="true"
        className="mt-0.5 inline-flex size-[22px] shrink-0 items-center justify-center rounded-full bg-verde text-white"
      >
        <Icono nombre="cheque" tamano={13} grosor={3} />
      </span>
    );
  if (s === "pendiente")
    return (
      <span
        aria-hidden="true"
        className="mt-0.5 inline-block size-[22px] shrink-0 rounded-full border-2 border-separador-opaco"
      />
    );
  return (
    <span
      aria-hidden="true"
      className="mt-0.5 inline-flex size-[22px] shrink-0 items-center justify-center rounded-full bg-relleno text-texto-secundario"
    >
      <Icono nombre="menos" tamano={13} grosor={3} />
    </span>
  );
}

function Renglon({
  p,
  primero,
  lista,
  vigente,
  ficha,
}: {
  p: PedidoDeHoy;
  primero: boolean;
  lista: { fecha: string; zona: string | null };
  vigente: { p: PacienteDelCenso; x: PendienteAbierto } | null;
  ficha: string | null;
}) {
  const piso = usePiso();
  // Resuelto aquí con un toque y aún sin la lectura nueva: se ve palomeado en el acto.
  const optimista = p.estado === "abierto" && piso.oculto(p.id);
  const s: Situacion = optimista ? "hecho" : situacionDe(p);
  const texto = textoPedido(p);
  const tiempo = optimista ? null : tiempoDelPedido(p, lista.zona);
  const cierre = optimista ? "Hecho · ahora" : textoCierre(p, lista.zona, lista.fecha);
  const cancelado = s === "no_aplica" || s === "anulado";
  const guardiaDelRenglon = textoGuardia(p.guardia, lista.fecha);
  const accion =
    s === "pendiente" && vigente
      ? accionDeRenglon(vigente.x, piso.rol, vigente.p.estancia_id)
      : null;
  const etiquetaSituacion =
    s === "pendiente"
      ? "Sin hacer"
      : s === "hecho"
        ? "Hecho"
        : s === "anulado"
          ? "Anulado"
          : "Ya no aplica";
  const boton = !accion ? null : accion.como === "embudo" && accion.ruta ? (
    <EnlaceTransicion
      href={accion.ruta}
      transicion="presentar"
      className={CLASE_BOTON}
      data-accion-hoy="embudo"
    >
      {accion.etiqueta}
    </EnlaceTransicion>
  ) : accion.como === "diagnostico" ? (
    ficha ? (
      <EnlaceTransicion
        href={ficha}
        transicion="avanzar"
        className={CLASE_BOTON}
        data-accion-hoy="ficha"
      >
        {accion.etiqueta}
      </EnlaceTransicion>
    ) : null
  ) : (
    <button
      type="button"
      className={CLASE_BOTON}
      data-accion-hoy={accion.como}
      aria-label={`${accion.etiqueta}: ${texto}`}
      onClick={() =>
        (accion.como === "asignar" ? piso.asignar : piso.resolver)(
          vigente!.x.id,
          texto,
          contextoPendiente(vigente!.p, vigente!.x),
        )
      }
    >
      {accion.etiqueta}
    </button>
  );
  return (
    <li
      data-pedido-hoy={p.pedidoId}
      data-situacion={s}
      className={clases(
        "flex items-start gap-3 px-3.5 py-2.5",
        !primero && "border-t-[0.5px] border-separador",
      )}
    >
      <Marca s={s} />
      <span className="sr-only">{etiquetaSituacion}: </span>
      <div className="min-w-0 flex-1">
        <p
          className={clases(
            "text-cuerpo text-pretty",
            cancelado ? "text-texto-secundario line-through" : "text-texto",
          )}
        >
          {p.prioritario && s === "pendiente" ? (
            <span className="mr-1.5 font-semibold text-rojo-texto" data-prioritario="">
              Prioritario ·
            </span>
          ) : null}
          {texto}
        </p>
        <p className="text-pie text-texto-secundario tabular-nums">
          {textoQuienPidio(p, lista.zona)}
          {p.delJefe ? " · del jefe" : ""}
          {guardiaDelRenglon ? ` · ${guardiaDelRenglon}` : ""}
          {p.asignadoA && s === "pendiente" ? ` · Asignado a ${quienCorto(p.asignadoA)}` : ""}
          {p.serie ? ` · ${textoSeRepite(p.serie.frecuencia)}` : ""}
        </p>
        {tiempo ? (
          <p
            className={clases(
              "text-pie tabular-nums",
              tiempo.paso === "recabar" ? "text-naranja-texto" : "text-texto-secundario",
            )}
            data-tiempo-hoy={tiempo.paso}
          >
            {tiempo.texto}
          </p>
        ) : null}
        {cierre ? (
          <p
            className={clases(
              "text-pie tabular-nums",
              s === "hecho" ? "font-semibold text-verde-texto" : "text-texto-secundario",
            )}
            data-cierre-hoy=""
          >
            {cierre}
            {p.nota && !optimista ? (
              <span className="font-normal text-texto-secundario"> · {p.nota}</span>
            ) : null}
          </p>
        ) : null}
        {/* Su resultado, para corroborar sin salir (t1). */}
        {s === "hecho" && !optimista ? (
          <LineaResultado
            tipo={p.tipo}
            decision={p.decision}
            nota={p.nota}
            resultado={p.resultado}
            notaYaVisible
          />
        ) : null}
      </div>
      {boton}
    </li>
  );
}
