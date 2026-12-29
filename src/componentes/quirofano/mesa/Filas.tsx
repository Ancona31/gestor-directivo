"use client";

import { TextoSuspendida } from "../TextoSuspendida";
import { Icono } from "@/componentes/ui";
import { duracionDe, textoDeSuspendida } from "@/lib/dominio/quirofano/mesa/cola";
import { textoHoras } from "@/lib/dominio/quirofano/mesa/cadena";
import { abrevTurno } from "@/lib/dominio/quirofano/mesa/horario";
import type { CirugiaMesa, ItemCola } from "@/lib/dominio/quirofano/mesa/tipos";
import { faltaCodigoDe } from "./CapturaCodigo";
import { ChipServicio } from "./ChipServicio";
import { useMesa } from "./contexto";
import { diaCortoTitulo, duracionTexto, jornadaDeFecha, momentoCorto, pacienteCorto } from "./util";
import { AYUDA_TIEMPO_SALA, ETIQUETA_TIEMPO_SALA } from "@/lib/dominio/quirofano/tiempo-sala";
import { textoDeFalta } from "@/lib/dominio/quirofano/texto-falta";

/**
 * Una cirugía de la cola en un panel: tocarla la toma para ponerla en un «+» resaltado (si puede
 * apartar y tiene protocolo); el documento abre su detalle y requisitos.
 */
export function FilaCola({
  item: i,
  orden,
  conChip = false,
  puedeTomar,
}: {
  item: ItemCola;
  orden?: number;
  conChip?: boolean;
  puedeTomar: boolean;
}) {
  const m = useMesa();
  const s = m.servicios.get(i.servicioHospitalId);
  const tomada = m.tomada?.tipo === "cola" && m.tomada.item.ref.id === i.ref.id;
  const listo = i.protocolo.completo;
  const contenido = (
    <>
      <span className="mesa-qi-n1">
        {conChip && s ? <ChipServicio servicio={s} tamano="semana" /> : null}
        <span>{pacienteCorto(i.paciente)}</span>
        {i.urgente ? (
          <i className="mesa-glifo" data-negro data-mesa-pista="Urgente">
            U
          </i>
        ) : null}
        {i.pediatrico ? (
          <i className="mesa-glifo" data-mesa-pista="Pediátrico">
            P
          </i>
        ) : null}
      </span>
      <span className="mesa-qi-n2">
        {i.codigo ? (
          <span className="mesa-cod">{i.codigo}</span>
        ) : i.ref.tipo !== "pendiente" ? (
          <span className="mesa-cod" data-sin-codigo="">
            Sin código
          </span>
        ) : null}
        <span className="mesa-n2-t">{i.complemento}</span>
      </span>
      <span className="mesa-qi-n3">
        {i.suspendida ? (
          <span data-suspendida="">
            <TextoSuspendida texto={textoDeSuspendida(i.suspendida)} />
          </span>
        ) : null}
        {listo && i.suspendida ? null : listo ? (
          <span>Subida {momentoCorto(i.subidaEn, m.zona)}</span>
        ) : (
          <span data-falta>{textoDeFalta(i.protocolo.falta, "lista", "protocolo")}</span>
        )}
      </span>
    </>
  );
  return (
    <div className="mesa-qi" aria-current={tomada || undefined} data-falta={!listo || undefined}>
      <span className="mesa-qi-ord">{orden ?? ""}</span>
      {puedeTomar && listo ? (
        <button
          type="button"
          className="mesa-qi-t"
          aria-pressed={tomada}
          onClick={() =>
            !tomada && faltaCodigoDe(i)
              ? m.abrir({ tipo: "codigo", item: i })
              : m.tomar(
                  tomada
                    ? null
                    : { tipo: "cola", item: i, duracionMin: duracionDe(i), completo: false },
                )
          }
          aria-label={`Tomar ${pacienteCorto(i.paciente)}, ${i.complemento}: luego toca un espacio resaltado`}
        >
          {contenido}
        </button>
      ) : (
        <button
          type="button"
          className="mesa-qi-t"
          onClick={() => m.abrir({ tipo: "detalle", item: i })}
          aria-label={`Ver ${pacienteCorto(i.paciente)}, ${i.complemento}`}
        >
          {contenido}
        </button>
      )}
      <span
        className="mesa-qi-du"
        data-mesa-pista={`${ETIQUETA_TIEMPO_SALA}: ${AYUDA_TIEMPO_SALA.toLowerCase()}`}
      >
        {duracionTexto(duracionDe(i))}
      </span>
      <button
        type="button"
        className="mesa-ib"
        onClick={() => m.abrir({ tipo: "detalle", item: i })}
        aria-label="Detalle y requisitos"
        data-mesa-pista="Detalle y requisitos"
      >
        <Icono nombre="documento" tamano={17} />
      </button>
    </div>
  );
}

/** Una cirugía que ya tiene lugar: tocarla abre su ficha. */
export function FilaPuesta({ c, conChip = false }: { c: CirugiaMesa; conChip?: boolean }) {
  const m = useMesa();
  const s = m.servicios.get(c.servicioHospitalId);
  const sala = m.salas.get(c.salaId)?.nombre ?? "Sala";
  return (
    <div className="mesa-qi">
      <span className="mesa-qi-ord" />
      <button type="button" className="mesa-qi-t" onClick={() => m.abrirFicha(c)}>
        <span className="mesa-qi-n1">
          {conChip && s ? <ChipServicio servicio={s} estado={c.estado} tamano="semana" /> : null}
          <span>{pacienteCorto(c.paciente)}</span>
          {c.pediatrico ? <i className="mesa-glifo">P</i> : null}
        </span>
        <span className="mesa-qi-n2">
          {c.codigo ? <span className="mesa-cod">{c.codigo}</span> : null}
          <span className="mesa-n2-t">{c.complemento}</span>
        </span>
        <span className="mesa-qi-n3">
          <span>
            {sala} · {diaCortoTitulo(c.fecha).toLowerCase()}
            {c.turno ? ` · ${abrevTurno(c.turno, jornadaDeFecha(c.fecha))}` : ""} ·{" "}
            <span className="whitespace-nowrap">{textoHoras(c.inicioMin, c.finMin)}</span>
          </span>
        </span>
      </button>
      <span className="mesa-qi-du">{duracionTexto(c.duracionMin)}</span>
      <span className="mesa-ib" aria-hidden="true" />
    </div>
  );
}
