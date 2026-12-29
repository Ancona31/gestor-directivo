"use client";

import { useRouter } from "next/navigation";
import { Icono } from "@/componentes/ui";
import { paredEnZona } from "@/lib/dominio/fechas";
import { etiquetaAlergias } from "@/lib/dominio/quirofano/alergias";
import { textoMarca } from "@/lib/dominio/quirofano/mi-servicio/fechas";
import type { ColegiadaMs } from "@/lib/dominio/quirofano/mi-servicio/tipos";
import { RUTA_QUIROFANO_COLEGIADA } from "@/lib/navegacion/bloques";
import { MarcaMaterial, textoDeMarca } from "@/componentes/material";
import { BurbujaAlergias } from "../alergias/BurbujaAlergias";
import { Tocable } from "../Tocable";
import { OjoFecha } from "../fecha-vista/OjoFecha";
import { useMiServicio } from "./contexto";

const hora = (iso: string, zona: string) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "" : paredEnZona(d, zona).slice(11, 16);
};

/**
 * Franja «En la colegiada» (solo lectura): lo del servicio en salas de la colegiada ese día, con
 * candado; «Apartada <cuándo>». Un toque lleva a la mesa en ese día.
 */
export function FranjaColegiada({ fecha, grande = false }: { fecha: string; grande?: boolean }) {
  const m = useMiServicio();
  const router = useRouter();
  const l = m.lectura!;
  const del = l.franjaColegiada.filter((c) => c.fecha === fecha);
  if (!grande && !del.length)
    return (
      <span className="ms-fr-n" data-ms-franja={fecha} data-vacia>
        —
      </span>
    );
  return (
    <div className="ms-fr" data-ms-franja={fecha}>
      {!grande ? (
        <span className="ms-fr-n">
          <b>{del.length}</b> de {l.servicio.abreviatura}
        </span>
      ) : null}
      {del.map((c) => (
        <ChipColegiada
          key={c.programacionId}
          c={c}
          zona={m.zona}
          hoy={m.hoy}
          grande={grande}
          quieta={m.copia}
          alTocar={() =>
            router.push(`${RUTA_QUIROFANO_COLEGIADA}?vista=dia&dia=${encodeURIComponent(c.fecha)}`)
          }
        />
      ))}
    </div>
  );
}

function ChipColegiada({
  c,
  zona,
  hoy,
  grande,
  quieta,
  alTocar,
}: {
  c: ColegiadaMs;
  zona: string;
  hoy: string;
  grande: boolean;
  quieta?: boolean;
  alTocar(): void;
}) {
  const nombre = c.paciente.nombre ?? c.paciente.iniciales;
  const apartada = textoMarca(c.apartadaEn, zona).split(" · ")[0];
  const inicio = hora(c.inicio, zona);
  const conMaterial = c.materialPedido?.estado === "no_requiere" ? undefined : c.materialPedido;
  const alergias = etiquetaAlergias(c.alergias);
  const pista = `En la colegiada · ${c.salaNombre} · ${inicio} · ${nombre}${alergias ? ` · ${alergias}` : ""}${apartada ? ` · Apartada ${apartada}` : ""}${conMaterial ? ` · ${textoDeMarca(conMaterial)}` : ""}${quieta ? "" : ". Toca para verla en la mesa"}`;
  return (
    <Tocable
      quieta={quieta}
      className="ms-col"
      data-ms-colegiada={c.programacionId}
      aria-label={pista}
      data-mesa-pista={pista}
      onClick={alTocar}
    >
      <span className="ms-col-l1">
        <span>
          {grande
            ? `${inicio}–${hora(new Date(Date.parse(c.fin) - 60_000).toISOString(), zona)}`
            : inicio}
          <BurbujaAlergias alergias={c.alergias} lugar="hora" />
        </span>
        <span className="ms-col-mk" aria-hidden="true">
          {conMaterial ? <MarcaMaterial {...conMaterial} tamano={15} /> : null}
          <Icono nombre="candado" tamano={12} />
        </span>
      </span>
      <b>
        {nombre}
        <OjoFecha vistaEn={c.vistaEn} hoy={hoy} zona={zona} />
      </b>
      <span className="ms-col-s">
        {c.salaNombre}
        {c.complemento ? ` · ${c.complemento}` : ""}
      </span>
      {apartada ? <span className="ms-col-s">Apartada {apartada}</span> : null}
    </Tocable>
  );
}
