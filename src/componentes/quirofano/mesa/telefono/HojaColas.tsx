"use client";

import { TextoSuspendida } from "../../TextoSuspendida";
import { Hoja, Icono } from "@/componentes/ui";
import { EnlaceTransicion } from "@/componentes/ui/navegacion-transicion";
import { ordenarCola, textoDeSuspendida } from "@/lib/dominio/quirofano/mesa/cola";
import { espaciosDeServicio } from "@/lib/dominio/quirofano/mesa/contadores";
import { diaCorto } from "@/lib/dominio/quirofano/mesa/textos";
import type {
  CirugiaMesa,
  ItemCola,
  LecturaMesa,
  ServicioMesa,
} from "@/lib/dominio/quirofano/mesa/tipos";
import {
  avisosNaranjas,
  cirugiasDe,
  duracionDe,
  faltaDe,
  horasDe,
  servicioDe,
  textoDuracion,
  textoEstado,
} from "./logica";
import { quienEs, Siglas } from "./piezas";

/**
 * «Mi cola» (jefe) o «Colas» (moderador, por servicio): lo que falta por poner y, abajo, lo que ya
 * tiene lugar. Tocar una lista la toma y muestra dónde cabe; con el dedo mantenido se saca a la mesa
 * (`data-ms-cajon`: la hoja se quita sola al levantarla).
 */
export function HojaColas({
  abierta,
  lectura,
  cola,
  puedeTomar,
  enlaceSubir,
  alTomar,
  alVer,
  alCerrar,
}: {
  abierta: boolean;
  lectura: LecturaMesa;
  cola: ItemCola[];
  /** La fase deja apartar a quien mira. */
  puedeTomar: boolean;
  enlaceSubir: string | null;
  alTomar: (i: ItemCola) => void;
  alVer: (c: CirugiaMesa) => void;
  alCerrar: () => void;
}) {
  const moderador = lectura.rol === "moderador";
  const mi = lectura.miServicioHospitalId;
  const mio = servicioDe(lectura, mi);
  const grupos: { s: ServicioMesa | null; items: ItemCola[]; con: CirugiaMesa[] }[] = (
    moderador ? lectura.servicios.filter((s) => s.opera) : mio ? [mio] : []
  )
    .map((s) => ({
      s,
      items: ordenarCola(cola.filter((i) => i.servicioHospitalId === s.id)),
      con: cirugiasDe(lectura, s.id),
    }))
    .filter((g) => !moderador || g.items.length > 0 || g.con.length > 0);
  const espacios = mi && !moderador ? espaciosDeServicio(lectura, mi) : 0;
  const total = grupos.reduce((n, g) => n + g.items.length, 0);
  const con = grupos.flatMap((g) => g.con.map((c) => ({ s: g.s, c })));
  return (
    <Hoja
      abierto={abierta}
      alCerrar={alCerrar}
      titulo={moderador ? "Colas" : "Mi cola"}
      descripcion={
        moderador
          ? "De todos los servicios"
          : mio
            ? `${mio.nombre} · ${espacios} ${espacios === 1 ? "espacio" : "espacios"} esta semana`
            : undefined
      }
      estiloTitulo="grande"
      detentes={["media", "completa"]}
      tamano="mediano"
      acciones={
        enlaceSubir ? (
          <EnlaceTransicion
            href={enlaceSubir}
            transicion="avanzar"
            className="mt-anotar"
            data-anotar-cirugia=""
          >
            <Icono nombre="mas" tamano={18} />
            Anotar cirugía
          </EnlaceTransicion>
        ) : undefined
      }
    >
      <div className="mt-hoja" data-hoja-colas="" data-ms-cajon="">
        {!moderador && !mio ? (
          <p className="mt-calma">Aquí verás lo de tu servicio cuando tengas uno asignado.</p>
        ) : null}
        {total && puedeTomar ? (
          <p className="mt-nota">Toca una para ver dónde cabe, o mantén el dedo y arrástrala.</p>
        ) : null}
        {(moderador || mio) && !total ? (
          <p className="mt-calma">
            {moderador ? "No hay cirugías en cola." : "Todo lo tuyo tiene lugar."}
          </p>
        ) : null}
        {grupos.map(({ s, items }) =>
          items.length ? (
            <div key={s?.id ?? "mio"} className="mt-colas-g" role="group" aria-label={s?.nombre}>
              {moderador && s ? (
                <h3 className="mt-colas-t">
                  <Siglas servicio={s} /> {s.nombre} · {items.length}
                </h3>
              ) : null}
              {items.map((i) => (
                <Renglon
                  key={`${i.ref.tipo}:${i.ref.id}`}
                  i={i}
                  puedeTomar={puedeTomar}
                  alTomar={() => alTomar(i)}
                />
              ))}
            </div>
          ) : null,
        )}
        {con.length ? (
          <div role="group" aria-label="Con lugar" className="mt-colas-g">
            <h3 className="mt-colas-t">Con lugar</h3>
            <div className="mt-rens">
              {con.map(({ s, c }) => {
                const avisos = avisosNaranjas(c);
                return (
                  <button
                    key={c.programacionId}
                    type="button"
                    className="mt-ren"
                    onClick={() => alVer(c)}
                    data-mia={c.programacionId}
                  >
                    <span className="mt-ren-t">
                      <span>
                        {moderador ? <Siglas servicio={s} /> : null} <b>{quienEs(c.paciente)}</b>
                      </span>
                      <small>{c.complemento || c.codigo}</small>
                      <small data-estado={c.estado}>{textoEstado(c)}</small>
                      {avisos.length ? (
                        <small className="mt-falta">{avisos.join(" · ")}</small>
                      ) : null}
                    </span>
                    <span className="mt-ren-v">
                      {diaCorto(c.fecha)}
                      <small>{lectura.salas.find((x) => x.id === c.salaId)?.nombre}</small>
                      <small>{horasDe(c)}</small>
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        ) : null}
      </div>
    </Hoja>
  );
}

function Renglon({
  i,
  puedeTomar,
  alTomar,
}: {
  i: ItemCola;
  puedeTomar: boolean;
  alTomar: () => void;
}) {
  const falta = faltaDe(i);
  const libre = puedeTomar && !falta;
  return (
    <button
      type="button"
      className="mt-item"
      disabled={!libre}
      onClick={alTomar}
      data-cola={i.ref.id}
      data-ms-arrastrable={libre ? `cola:${i.ref.id}` : undefined}
    >
      <span className="mt-item-t">
        <span className="mt-l2">
          {quienEs(i.paciente)}{" "}
          {i.pediatrico ? (
            <span className="mt-p" role="img" aria-label="Pediátrico">
              P
            </span>
          ) : null}
        </span>
        <span className="mt-l3">
          {i.complemento || (i.codigo ? "Sin complemento" : "Sin código")}
          {i.codigo ? <span className="mt-cod"> {i.codigo}</span> : null}
        </span>
        {i.suspendida ? (
          <span className="mt-l3" data-suspendida="">
            <TextoSuspendida texto={textoDeSuspendida(i.suspendida)} />
          </span>
        ) : null}
        {falta ? (
          <span className="mt-falta">{falta}</span>
        ) : (
          <span className="mt-cabe">Lista para apartar</span>
        )}
      </span>
      <span className="mt-item-du">{textoDuracion(duracionDe(i))}</span>
    </button>
  );
}
