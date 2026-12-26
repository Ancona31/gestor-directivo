"use client";

/**
 * "Fuera de la unidad" en las pantallas del piso (decisión del 30 nov, última sección):
 * · MarcaFuera: la marca sobria "Fuera · Estudio en HGZ 1 · desde 10:30 · hace 3 h", con ícono
 *   neutro y sin rojo; pasado el umbral del jefe (8 h de fábrica) la antigüedad toma el tono de
 *   atención de los pendientes antiguos.
 * · useRegresar: "Regresó" de un toque (hora = ahora), con aviso, Deshacer y "Otra cama" (el cambio
 *   de cama de siempre, como segundo paso opcional). Si su cama se liberó (0191) no es de un toque:
 *   abre "Regresó" pidiendo cama (la de antes si sigue libre, las libres o en espera).
 * · TarjetaFuera: en la ficha, la marca con "Regresó", "Regresó antes" (otra hora) y, si su cama
 *   sigue apartada, "Liberar su cama" con confirmación en la misma tarjeta (0191).
 */
import { useRouter } from "next/navigation";
import { useCallback, useState, useTransition } from "react";
import { useReloj } from "@/componentes/censo/RelojDelHospital";
import { Boton, EnlaceTransicion, Icono, clases } from "@/componentes/ui";
import {
  duracionCorta,
  fueraPasaDelUmbral,
  haceCuantoFuera,
  horaCorta,
  liberacionDeshacible,
  queYDonde,
  textoCamaFuera,
  type SalidaDeUnidad,
} from "@/lib/dominio/censo";
import {
  deshacerFueraAccion,
  deshacerLiberarCamaAccion,
  liberarCamaFueraAccion,
  regresoAUnidadAccion,
  type RespuestaSalida,
} from "@/app/(personal)/censo/[estancia]/acciones-salidas";
import { usePiso } from "./contexto";
import type { Resultado } from "./acciones";
import { guardarAccion } from "@/lib/navegacion/acciones";

const comoResultado = <T,>(r: RespuestaSalida<T>): Resultado<T> =>
  r.ok ? r : { ok: false, error: r.error, sesionVencida: r.codigo === "sesion" };

/** "hace 3 h", en tono de atención si pasa del umbral. */
export function HaceFuera({ f, umbral }: { f: SalidaDeUnidad; umbral: number }) {
  const alerta = fueraPasaDelUmbral(f, umbral);
  return (
    <span
      data-antiguedad-fuera=""
      data-alerta={alerta ? "" : undefined}
      className={alerta ? "font-bold text-naranja-texto" : undefined}
      suppressHydrationWarning
    >
      {haceCuantoFuera(f)}
    </span>
  );
}

/** La marca en una línea: "Fuera · Estudio en HGZ 1 · desde 10:30 · hace 3 h". */
export function MarcaFuera({
  f,
  umbral,
  conHace = true,
  sinCama = false,
  envolver = false,
  className,
}: {
  f: SalidaDeUnidad;
  umbral: number;
  conHace?: boolean;
  /** Completa, partiendo renglón si no cabe (en la tabla del censo, bajo el nombre). */
  envolver?: boolean;
  /** Fuera y sin cama (se liberó): " · sin cama". */
  sinCama?: boolean;
  className?: string;
}) {
  const reloj = useReloj();
  return (
    <span
      data-fuera=""
      className={clases(
        "inline-flex min-w-0 gap-1 text-texto-secundario",
        envolver ? "items-start" : "items-center",
        className,
      )}
    >
      <Icono
        nombre="salir"
        tamano={13}
        grosor={2.2}
        className={clases("shrink-0", envolver && "mt-px")}
      />
      <span className={envolver ? "min-w-0" : "min-w-0 truncate"} suppressHydrationWarning>
        Fuera · {queYDonde(f)} · desde {horaCorta(f.salio_en, reloj.ahora(), reloj.zona)}
        {sinCama ? <span data-fuera-sin-cama=""> · sin cama</span> : null}
        {conHace ? (
          <>
            {" · "}
            <HaceFuera f={f} umbral={umbral} />
          </>
        ) : null}
      </span>
    </span>
  );
}

