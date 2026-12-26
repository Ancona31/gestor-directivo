"use client";

import { useEffect, useState } from "react";
import { ControlSegmentado } from "@/componentes/ui";
import { DIAS_SEMANA, lunesDe, MESES, mayuscula } from "@/lib/dominio/quirofano/dia";
import { hhmm } from "@/lib/dominio/quirofano/mesa/cadena";
import type { CompromisoMesa, LecturaMesa } from "@/lib/dominio/quirofano/mesa/tipos";
import { fallaDeAccionCallada } from "@/lib/navegacion/acciones";
import { llegueAccion } from "@/lib/servidor/quirofano/mesa/mesa";
import { CalendarioColegiada } from "../telefono/CalendarioColegiada";
import { FichaTelefono } from "../telefono/FichaTelefono";
import { cirugiaPorProgramacion, lugarCorto, servicioDe } from "../telefono/logica";
import { estiloDeServicio, quienEs, Siglas } from "../telefono/piezas";
import { useSemana } from "../telefono/useSemana";
import "../mesa.css";
import "../telefono/telefono.css";

export interface PropsMisCompromisos {
  lectura: LecturaMesa | null;
  /** Los compromisos de la junta vigente que la base deja ver a quien mira (apoyo: los suyos). */
  compromisos?: CompromisoMesa[];
  /** Zona IANA de la unidad; sin ella, la de fábrica. */
  zona?: string | null;
}

const ESTADO: Record<CompromisoMesa["estado"], string> = {
  pendiente: "Por revisar",
  cumplido: "Cumplido",
  no_cumplido: "No cumplido",
};

function fechaLarga(f: string): string {
  const d = new Date(`${f}T12:00:00Z`);
  return `${mayuscula(DIAS_SEMANA[d.getUTCDay()])} ${d.getUTCDate()} de ${MESES[d.getUTCMonth()]}`;
}

/**
 * El servicio de apoyo (Banco de Sangre, CEyE…; mesa-decisiones §9 y §16): SOLO sus compromisos de
 * la semana, por fecha, con lo que debe llevar en grande, la cirugía, su lugar y su estado; y la mesa
 * en lectura (sin «+»).
 */
export function MisCompromisos({ lectura, compromisos = [], zona }: PropsMisCompromisos) {
  if (!lectura) return <p className="mt-calma">La mesa de la colegiada aún no está lista.</p>;
  return <Contenido lectura={lectura} compromisos={compromisos} zona={zona ?? null} />;
}

