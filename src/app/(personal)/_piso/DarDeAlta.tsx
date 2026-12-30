"use client";

/**
 * «Dar de alta» al paciente al corriente (0530; docs/especificacion/origen/dar-de-alta-al-corriente.md).
 *
 *  · `BotonDarDeAlta`: a la vista en la ficha y en el pase SOLO cuando el paciente está al corriente
 *    (`alCorriente`, la misma regla que la base). Si se agrega un pendiente, desaparece.
 *  · `HojaParaCuando`: una pregunta, «¿Para cuándo?» · Hoy · Mañana · En 2 días · En 3 días · Otra
 *    fecha. Un toque guarda (tarjeta → «Dar de alta» → «Hoy» = 2 toques) y deja «Deshacer».
 *  · `TarjetaDeAlta`: en la ficha, para cualquier paciente de alta. Con el alta iniciada, el día
 *    tentativo y «Cambiar día»; siempre, «Diferir alta» por si se complica (0550).
 *  · `HojaDiferirAlta` (0550; Ángel, 4 dic): al agregar un pendiente a un paciente de alta, «¿Se
 *    difiere el alta?» · «No, sigue de alta» / «Sí, diferir»; luego «¿Está grave?». Pasa a «En
 *    evolución» (no al estado de antes); si está grave, con el motivo de «Marcar grave». La abre el
 *    piso (`usePiso().preguntarSiDifiere` / `diferirAlta`), una sola para todas las pantallas.
 * No genera pendientes de egreso: solo cambia el estado. El egreso real sigue siendo «Egresar».
 */
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { useCuidarDia, useReloj } from "@/componentes/RelojDelHospital";
import {
  Boton,
  Campo,
  clases,
  clasesBoton,
  EnlaceTransicion,
  Icono,
  Modal,
  type NombreIcono,
} from "@/componentes/ui";
import type { PacienteDelCenso } from "@/lib/datos/censo";
import {
  alCorriente,
  altaAlDia,
  ambulanciaPedida,
  avisoAlta,
  esDemoraGuardada,
  lineaDeDemora,
  rutaYaSeFue,
  avisoDiferida,
  avisoSigueDeAlta,
  MOTIVOS_GRAVE,
  tituloDeAlta,
  type EstadoEstancia,
  detalleParaCuando,
  diaYHora,
  MAX_DIAS_ALTA,
  motivoFechaAlta,
  OPCIONES_PARA_CUANDO,
  sumarDias,
  tituloAltaIniciada,
  type AltaIniciada,
} from "@/lib/dominio/censo";
import {
  cambiarFechaAltaAccion,
  cancelarAltaAccion,
  darDeAltaAccion,
  deshacerDiferirAltaAccion,
  diferirAltaAccion,
} from "./acciones";
import { yaEgreso } from "@/lib/dominio/pase/en-vivo";
import { usePiso } from "./contexto";
import { useSeriesDe } from "./Series";
import { ETIQUETA_FRECUENCIA } from "@/lib/dominio/pendientes-recurrentes";
import { guardarAccion } from "@/lib/navegacion/acciones";

/** ¿Va el botón a la vista? Al corriente con lo que se ve (sin los recién resueltos de un toque). */
export function darDeAltaALaVista(p: PacienteDelCenso, oculto: (id: string) => boolean): boolean {
  return (
    !p.alta_iniciada && alCorriente({ ...p, pendientes: p.pendientes.filter((x) => !oculto(x.id)) })
  );
}

export function useDarDeAltaALaVista(p: PacienteDelCenso): boolean {
  return darDeAltaALaVista(p, usePiso().oculto);
}

type Dia = { dias: number } | { fecha: string };

/**
 * «¿Para cuándo?». Sin `alta`, inicia el alta; con `alta`, cambia su día. Al guardar se cierra y el
 * aviso trae «Deshacer» (cancelar el alta, o regresar al día de antes).
 */