/** "Regresó" de un toque: hora = ahora (la base), aviso con Deshacer y "Otra cama". */
export function useRegresar() {
  const piso = usePiso();
  const router = useRouter();
  const [ocupado, iniciar] = useTransition();
  const regresar = useCallback(
    (p: {
      estanciaId: string;
      nombre: string;
      cama: string | null;
      /** Su cama se liberó y no tiene otra: "Regresó" pide cama. */
      camaLiberada?: string | null;
    }) => {
      if (p.camaLiberada) {
        router.push(`/censo/${p.estanciaId}/regreso?hora=ahora`);
        return;
      }
      guardarAccion(
        iniciar,
        {
          nombre: "Regresó a la unidad",
          sobre: `fuera:${p.estanciaId}`,
          accion: regresoAUnidadAccion,
          args: (clave) => [p.estanciaId, null, clave],
          repetible: true,
        },
        (cruda) => {
          const r = comoResultado(cruda);
          if (!piso.revisar(r)) return;
          const s = r.valor;
          piso.avisar({
            // Corto: el aviso lleva dos acciones (Otra cama y Deshacer) en el teléfono.
            titulo: "Regresó",
            mensaje: [
              p.nombre,
              s.cerrada_en ? `fuera ${duracionCorta(s.salio_en, s.cerrada_en)}` : null,
              p.cama ? `cama ${p.cama}` : null,
            ]
              .filter(Boolean)
              .join(" · "),
            icono: "entrar",
            tono: "acento",
            accionIcono: {
              etiqueta: "Volvió a otra cama",
              texto: "Otra cama",
              icono: "cama",
              alElegir: () => router.push(`/censo/${p.estanciaId}/cama`),
            },
            accion: {
              etiqueta: "Deshacer",
              alElegir: () =>
                guardarAccion(
                  iniciar,
                  {
                    nombre: "Deshacer el regreso",
                    sobre: `fuera:${p.estanciaId}`,
                    accion: deshacerFueraAccion,
                    args: () => [p.estanciaId, s.id, "regreso" as const],
                    repetible: true,
                  },
                  (cruda) => {
                    const d = comoResultado(cruda);
                    if (piso.revisar(d))
                      piso.avisar({
                        titulo: "Sigue fuera",
                        mensaje: p.nombre,
                        icono: "deshacer",
                        tono: "acento",
                      });
                  },
                ),
            },
          });
        },
      );
    },
    [piso, router],
  );
  return { regresar, ocupado };
}

/**
 * "Liberar su cama" (ficha y Hoy en el piso): libera ahora, con aviso y Deshacer (10 min, si
 * sigue libre).
 */
export function useLiberarCama() {
  const piso = usePiso();
  const [ocupado, iniciar] = useTransition();
  const deshacer = useCallback(
    (p: { estanciaId: string; nombre: string; salidaId: string; cama: string }) =>
      guardarAccion(
        iniciar,
        {
          nombre: "Deshacer «Liberar su cama»",
          sobre: `fuera:${p.estanciaId}`,
          accion: deshacerLiberarCamaAccion,
          args: () => [p.estanciaId, p.salidaId],
          repetible: true,
        },
        (cruda) => {
          const d = comoResultado(cruda);
          if (piso.revisar(d))
            piso.avisar({
              titulo: `Cama ${p.cama} apartada otra vez`,
              mensaje: p.nombre,
              icono: "deshacer",
              tono: "acento",
            });
        },
      ),
    [piso],
  );
  const liberar = useCallback(
    (p: { estanciaId: string; nombre: string; cama: string }, alTerminar: () => void) =>
      guardarAccion(
        iniciar,
        {
          nombre: "Liberar su cama",
          sobre: `fuera:${p.estanciaId}`,
          accion: liberarCamaFueraAccion,
          args: (clave) => [p.estanciaId, clave],
          repetible: true,
        },
        (cruda) => {
          const r = comoResultado(cruda);
          alTerminar();
          if (!piso.revisar(r)) return;
          piso.avisar({
            titulo: `Cama ${p.cama} liberada`,
            mensaje: `${p.nombre} sigue fuera, sin cama`,
            icono: "cama",
            tono: "acento",
            accion: {
              etiqueta: "Deshacer",
              alElegir: () => deshacer({ ...p, salidaId: r.valor.id }),
            },
          });
        },
        alTerminar,
      ),
    [piso, deshacer],
  );
  return { liberar, deshacer, ocupado };
}

