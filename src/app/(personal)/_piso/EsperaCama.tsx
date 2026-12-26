"use client";

/**
 * «Espera cama» (0193, 0410) en las pantallas del piso:
 * · TiempoEspera: "19 h", en el tono de atención de los pendientes antiguos pasado el umbral del
 *   jefe (8 h de fábrica; el mismo en urgencias y en recuperación).
 * · MarcaEspera: "URG · Pasillo 1 · 19 h" / "REC · 2 h" con el reloj de arena (una línea, sobria;
 *   el tiempo no se corta).
 * · TarjetaEspera: en la ficha, «Espera cama · Urgencias», desde cuándo, «Cambiar dónde espera»
 *   (lugar de un toque + detalle, en la misma tarjeta; pasar de urgencias a recuperación abre un
 *   tramo nuevo en la base) y «Asignar cama» a la vista (el cambio de cama de siempre, que cierra
 *   la espera).
 */
import { useState, useTransition } from "react";
import { useCuidarDia, useReloj, useUltimo } from "@/componentes/RelojDelHospital";
import { Boton, CampoEmbudo, EnlaceTransicion, Icono, clases } from "@/componentes/ui";
import { DetalleEspera, SelectorLugarEspera } from "@/componentes/censo/LugarEspera";
import {
  detalleEspera,
  enLugarEspera,
  esperaPasaDelUmbral,
  horaCorta,
  instanteDeHoraPasada,
  lugarDe,
  lugarEspera,
  NOMBRE_LUGAR_ESPERA,
  textoEsperaCama,
  tiempoEsperaDe,
  type EsperaCama,
  type EsperaVista,
  type LoVistoDeEspera,
  type LugarEspera,
  escribirDatoDeCama,
} from "@/lib/dominio/censo";
import {
  anotarDondeEsperaAccion,
  type RespuestaSalida,
} from "@/app/(personal)/censo/[estancia]/acciones-salidas";
import { usePreguntaDeChoque } from "@/componentes/censo/TarjetaDeChoque";
import { useVisto } from "@/componentes/ui";
import { vistoTrasChoque } from "@/lib/dominio/guardado";
import { usePiso } from "./contexto";
import type { Resultado } from "./acciones";
import { guardarAccion } from "@/lib/navegacion/acciones";

const comoResultado = <T,>(r: RespuestaSalida<T>): Resultado<T> =>
  r.ok ? r : { ok: false, error: r.error, sesionVencida: r.codigo === "sesion", choque: r.choque };

/** «Urgencias · Pasillo 3», para un botón. */
const corto = (t: string) => t.replace(/^Espera cama · /, "");

/** "19 h", en tono de atención si pasa del umbral. */
export function TiempoEspera({ e, umbral }: { e: EsperaCama; umbral: number }) {
  const alerta = esperaPasaDelUmbral(e, umbral);
  return (
    <span
      data-tiempo-espera=""
      data-alerta={alerta ? "" : undefined}
      className={alerta ? "font-bold text-naranja-texto" : undefined}
      suppressHydrationWarning
    >
      {tiempoEsperaDe(e)}
    </span>
  );
}

/** La marca en una línea: ⏳ "URG · Pasillo 1 · 19 h" (si no cabe, se corta el lugar, no el tiempo). */
export function MarcaEspera({
  e,
  umbral,
  completa = false,
  className,
}: {
  e: EsperaCama;
  umbral: number;
  /** El lugar con todas sus letras: «Espera cama · Recuperación» en vez de «REC». */
  completa?: boolean;
  className?: string;
}) {
  return (
    <span
      data-espera-cama=""
      suppressHydrationWarning
      aria-label={`Espera cama ${enLugarEspera(e)}${detalleEspera(e) && lugarDe(e) !== "otro" ? `, ${detalleEspera(e)}` : ""}, ${tiempoEsperaDe(e)}`}
      className={clases("inline-flex min-w-0 items-center gap-1 text-texto-secundario", className)}
    >
      <Icono nombre="reloj-arena" tamano={13} grosor={2.2} className="shrink-0" />
      {completa ? (
        // Con todas sus letras: pasa a otro renglón antes que cortarse.
        <span className="min-w-0" aria-hidden="true" suppressHydrationWarning>
          {textoEsperaCama(e)} · <TiempoEspera e={e} umbral={umbral} />
        </span>
      ) : (
        <>
          <span className="min-w-0 truncate" aria-hidden="true">
            {lugarEspera(e)}
          </span>
          <span className="shrink-0" aria-hidden="true" suppressHydrationWarning>
            {" · "}
            <TiempoEspera e={e} umbral={umbral} />
          </span>
        </>
      )}
    </span>
  );
}

