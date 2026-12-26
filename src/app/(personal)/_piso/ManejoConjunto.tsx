"use client";

/**
 * Manejo conjunto con otro servicio (Ángel, 4 dic; 0556): una MARCA, no un pendiente.
 *
 *  · `MarcaConjunto`: la etiqueta corta «Manejo conjunto · Medicina Interna» (censo, pase).
 *  · `TarjetaManejoConjunto`: en la ficha, la marca con sus dos salidas: «Ortopedia termina: pasa a
 *    cargo de X» (egreso por cambio de servicio, con el servicio ya elegido) y «Ya no hay manejo
 *    conjunto» (un toque; sigue en Ortopedia, con «Deshacer»). No impide «Dar de alta».
 */
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { useReloj } from "@/componentes/censo/RelojDelHospital";
import { Boton, Icono, clasesBoton } from "@/componentes/ui";
import type { PacienteDelCenso } from "@/lib/datos/censo";
import {
  diaYHora,
  motivoManejoConjunto,
  opcionesConcluir,
  rutaPasaASuCargo,
  textoManejoConjunto,
  type ManejoConjunto,
} from "@/lib/dominio/censo";
import { concluirManejoConjuntoAccion, reabrirManejoConjuntoAccion } from "./acciones";
import { usePiso } from "./contexto";
import { guardarAccion } from "@/lib/navegacion/acciones";

/** «Manejo conjunto · Medicina Interna»: la marca a la vista (chip). */
export function MarcaConjunto({
  conjunto,
  className = "",
}: {
  conjunto: Pick<ManejoConjunto, "servicio">;
  className?: string;
}) {
  return (
    <span
      data-manejo-conjunto={conjunto.servicio}
      className={`inline-flex max-w-full items-center gap-1 rounded-full bg-relleno-suave px-2 py-0.5 text-pie font-semibold text-texto ${className}`}
    >
      <Icono
        nombre="personas"
        tamano={13}
        grosor={2.2}
        className="shrink-0 text-[var(--color-sistema-morado)]"
      />
      <span className="truncate">{textoManejoConjunto(conjunto)}</span>
    </span>
  );
}

export function TarjetaManejoConjunto({
  p,
  conjunto,
}: {
  p: PacienteDelCenso;
  conjunto: ManejoConjunto;
}) {
  const piso = usePiso();
  const reloj = useReloj();
  const router = useRouter();
  const [guardando, iniciar] = useTransition();
  const [pasa, sinConjunto] = opcionesConcluir(conjunto.servicio);
  const motivo = motivoManejoConjunto(conjunto);
  function quitar() {
    guardarAccion(
      iniciar,
      {
        nombre: "Quitar el manejo conjunto",
        sobre: `conjunto:${p.estancia_id}`,
        accion: concluirManejoConjuntoAccion,
        args: (clave) => [p.estancia_id, clave],
        repetible: true,
      },
      (r) => {
        if (!piso.revisar(r)) return;
        piso.avisar({
          titulo: "Ya no hay manejo conjunto",
          mensaje: `Sigue en Ortopedia · ${p.paciente.nombre}`,
          icono: "cheque",
          tono: "acento",
          enPagina: true,
          accion: {
            etiqueta: "Deshacer",
            alElegir: () =>
              guardarAccion(
                iniciar,
                {
                  nombre: "Deshacer «Ya no hay manejo conjunto»",
                  sobre: `conjunto:${p.estancia_id}`,
                  accion: reabrirManejoConjuntoAccion,
                  args: () => [r.valor.manejoId],
                  repetible: true,
                },
                (d) => {
                  if (piso.revisar(d)) router.refresh();
                },
              ),
          },
        });
        router.refresh();
      },
    );
  }
  return (
    <section
      aria-label="Manejo conjunto"
      data-tarjeta-conjunto={conjunto.servicio}
      className="esquina-continua flex flex-col gap-2 rounded-grupo bg-relleno-suave px-4 py-3"
    >
      <div className="flex items-start gap-3">
        <Icono
          nombre="personas"
          tamano={20}
          grosor={2.2}
          className="mt-0.5 text-[var(--color-sistema-morado)]"
        />
        <div className="min-w-0 flex-1">
          <b className="block text-cuerpo font-semibold text-texto">
            {textoManejoConjunto(conjunto)}
          </b>
          <small className="block text-pie text-texto-secundario" suppressHydrationWarning>
            {[
              motivo,
              `desde ${diaYHora(conjunto.desde, reloj.ahora(), reloj.zona)}`,
              conjunto.por ?? null,
            ]
              .filter(Boolean)
              .join(" · ")}
          </small>
        </div>
      </div>
      <div className="flex flex-col gap-2">
        <Link
          href={rutaPasaASuCargo(p.estancia_id, conjunto.servicio)}
          className={`${clasesBoton({ variante: "gris", tamano: "compacto" })} text-center whitespace-normal!`}
          data-pasa-a-su-cargo=""
        >
          {pasa.titulo}
        </Link>
        <Boton
          variante="gris"
          tamano="compacto"
          onClick={quitar}
          cargando={guardando}
          data-sin-conjunto=""
        >
          {sinConjunto.titulo}
        </Boton>
      </div>
    </section>
  );
}