/** En la ficha: la marca con "Regresó" (un toque) y "Regresó antes" (otra hora). */
export function TarjetaFuera({
  f,
  estanciaId,
  nombre,
  cama,
}: {
  f: SalidaDeUnidad;
  estanciaId: string;
  nombre: string;
  cama: string | null;
}) {
  const piso = usePiso();
  const { regresar, ocupado } = useRegresar();
  const lib = useLiberarCama();
  const reloj = useReloj();
  const [confirmando, setConfirmando] = useState(false);
  const alerta = fueraPasaDelUmbral(f, piso.umbralFuera);
  // Sin cama: si se liberó la suya, "Regresó" pide cama.
  const camaLiberada = !cama ? (f.cama_liberada ?? null) : null;
  return (
    <section
      aria-label="Fuera de la unidad"
      data-tarjeta-fuera=""
      className="esquina-continua flex flex-col rounded-grupo bg-superficie px-4 py-3"
    >
      <div className="flex items-center gap-3">
        <span
          aria-hidden="true"
          className="inline-flex size-8 shrink-0 items-center justify-center rounded-[9px] bg-relleno text-texto-secundario"
        >
          <Icono nombre="salir" tamano={17} grosor={2.2} />
        </span>
        <div className="flex min-w-0 flex-1 flex-col">
          <p className="text-subencabezado font-semibold text-texto">Fuera de la unidad</p>
          <p className="text-pie text-texto-secundario" suppressHydrationWarning>
            {queYDonde(f)} · desde {horaCorta(f.salio_en, reloj.ahora(), reloj.zona)} ·{" "}
            <HaceFuera f={f} umbral={piso.umbralFuera} />
            {/* Con la alerta, la línea se corta: la cama la dice la línea de abajo si no tiene. */}
            {alerta && cama ? null : <span data-cama-fuera=""> · {textoCamaFuera(f, cama)}</span>}
          </p>
          <span className="-ml-0.5 flex flex-wrap items-center gap-x-4 self-start">
            <EnlaceTransicion
              href={`/censo/${estanciaId}/regreso`}
              transicion="presentar"
              className="py-1 text-pie font-semibold text-acento"
            >
              Regresó antes · otra hora
            </EnlaceTransicion>
            {cama && !f.cama_liberada_en && !confirmando ? (
              <button
                type="button"
                onClick={() => setConfirmando(true)}
                className="py-1 text-pie font-semibold text-acento"
              >
                Liberar su cama
              </button>
            ) : null}
            {!cama && f.cama_liberada && liberacionDeshacible(f) ? (
              <button
                type="button"
                disabled={lib.ocupado}
                onClick={() =>
                  lib.deshacer({ estanciaId, nombre, salidaId: f.id, cama: f.cama_liberada! })
                }
                className="py-1 text-pie font-semibold text-acento disabled:opacity-50"
                suppressHydrationWarning
              >
                Deshacer liberación
              </button>
            ) : null}
          </span>
        </div>
        <Boton
          variante="tintado"
          tamano="compacto"
          icono="entrar"
          cargando={ocupado}
          textoCargando="Guardando…"
          aria-label={`Regresó: ${nombre}`}
          onClick={() => regresar({ estanciaId, nombre, cama, camaLiberada })}
        >
          Regresó
        </Boton>
      </div>
      {confirmando && cama ? (
        <div data-confirmar-liberar="" className="mt-3 flex animate-aparecer flex-col gap-2.5">
          <p className="text-pie text-texto-secundario">
            ¿Liberar la cama {cama}? Queda libre para otro paciente; {nombre} sigue en el censo, sin
            cama, y al volver se le asigna una.
          </p>
          <div className="flex gap-2">
            <Boton
              variante="gris"
              tamano="compacto"
              className="flex-1"
              disabled={lib.ocupado}
              onClick={() => setConfirmando(false)}
            >
              Cancelar
            </Boton>
            <Boton
              variante="relleno"
              tamano="compacto"
              className="flex-1"
              cargando={lib.ocupado}
              textoCargando="Liberando…"
              onClick={() => lib.liberar({ estanciaId, nombre, cama }, () => setConfirmando(false))}
            >
              Liberar la {cama}
            </Boton>
          </div>
        </div>
      ) : null}
    </section>
  );
}