export function HojaParaCuando({
  abierto,
  alCerrar,
  p,
  alta: leida,
  egresado = false,
}: {
  abierto: boolean;
  alCerrar: () => void;
  p: PacienteDelCenso;
  alta?: AltaIniciada | null;
  /** Egresó con la hoja abierta: lo dice y ya no guarda. */
  egresado?: boolean;
}) {
  const piso = usePiso();
  const router = useRouter();
  const [guardando, iniciar] = useTransition();
  const [otra, setOtra] = useState(false);
  const [fecha, setFecha] = useState("");
  const [error, setError] = useState<string | null>(null);
  // Solo para leer las fechas en pantalla; el día lo calcula la base con el calendario de la unidad.
  const { hoy } = useReloj();
  const { cuidar, confirmando } = useCuidarDia();
  const alta = leida ? altaAlDia(leida, hoy) : null;
  const nombre = p.paciente.nombre;
  // Pendientes que se repiten (0599): no impiden el alta; terminan solos al egreso. Se dice.
  const series = useSeriesDe(p.estancia_id);

  function cerrar() {
    setOtra(false);
    setFecha("");
    setError(null);
    alCerrar();
  }

  function guardar(dia: Dia) {
    if ("fecha" in dia) {
      const m = motivoFechaAlta(dia.fecha, hoy);
      if (m) return setError(m);
    }
    cuidar(() => enviar(dia), setError);
  }

  function enviar(dia: Dia) {
    guardarAccion(
      iniciar,
      {
        nombre: alta ? "Cambiar el día del alta" : "Dar de alta",
        sobre: `alta:${p.estancia_id}`,
        accion: (clave: string) =>
          alta
            ? cambiarFechaAltaAccion(alta.altaId, dia)
            : darDeAltaAccion(p.estancia_id, dia, clave),
        args: (clave) => [clave],
        datos: [p.estancia_id, alta?.altaId, dia],
        repetible: true,
      },
      (r) => {
        if (!r.ok) {
          if (r.sesionVencida) piso.revisar(r);
          setError(r.error);
          return;
        }
        const v = r.valor;
        cerrar();
        const anterior = alta ? { fecha: alta.fecha } : null;
        piso.avisar({
          titulo: alta ? "Día del alta cambiado" : "Alta iniciada",
          mensaje: `${avisoAlta(v.dias, v.fecha)} · ${nombre}`,
          icono: "sello",
          tono: "verde",
          enPagina: true,
          accion: {
            etiqueta: "Deshacer",
            alElegir: () =>
              guardarAccion(
                iniciar,
                {
                  nombre: "Deshacer el alta",
                  sobre: `alta:${p.estancia_id}`,
                  accion: async () =>
                    anterior
                      ? await cambiarFechaAltaAccion(v.altaId, anterior)
                      : await cancelarAltaAccion(v.altaId),
                  args: () => [],
                  datos: [v.altaId, anterior],
                  repetible: true,
                },
                (d) => {
                  if (piso.revisar(d)) {
                    piso.avisar({
                      titulo: "Se deshizo",
                      mensaje: anterior
                        ? `Alta como estaba · ${nombre}`
                        : `Sigue en evolución · ${nombre}`,
                      icono: "deshacer",
                      tono: "acento",
                      enPagina: true,
                    });
                    router.refresh();
                  }
                },
              ),
          },
        });
        router.refresh();
      },
    );
  }

  return (
    <Modal
      abierto={abierto}
      alCerrar={() => {
        if (!confirmando) cerrar();
      }}
      titulo="¿Para cuándo?"
      descripcion={alta ? `${nombre} · ahora: ${tituloAltaIniciada(alta).toLowerCase()}` : nombre}
      tamano="chico"
      acciones={
        otra ? (
          <>
            <Boton
              onClick={() => guardar({ fecha })}
              cargando={guardando || confirmando}
              textoCargando="Guardando…"
              disabled={!fecha || egresado}
              data-guardar-fecha-alta=""
            >
              {alta ? "Cambiar el día" : "Dar de alta ese día"}
            </Boton>
            <Boton variante="gris" onClick={() => setOtra(false)}>
              Volver
            </Boton>
          </>
        ) : undefined
      }
    >
      <div className="flex flex-col gap-2 pb-2" role="group" aria-label="Para cuándo">
        {egresado ? (
          <p role="alert" data-ya-egreso="" className="px-1 text-subencabezado text-rojo-texto">
            {yaEgreso(nombre)}
          </p>
        ) : null}
        {!alta && series.length > 0 ? (
          <p
            className="flex items-start gap-1.5 px-1 text-pie text-texto-secundario"
            data-aviso-series-alta=""
          >
            <Icono nombre="repetir" tamano={14} grosor={2.2} className="mt-0.5 shrink-0" />
            <span>
              Se repite{" "}
              {series
                .map((x) => `${x.nombre} (${ETIQUETA_FRECUENCIA[x.frecuencia].toLowerCase()})`)
                .join(", ")}
              : sigue hasta el egreso y ahí termina sola.
            </span>
          </p>
        ) : null}
        {otra ? (
          <Campo
            etiqueta="Día del egreso"
            type="date"
            value={fecha}
            min={hoy}
            max={sumarDias(hoy, MAX_DIAS_ALTA)}
            onChange={(e) => {
              setFecha(e.target.value);
              setError(null);
            }}
            error={error ?? undefined}
            data-fecha-alta=""
            autoFocus
          />
        ) : (
          <>
            {OPCIONES_PARA_CUANDO.map((o) => (
              <OpcionDia
                key={o.dias}
                titulo={o.titulo}
                detalle={detalleParaCuando(o.dias, sumarDias(hoy, o.dias))}
                actual={alta?.dias === o.dias}
                deshabilitada={guardando || confirmando || egresado}
                alElegir={() => guardar({ dias: o.dias })}
                dato={String(o.dias)}
              />
            ))}
            <OpcionDia
              titulo="Otra fecha"
              detalle={`Hasta ${MAX_DIAS_ALTA} días adelante`}
              deshabilitada={guardando}
              alElegir={() => {
                setError(null);
                setOtra(true);
              }}
              dato="otra"
              icono="calendario"
            />
            {error ? (
              <p role="alert" className="px-1 text-pie text-rojo-texto">
                {error}
              </p>
            ) : null}
            <p className="px-1 pt-1 text-pie text-texto-secundario">
              No genera pendientes. El egreso del censo sigue siendo «Egresar».
            </p>
          </>
        )}
      </div>
    </Modal>
  );
}

