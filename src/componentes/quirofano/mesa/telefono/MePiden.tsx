"use client";

import { Boton, Icono } from "@/componentes/ui";
import type { CirugiaMesa, LecturaMesa, PeticionMesa } from "@/lib/dominio/quirofano/mesa/tipos";
import { cirugiaPorProgramacion, horasDe, lugarCorto, servicioDe, textoDuracion } from "./logica";
import { quienEs, Siglas } from "./piezas";

/**
 * «Me piden»: otro servicio pide un lugar suyo para una de sus cirugías; la suya pasaría a otro
 * lugar donde cabe. Aceptar o no aceptar con un toque. Primero, lo que el moderador le propone; al
 * final, lo que él pidió a otros.
 */
export function MePiden({
  lectura,
  mePiden,
  propuestas,
  ocupado,
  alResponder,
  alResponderPropuesta,
}: {
  lectura: LecturaMesa;
  mePiden: PeticionMesa[];
  propuestas: CirugiaMesa[];
  ocupado: boolean;
  alResponder: (p: PeticionMesa, acepta: boolean) => void;
  alResponderPropuesta: (c: CirugiaMesa, acepta: boolean) => void;
}) {
  const mi = lectura.miServicioHospitalId;
  const pedidas = lectura.peticiones.filter((p) => p.pideServicioHospitalId === mi);
  return (
    <>
      {mePiden.length + propuestas.length === 0 ? (
        <p className="mt-calma">Nadie te ha pedido un lugar.</p>
      ) : null}
      {propuestas.map((c) => (
        <div key={c.programacionId} className="mt-tarj" data-propuesta={c.programacionId}>
          <div className="mt-l1">
            <span className="mt-l2">El moderador te propone</span>
          </div>
          <div className="mt-lug">
            {lugarCorto(lectura, c)} · {horasDe(c)}
          </div>
          <div className="mt-l3">
            {quienEs(c.paciente)} ·{" "}
            {[c.complemento, textoDuracion(c.duracionMin)].filter(Boolean).join(" · ")}
          </div>
          <div className="mt-acs">
            <Boton
              variante="gris"
              disabled={ocupado}
              onClick={() => alResponderPropuesta(c, false)}
            >
              Prefiero otro
            </Boton>
            <Boton disabled={ocupado} onClick={() => alResponderPropuesta(c, true)}>
              Aceptar
            </Boton>
          </div>
        </div>
      ))}
      {mePiden.map((p) => {
        const mia = cirugiaPorProgramacion(lectura, p.programacionId);
        return (
          <div key={p.id} className="mt-tarj" data-peticion={p.id}>
            <div className="mt-l1">
              <Siglas servicio={servicioDe(lectura, p.pideServicioHospitalId)} />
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
                  <Siglas servicio={servicioDe(lectura, p.aServicioHospitalId)} />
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
