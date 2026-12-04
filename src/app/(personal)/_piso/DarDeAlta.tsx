"use client";

/**
 * «Dar de alta» al paciente al corriente (0530; docs/especificacion/origen/dar-de-alta-al-corriente.md).
 *
 *  · `BotonDarDeAlta`: a la vista en la ficha y en el pase SOLO cuando el paciente está al corriente
 *    (`alCorriente`, la misma regla que la base). Si se agrega un pendiente, desaparece.
 *  · `HojaParaCuando`: una pregunta, «¿Para cuándo?» · Hoy · Mañana · En 2 días · En 3 días · Otra
 *    fecha. Un toque guarda (tarjeta → «Dar de alta» → «Hoy» = 2 toques) y deja «Deshacer».
 *  · `TarjetaAltaIniciada`: en la ficha, el día tentativo con «Cambiar día» y «Cancelar alta» (vuelve
 *    al estado de antes) por si se complica.
 * No genera pendientes de egreso: solo cambia el estado. El egreso real sigue siendo «Egresar».
 */
import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import { Boton, Campo, clases, Icono, Modal } from "@/componentes/ui";
import type { PacienteDelCenso } from "@/lib/datos/censo";
import {
  alCorriente,
  avisoAlta,
  detalleParaCuando,
  diaYHora,
  hoyEnZona,
  MAX_DIAS_ALTA,
  motivoFechaAlta,
  OPCIONES_PARA_CUANDO,
  sumarDias,
  tituloAltaIniciada,
  type AltaIniciada,
} from "@/lib/dominio/censo";
import { cambiarFechaAltaAccion, cancelarAltaAccion, darDeAltaAccion } from "./acciones";
import { usePiso } from "./contexto";

/** ¿Va el botón a la vista? Al corriente con lo que se ve (sin los recién resueltos de un toque). */
export function darDeAltaALaVista(p: PacienteDelCenso, oculto: (id: string) => boolean): boolean {
  return (
    !p.alta_iniciada && alCorriente({ ...p, pendientes: p.pendientes.filter((x) => !oculto(x.id)) })
  );
}

export function useDarDeAltaALaVista(p: PacienteDelCenso): boolean {
  return darDeAltaALaVista(p, usePiso().oculto);
}

const nuevaClave = () =>
  typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : undefined;

type Dia = { dias: number } | { fecha: string };

/**
 * «¿Para cuándo?». Sin `alta`, inicia el alta; con `alta`, cambia su día. Al guardar se cierra y el
 * aviso trae «Deshacer» (cancelar el alta, o regresar al día de antes).
 */
