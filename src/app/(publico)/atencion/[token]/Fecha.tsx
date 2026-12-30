"use client";

import type { ReactNode } from "react";
import { Boton, Icono } from "@/componentes/ui";
import { loVencido } from "@/lib/dominio/atencion";
import type { InicioDelPaciente } from "@/lib/dominio/atencion-paciente";
import {
  Atras,
  Cuando,
  Cuidado,
  EnProgramacion,
  EnRevision,
  Final,
  LoSuyo,
  SE_SUSPENDIO,
  Tarjeta,
  Titulo,
  useEnvio,
  YA_PROGRAMADA,
  YaPasoSuDia,
} from "./piezas";
import { SinRed, useAlDia } from "./Revisar";
import { SuPaciente, YaSeFue } from "./SuPaciente";
import type { Pedir } from "./usePaciente";

const SIN_FECHA = "Todavía no tiene fecha";
const PASOS = ["Solicitud", "Estudios", "Fecha", "Cirugía"];

/**
 * En qué paso va su cirugía. Con fecha, abrirla cuenta como que ya la vio. De quien está internado dice lo mismo que «Mi
 * paciente está en piso»; de quien no lo está, su cirugía de consulta externa, y si ya se fue, también que ya no está.
 */
export function Fecha({
  inicio: { cirugia, piso, nombre },
  servicio,
  revisar,
  pedir,
  alVolver,
}: {
  inicio: InicioDelPaciente;
  servicio: string;
  /** Lo que sale si no hay nada que mostrar. */
  revisar: ReactNode;
  pedir: Pedir;
  alVolver: () => void;
}) {
  const { enviando, enviar, aviso } = useEnvio(pedir);
  const fecha = cirugia?.fecha ?? null;
  const hora = cirugia?.hora ?? null;
  const puesta = cirugia?.estado === "con_fecha";
  const { queda, leer } = useAlDia(pedir, puesta ? `${fecha} ${hora}` : null);

  const atras = <Atras alVolver={alVolver} />;
  // Lo de antes no se enseña como si fuera de ahora.
  if (queda === "espera") return atras;
  if (queda === "sinRed")
    return (
      <>
        {atras}
        <SinRed alReintentar={leer} />
      </>
    );
  const pedirla =
    cirugia && !puesta && cirugia.estado !== "suspendida" ? (
      <>
        {aviso}
        <Final>
          <div role="status">
            {cirugia.pidio ? (
              <p className="esquina-continua flex gap-2.5 rounded-grupo bg-verde-suave px-4 py-3.5 text-cuerpo font-semibold text-verde-texto">
                <Icono nombre="cheque" tamano={20} className="mt-0.5 shrink-0" />
                Jefatura ya sabe que quiere su fecha. Mañana puede pedirla otra vez.
              </p>
            ) : null}
          </div>
          {cirugia.pidio || cirugia.urgencia ? null : (
            <Boton
              tamano="grande"
              ancho="completo"
              cargando={enviando}
              onClick={() => void enviar({ que: "quiero" }, () => {})}
            >
              Quiero mi fecha
            </Boton>
          )}
        </Final>
      </>
    ) : null;
  if (piso && !(cirugia && piso.aviso === "egreso"))
    return (
      <>
        {atras}
        <SuPaciente piso={piso} nombre={nombre} servicio={servicio} />
        {pedirla}
      </>
    );
  if (!cirugia)
    return (
      <>
        {atras}
        {revisar}
      </>
    );

  const { estado, faltan, vencidos } = cirugia;
  const vencido = loVencido(vencidos);
  const renovar = vencido ? <Cuidado>{vencido}</Cuidado> : null;
  // De la urgencia de quien no se ha internado, solo cómo va.
  const loQueFalta = (sinFaltas: string) => (
    <>
      {renovar}
      {faltan.length ? (
        <LoSuyo titulo="Falta" cuales={faltan} />
      ) : vencido || cirugia.urgencia ? null : (
        <Nota>{sinFaltas}</Nota>
      )}
    </>
  );
  const arriba = (
    <>
      {atras}
      {piso?.aviso === "egreso" ? <YaSeFue egreso={piso.egreso} /> : null}
    </>
  );
  if (estado === "suspendida")
    return (
      <>
        {arriba}
        <Titulo>{SE_SUSPENDIO}</Titulo>
        <EnRevision />
        {renovar}
        {faltan.length ? (
          <>
            <LoSuyo titulo="Le falta" cuales={faltan} />
            {vencido ? null : <Cuidado>Acuda por favor a jefatura.</Cuidado>}
          </>
        ) : null}
      </>
    );

  if (fecha && puesta)
    return (
      <>
        {arriba}
        <Titulo>{YA_PROGRAMADA}</Titulo>
        <Pasos va={3} />
        <Cuando que="Fecha probable" fecha={fecha} hora={hora} />
        <Cuidado>Puede cambiar sin previo aviso, incluso un día antes.</Cuidado>
        {!cirugia.llamar ? null : (
          <section className="esquina-continua flex gap-3 rounded-grupo bg-acento-suave p-4">
            <Icono nombre="telefono" tamano={24} className="shrink-0 text-acento" />
            <div>
              <p className="text-cuerpo font-semibold">
                Esté atento al teléfono que le dio a su médico cuando programó su cirugía
              </p>
              <p className="mt-1 text-cuerpo">Trabajo social le llamará ahí para confirmarla.</p>
            </div>
          </section>
        )}
        {loQueFalta("No le falta nada.")}
      </>
    );

  return (
    <>
      {arriba}
      <Titulo>Su cirugía</Titulo>
      {estado === "pasada" ? (
        <YaPasoSuDia fecha={fecha} />
      ) : estado === "en_programacion" ? (
        <>
          <Pasos va={2} />
          <EnProgramacion />
          {loQueFalta("No le falta nada.")}
        </>
      ) : (
        <>
          <Pasos va={faltan.length || vencido ? 1 : 2} />
          <Tarjeta>
            {faltan.length || !vencido ? (
              <>
                <p className="text-cuerpo text-texto-secundario">{SIN_FECHA}</p>
                <p className="text-titulo-grande font-bold text-balance">
                  {faltan.length ? "Le falta algo" : "Está en espera"}
                </p>
              </>
            ) : (
              <p className="text-titulo-1 font-bold text-balance">{SIN_FECHA}</p>
            )}
          </Tarjeta>
          {loQueFalta("Sus estudios ya están. No le falta nada.")}
        </>
      )}
      {pedirla}
    </>
  );
}

const Nota = ({ children }: { children: ReactNode }) => (
  <p className="px-2 text-center text-cuerpo text-texto-secundario">{children}</p>
);

/** `va`: el paso en que está; los de antes ya pasaron. */
function Pasos({ va }: { va: number }) {
  return (
    <ol className="grid grid-cols-4 gap-1.5 text-center text-nota">
      {PASOS.map((paso, i) => (
        <li
          key={paso}
          aria-current={i === va ? "step" : undefined}
          className={i === va ? "font-bold text-texto" : "font-medium text-texto-secundario"}
        >
          <span
            aria-hidden
            className={`mb-1.5 block h-2 rounded-full ${
              i < va ? "bg-verde" : i === va ? "bg-acento-solido" : "bg-relleno-fuerte"
            }`}
          />
          {paso}
          {i < va ? <span className="sr-only">, listo</span> : null}
        </li>
      ))}
    </ol>
  );
}
