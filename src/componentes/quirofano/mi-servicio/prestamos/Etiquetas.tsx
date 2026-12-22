"use client";

import { Icono } from "@/componentes/ui";
import type { FaseMesa } from "@/lib/dominio/quirofano/mesa/tipos";
import { estadoOfrecido } from "@/lib/dominio/quirofano/mi-servicio/ofrecido";
import { AVISO_JUNTA_MS, juntaAbierta } from "@/lib/dominio/quirofano/mi-servicio/prestamos";
import "./prestamos.css";

const PISTA_JUNTA =
  "Lo prestado y lo ofrecido lo acomodan los moderadores hasta el cierre; no se presta ni se recupera mientras sesiona.";

const OFRECIDO: Record<"candado" | "moderador" | "extemporaneo", { texto: string; pista: string }> =
  {
    candado: {
      texto: "Se ofrece al iniciar la junta",
      pista:
        "Lo que siga libre en esta sala aparece en la mesa de la colegiada al iniciar la junta. Tú sigues programando aquí; gana el primero.",
    },
    moderador: {
      texto: "Ofrecido en la junta",
      pista:
        "Junta abierta: lo libre de esta sala está en la mesa y lo acomodan los moderadores. Tú sigues programando aquí; gana el primero.",
    },
    extemporaneo: {
      texto: "Ofrecido en la mesa",
      pista:
        "Después del cierre, lo que otro servicio aparte aquí queda por autorizar. Tú sigues programando aquí; gana el primero.",
    },
  };

/**
 * El candado / la etiqueta de una sala propia que «ofrece sus espacios libres» (S4, §8): durante la
 * semana «Se ofrece al iniciar la junta»; con la junta abierta «Ofrecido en la junta»; después del
 * cierre «Ofrecido en la mesa». Nada si la sala no ofrece. El detalle va en la burbuja.
 */
export function EtiquetaOfrecido({
  ofrece,
  fase,
  compacta = false,
}: {
  ofrece: boolean;
  fase: FaseMesa;
  /** En la columna angosta de salas: «Ofrece» con su burbuja. */
  compacta?: boolean;
}) {
  const estado = estadoOfrecido({ ofreceLibres: ofrece }, fase, true);
  if (estado === "no") return null;
  const x = OFRECIDO[estado];
  return (
    <span
      className="ms-etq"
      data-ms-ofrecido={estado}
      data-tono={estado === "candado" ? undefined : "verde"}
      data-mesa-pista={x.pista}
      data-pista={x.pista}
      aria-label={`${x.texto}. ${x.pista}`}
    >
      <Icono nombre={estado === "candado" ? "candado" : "flecha-derecha"} tamano={13} />
      {compacta ? "Ofrece" : x.texto}
    </span>
  );
}

/**
 * El aviso de la barra de «Mi servicio» mientras sesiona la colegiada (§9): «Junta abierta · Tus
 * salas propias siguen normales». Nada fuera de la junta.
 */
export function AvisoJuntaMs({ fase }: { fase: FaseMesa }) {
  if (!juntaAbierta(fase)) return null;
  return (
    <span
      className="ms-etq"
      data-tono="naranja"
      data-ms-junta=""
      aria-label={AVISO_JUNTA_MS}
      data-mesa-pista={PISTA_JUNTA}
      data-pista={PISTA_JUNTA}
    >
      <Icono nombre="calendario" tamano={13} />
      <span>
        Junta abierta
        <span className="ms-etq-mas">
          {" · Tus salas "}
          <span className="ms-etq-largo">propias </span>siguen normales
        </span>
      </span>
    </span>
  );
}
