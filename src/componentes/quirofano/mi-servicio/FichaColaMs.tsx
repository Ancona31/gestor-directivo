"use client";

import { useRef, useState } from "react";
import { Hoja, Icono, Popover } from "@/componentes/ui";
import { textoSinProtocolo } from "@/lib/dominio/quirofano/mi-servicio/directo";
import {
  afiliacionDeLaCola,
  protocoloDeLaCola,
  tituloProtocolo,
  type RenglonFichaCola,
} from "@/lib/dominio/quirofano/mi-servicio/ficha-cola";
import type { ItemColaMs } from "@/lib/dominio/quirofano/mi-servicio/tipos";
import { duracionCorta, duracionDeItem } from "./util";
import "./ficha-cola.css";

/**
 * «i» en cada renglón de la cola (Ángel, 29-dic): los detalles de la cirugía sin tomarla. En computadora flotan junto a la cola; en
 * celular, en una hoja. Tocar el renglón sigue programando.
 */
export function BotonFichaCola({
  item: i,
  hoy,
  celular = false,
}: {
  item: ItemColaMs;
  hoy: string;
  celular?: boolean;
}) {
  const [abierta, setAbierta] = useState(false);
  const ancla = useRef<HTMLButtonElement>(null);
  const nombre = i.paciente.nombre ?? i.paciente.iniciales;
  const cerrar = () => setAbierta(false);
  return (
    <>
      <button
        ref={ancla}
        type="button"
        className="ms-fc-i"
        data-celular={celular || undefined}
        aria-label={`Detalles de ${nombre}`}
        aria-haspopup="dialog"
        aria-expanded={abierta}
        data-ms-detalles={i.ref.id}
        onClick={() => setAbierta((v) => !v)}
      >
        <Icono nombre="info" tamano={celular ? 22 : 18} />
      </button>
      {celular ? (
        <Hoja abierto={abierta} alCerrar={cerrar} titulo={nombre} tamano="mediano">
          <Detalles item={i} hoy={hoy} />
        </Hoja>
      ) : (
        <Popover
          abierto={abierta}
          alCerrar={cerrar}
          ancla={ancla}
          lado="derecha"
          velo="ninguno"
          ancho={430}
          aria-label={`Detalles de ${nombre}`}
          className="ms-fc-flota"
        >
          <h3 className="ms-fc-nombre">{nombre}</h3>
          <Detalles item={i} hoy={hoy} />
        </Popover>
      )}
    </>
  );
}

function Detalles({ item: i, hoy }: { item: ItemColaMs; hoy: string }) {
  const f = i.ficha;
  const protocolo = protocoloDeLaCola(i, hoy);
  const diagnostico = f?.diagnostico || i.diagnostico;
  return (
    <div className="ms-fc" data-ms-detalles-de={i.ref.id}>
      <dl className="ms-fc-dl">
        <dt>Edad</dt>
        <dd>{i.paciente.edad !== null ? `${i.paciente.edad} años` : "—"}</dd>
        <dt>Afiliación</dt>
        <dd>{afiliacionDeLaCola(i) || "—"}</dd>
        <dt>Diagnóstico</dt>
        <dd>
          {f?.cie10 ? <b>{f.cie10} </b> : null}
          {diagnostico || (f?.cie10 ? null : "—")}
        </dd>
        <dt>Cirugía</dt>
        <dd>
          {i.codigo ? <b>{i.codigo} </b> : null}
          {[i.complemento || "Sin procedimiento", duracionCorta(duracionDeItem(i))].join(" · ")}
        </dd>
      </dl>
      {protocolo ? (
        <>
          <h4 className="ms-fc-sub">{tituloProtocolo(protocolo)}</h4>
          {i.sinProtocolo ? (
            <p className="ms-fc-nota">{textoSinProtocolo(i.sinProtocolo)}</p>
          ) : null}
          <ul className="ms-fc-lista">
            {protocolo.map((r) => (
              <Punto key={r.clave} r={r} />
            ))}
          </ul>
        </>
      ) : null}
    </div>
  );
}

function Punto({ r }: { r: RenglonFichaCola }) {
  return (
    <li data-punto={r.clave} data-estado={r.estado}>
      <span className="ms-fc-marca" aria-hidden="true">
        {r.estado === "falta" ? (
          "!"
        ) : (
          <Icono nombre={r.estado === "si" ? "cheque" : "menos"} tamano={13} grosor={3} />
        )}
      </span>
      <span>
        <b>{r.nombre}</b>
        <small>{r.texto}</small>
      </span>
    </li>
  );
}