function OpcionDia(props: {
  titulo: string;
  detalle: string;
  alElegir: () => void;
  deshabilitada: boolean;
  actual?: boolean;
  dato: string;
  icono?: "sello" | "calendario";
}) {
  return <OpcionHoja {...props} atributo="data-para-cuando" />;
}

const TONO_OPCION = {
  verde: "bg-verde-suave text-verde-texto",
  naranja: "bg-naranja-suave text-naranja-texto",
  rojo: "bg-rojo-suave text-rojo-texto",
} as const;

/** Una respuesta de un toque (renglón de 44 px o más, con su ícono y una línea de qué hace). */
function OpcionHoja({
  titulo,
  detalle,
  alElegir,
  deshabilitada,
  actual = false,
  dato,
  atributo,
  icono = "sello",
  tono = "verde",
}: {
  titulo: string;
  detalle: string;
  alElegir: () => void;
  deshabilitada: boolean;
  actual?: boolean;
  dato: string;
  atributo: `data-${string}`;
  icono?: NombreIcono;
  tono?: keyof typeof TONO_OPCION;
}) {
  return (
    <button
      type="button"
      {...{ [atributo]: dato }}
      aria-current={actual ? "true" : undefined}
      disabled={deshabilitada}
      onClick={alElegir}
      className={clases(
        "boton-resorte esquina-continua flex min-h-fila w-full items-center gap-3 rounded-[14px] bg-superficie px-4 py-2 text-left disabled:opacity-50",
        actual && "ring-2 ring-verde",
      )}
    >
      <span
        className={clases(
          "grid size-8 shrink-0 place-items-center rounded-full",
          TONO_OPCION[tono],
        )}
      >
        <Icono nombre={icono} tamano={17} grosor={2.2} />
      </span>
      <span className="min-w-0 flex-1">
        <b className="block text-cuerpo font-semibold text-texto">{titulo}</b>
        <small className="block truncate text-pie text-texto-secundario">{detalle}</small>
      </span>
      {actual ? <span className="text-pie font-semibold text-verde-texto">Ahora</span> : null}
    </button>
  );
}

