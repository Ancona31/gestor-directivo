"use client";

import { useSearchParams } from "next/navigation";
import { useLayoutEffect, useRef, useState } from "react";
import { Aviso, Boton, ControlSegmentado, Icono } from "@/componentes/ui";
import type { RespuestaDelProveedor, ResultadoRespuesta } from "@/lib/datos/material/proveedor";
import {
  cambioAlgo,
  diaLargo,
  firmaDe,
  leFaltaContestar,
  loQueVe,
  lunesDe,
  marcasConLoSuyo,
  marcasDe,
  mayuscula,
  rangoDeSemana,
  sumarDias,
  type CirugiaCancelada,
  type DiaDelProveedor,
  type LoQueNoChoco,
  type Marcas,
  type SolicitudDelProveedor,
} from "@/lib/material/proveedor";
import { useOcupacion } from "@/lib/navegacion/useOcupacion";
import { Canceladas } from "./Canceladas";
import { DetalleCirugia, type Mensaje } from "./DetalleCirugia";
import { ir } from "./navegacion";
import { InsigniaProveedor } from "./piezas";

/** Lo que está marcando: sobre qué pedido (`firma`) y qué tenía enfrente al empezar (`abierto`). */
interface Borrador {
  firma: string;
  abierto: string;
  marcas: Marcas;
}
/** Tras «Dejar lo de ahora»: lo suyo que no chocó, encima de lo que se vuelva a leer. */
interface Rescatado {
  suyo: LoQueNoChoco;
}
/** Lo que está marcando, si todavía vale para lo que se ve. */
const marcasVigentes = (
  s: SolicitudDelProveedor,
  b: Borrador | Rescatado | undefined,
): Marcas | null =>
  !b ? null : "suyo" in b ? marcasConLoSuyo(s, b.suyo) : b.firma === firmaDe(s) ? b.marcas : null;

export type Confirmar = (r: RespuestaDelProveedor) => Promise<ResultadoRespuesta>;

const ESCRITORIO = "(min-width: 900px)";
const SIGUE_LO_SUYO = "Lo demás que cambiaste sigue aquí: falta guardarlo.";
const CAMBIO = "El pedido cambió. Ya está al día: revísalo y confirma.";

/**
 * Lo que ya tiene fecha, por día o por semana. En la computadora, la lista y la cirugía lado a lado; en
 * el teléfono, una y luego la otra (el botón de regresar vuelve a la lista).
 */
