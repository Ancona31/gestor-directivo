"use client";

/**
 * Riel angosto de camas del pase (p16; maqueta aprobada; el mismo riel de Pendientes en el iPad):
 * solo el número de cama con sus marcas, para que la tarjeta gane el ancho. Marcas: palomita verde
 * (visto por ti; gris, lo vio otra persona), número y raya en rojo (grave), punto azul (recién
 * ingresado o algo nuevo; con número, lo registrado en su historial desde el último pase, 1001), «QX» (programado) y una barrita con el avance de los pendientes de hoy.
 * Se desplaza por dentro; la cama elegida queda a la vista. El nombre completo va en su
 * `aria-label`.
 */
import { useEffect, useRef, useState } from "react";
import { clases, Icono, Modal } from "@/componentes/ui";
import { TextoCama } from "@/componentes/censo/TextoCama";
import type { PacienteDelCenso } from "@/lib/datos/censo";
import { textoEsperaCama } from "@/lib/dominio/censo";
import { usePiso } from "../../_piso/contexto";
import { sigueNuevo, useVistos } from "../../_piso/vistos";

export interface MarcasCama {
  vistoMio: boolean;
  vistoOtro: boolean;
  /** Pendientes cerrados hoy (de «Lo último» de la lectura). */
  hechosHoy: number;
  /** Entradas del historial desde el último pase de visita (1001). */
  nuevosDesdePase: number;
}