export function HojaParaCuando({
  abierto,
  alCerrar,
  p,
  alta,
}: {
  abierto: boolean;
  alCerrar: () => void;
  p: PacienteDelCenso;
  alta?: AltaIniciada | null;
}) {
  const piso = usePiso();
  const router = useRouter();
  const [guardando, iniciar] = useTransition();
  const [otra, setOtra] = useState(false);
  const [fecha, setFecha] = useState("");
  const [error, setError] = useState<string | null>(null);
  const clave = useRef<string | undefined>(undefined);
  // Solo para leer las fechas en pantalla; el día lo calcula la base con el calendario de la unidad.
  const hoy = hoyEnZona(new Date());
  const nombre = p.paciente.nombre;

  function cerrar() {
    setOtra(false);
    setFecha("");
    setError(null);
    clave.current = undefined;
    alCerrar();
  }

  function guardar(dia: Dia) {
    if ("fecha" in dia) {
      const m = motivoFechaAlta(dia.fecha, hoy);
      if (m) return setError(m);
    }
    // Una clave por apertura: reintentar tras un error de red no inicia dos altas.
    if (!alta && !clave.current) clave.current = nuevaClave();
    iniciar(async () => {
      const r = alta
        ? await cambiarFechaAltaAccion(alta.altaId, dia)
        : await darDeAltaAccion(p.estancia_id, dia, clave.current);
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
            iniciar(async () => {
              const d = anterior
                ? await cambiarFechaAltaAccion(v.altaId, anterior)
                : await cancelarAltaAccion(v.altaId);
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
            }),
        },
      });
      router.refresh();
    });
  }

  return (
    <Modal
      abierto={abierto}
      alCerrar={cerrar}
      titulo="¿Para cuándo?"
      descripcion={alta ? `${nombre} · ahora: ${tituloAltaIniciada(alta).toLowerCase()}` : nombre}
      tamano="chico"
      acciones={
        otra ? (
          <>
            <Boton
              onClick={() => guardar({ fecha })}
              cargando={guardando}
              disabled={!fecha}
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
                deshabilitada={guardando}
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

function OpcionDia({
  titulo,
  detalle,
  alElegir,
  deshabilitada,
  actual = false,
  dato,
  icono = "sello",
}: {
  titulo: string;
  detalle: string;
  alElegir: () => void;
  deshabilitada: boolean;
  actual?: boolean;
  dato: string;
  icono?: "sello" | "calendario";
}) {
  return (
    <button
      type="button"
      data-para-cuando={dato}
      aria-current={actual ? "true" : undefined}
      disabled={deshabilitada}
      onClick={alElegir}
      className={clases(
        "boton-resorte esquina-continua flex min-h-fila w-full items-center gap-3 rounded-[14px] bg-superficie px-4 py-2 text-left disabled:opacity-50",
        actual && "ring-2 ring-verde",
      )}
    >
      <span className="grid size-8 shrink-0 place-items-center rounded-full bg-verde-suave text-verde-texto">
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
}: {
  alTocar: () => void;
  className?: string;
  tabIndex?: number;
}) {
  return (
    <button
      type="button"
      data-dar-de-alta=""
      onClick={alTocar}
      tabIndex={tabIndex}
      className={clases(
        "boton-resorte esquina-continua inline-flex min-h-toque items-center justify-center gap-2 rounded-full bg-verde-suave px-4 text-cuerpo font-semibold text-verde-texto active:brightness-95",
        className,
      )}
    >
      <Icono nombre="sello" tamano={18} grosor={2.2} />
      Dar de alta
    </button>
  );
}

/**
 * En la ficha, con el alta iniciada: para cuándo, quién la inició y, por si se complica, «Cambiar
 * día» y «Cancelar alta» (vuelve a su estado de antes).
 */
export function TarjetaAltaIniciada({ p, alta }: { p: PacienteDelCenso; alta: AltaIniciada }) {
  const piso = usePiso();
  const router = useRouter();
  const [cambiando, setCambiando] = useState(false);
  const [guardando, iniciar] = useTransition();
  const nombre = p.paciente.nombre;
  function cancelar() {
    iniciar(async () => {
      const r = await cancelarAltaAccion(alta.altaId);
      if (!piso.revisar(r)) return;
      piso.avisar({
        titulo: "Alta cancelada",
        mensaje: `Sigue en evolución · ${nombre}`,
        icono: "deshacer",
        tono: "acento",
        enPagina: true,
        accion: {
          etiqueta: "Deshacer",
          alElegir: () =>
            iniciar(async () => {
              const d = await darDeAltaAccion(p.estancia_id, { fecha: alta.fecha });
              if (piso.revisar(d)) router.refresh();
            }),
        },
      });
      router.refresh();
    });
  }
  return (
    <section
      aria-label="Alta iniciada"
      data-alta-iniciada={alta.dias}
      className="esquina-continua flex flex-col gap-2 rounded-grupo bg-verde-suave px-4 py-3"
    >
      <div className="flex items-start gap-3">
        <Icono nombre="sello" tamano={20} grosor={2.2} className="mt-0.5 text-verde-texto" />
        <div className="min-w-0 flex-1">
          <b className="block text-cuerpo font-semibold text-texto">{tituloAltaIniciada(alta)}</b>
          <small className="block text-pie text-texto-secundario" suppressHydrationWarning>
            {[
              alta.dias <= 0 ? "Listo para alta" : "Prealta",
              alta.por ? `la inició ${alta.por}` : null,
              alta.iniciadaEn ? diaYHora(alta.iniciadaEn, new Date()) : null,
            ]
              .filter(Boolean)
              .join(" · ")}
          </small>
        </div>
      </div>
      <div className="flex flex-wrap gap-2">
        <Boton
          variante="gris"
          tamano="compacto"
          onClick={() => setCambiando(true)}
          disabled={guardando}
          data-cambiar-dia-alta=""
        >
          Cambiar día
        </Boton>
        <Boton
          variante="gris"
          tamano="compacto"
          onClick={cancelar}
          cargando={guardando}
          data-cancelar-alta=""
        >
          Cancelar alta
        </Boton>
      </div>
      <HojaParaCuando abierto={cambiando} alCerrar={() => setCambiando(false)} p={p} alta={alta} />
    </section>
  );
}
