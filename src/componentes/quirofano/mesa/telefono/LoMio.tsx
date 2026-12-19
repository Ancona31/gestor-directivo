"use client";

import { Boton } from "@/componentes/ui";
import { ordenarCola } from "@/lib/dominio/quirofano/mesa/cola";
import { espaciosDeServicio } from "@/lib/dominio/quirofano/mesa/contadores";
import type { CirugiaMesa, ItemCola, LecturaMesa } from "@/lib/dominio/quirofano/mesa/tipos";
import {
  avisosNaranjas,
  cirugiasDe,
  duracionDe,
  faltaDe,
  horasDe,
  lugarCorto,
  textoDuracion,
  textoEstado,
} from "./logica";

/**
 * «Lo mío»: el contador de espacios de su servicio en la semana (sin tope), lo que el moderador le
 * propone (aceptar o no con un toque), lo que ya tiene lugar con su estado y su cola, con el
 * protocolo de cada una; «Buscar espacio» la toma y abre los espacios con los «+» donde cabe.
 */
export function LoMio({
  lectura,
  cola,
  propuestas,
  ocupado,
  alVer,
  alTomar,
  alResponder,
}: {
  lectura: LecturaMesa;
  cola: ItemCola[];
  propuestas: CirugiaMesa[];
  ocupado: boolean;
  alVer: (c: CirugiaMesa) => void;
  alTomar: (i: ItemCola) => void;
  alResponder: (c: CirugiaMesa, acepta: boolean) => void;
}) {
  const mi = lectura.miServicioHospitalId;
  if (!mi)
    return <p className="mt-calma">Aquí verás lo de tu servicio cuando tengas uno asignado.</p>;
  const con = cirugiasDe(lectura, mi);
  const enCola = ordenarCola(cola.filter((i) => i.servicioHospitalId === mi));
  const espacios = espaciosDeServicio(lectura, mi);
  const puedeTomar = lectura.rol === "jefe" || lectura.rol === "moderador";
  return (
    <>
      <div className="mt-resumen" data-resumen="">
        <div>
          <b data-cuenta="espacios">{espacios}</b>
          <span>{espacios === 1 ? "Espacio" : "Espacios"} esta semana</span>
        </div>
        <div>
          <b>{con.length}</b>
          <span>Con lugar</span>
        </div>
        <div>
          <b>{enCola.length}</b>
          <span>En cola</span>
        </div>
      </div>
      {propuestas.length ? (
        <>
          <div className="mt-grupo">
            <span>El moderador te propone</span>
          </div>
          {propuestas.map((c) => (
            <div
              key={c.programacionId}
              className="mt-tarj"
              data-destacada=""
              data-propuesta={c.programacionId}
            >
              <div className="mt-l1">
                <span className="mt-est" data-estado="propuesto">
                  <i />
                  Propuesto
                </span>
              </div>
              <div className="mt-lug">
                {lugarCorto(lectura, c)} · {horasDe(c)}
              </div>
              <div className="mt-l2">
                {c.paciente.nombre ?? c.paciente.iniciales}
                {c.paciente.edad !== null ? ` · ${c.paciente.edad} a` : ""}
              </div>
              <div className="mt-l3">
                {c.codigo ? <span className="mt-cod">{c.codigo}</span> : null}
                {[c.complemento, textoDuracion(c.duracionMin)].filter(Boolean).join(" · ")}
              </div>
              <div className="mt-acs">
                <Boton variante="gris" disabled={ocupado} onClick={() => alResponder(c, false)}>
                  Prefiero otro
                </Boton>
                <Boton disabled={ocupado} onClick={() => alResponder(c, true)}>
                  Aceptar
                </Boton>
              </div>
            </div>
          ))}
        </>
      ) : null}
      <div className="mt-grupo">
        <span>Con lugar</span>
      </div>
      {con.length === 0 ? <p className="mt-calma">Nada con lugar esta semana.</p> : null}
      {con.map((c) => {
        const avisos = avisosNaranjas(c);
        return (
          <button
            key={c.programacionId}
            type="button"
            className="mt-tarj"
            onClick={() => alVer(c)}
            data-mia={c.programacionId}
            aria-label={`${lugarCorto(lectura, c)}, ${horasDe(c)}, ${textoEstado(c)}: ver detalle`}
          >
            <span className="mt-l1">
              <span className="mt-est" data-estado={c.estado}>
                <i />
                {textoEstado(c)}
              </span>
              {c.pediatrico ? (
                <span className="mt-p" role="img" aria-label="Pediátrico">
                  P
                </span>
              ) : null}
            </span>
            <span className="mt-lug">
              {lugarCorto(lectura, c)} · {horasDe(c)}
            </span>
            <span className="mt-l2">
              {c.paciente.nombre ?? c.paciente.iniciales}
              {c.paciente.edad !== null ? ` · ${c.paciente.edad} a` : ""}
            </span>
            <span className="mt-l3">
              {c.codigo ? <span className="mt-cod">{c.codigo}</span> : null}
              {[c.complemento, `${textoDuracion(c.duracionMin)} de sala`]
                .filter(Boolean)
                .join(" · ")}
            </span>
            {avisos.length ? <span className="mt-falta">{avisos.join(" · ")}</span> : null}
          </button>
        );
      })}
      <div className="mt-grupo">
        <span>En cola</span>
      </div>
      {enCola.length === 0 ? <p className="mt-calma">Todo lo tuyo tiene lugar.</p> : null}
      {enCola.map((i) => {
        const falta = faltaDe(i);
        return (
          <div key={`${i.ref.tipo}:${i.ref.id}`} className="mt-tarj" data-cola={i.ref.id}>
            <span className="mt-l1">
              <span className="mt-est" data-estado="cola">
                <i />
                En cola
              </span>
              {i.pediatrico ? (
                <span className="mt-p" role="img" aria-label="Pediátrico">
                  P
                </span>
              ) : null}
              <span className="mt-hueco" style={{ flex: 1 }} />
              <span className="mt-item-du">{textoDuracion(duracionDe(i))}</span>
            </span>
            <span className="mt-l2">
              {i.paciente.nombre ?? i.paciente.iniciales}
              {i.paciente.edad !== null ? ` · ${i.paciente.edad} a` : ""}
            </span>
            <span className="mt-l3">
              {i.codigo ? <span className="mt-cod">{i.codigo}</span> : null}
              {i.complemento}
            </span>
            {falta ? (
              <span className="mt-falta">{falta}</span>
            ) : (
              <span className="mt-cabe">Lista para apartar</span>
            )}
            {puedeTomar && !falta ? (
              <div className="mt-acs">
                <Boton variante="tintado" disabled={ocupado} onClick={() => alTomar(i)}>
                  Buscar espacio
                </Boton>
              </div>
            ) : null}
          </div>
        );
      })}
    </>
  );
}