/** El botón «Dar de alta» (verde tintado). Solo se pinta si el paciente está al corriente. */
export function BotonDarDeAlta({
  alTocar,
  className,
  tabIndex,
  compacto = false,
}: {
  alTocar: () => void;
  className?: string;
  tabIndex?: number;
  /** Medio renglón (junto a «Iniciar protocolo» en el pase): menos relleno y letra. */
  compacto?: boolean;
}) {
  return (
    <button
      type="button"
      data-dar-de-alta=""
      onClick={alTocar}
      tabIndex={tabIndex}
      className={clases(
        "boton-resorte esquina-continua inline-flex min-h-toque items-center justify-center rounded-full bg-verde-suave py-1 font-semibold text-verde-texto active:brightness-95",
        compacto ? "gap-1.5 px-2 text-subencabezado leading-tight" : "gap-2 px-4 text-cuerpo",
        className,
      )}
    >
      <Icono nombre="sello" tamano={18} grosor={2.2} />
      Dar de alta
    </button>
  );
}

// ── Diferir alta (0550) ────────────────────────────────────────────────────────
/** Lo mínimo del paciente para diferir su alta (PacienteDelCenso lo cumple). */
export interface PacienteParaDiferir {
  estancia_id: string;
  estado: EstadoEstancia;
  estado_motivo?: string | null;
  paciente: { nombre: string };
  grave: boolean;
  grave_motivo: string | null;
  alta_iniciada?: AltaIniciada | null;
}

/**
 * Lo que abre la hoja. `desdePendiente`: se acaba de agregar un pendiente (primero «¿Se difiere el
 * alta?»); si no, se tocó «Diferir alta» (directo a «¿Está grave?»).
 */
export interface PreguntaDiferir {
  p: PacienteParaDiferir;
  desdePendiente: boolean;
  pendienteId?: string;
}

/** «Listo para alta», «Alta para mañana»…: cómo está de alta, en una línea. */
function ComoEstaDeAlta({ p }: { p: PacienteParaDiferir }) {
  const { hoy } = useReloj();
  return p.alta_iniciada
    ? tituloAltaIniciada(altaAlDia(p.alta_iniciada, hoy))
    : tituloDeAlta(p.estado);
}

/**
 * La pregunta, en una sola hoja para todo el piso. Desde un pendiente: «¿Se difiere el alta?» (No →
 * nada cambia: el pendiente no impide el alta) · Sí → «¿Está grave?» → No: a en evolución; Sí: a en
 * evolución y grave (el motivo, de un toque, como «Marcar grave»; si ya tenía uno, se conserva sin
 * preguntar). Al guardar, el aviso trae «Deshacer».
 */
