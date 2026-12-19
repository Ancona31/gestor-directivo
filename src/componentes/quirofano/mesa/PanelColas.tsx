"use client";

import Link from "next/link";
import { useState, type ReactNode } from "react";
import { Icono } from "@/componentes/ui";
import type { ServicioMesa } from "@/lib/dominio/quirofano/mesa/tipos";
import { ChipServicio } from "./ChipServicio";
import { useMesa, type ContextoMesa } from "./contexto";

export type { ModoPanel } from "./contexto";
import { puestasDeLaSemana } from "./VistaTodos";

/** Los servicios que se ven en las colas del moderador: los que tienen algo (o todos los que operan). */
export function serviciosDeColas(m: ContextoMesa): ServicioMesa[] {
  const operan = m.lectura.servicios.filter((s) => s.opera);
  const puestas = puestasDeLaSemana(m);
  const conAlgo = operan.filter(
    (s) =>
      m.cola.some((i) => i.servicioHospitalId === s.id) ||
      puestas.some((c) => c.servicioHospitalId === s.id),
  );
  return conAlgo.length ? conAlgo : operan;
}

/**
 * Encabezado compacto de los paneles de la mesa: título en un renglón, la instrucción larga como
 * ayuda (burbuja con el cursor; al tocar, se despliega debajo) y los controles del panel (fijar,
 * plegar o cerrar) que pone la mesa según el modo.
 */
export function CabezaPanel({
  titulo,
  sub,
  ayuda,
  extra,
}: {
  titulo: ReactNode;
  sub?: ReactNode;
  ayuda?: string;
  extra?: ReactNode;
}) {
  const m = useMesa();
  const [ver, setVer] = useState(false);
  return (
    <div className="mesa-ph">
      <div className="mesa-ph-l">
        <h2>{titulo}</h2>
        {ayuda ? (
          <button
            type="button"
            className="mesa-ib"
            data-chico
            aria-label={`Ayuda: ${ayuda}`}
            aria-expanded={ver}
            data-mesa-pista={ayuda}
            onClick={() => setVer((v) => !v)}
          >
            <Icono nombre="info" tamano={16} />
          </button>
        ) : null}
        <span className="mesa-gap" />
        {extra}
        {m.controlesPanel}
      </div>
      {sub ? <small>{sub}</small> : null}
      {ver && ayuda ? <p className="mesa-ph-ayuda">{ayuda}</p> : null}
    </div>
  );
}

/**
 * La tira angosta de la izquierda (escritorio con el panel plegado): abrir el panel y, por servicio,
 * su chip con lo que tiene en cola. Tocar un servicio abre su cola en el cajón, encima de la mesa.
 */
export function TiraColas({
  alAbrir,
  alServicio,
  abierto,
  enlaceSubir,
}: {
  alAbrir(): void;
  alServicio(sh: string): void;
  abierto: boolean;
  enlaceSubir?: string | null;
}) {
  const m = useMesa();
  const mi = m.lectura.miServicioHospitalId;
  const lista = m.moderador
    ? serviciosDeColas(m)
    : mi && m.servicios.get(mi)
      ? [m.servicios.get(mi)!]
      : [];
  const actual = m.moderador ? (m.servicioEnTurno ?? lista[0]?.id ?? null) : mi;
  return (
    <div className="mesa-tira mesa-scroll" data-mesa-tira>
      <button
        type="button"
        className="mesa-tira-b"
        data-mesa-abrir-cola
        aria-expanded={abierto}
        aria-label={abierto ? "Cerrar el panel" : "Abrir el panel"}
        data-mesa-pista={abierto ? "Cerrar el panel" : "Abrir el panel"}
        onClick={alAbrir}
      >
        <Icono nombre="barra-lateral" tamano={20} />
      </button>
      <div className="mesa-tira-s" role="group" aria-label="Servicios">
        {lista.map((s) => {
          const n = m.cola.filter((i) => i.servicioHospitalId === s.id).length;
          const texto = `${s.nombre}: ${n} en cola`;
          return (
            <button
              key={s.id}
              type="button"
              className="mesa-tira-c"
              aria-pressed={abierto && s.id === actual}
              aria-label={texto}
              data-mesa-pista={texto}
              onClick={() => alServicio(s.id)}
            >
              <ChipServicio servicio={s} tamano="semana" />
              <span className="mesa-cnt" data-hay={n > 0 || undefined}>
                {n}
              </span>
            </button>
          );
        })}
      </div>
      {enlaceSubir ? (
        <Link
          href={enlaceSubir}
          className="mesa-tira-b"
          data-primario
          aria-label="Subir cirugía"
          data-mesa-pista="Subir cirugía"
        >
          <Icono nombre="mas" tamano={20} />
        </Link>
      ) : null}
    </div>
  );
}