export function Cirugias({
  dia,
  solicitudes,
  canceladas,
  confirmar,
  releer,
}: {
  dia: DiaDelProveedor;
  solicitudes: SolicitudDelProveedor[];
  canceladas: CirugiaCancelada[];
  confirmar: Confirmar;
  /** Vuelve a leer la página. */
  releer: () => void;
}) {
  const pedida = useSearchParams().get("solicitud");
  const [vista, setVista] = useState<"dia" | "semana">("semana");
  const [enDia, setEnDia] = useState(dia.hoy);
  const [borradores, setBorradores] = useState<Record<string, Borrador | Rescatado>>({});
  const [mensaje, setMensaje] = useState<(Mensaje & { id: string }) | null>(null);

  const f = enDia < dia.hoy ? dia.hoy : enDia > dia.tope ? dia.tope : enDia;
  const lunes = lunesDe(f);
  const desde = vista === "dia" ? f : lunes;
  const hasta = vista === "dia" ? f : sumarDias(lunes, 6);
  const lista = solicitudes.filter((s) => s.fecha >= desde && s.fecha <= hasta);
  const elegida = solicitudes.find((s) => s.id === pedida) ?? null;
  const abierta = elegida ?? lista.find(leFaltaContestar) ?? lista[0] ?? null;
  const siguiente = solicitudes.find((s) => s.fecha > hasta);

  // Lo que estaba marcando deja de valer si el pedido, el día o su respuesta cambiaron.
  const guardado = abierta ? borradores[abierta.id] : undefined;
  const vigente = abierta && marcasVigentes(abierta, guardado);
  const marcas = abierta ? (vigente ?? marcasDe(abierta)) : null;
  // Mientras marca, lo visto no cambia aunque la página se vuelva a leer.
  const enfrente = abierta
    ? vigente && guardado && "abierto" in guardado
      ? guardado.abierto
      : JSON.stringify([abierta.id, abierta.fecha, loQueVe(abierta)])
    : "";
  const suMensaje =
    mensaje && mensaje.id === abierta?.id
      ? // Se dejó lo de otra persona: si queda algo suyo, falta guardarlo.
        vigente && guardado && "suyo" in guardado && cambioAlgo(abierta, vigente)
        ? { ...mensaje, texto: `${mensaje.texto} ${SIGUE_LO_SUYO}` }
        : mensaje
      : guardado && !vigente
        ? { tono: "aviso" as const, texto: CAMBIO }
        : null;
  useOcupacion(
    "captura",
    solicitudes.some((s) => {
      const m = marcasVigentes(s, borradores[s.id]);
      return m !== null && cambioAlgo(s, m);
    }),
  );

  // En el teléfono: la cirugía abre desde arriba y, al regresar, la lista queda donde estaba.
  const antes = useRef(0);
  const enDetalle = elegida !== null;
  useLayoutEffect(() => {
    if (window.matchMedia(ESCRITORIO).matches) return;
    window.scrollTo(0, enDetalle ? 0 : antes.current);
  }, [enDetalle]);

  const empujada = useRef(false);
  function elegir(id: string) {
    const ancho = window.matchMedia(ESCRITORIO).matches;
    if (!ancho) antes.current = window.scrollY;
    empujada.current = !ancho;
    setMensaje(null);
    ir({ solicitud: id }, ancho);
  }
  function regresar() {
    setMensaje(null);
    if (empujada.current) window.history.back();
    else ir({}, true);
    empujada.current = false;
  }
  function verDia(nuevo: string) {
    setEnDia(nuevo < dia.hoy ? dia.hoy : nuevo > dia.tope ? dia.tope : nuevo);
    if (pedida) ir({}, true);
  }
  const olvidar = (id: string) =>
    setBorradores((b) => Object.fromEntries(Object.entries(b).filter(([k]) => k !== id)));

  const paso = vista === "dia" ? 1 : 7;
  const mover = (sentido: 1 | -1) => (
    <button
      type="button"
      className="prv-icono"
      aria-label={`${vista === "dia" ? "Día" : "Semana"} ${sentido < 0 ? "anterior" : "siguiente"}`}
      title={sentido < 0 ? "Anterior" : "Siguiente"}
      disabled={sentido < 0 ? desde <= dia.hoy : hasta >= dia.tope}
      onClick={() => verDia(sumarDias(vista === "dia" ? f : lunes, sentido * paso))}
    >
      <Icono
        nombre="chevron-derecha"
        tamano={18}
        grosor={2.4}
        className={sentido < 0 ? "rotate-180" : undefined}
      />
    </button>
  );

  return (
    <div className="prv-dos" data-detalle={enDetalle || undefined}>
      <section className="prv-lista" aria-label="Cirugías con fecha">
        {mensaje && !solicitudes.some((s) => s.id === mensaje.id) ? (
          <Aviso tono={mensaje.tono === "error" ? "error" : "atencion"} anunciar="cortes">
            {mensaje.texto}
          </Aviso>
        ) : null}
        <Canceladas lista={canceladas} />
        <div className="prv-barra">
          <ControlSegmentado
            etiqueta="Vista"
            opciones={[
              { valor: "dia", etiqueta: "Día" },
              { valor: "semana", etiqueta: "Semana" },
            ]}
            valor={vista}
            alCambiar={(v) => setVista(v === "dia" ? "dia" : "semana")}
          />
          <span className="prv-mover">
            {mover(-1)}
            {mover(1)}
          </span>
        </div>
        <h2 className="prv-rango">
          {vista === "dia" ? mayuscula(diaLargo(f)) : rangoDeSemana(lunes)}
        </h2>
        {[...new Set(lista.map((s) => s.fecha))].map((d) => (
          <div key={d}>
            {vista === "semana" ? <h3 className="prv-dia">{mayuscula(diaLargo(d))}</h3> : null}
            <ul role="list" className="prv-tarjeta">
              {lista
                .filter((s) => s.fecha === d)
                .map((s) => (
                  <li key={s.id}>
                    <button
                      type="button"
                      className="prv-cirugia"
                      aria-current={abierta?.id === s.id ? "true" : undefined}
                      onClick={() => elegir(s.id)}
                    >
                      <span className="prv-cr">
                        <b>{s.paciente}</b>
                        <small>
                          {[
                            s.urgencia ? "Urgencia" : s.turno ? mayuscula(s.turno) : null,
                            s.opciones.map((o) => o.nombre).join(" / "),
                          ]
                            .filter(Boolean)
                            .join(" · ")}
                        </small>
                      </span>
                      <InsigniaProveedor estado={s.estado} />
                    </button>
                  </li>
                ))}
            </ul>
          </div>
        ))}
        {lista.length === 0 ? (
          <div className="prv-vacio">
            <p>Sin cirugías con tu material {vista === "dia" ? "este día" : "esta semana"}.</p>
            {siguiente ? (
              <Boton variante="plano" onClick={() => verDia(siguiente.fecha)}>
                Ver el {diaLargo(siguiente.fecha)}
              </Boton>
            ) : null}
          </div>
        ) : null}
      </section>
      {abierta && marcas ? (
        <DetalleCirugia
          key={abierta.id}
          s={abierta}
          dia={dia}
          marcas={marcas}
          abierto={enfrente}
          mensaje={suMensaje}
          alMarcar={(m) => {
            setMensaje(null);
            setBorradores((b) => ({
              ...b,
              [abierta.id]: { firma: firmaDe(abierta), abierto: enfrente, marcas: m },
            }));
          }}
          alRegresar={regresar}
          confirmar={confirmar}
          alDejar={(suyo) => {
            setBorradores((b) => ({ ...b, [abierta.id]: { suyo } }));
            setMensaje({
              id: abierta.id,
              tono: "aviso",
              texto: "Quedó lo que ya había contestado tu empresa.",
            });
            releer();
          }}
          alContestar={(r) => {
            if (r.ok) olvidar(abierta.id);
            else if (r.codigo === "cambio" || r.codigo === "plazo") olvidar(abierta.id);
            setMensaje({
              id: abierta.id,
              tono: r.ok
                ? "listo"
                : r.codigo === "cambio" || r.codigo === "plazo"
                  ? "aviso"
                  : "error",
              texto: r.ok ? "Listo. La jefatura ya lo ve." : r.error,
              entrar: !r.ok && r.codigo === "sesion",
            });
          }}
        />
      ) : null}
    </div>
  );
}