export function HojaDiferirAlta({
  pregunta,
  alCerrar,
}: {
  pregunta: PreguntaDiferir | null;
  alCerrar: () => void;
}) {
  const piso = usePiso();
  const router = useRouter();
  const [guardando, iniciar] = useTransition();
  // Lo último que se preguntó se sigue pintando mientras la hoja sale.
  const [ultima, setUltima] = useState(pregunta);
  const [paso, setPaso] = useState<"difiere" | "grave" | "motivo">(
    pregunta?.desdePendiente === false ? "grave" : "difiere",
  );
  const [otro, setOtro] = useState("");
  const [error, setError] = useState<string | null>(null);
  if (pregunta && pregunta !== ultima) {
    setUltima(pregunta);
    setPaso(pregunta.desdePendiente ? "difiere" : "grave");
    setOtro("");
    setError(null);
  }
  const q = pregunta ?? ultima;
  if (!q) return null;
  const { p } = q;
  const nombre = p.paciente.nombre;
  const motivoActual = p.grave ? p.grave_motivo?.trim() || null : null;

  function cerrar() {
    alCerrar();
  }

  function guardar(grave: boolean, motivo?: string) {
    if (!q) return;
    guardarAccion(
      iniciar,
      {
        nombre: "Diferir el alta",
        sobre: `alta:${p.estancia_id}`,
        accion: diferirAltaAccion,
        args: (clave) => [q.p.estancia_id, { grave, motivo, pendienteId: q.pendienteId }, clave],
        repetible: true,
      },
      (r) => {
        if (!r.ok) {
          if (r.sesionVencida) piso.revisar(r);
          setError(r.error);
          return;
        }
        const v = r.valor;
        cerrar();
        piso.avisar({
          titulo: "Alta diferida",
          mensaje: `${avisoDiferida(v.grave)} · ${nombre}`,
          icono: v.grave ? "atencion" : "deshacer",
          tono: v.grave ? "rojo" : "naranja",
          enPagina: true,
          accion: {
            etiqueta: "Deshacer",
            alElegir: () =>
              guardarAccion(
                iniciar,
                {
                  nombre: "Deshacer «Diferir alta»",
                  sobre: `alta:${p.estancia_id}`,
                  accion: deshacerDiferirAltaAccion,
                  args: () => [v.diferidaId],
                  repetible: true,
                },
                (d) => {
                  if (piso.revisar(d)) {
                    piso.avisar({
                      titulo: "Se deshizo",
                      mensaje: `${avisoSigueDeAlta(d.valor.graveDeOtro)} · ${nombre}`,
                      icono: "deshacer",
                      tono: "acento",
                      enPagina: true,
                    });
                  }
                  // También si no se deshizo: alguien lo cambió, y se ve cómo está.
                  router.refresh();
                },
              ),
          },
        });
        router.refresh();
      },
    );
  }

  const titulo =
    paso === "difiere"
      ? "¿Se difiere el alta?"
      : paso === "grave"
        ? "¿Está grave?"
        : "¿Por qué está grave?";
  const descripcion =
    paso === "difiere" ? (
      <>
        {nombre} · <ComoEstaDeAlta p={p} />
      </>
    ) : (
      `${nombre} · pasa a en evolución`
    );
  const errorVisible = error ? (
    <p role="alert" className="px-1 text-pie text-rojo-texto">
      {error}
    </p>
  ) : null;

  return (
    <Modal
      abierto={!!pregunta}
      alCerrar={cerrar}
      titulo={titulo}
      descripcion={descripcion}
      tamano="chico"
      cerrarConVelo={!otro.trim()}
      acciones={
        paso === "motivo" ? (
          <>
            <Boton
              onClick={() => guardar(true, otro)}
              cargando={guardando}
              textoCargando="Guardando…"
              disabled={!otro.trim()}
              data-guardar-motivo-diferir=""
            >
              Diferir y marcar grave
            </Boton>
            <Boton variante="gris" onClick={() => setPaso("grave")}>
              Volver
            </Boton>
          </>
        ) : undefined
      }
    >
      <div className="flex flex-col gap-2 pb-2" role="group" aria-label={titulo}>
        {paso === "difiere" ? (
          <>
            <OpcionHoja
              atributo="data-diferir"
              dato="no"
              titulo="No, sigue de alta"
              detalle="El pendiente no detiene el alta"
              icono="sello"
              tono="verde"
              deshabilitada={guardando}
              alElegir={cerrar}
            />
            <OpcionHoja
              atributo="data-diferir"
              dato="si"
              titulo="Sí, diferir"
              detalle="Pasa a en evolución"
              icono="deshacer"
              tono="naranja"
              deshabilitada={guardando}
              alElegir={() => setPaso("grave")}
            />
          </>
        ) : paso === "grave" ? (
          <>
            <OpcionHoja
              atributo="data-grave"
              dato="no"
              titulo="No"
              detalle={
                motivoActual ? `Sigue marcado grave: ${motivoActual}` : "Solo pasa a en evolución"
              }
              icono="deshacer"
              tono="naranja"
              deshabilitada={guardando}
              alElegir={() => guardar(false)}
            />
            <OpcionHoja
              atributo="data-grave"
              dato="si"
              titulo="Sí, está grave"
              detalle={
                motivoActual ? `Grave por ${motivoActual}` : "Queda marcado grave, con su motivo"
              }
              icono="atencion"
              tono="rojo"
              deshabilitada={guardando}
              alElegir={() => (motivoActual ? guardar(true) : setPaso("motivo"))}
            />
            {errorVisible}
          </>
        ) : (
          <>
            {MOTIVOS_GRAVE.map((m) => (
              <OpcionHoja
                key={m}
                atributo="data-motivo-grave"
                dato={m}
                titulo={m}
                detalle="Sale arriba en Resumen de piso y en la entrega"
                icono="atencion"
                tono="rojo"
                deshabilitada={guardando}
                alElegir={() => guardar(true, m)}
              />
            ))}
            <Campo
              etiqueta="Otro motivo"
              placeholder="Motivo breve"
              value={otro}
              maxLength={200}
              onChange={(e) => {
                setOtro(e.target.value);
                setError(null);
              }}
              enterKeyHint="done"
              data-otro-motivo-diferir=""
            />
            {errorVisible}
          </>
        )}
      </div>
    </Modal>
  );
}