export function RielCamas({
  lista,
  indice,
  marcas,
  alElegir,
  cambiados,
}: {
  lista: readonly PacienteDelCenso[];
  indice: number;
  marcas: (p: PacienteDelCenso) => MarcasCama;
  alElegir: (i: number) => void;
  cambiados: ReadonlySet<string>;
}) {
  const piso = usePiso();
  const vistos = useVistos();
  const caja = useRef<HTMLDivElement>(null);
  const [leyenda, setLeyenda] = useState(false);
  useEffect(() => {
    const c = caja.current;
    const el = c?.querySelector<HTMLElement>('[aria-current="true"]');
    if (!c || !el) return;
    const arriba = el.offsetTop - c.offsetTop;
    if (arriba < c.scrollTop + 4 || arriba + el.offsetHeight > c.scrollTop + c.clientHeight - 4)
      c.scrollTop = arriba - c.clientHeight / 2 + el.offsetHeight / 2;
  }, [indice]);
  return (
    <nav
      aria-label="Camas del pase"
      data-riel-pase=""
      className="esquina-continua sticky top-[calc(var(--zona-superior)+1rem)] flex max-h-[calc(100dvh-var(--zona-superior)-6rem)] w-[4.75rem] shrink-0 flex-col self-start overflow-hidden rounded-[18px] bg-superficie lg:top-4 lg:max-h-[calc(100dvh-2rem)]"
    >
      <div
        ref={caja}
        role="list"
        className="flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto overscroll-contain p-1.5 [scrollbar-width:thin]"
      >
        {lista.map((p, i) => {
          const m = marcas(p);
          const abiertos = p.pendientes.filter((x) => !piso.oculto(x.id)).length;
          const total = abiertos + m.hechosHoy;
          const avance = total ? m.hechosHoy / total : 1;
          const actual = i === indice;
          const nuevo =
            p.recienIngresado ||
            p.pendientes.some((x) => sigueNuevo(x, vistos)) ||
            m.nuevosDesdePase > 0;
          const qx = p.estadoEfectivo === "programado";
          const lugar = p.cama ?? (p.espera_cama ? textoEsperaCama(p.espera_cama) : "Sin cama");
          return (
            <div role="listitem" key={p.estancia_id} className="shrink-0">
              <button
                type="button"
                data-cama-lista={p.estancia_id}
                aria-current={actual ? "true" : undefined}
                aria-label={[
                  p.cama ? `Cama ${p.cama}` : lugar,
                  p.paciente.nombre,
                  p.grave ? "grave" : null,
                  m.vistoMio ? "visto" : m.vistoOtro ? "lo vio otra persona" : null,
                  m.nuevosDesdePase > 0
                    ? `${m.nuevosDesdePase} ${m.nuevosDesdePase === 1 ? "registro nuevo" : "registros nuevos"} desde el último pase`
                    : nuevo
                      ? "con algo nuevo"
                      : null,
                  qx ? "programado" : null,
                  `${m.hechosHoy} de ${total} pendientes de hoy`,
                ]
                  .filter(Boolean)
                  .join(", ")}
                onClick={() => alElegir(i)}
                data-en-vivo={cambiados.has(p.estancia_id) ? "" : undefined}
                className={clases(
                  "boton-resorte relative flex min-h-[3.25rem] w-full flex-col items-center justify-center gap-1 rounded-xl px-1 pt-3 pb-[7px] font-[family-name:var(--font-redondeada)] font-bold tabular-nums",
                  actual
                    ? p.grave
                      ? "bg-rojo text-sobre-rojo"
                      : "bg-acento-solido text-sobre-acento"
                    : p.grave
                      ? "text-rojo-texto hover:bg-relleno"
                      : "text-texto hover:bg-relleno",
                  !actual && cambiados.has(p.estancia_id) && "resalte-en-vivo",
                )}
              >
                {p.grave && !actual ? (
                  <i
                    aria-hidden="true"
                    className="absolute top-2.5 bottom-2.5 left-[3px] w-[3px] rounded-full bg-rojo"
                  />
                ) : null}
                {m.nuevosDesdePase > 0 ? (
                  <span
                    aria-hidden="true"
                    data-marca-nuevo=""
                    data-nuevos-desde-pase={m.nuevosDesdePase}
                    className={clases(
                      "absolute top-[3px] left-1 grid h-4 min-w-4 place-items-center rounded-full px-1 text-[9px] leading-none font-extrabold",
                      actual ? "bg-white text-acento" : "bg-sistema-azul text-white",
                    )}
                  >
                    {m.nuevosDesdePase > 9 ? "9+" : m.nuevosDesdePase}
                  </span>
                ) : nuevo ? (
                  <i
                    aria-hidden="true"
                    data-marca-nuevo=""
                    className={clases(
                      "absolute top-[5px] left-1.5 size-2 rounded-full",
                      actual ? "bg-white" : "bg-sistema-azul",
                    )}
                  />
                ) : qx ? (
                  <span
                    aria-hidden="true"
                    className={clases(
                      "absolute top-[3px] left-1 text-[9px] font-extrabold tracking-[0.02em]",
                      actual ? "text-white" : "text-sistema-morado",
                    )}
                  >
                    QX
                  </span>
                ) : null}
                {m.vistoMio || m.vistoOtro ? (
                  <span
                    aria-hidden="true"
                    data-marca-visto={m.vistoMio ? "mio" : "otro"}
                    className={clases(
                      "absolute top-[3px] right-[3px] grid size-4 place-items-center rounded-full text-white",
                      m.vistoMio ? "bg-verde" : "bg-texto-terciario",
                    )}
                  >
                    <Icono nombre="cheque" tamano={10} grosor={3.4} />
                  </span>
                ) : null}
                <TextoCama
                  cama={p.cama ?? "Esp."}
                  className="leading-none"
                  tamanos={{ normal: "text-[17px]", media: "text-[13px]", chica: "text-[11px]" }}
                />
                <span
                  aria-hidden="true"
                  className={clases(
                    "block h-1 w-[34px] overflow-hidden rounded-full",
                    actual ? "bg-white/35" : "bg-relleno-fuerte",
                  )}
                >
                  <span
                    className={clases(
                      "block h-full rounded-full transition-[width] duration-(--duracion-media) ease-out",
                      actual ? "bg-white" : avance >= 1 ? "bg-verde" : "bg-acento-solido",
                    )}
                    style={{ width: `${Math.round(avance * 100)}%` }}
                  />
                </span>
              </button>
            </div>
          );
        })}
      </div>
      <div className="flex shrink-0 justify-center border-t-[0.5px] border-separador p-1.5">
        <button
          type="button"
          onClick={() => setLeyenda(true)}
          aria-label="Qué significa cada marca del riel"
          className="boton-resorte h-8 w-9 rounded-[10px] text-subencabezado font-bold text-texto-secundario hover:bg-relleno"
        >
          ?
        </button>
      </div>
      <Modal
        abierto={leyenda}
        alCerrar={() => setLeyenda(false)}
        titulo="Qué dice el riel"
        tamano="chico"
      >
        <ul className="flex flex-col gap-2.5 pb-3 text-subencabezado text-texto">
          {[
            ["Palomita verde", "La viste tú hoy (gris: la vio otra persona)."],
            ["Número en rojo", "Grave."],
            [
              "Punto azul",
              "Recién ingresado o algo nuevo; con número, lo registrado desde el último pase.",
            ],
            ["QX", "Programado para cirugía."],
            ["Barrita", "Avance de los pendientes de hoy (verde: todo hecho)."],
          ].map(([a, b]) => (
            <li key={a}>
              <b className="font-semibold">{a}:</b>{" "}
              <span className="text-texto-secundario">{b}</span>
            </li>
          ))}
        </ul>
      </Modal>
    </nav>
  );
}
