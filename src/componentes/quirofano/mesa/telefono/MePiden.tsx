"use client";

import type { CSSProperties } from "react";
import { Boton, Icono } from "@/componentes/ui";
import { colorDe } from "@/lib/dominio/quirofano/colores";
import type { LecturaMesa, PeticionMesa, ServicioMesa } from "@/lib/dominio/quirofano/mesa/tipos";
import { IconoServicio } from "../iconos/IconoServicio";
import { cirugiaPorProgramacion, horasDe, lugarCorto, servicioDe, textoDuracion } from "./logica";

function MiniChip({ s }: { s: ServicioMesa | null }) {
  if (!s) return null;
  const c = colorDe({ color: s.color, opera: s.opera });
  return (
    <span
      className="mt-mini-chip"
      style={
        {
          ["--mesa-serv" as string]: `light-dark(${c.claro}, ${c.oscuro})`,
          ["--mesa-solido" as string]: c.claro,
        } as CSSProperties
      }
    >
      <IconoServicio icono={s.icono} tamano={12} etiqueta={s.nombre} />
      {s.abreviatura}
    </span>
  );
}

/**
 * «Me piden»: otro servicio pide un lugar suyo para una de sus cirugías; la suya pasaría a otro
 * lugar donde cabe. Aceptar o no aceptar con un toque. Abajo, lo que él pidió a otros.
 */
export function MePiden({
  lectura,
  mePiden,
  ocupado,
  alResponder,
}: {
  lectura: LecturaMesa;
  mePiden: PeticionMesa[];
  ocupado: boolean;
  alResponder: (p: PeticionMesa, acepta: boolean) => void;
}) {
  const mi = lectura.miServicioHospitalId;
  const pedidas = lectura.peticiones.filter((p) => p.pideServicioHospitalId === mi);
  return (
    <>
      {mePiden.length === 0 ? <p className="mt-calma">Nadie te ha pedido un lugar.</p> : null}
      {mePiden.map((p) => {
        const mia = cirugiaPorProgramacion(lectura, p.programacionId);
        return (
          <div key={p.id} className="mt-tarj" data-destacada="" data-peticion={p.id}>
            <div className="mt-l1">
              <MiniChip s={servicioDe(lectura, p.pideServicioHospitalId)} />
              <span className="mt-l2">pide tu lugar</span>
            </div>
            {mia ? (
              <div className="mt-lug">
                {lugarCorto(lectura, mia)} · {horasDe(mia)}
              </div>
            ) : null}
            <div className="mt-l3">
              Para: {p.cirugia.codigo ? <span className="mt-cod">{p.cirugia.codigo}</span> : null}
              {[
                p.cirugia.complemento,
                p.cirugia.paciente.iniciales,
                textoDuracion(p.cirugia.duracionMin),
              ]
                .filter(Boolean)
                .join(" · ")}
            </div>
            {p.destinoTexto ? (
              <div className="mt-l3 mt-mv">
                <Icono nombre="flecha-derecha" tamano={14} />
                <span>
                  {mia ? `La tuya (${mia.complemento || mia.paciente.iniciales})` : "La tuya"}{" "}
                  pasaría a <b>{p.destinoTexto}</b>
                </span>
              </div>
            ) : null}
            {p.aviso ? <div className="mt-falta">{p.aviso}</div> : null}
            <div className="mt-acs">
              <Boton variante="gris" disabled={ocupado} onClick={() => alResponder(p, false)}>
                No aceptar
              </Boton>
              <Boton disabled={ocupado} onClick={() => alResponder(p, true)}>
                Aceptar cambio
              </Boton>
            </div>
          </div>
        );
      })}
      {pedidas.length ? (
        <>
          <div className="mt-grupo">
            <span>Lo que pediste</span>
          </div>
          {pedidas.map((p) => {
            const otra = cirugiaPorProgramacion(lectura, p.programacionId);
            return (
              <div key={p.id} className="mt-tarj" data-pedida={p.id}>
                <div className="mt-l1">
                  <MiniChip s={servicioDe(lectura, p.aServicioHospitalId)} />
                  {otra ? <span className="mt-lug">{lugarCorto(lectura, otra)}</span> : null}
                </div>
                <div className="mt-l3">
                  {[p.cirugia.complemento, p.cirugia.paciente.iniciales]
                    .filter(Boolean)
                    .join(" · ")}
                </div>
                <div className="mt-l3">Esperando respuesta</div>
              </div>
            );
          })}
        </>
      ) : null}
    </>
  );
}