/**
 * En la ficha, con el paciente de alta: cómo está (con el alta iniciada: para cuándo y quién la
 * inició, con «Cambiar día») y, por si se complica, «Diferir alta» (a en evolución; 0550). Antes
 * (t4) era «Cancelar alta» y solo para el alta iniciada; ahora es uno solo para cualquier alta.
 */
export function TarjetaDeAlta({ p, egresado }: { p: PacienteDelCenso; egresado?: boolean }) {
  const piso = usePiso();
  const [cambiando, setCambiando] = useState(false);
  const reloj = useReloj();
  const alta = p.alta_iniciada ? altaAlDia(p.alta_iniciada, reloj.hoy) : null;
  // Alta demorada guardada (p20): causa, quién y cuándo, y un solo «Ya se fue» al egreso.
  const detenida = esDemoraGuardada(p);
  const ahora = reloj.ahora();
  const pedida = detenida && p.demora ? ambulanciaPedida(p.demora, ahora) : null;
  return (
    <section
      aria-label={alta ? "Alta iniciada" : "De alta"}
      data-alta-iniciada={alta ? alta.dias : undefined}
      data-de-alta={p.estado}
      data-demora={detenida ? "" : undefined}
      className="esquina-continua flex flex-col gap-2 rounded-grupo bg-verde-suave px-4 py-3"
    >
      <div className="flex items-start gap-3">
        <Icono nombre="sello" tamano={20} grosor={2.2} className="mt-0.5 text-verde-texto" />
        <div className="min-w-0 flex-1">
          <b className="block text-cuerpo font-semibold text-texto">
            <ComoEstaDeAlta p={p} />
          </b>
          <small className="block text-pie text-texto-secundario" suppressHydrationWarning>
            {detenida
              ? lineaDeDemora(p.demora?.motivo ?? p.estado_motivo, p.demora, ahora)
              : alta
                ? [
                    alta.dias <= 0 ? "Listo para alta" : "Prealta",
                    alta.por ? `la inició ${alta.por}` : null,
                    alta.iniciadaEn ? diaYHora(alta.iniciadaEn, ahora, reloj.zona) : null,
                  ]
                    .filter(Boolean)
                    .join(" · ")
                : (p.estado_motivo ?? "Si se complica, se difiere")}
          </small>
          {pedida ? (
            <small
              className="block text-pie text-texto-secundario"
              data-ambulancia-pedida=""
              suppressHydrationWarning
            >
              {pedida}
            </small>
          ) : null}
        </div>
      </div>
      <div className="flex flex-wrap gap-2">
        {detenida ? (
          <EnlaceTransicion
            href={rutaYaSeFue(p.estancia_id)}
            transicion="presentar"
            data-ya-se-fue=""
            className={clasesBoton({ variante: "primario", tamano: "compacto" })}
          >
            <Icono nombre="puerta" tamano={16} grosor={2.4} />
            Ya se fue
          </EnlaceTransicion>
        ) : null}
        {alta ? (
          <Boton
            variante="gris"
            tamano="compacto"
            onClick={() => setCambiando(true)}
            data-cambiar-dia-alta=""
          >
            Cambiar día
          </Boton>
        ) : null}
        <Boton
          variante="gris"
          tamano="compacto"
          onClick={() => piso.diferirAlta(p)}
          data-diferir-alta=""
        >
          Diferir alta
        </Boton>
      </div>
      {alta ? (
        <HojaParaCuando
          abierto={cambiando}
          alCerrar={() => setCambiando(false)}
          p={p}
          alta={alta}
          egresado={egresado}
        />
      ) : null}
    </section>
  );
}
