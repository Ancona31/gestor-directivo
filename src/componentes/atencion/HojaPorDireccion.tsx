"use client";

import { useEffect, useState } from "react";
import { Boton, clasesBoton } from "@/componentes/ui";
import type { Hoja, LaHoja } from "@/lib/dominio/atencion-incapacidad";
import "./hoja.css";

const API = "/api/atencion/documento";
const PACIENCIA_MS = 15_000;

const leer = (token: string): Promise<LaHoja | "sin red"> =>
  fetch(API, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ token }),
    cache: "no-store",
    signal: AbortSignal.timeout(PACIENCIA_MS),
  })
    .then(async (r) => (r.ok ? ((await r.json()) as { hoja: LaHoja }).hoja : "sin red"))
    .catch(() => "sin red");

/**
 * La hoja de un paciente, por su dirección: en su teléfono y al abrir el código. Se descarga en PDF, tamaño carta, o se imprime
 * desde aquí mismo; al imprimir sale sola, sin la pantalla.
 */
export function HojaPorDireccion({ token }: { token: string }) {
  const [la, setLa] = useState<LaHoja | "sin red" | null>(null);

  useEffect(() => {
    let vigente = true;
    void leer(token).then((r) => {
      if (vigente) setLa(r);
    });
    return () => {
      vigente = false;
    };
  }, [token]);

  if (la === null) return <div aria-busy="true" className="min-h-96" />;
  if (la === "sin red")
    return (
      <div role="status" className="flex flex-col gap-3 text-center">
        <p className="text-cuerpo text-texto-secundario">
          No se pudo abrir. Revise su internet y vuelva a intentar.
        </p>
        <Boton variante="gris" ancho="completo" onClick={() => void leer(token).then(setLa)}>
          Volver a intentar
        </Boton>
      </div>
    );
  if (la.estado === "apagada")
    return (
      <div role="status" className="flex flex-col gap-2 text-center">
        <h1 className="text-titulo-2 font-bold text-balance">
          Por el momento no se puede consultar este comprobante
        </h1>
        <p className="text-cuerpo text-texto-secundario">Pregunte en jefatura.</p>
      </div>
    );
  if (la.estado !== "abierta")
    return (
      <p role="status" className="text-center text-cuerpo text-texto-secundario">
        {la.estado === "espera"
          ? "Vuelva a abrir esta página en unos minutos."
          : "Este código ya no abre. Hágalo otra vez."}
      </p>
    );
  return (
    <>
      <div className="grid grid-cols-2 gap-3">
        <a
          href={`${API}/${token}`}
          download={`${la.hoja.folio}.pdf`}
          className={clasesBoton({ tamano: "grande", ancho: "completo" })}
        >
          Descargar
        </a>
        <Boton variante="gris" tamano="grande" ancho="completo" onClick={() => window.print()}>
          Imprimir
        </Boton>
      </div>
      <LaDelPaciente hoja={la.hoja} logos={`${API}/${token}?logo=`} />
    </>
  );
}

function LaDelPaciente({ hoja: h, logos }: { hoja: Hoja; logos: string }) {
  const nombre = "motivo" in h.cuerpo ? "esta solicitud" : "este comprobante";
  const { principal, secundario } = h.logos;
  const logo = (cual: "principal" | "secundario") => (
    // eslint-disable-next-line @next/next/no-img-element -- Sale del servidor solo mientras la hoja abre; sin optimizador.
    <img src={logos + cual} alt="" />
  );
  return (
    <article className="hoja-p" aria-label={h.titulo}>
      <header data-logos={Number(principal) + Number(secundario)}>
        {principal ? logo("principal") : secundario ? logo("secundario") : null}
        <div>
          {h.institucion ? <small>{h.institucion}</small> : null}
          <strong data-largo={h.hospital.length > 60 || undefined}>{h.hospital}</strong>
          <span>{`Servicio de ${h.servicio}`}</span>
        </div>
        {principal && secundario ? logo("secundario") : null}
      </header>
      <h2>{h.titulo}</h2>
      <dl className="lado">
        <Dato rotulo="Folio" valor={h.folio} />
        <Dato rotulo="Fecha" valor={h.fecha} />
      </dl>
      {"motivo" in h.cuerpo ? <Cambio hoja={h} /> : <DelComprobante hoja={h} />}
      <footer>
        <svg viewBox={`0 0 ${h.qr.lado} ${h.qr.lado}`} role="img" aria-label="Código QR">
          <path d={h.qr.d} />
        </svg>
        <p>
          {`Con este código se abre e imprime ${nombre}.`}
          <br />
          {`Vence el ${h.vence}.`}
        </p>
      </footer>
    </article>
  );
}

function DelComprobante({ hoja: { cuerpo, ...h } }: { hoja: Hoja }) {
  if ("motivo" in cuerpo) return null;
  return (
    <>
      <p>
        <b>{h.medico}</b>
        <br />
        {`Servicio de ${h.servicio}`}
      </p>
      <p>
        De la manera más atenta le solicitamos su apoyo para dar solución a <b>{h.paciente}</b>, con
        número de afiliación <b>{h.afiliacion}</b>, quien refiere que {cuerpo.refiere}.
      </p>
      <dl>
        {cuerpo.datos.map((d) => (
          <Dato key={d.rotulo} {...d} />
        ))}
      </dl>
      <p className="firma">
        Atentamente
        <br />
        <b>Jefatura de Servicio</b>
      </p>
      <section>
        <h3>Nota para el paciente</h3>
        <p>{cuerpo.nota}</p>
      </section>
    </>
  );
}

function Cambio({ hoja: { cuerpo, ...h } }: { hoja: Hoja }) {
  if (!("motivo" in cuerpo)) return null;
  return (
    <>
      <p>
        Yo, <b>{h.paciente}</b>, con número de afiliación <b>{h.afiliacion}</b>, paciente del
        servicio de {h.servicio}, deseo cambiar de médico tratante para recibir una segunda opinión.
      </p>
      <p>
        Actualmente me atiende: <b>{h.medico}</b>
      </p>
      <p>Motivo:</p>
      <blockquote>{cuerpo.motivo}</blockquote>
      <section>
        <h3>Para el Técnico de Atención y Orientación al Derechohabiente (TAOD)</h3>
        <p>
          El servicio de {h.servicio} solicita su apoyo para dar seguimiento a la queja de este
          paciente y resolver su cambio de médico tratante.
        </p>
        <p>
          Favor de acompañarlo con el asistente médico del servicio para que se le asigne una cita
          de primera vez prioritaria, lo antes posible, con otro médico según disponibilidad.
        </p>
      </section>
    </>
  );
}

const Dato = ({ rotulo, valor }: { rotulo: string; valor: string }) => (
  <div>
    <dt>{rotulo}</dt>
    <dd>{valor}</dd>
  </div>
);
