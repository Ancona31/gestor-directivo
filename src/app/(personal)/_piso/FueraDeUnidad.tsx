"use client";

/**
 * "Fuera de la unidad" en las pantallas del piso (decisión del 30 nov, última sección):
 * · MarcaFuera: la marca sobria "Fuera · Estudio en HGZ 1 · desde 10:30 · hace 3 h", con ícono
 *   neutro y sin rojo; pasado el umbral del jefe (8 h de fábrica) la antigüedad toma el tono de
 *   atención de los pendientes antiguos.
 * · useRegresar: "Regresó" de un toque (hora = ahora), con aviso, Deshacer y "Otra cama" (el cambio
 *   de cama de siempre, como segundo paso opcional).
 * · TarjetaFuera: en la ficha, la marca con "Regresó" y "Regresó antes" (otra hora).
 */
import { useRouter } from "next/navigation";
import { useCallback, useTransition } from "react";
import { Boton, EnlaceTransicion, Icono, clases } from "@/componentes/ui";
import {
  duracionCorta,
  fueraPasaDelUmbral,
  haceCuantoFuera,
  horaCorta,
  queYDonde,
  type SalidaDeUnidad,
} from "@/lib/dominio/censo";
import {
  deshacerFueraAccion,
  regresoAUnidadAccion,
  type RespuestaSalida,
} from "@/app/(personal)/censo/[estancia]/acciones-salidas";
import { usePiso } from "./contexto";
import type { Resultado } from "./acciones";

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
  className,
}: {
  f: SalidaDeUnidad;
  umbral: number;
  conHace?: boolean;
  className?: string;
}) {
  return (
    <span
      data-fuera=""
      className={clases("inline-flex min-w-0 items-center gap-1 text-texto-secundario", className)}
    >
      <Icono nombre="salir" tamano={13} grosor={2.2} className="shrink-0" />
      <span className="min-w-0 truncate" suppressHydrationWarning>
        Fuera · {queYDonde(f)} · desde {horaCorta(f.salio_en)}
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
    (p: { estanciaId: string; nombre: string; cama: string | null }) =>
      iniciar(async () => {
        const r = comoResultado(
          await regresoAUnidadAccion(p.estanciaId, null, crypto.randomUUID()),
        );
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
              iniciar(async () => {
                const d = comoResultado(await deshacerFueraAccion(p.estanciaId, s.id, "regreso"));
                if (piso.revisar(d))
                  piso.avisar({
                    titulo: "Sigue fuera",
                    mensaje: p.nombre,
                    icono: "deshacer",
                    tono: "acento",
                  });
              }),
          },
        });
      }),
    [piso, router],
  );
  return { regresar, ocupado };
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
  const alerta = fueraPasaDelUmbral(f, piso.umbralFuera);
  return (
    <section
      aria-label="Fuera de la unidad"
      data-tarjeta-fuera=""
      className="esquina-continua flex items-center gap-3 rounded-grupo bg-superficie px-4 py-3"
    >
      <span
        aria-hidden="true"
        className="inline-flex size-8 shrink-0 items-center justify-center rounded-[9px] bg-relleno text-texto-secundario"
      >
        <Icono nombre="salir" tamano={17} grosor={2.2} />
      </span>
      <div className="flex min-w-0 flex-1 flex-col">
        <p className="text-subencabezado font-semibold text-texto">Fuera de la unidad</p>
        <p className="text-pie text-texto-secundario" suppressHydrationWarning>
          {queYDonde(f)} · desde {horaCorta(f.salio_en)} ·{" "}
          <HaceFuera f={f} umbral={piso.umbralFuera} />
          {alerta ? null : cama ? ` · cama ${cama} apartada` : null}
        </p>
        <EnlaceTransicion
          href={`/censo/${estanciaId}/regreso`}
          transicion="presentar"
          className="-ml-0.5 self-start py-1 text-pie font-semibold text-acento"
        >
          Regresó antes · otra hora
        </EnlaceTransicion>
      </div>
      <Boton
        variante="tintado"
        tamano="compacto"
        icono="entrar"
        cargando={ocupado}
        textoCargando="Guardando…"
        aria-label={`Regresó: ${nombre}`}
        onClick={() => regresar({ estanciaId, nombre, cama })}
      >
        Regresó
      </Boton>
    </section>
  );
}