/** En la ficha: dónde espera, desde cuándo, "Cambiar" y "Asignar cama". */
export function TarjetaEspera({
  e,
  estanciaId,
  nombre,
  reloj = null,
}: {
  e: EsperaCama;
  estanciaId: string;
  nombre: string;
  /** Reloj de meta (cadera): corre desde la llegada a urgencias y no se reinicia al subir. */
  reloj?: {
    nombre: string;
    horas: number;
    meta: number;
    nivel: "verde" | "amarillo" | "rojo";
  } | null;
}) {
  const piso = usePiso();
  const { ahora, zona } = useReloj();
  const [editando, setEditando] = useState(false);
  const [lugar, setLugar] = useState<LugarEspera>(lugarDe(e));
  const [detalle, setDetalle] = useState("");
  const [hora, setHora] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [ocupado, iniciar] = useTransition();
  const { cuidar, confirmando } = useCuidarDia();
  // Lo que se veía al abrir: con eso se compara, aunque la ficha se refresque mientras se escribe (1431).
  const { visto } = useVisto<EsperaVista>(editando ? e.id : null, {
    donde: { lugar: lugarDe(e), detalle: e.detalle ?? null },
    desde: e.desde,
  });
  const abierta = visto.donde;
  const { preguntar, tarjeta } = usePreguntaDeChoque(ocupado);
  const cambiaDeLugar = lugar !== abierta.lugar;
  const abrir = () => {
    setLugar(lugarDe(e));
    setDetalle(detalleEspera(e));
    setHora("");
    setError(null);
    setEditando(true);
  };
  const guardar = () => {
    if (ocupado || confirmando) return;
    setError(null);
    // Sin hora escrita, la pone la base: no hay nada que confirmar.
    if (hora) cuidar(enviarLoDeAhora, setError);
    else enviar();
  };
  const enviar = () => {
    const desde = hora ? instanteDeHoraPasada(hora, ahora(), zona) : null;
    if (hora && !desde) {
      piso.avisar({ titulo: "Revisa la hora", icono: "atencion", tono: "naranja" });
      return;
    }
    if (lugar === "otro" && !detalle.trim()) {
      piso.avisar({ titulo: "Escribe dónde espera", icono: "atencion", tono: "naranja" });
      return;
    }
    // Sin tocar el lugar ni el detalle, va lo que se veía tal cual: así se nota que solo cambia la hora.
    const igual = lugar === abierta.lugar && detalle.trim() === detalleEspera(abierta);
    mandar({ lugar, detalle: igual ? (abierta.detalle ?? "") : detalle.trim(), desde }, visto);
  };
  const mandar = (
    d: { lugar: LugarEspera; detalle: string; desde: string | null },
    conVisto: LoVistoDeEspera,
  ) =>
    guardarAccion(
      iniciar,
      {
        nombre: "Cambiar dónde espera cama",
        accion: anotarDondeEsperaAccion,
        args: (clave) => [estanciaId, { ...d, visto: conVisto, clave }],
        repetible: true,
      },
      (cruda) => {
        const r = comoResultado(cruda);
        preguntar(null);
        if (!r.ok && r.choque) {
          const { choque } = r;
          const cambio = choque.tipo === "egresado" ? null : choque.datos[0];
          const laHora = cambio?.dato === "desde";
          const decir = (iso: unknown) =>
            typeof iso === "string" ? `Desde ${horaCorta(iso, ahora(), zona)}` : "";
          const mio = laHora
            ? decir(d.desde)
            : textoEsperaCama({ lugar: d.lugar, detalle: d.detalle || null });
          const hay = laHora
            ? decir(cambio?.ahora)
            : escribirDatoDeCama("donde", cambio?.ahora ?? null);
          preguntar({
            choque:
              laHora && cambio
                ? { tipo: "cambio", datos: [{ ...cambio, dato: "hora", ahora: hay }] }
                : choque,
            paciente: nombre,
            zona,
            tuyo: mio,
            elegir: cambio
              ? {
                  titulo: laHora ? "Ya cambiaron la hora" : "Ya cambiaron dónde espera",
                  alAbrir: `Al abrir decía ${laHora ? decir(conVisto.desde) : textoEsperaCama(conVisto.donde)}`,
                  textoDejar: `Dejar «${corto(hay)}»`,
                  textoPoner: `Poner «${corto(mio)}»`,
                  alDejar: () => {
                    preguntar(null);
                    setEditando(false);
                  },
                  alPoner: () => mandar(d, vistoTrasChoque(conVisto, choque)),
                }
              : null,
          });
          return;
        }
        if (!piso.revisar(r)) return;
        setEditando(false);
        piso.avisar({
          titulo: textoEsperaCama(r.valor),
          mensaje: nombre,
          icono: "reloj-arena",
          tono: "acento",
        });
      },
    );
  const enviarLoDeAhora = useUltimo(enviar);
  return (
    <section
      aria-label="Espera cama"
      data-tarjeta-espera=""
      data-lugar={lugarDe(e)}
      className="esquina-continua flex flex-col rounded-grupo bg-superficie px-4 py-3"
    >
      <div className="flex items-center gap-3">
        <span
          aria-hidden="true"
          className="inline-flex size-8 shrink-0 items-center justify-center rounded-[9px] bg-naranja-suave text-naranja-texto"
        >
          <Icono nombre="reloj-arena" tamano={17} grosor={2.2} />
        </span>
        <div className="flex min-w-0 flex-1 flex-col">
          <p className="text-subencabezado font-semibold text-texto">
            Espera cama · {lugarDe(e) === "otro" ? lugarEspera(e) : NOMBRE_LUGAR_ESPERA[lugarDe(e)]}
          </p>
          <p className="text-pie text-texto-secundario" suppressHydrationWarning>
            <span data-lugar-espera="">{lugarEspera(e)}</span> · desde{" "}
            {horaCorta(e.desde, ahora(), zona)}
            {e.aproximada ? (
              <span data-llegada-aproximada=""> (aprox., hora del ingreso)</span>
            ) : null}{" "}
            · <TiempoEspera e={e} umbral={piso.umbralEspera} />
          </p>
          {reloj ? (
            <p
              data-reloj-meta=""
              className={clases(
                "text-pie",
                reloj.nivel === "rojo"
                  ? "font-bold text-rojo-texto"
                  : reloj.nivel === "amarillo"
                    ? "font-semibold text-naranja-texto"
                    : "text-texto-secundario",
              )}
              suppressHydrationWarning
            >
              {reloj.nombre}: {Math.round(reloj.horas)} h de {reloj.meta} h desde que llegó
              {e.aproximada ? " (aprox.)" : ""}
            </p>
          ) : null}
          {editando ? null : (
            <button
              type="button"
              onClick={abrir}
              className="-ml-0.5 self-start py-1 text-pie font-semibold text-acento"
            >
              Cambiar dónde espera
            </button>
          )}
        </div>
        <EnlaceTransicion
          href={`/censo/${estanciaId}/cama`}
          transicion="presentar"
          aria-label={`Asignar cama: ${nombre}`}
          className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full bg-acento-suave px-3.5 text-subencabezado font-semibold text-acento"
        >
          <Icono nombre="cama" tamano={16} grosor={2.2} />
          Asignar cama
        </EnlaceTransicion>
      </div>
      {editando ? (
        <div data-editar-espera="" className="mt-3 flex animate-aparecer flex-col gap-2.5">
          <SelectorLugarEspera
            valor={lugar}
            alCambiar={(l) => {
              setLugar(l);
              setDetalle(l === abierta.lugar ? detalleEspera(abierta) : "");
            }}
          />
          <DetalleEspera
            lugar={lugar}
            valor={detalle}
            nombreCampo="detalle"
            enfocar={lugar === "otro"}
            alCambiar={setDetalle}
            alEnter={guardar}
          />
          <CampoEmbudo
            etiqueta={
              cambiaDeLugar
                ? `Pasó a ${lugar === "otro" ? "ese lugar" : NOMBRE_LUGAR_ESPERA[lugar].toLowerCase()} a las (opcional; si no, ahora)`
                : lugar === "urgencias"
                  ? "Llegó a Urgencias (opcional)"
                  : "Desde qué hora está ahí (opcional)"
            }
            etiquetaVisible
            nombreCampo="llego"
            valor={hora}
            type="time"
            alCambiar={setHora}
          />
          {error ? (
            <p role="alert" className="px-1 text-pie text-rojo-texto">
              {error}
            </p>
          ) : null}
          <div className="flex gap-2">
            <Boton
              variante="gris"
              tamano="compacto"
              className="flex-1"
              disabled={ocupado || confirmando}
              onClick={() => setEditando(false)}
            >
              Cancelar
            </Boton>
            <Boton
              variante="relleno"
              tamano="compacto"
              className="flex-1"
              cargando={ocupado || confirmando}
              textoCargando="Guardando…"
              onClick={guardar}
            >
              Guardar
            </Boton>
          </div>
        </div>
      ) : null}
      {tarjeta}
    </section>
  );
}
