"use client";

import { Icono } from "@/componentes/ui";
import { diaConAnio } from "@/lib/dominio/atencion";
import type { InicioDelPaciente } from "@/lib/dominio/atencion-paciente";
import {
  Ayuda,
  Cuando,
  Cuidado,
  EnProgramacion,
  EnRevision,
  Informes,
  LoSuyo,
  SE_SUSPENDIO,
  Solo,
  Tarjeta,
  Titulo,
  YA_PROGRAMADA,
} from "./piezas";

const LISTO = "Listo, en espera de que le asignen fecha";

type EnPiso = NonNullable<InicioDelPaciente["piso"]>;

/** Lo que se dice de su estancia, además de su cirugía. */
const SU_ESTADO = {
  prealta: ["El paciente está en prealta.", "Si sigue bien, pronto se irá de alta."],
  alta: ["El paciente ya está de alta.", "Ya se puede ir."],
  tramite: ["El paciente ya está de alta.", "Su salida está en trámite."],
  ambulancia: ["El paciente ya está de alta.", "Está en espera de la ambulancia."],
  traslado: ["El paciente está en espera de traslado a otro hospital.", null],
  evolucion: [
    "El paciente está en evolución.",
    "Acérquese a su médico tratante para recibir más información.",
  ],
} as const;

/**
 * Cómo va quien está internado, o que ya no lo está. «Mi paciente está en piso» y «Mi fecha de cirugía» dicen lo mismo
 * (Ángel, 30-dic); qué se dice lo decide la base (1523).
 */
export function SuPaciente({
  piso: { aviso, medico, egreso, completo, incompleto, faltan, valoraciones, va },
  nombre,
  servicio,
}: {
  piso: EnPiso;
  nombre: string;
  /** Como está en la configuración. */
  servicio: string;
}) {
  if (aviso === "delicado")
    return (
      <AlCentro
        titulo="El paciente está delicado."
        texto="Pase con su médico tratante a recibir informes."
        medico={medico}
      />
    );
  if (aviso === "otro_servicio") return <Solo titulo={noEstaCon(servicio)} texto={A_SU_SERVICIO} />;
  if (aviso === "egreso") return <Solo titulo={YA_NO_ESTA} texto={suEgreso(egreso)} />;

  const suCirugia = va && va.estado !== "espera";
  if (!aviso && !suCirugia && !incompleto && !faltan.length && !va?.listo && !va?.ya.length)
    return (
      <>
        <AlCentro titulo={`${nombre} está en piso`} medico={medico} />
        <Informes />
      </>
    );
  const [estado, detalle] = aviso ? SU_ESTADO[aviso] : [null, null];
  return (
    <>
      <div>
        <Titulo>{`Así va ${nombre}`}</Titulo>
        {va ? <Ayuda>{`Actualizado ${va.actualizado}`}</Ayuda> : null}
      </div>
      {estado ? (
        <Tarjeta>
          <p className="text-titulo-2 font-bold text-balance">{estado}</p>
          {detalle ? <p className="text-cuerpo text-texto-secundario">{detalle}</p> : null}
        </Tarjeta>
      ) : null}
      {va ? <SuCirugia va={va} /> : null}
      {incompleto ? (
        <p className="esquina-continua flex gap-2.5 rounded-grupo bg-naranja-suave px-4 py-3.5 text-titulo-3 font-semibold text-naranja-texto">
          <Icono nombre="reloj" tamano={24} className="mt-0.5 shrink-0" />
          Protocolo incompleto
        </p>
      ) : completo || va?.listo ? (
        <p className="esquina-continua flex gap-2.5 rounded-grupo bg-verde-suave px-4 py-3.5 text-titulo-3 font-semibold text-verde-texto">
          <Icono nombre="cheque" tamano={24} className="mt-0.5 shrink-0" />
          <span>
            {completo ? "Protocolo completo" : LISTO}
            {completo && va?.listo ? (
              <small className="block text-cuerpo font-medium">{LISTO}</small>
            ) : null}
          </span>
        </p>
      ) : null}
      {va?.ya.length ? <LoSuyo titulo="Ya está" cuales={va.ya} ya /> : null}
      {faltan.length ? <LoSuyo titulo="Falta" cuales={faltan} valoraciones={valoraciones} /> : null}
      <SuMedico nombre={medico} />
      {aviso === "evolucion" ? null : <Informes />}
    </>
  );
}

const noEstaCon = (servicio: string) => `El paciente actualmente no está con ${servicio}.`;
const A_SU_SERVICIO = "Acuda al servicio en donde se encuentra internado para más información.";
const YA_NO_ESTA = "El paciente ya no está en piso.";
const suEgreso = (dia: string | null) => (dia ? `Fecha de egreso: ${diaConAnio(dia)}.` : "");

/** Ya se fue, o lo lleva otro servicio. */
export const yaSeFue = (piso: EnPiso | null) =>
  piso?.aviso === "egreso" || piso?.aviso === "otro_servicio";

/** Ya se fue, y tiene otra cirugía de consulta externa: va arriba de ella. */
export const YaSeFue = ({ piso, servicio }: { piso: EnPiso; servicio: string }) => (
  <Tarjeta>
    <p className="text-titulo-3 font-semibold text-balance">
      {piso.aviso === "egreso" ? YA_NO_ESTA : noEstaCon(servicio)}
    </p>
    <p className="text-cuerpo text-texto-secundario">
      {piso.aviso === "egreso" ? suEgreso(piso.egreso) : A_SU_SERVICIO}
    </p>
  </Tarjeta>
);

/** Una sola cosa que decir, y junto a ella con quién ir. */
const AlCentro = ({
  titulo,
  texto,
  medico,
}: {
  titulo: string;
  texto?: string;
  medico: string | null;
}) => (
  <div className="my-auto flex flex-col gap-6">
    <div className="text-center" role="status">
      <Titulo>{titulo}</Titulo>
      {texto ? <Ayuda>{texto}</Ayuda> : null}
    </div>
    <SuMedico nombre={medico} />
  </div>
);

function SuCirugia({ va }: { va: NonNullable<EnPiso["va"]> }) {
  switch (va.estado) {
    case "con_fecha":
      return va.fecha ? (
        <section className="flex flex-col gap-3">
          <h2 className="px-1 text-titulo-3 font-semibold">{YA_PROGRAMADA}</h2>
          <Cuando que="Fecha probable" fecha={va.fecha} hora={va.hora} />
          <Cuidado>Puede cambiar sin previo aviso, incluso un día antes.</Cuidado>
        </section>
      ) : null;
    case "en_programacion":
      return <EnProgramacion />;
    case "pasada":
      return (
        <Tarjeta>
          <p className="text-titulo-3 font-semibold text-balance">
            Estamos actualizando su información; vuelva a consultar más tarde.
          </p>
        </Tarjeta>
      );
    case "suspendida":
      return (
        <section className="flex flex-col gap-3">
          <h2 className="px-1 text-titulo-3 font-semibold">{SE_SUSPENDIO}</h2>
          <EnRevision />
        </section>
      );
    case "espera":
      return null;
  }
}

const SuMedico = ({ nombre }: { nombre: string | null }) =>
  nombre ? (
    <p className="esquina-continua flex items-center gap-3 rounded-grupo bg-acento-suave px-4 py-3.5 text-subencabezado text-texto-secundario">
      <Icono nombre="persona" tamano={24} className="shrink-0 text-acento" />
      <span className="min-w-0 [overflow-wrap:anywhere]">
        Su médico tratante
        <b className="block text-titulo-3 font-semibold text-texto">{nombre}</b>
      </span>
    </p>
  ) : null;