function Contenido({
  lectura: inicial,
  compromisos,
  zona,
}: {
  lectura: LecturaMesa;
  compromisos: CompromisoMesa[];
  zona: string | null;
}) {
  const semana = useSemana(inicial, zona);
  const [vista, setVista] = useState<"compromisos" | "mesa">("compromisos");
  const [pedido, setPedido] = useState<string | null>(null);
  const [fichaId, setFichaId] = useState<string | null>(null);
  const mi = inicial.miServicioHospitalId;
  const servicio = servicioDe(inicial, mi);
  const mios = compromisos
    .filter((k) => !mi || k.responsableServicioHospitalId === mi)
    .sort((a, b) => a.paraFecha.localeCompare(b.paraFecha));
  const dias = [...new Set(mios.map((k) => k.paraFecha))];
  const { lectura } = semana;
  const dia =
    pedido && lectura.dias.includes(pedido)
      ? pedido
      : lectura.dias.includes(semana.hoy)
        ? semana.hoy
        : lectura.dias[0];
  const ficha = fichaId ? cirugiaPorProgramacion(semana.lectura, fichaId) : null;

  const cicloId = inicial.ciclo?.id ?? null;
  const enJunta = inicial.fase === "en_sesion";
  useEffect(() => {
    if (enJunta && cicloId) void llegueAccion({ cicloId }).catch(fallaDeAccionCallada);
  }, [enJunta, cicloId]);

  const vistas = [
    { valor: "compromisos", etiqueta: `Compromisos${mios.length ? ` · ${mios.length}` : ""}` },
    { valor: "mesa", etiqueta: "Mesa" },
  ];
  return (
    <section
      className="mt"
      data-mis-compromisos=""
      data-incrustada={vista}
      aria-label="Mis compromisos"
    >
      <h2 className="mt-apoyo-t">
        <Siglas servicio={servicio} /> {servicio?.nombre ?? "Compromisos"}
      </h2>
      <span className="qt-seg mt-apoyo-seg">
        <ControlSegmentado
          etiqueta="Ver"
          valor={vista}
          alCambiar={(v) => setVista(v as "compromisos" | "mesa")}
          anchoCompleto
          opciones={vistas}
        />
      </span>
      {vista === "compromisos" ? (
        <div className="mt-apoyo-lista" data-lista-compromisos="">
          {dias.length === 0 ? <p className="mt-calma">Sin compromisos esta semana.</p> : null}
          {dias.map((d) => (
            <div key={d} role="group" aria-label={fechaLarga(d)}>
              <h3 className="mt-grupo">{fechaLarga(d)}</h3>
              {mios
                .filter((k) => k.paraFecha === d)
                .map((k) => (
                  <Fila key={k.id} k={k} lectura={semana.lectura} alVer={(id) => setFichaId(id)} />
                ))}
            </div>
          ))}
        </div>
      ) : (
        <div className="mt-mesa-lectura" data-mesa-lectura="">
          <CalendarioColegiada
            semana={semana}
            vista="dia"
            dia={dia}
            alDia={(f) => {
              setPedido(f);
              if (!semana.lectura.dias.includes(f)) semana.irA(lunesDe(f));
            }}
            alVista={() => undefined}
            alTocarCirugia={(c) => setFichaId(c.programacionId)}
          />
        </div>
      )}
      <FichaTelefono
        cirugia={ficha}
        lectura={semana.lectura}
        zona={zona}
        hoy={semana.hoy}
        ocupado={false}
        error={null}
        alAccion={() => undefined}
        alCerrar={() => setFichaId(null)}
      />
    </section>
  );
}

function Fila({
  k,
  lectura,
  alVer,
}: {
  k: CompromisoMesa;
  lectura: LecturaMesa;
  alVer: (programacionId: string) => void;
}) {
  const c = k.programacionId ? cirugiaPorProgramacion(lectura, k.programacionId) : null;
  const sq = servicioDe(lectura, k.cirugia?.servicioHospitalId ?? null);
  const cuerpo = (
    <>
      <span className="mt-comp-t">
        <b>{k.texto}</b>
        <span className="mt-kest" data-estado={k.estado}>
          {ESTADO[k.estado]}
        </span>
      </span>
      {k.cirugia ? (
        <>
          <span className="mt-comp-l" data-lugar={c ? "" : undefined}>
            {c ? `${lugarCorto(lectura, c)}, ${hhmm(c.inicioMin)} · ` : ""}
            <Siglas servicio={sq} /> {quienEs(k.cirugia.paciente)}
          </span>
          <span className="mt-l3">
            {k.cirugia.complemento || k.cirugia.codigo || "Sin complemento"}
          </span>
        </>
      ) : (
        <span className="mt-l3">General · sin cirugía</span>
      )}
      {k.responsablePersona ? <span className="mt-l3">{k.responsablePersona}</span> : null}
    </>
  );
  return c ? (
    <button
      type="button"
      className="mt-comp-f"
      style={estiloDeServicio(sq)}
      data-compromiso={k.id}
      onClick={() => alVer(c.programacionId)}
      aria-label={`${k.texto}: ${ESTADO[k.estado]}, ver la cirugía`}
    >
      {cuerpo}
    </button>
  ) : (
    <div className="mt-comp-f" style={estiloDeServicio(sq)} data-compromiso={k.id}>
      {cuerpo}
    </div>
  );
}
