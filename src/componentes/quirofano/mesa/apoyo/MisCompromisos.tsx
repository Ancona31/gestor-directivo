"use client";

import { useEffect, useState, type CSSProperties } from "react";
import { ControlSegmentado } from "@/componentes/ui";
import { colorDe } from "@/lib/dominio/quirofano/colores";
import { DIAS_SEMANA, MESES, mayuscula } from "@/lib/dominio/quirofano/dia";
import type { CompromisoMesa, LecturaMesa } from "@/lib/dominio/quirofano/mesa/tipos";
import { fallaDeAccionCallada } from "@/lib/navegacion/acciones";
import { llegueAccion } from "@/lib/servidor/quirofano/mesa/mesa";
import { IconoServicio } from "../iconos/IconoServicio";
import { EspaciosTelefono } from "../telefono/EspaciosTelefono";
import { FichaTelefono } from "../telefono/FichaTelefono";
import { cirugiaPorProgramacion, horasDe, lugarCorto, servicioDe } from "../telefono/logica";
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
 * la semana, por fecha, con la cirugía, su lugar y su estado; y la mesa en lectura (sin «+»).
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
  const [fichaId, setFichaId] = useState<string | null>(null);
  const mi = inicial.miServicioHospitalId;
  const servicio = servicioDe(inicial, mi);
  const mios = compromisos
    .filter((k) => !mi || k.responsableServicioHospitalId === mi)
    .sort((a, b) => a.paraFecha.localeCompare(b.paraFecha));
  const dias = [...new Set(mios.map((k) => k.paraFecha))];
  const cirugias = new Set(mios.map((k) => k.programacionId).filter(Boolean)).size;
  const ficha = fichaId ? cirugiaPorProgramacion(semana.lectura, fichaId) : null;

  const cicloId = inicial.ciclo?.id ?? null;
  const enJunta = inicial.fase === "en_sesion";
  useEffect(() => {
    if (enJunta && cicloId) void llegueAccion({ cicloId }).catch(fallaDeAccionCallada);
  }, [enJunta, cicloId]);

  return (
    <section className="mt" data-mis-compromisos="" aria-label="Mis compromisos" data-incrustada="">
      <div className="mt-apoyo-cab">
        <span className="mt-apoyo-ic" aria-hidden="true">
          {servicio?.icono ? (
            <IconoServicio icono={servicio.icono} tamano={24} etiqueta={servicio.nombre} />
          ) : (
            <b>{servicio?.abreviatura ?? "?"}</b>
          )}
        </span>
        <span className="mt-cab-t">
          <b>{servicio?.nombre ?? "Compromisos"}</b>
          <small>Compromisos de la semana · la mesa en lectura</small>
        </span>
      </div>
      <div className="mt-barra">
        <ControlSegmentado
          etiqueta="Ver"
          valor={vista}
          alCambiar={(v) => setVista(v as "compromisos" | "mesa")}
          anchoCompleto
          opciones={[
            {
              valor: "compromisos",
              etiqueta: `Compromisos${mios.length ? ` · ${mios.length}` : ""}`,
            },
            { valor: "mesa", etiqueta: "Ver la mesa" },
          ]}
        />
      </div>
      {vista === "compromisos" ? (
        <div data-lista-compromisos="">
          <div className="mt-resumen" style={{ ["--mt-n" as string]: 2 } as CSSProperties}>
            <div>
              <b>{mios.length}</b>
              <span>{mios.length === 1 ? "Compromiso" : "Compromisos"}</span>
            </div>
            <div>
              <b>{cirugias}</b>
              <span>{cirugias === 1 ? "Cirugía" : "Cirugías"}</span>
            </div>
          </div>
          {dias.length === 0 ? <p className="mt-calma">Sin compromisos esta semana.</p> : null}
          {dias.map((d) => (
            <div key={d}>
              <div className="mt-grupo">
                <span>{fechaLarga(d)}</span>
              </div>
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
          <EspaciosTelefono semana={semana} alTocarChip={(c) => setFichaId(c.programacionId)} />
        </div>
      )}
      <FichaTelefono
        cirugia={ficha}
        lectura={semana.lectura}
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
  const color = sq ? colorDe({ color: sq.color, opera: sq.opera }) : null;
  const cuerpo = (
    <>
      <span className="mt-l1">
        <span className="mt-l2 mt-espacio">{k.texto}</span>
        <span className="mt-kest" data-estado={k.estado}>
          {ESTADO[k.estado]}
        </span>
      </span>
      {k.cirugia ? (
        <span className="mt-l1 mt-l3">
          {sq && color ? (
            <span
              className="mt-mini-chip"
              style={
                {
                  ["--mesa-serv" as string]: `light-dark(${color.claro}, ${color.oscuro})`,
                  ["--mesa-solido" as string]: color.claro,
                } as CSSProperties
              }
            >
              <IconoServicio icono={sq.icono} tamano={12} etiqueta={sq.nombre} />
              {sq.abreviatura}
            </span>
          ) : null}
          <span>{k.cirugia.paciente.iniciales}</span>
          <span>
            {k.cirugia.codigo ? <span className="mt-cod">{k.cirugia.codigo}</span> : null}
            {k.cirugia.complemento}
          </span>
        </span>
      ) : (
        <span className="mt-l3">General · sin cirugía</span>
      )}
      {c ? (
        <span className="mt-lug" data-lugar="">
          {lugarCorto(lectura, c)} · {horasDe(c)}
        </span>
      ) : null}
      {k.responsablePersona ? <span className="mt-l3">{k.responsablePersona}</span> : null}
    </>
  );
  return c ? (
    <button
      type="button"
      className="mt-tarj"
      data-compromiso={k.id}
      onClick={() => alVer(c.programacionId)}
      aria-label={`${k.texto}: ${ESTADO[k.estado]}, ver la cirugía`}
    >
      {cuerpo}
    </button>
  ) : (
    <div className="mt-tarj" data-compromiso={k.id}>
      {cuerpo}
    </div>
  );
}
