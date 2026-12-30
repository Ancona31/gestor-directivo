"use client";

import type { ReactNode } from "react";
import { Boton, Icono } from "@/componentes/ui";
import { diaCompleto } from "@/lib/dominio/atencion";
import type { InicioDelPaciente } from "@/lib/dominio/atencion-paciente";
import { Atras, Cuidado, Final, Informes, LoSuyo, Tarjeta, Titulo, useEnvio } from "./piezas";
import { SinRed, useAlDia } from "./Revisar";
import type { Pedir } from "./usePaciente";

const PASOS = ["Solicitud", "Estudios", "Fecha", "Cirugía"];

/** En qué paso va su cirugía. Con fecha, abrirla cuenta como que ya la vio. */
export function Fecha({
  cirugia,
  revisar,
  enPiso,
  telefono,
  pedir,
  alVolver,
  alCambiarTelefono,
}: {
  cirugia: InicioDelPaciente["cirugia"];
  /** Lo que sale si no hay nada que mostrar. */
  revisar: ReactNode;
  /** Internado: cómo va se lo dicen en informes, siempre; si no le falta nada, no se dice. */
  enPiso: boolean;
  telefono: string | null;
  pedir: Pedir;
  alVolver: () => void;
  alCambiarTelefono: () => void;
}) {
  const { enviando, enviar, aviso } = useEnvio(pedir);
  const fecha = cirugia?.fecha ?? null;
  const puesta = cirugia?.estado === "con_fecha";
  const { queda, leer } = useAlDia(pedir, puesta ? fecha : null);

  const atras = <Atras alVolver={alVolver} />;
  if (!cirugia || queda === "sinRed")
    return (
      <>
        {atras}
        {queda === "sinRed" ? <SinRed alReintentar={leer} /> : queda === "listo" ? revisar : null}
      </>
    );

  const { estado, faltan, pidio } = cirugia;
  const loQueFalta = (sinFaltas?: string) => (
    <>
      {faltan.length ? (
        <LoSuyo titulo="Falta" cuales={faltan} />
      ) : enPiso ? null : (
        <Nota>{sinFaltas}</Nota>
      )}
      {enPiso ? <Informes /> : null}
    </>
  );
  if (estado === "suspendida")
    return (
      <>
        {atras}
        <Titulo>Su cirugía se suspendió</Titulo>
        <Tarjeta>
          <p className="text-titulo-1 font-bold text-balance">Jefatura está revisando su caso</p>
          <p className="text-cuerpo text-texto-secundario">Aquí va a ver su fecha nueva.</p>
        </Tarjeta>
        {enPiso ? (
          loQueFalta()
        ) : faltan.length ? (
          <>
            <LoSuyo titulo="Usted tiene que traer" cuales={faltan} />
            <section className="flex flex-col gap-2">
              <h2 className="px-1 text-encabezado font-semibold">Vaya con</h2>
              <div className="esquina-continua flex items-center gap-3 rounded-grupo bg-acento-suave px-4 py-3.5">
                <Icono nombre="persona" tamano={24} className="shrink-0 text-acento" />
                <p className="text-titulo-3 font-semibold">
                  Asistente médica
                  <small className="block text-subencabezado font-normal text-texto-secundario">
                    Consulta externa
                  </small>
                </p>
              </div>
            </section>
          </>
        ) : null}
      </>
    );

  if (fecha && puesta)
    return (
      <>
        {atras}
        <Titulo>Su cirugía</Titulo>
        <Pasos va={3} />
        <Tarjeta>
          <p className="text-cuerpo text-texto-secundario">Fecha probable</p>
          <p className="text-titulo-grande font-bold text-balance">{diaCompleto(fecha)}</p>
        </Tarjeta>
        <Cuidado>Puede cambiar sin previo aviso, incluso un día antes.</Cuidado>
        <section className="esquina-continua flex gap-3 rounded-grupo bg-acento-suave p-4">
          <Icono nombre="telefono" tamano={24} className="shrink-0 text-acento" />
          <div>
            <p className="text-cuerpo font-semibold tabular-nums">
              {`Esté atento al teléfono que termina en ${telefono}`}
            </p>
            <p className="mt-1 text-cuerpo">Trabajo social le llamará para confirmar su cirugía.</p>
            <button
              type="button"
              onClick={alCambiarTelefono}
              className="mt-1 -mb-2 min-h-toque text-cuerpo font-medium text-acento active:opacity-50"
            >
              Cambiar teléfono
            </button>
          </div>
        </section>
        {loQueFalta("No le falta nada.")}
      </>
    );

  return (
    <>
      {atras}
      <Titulo>Su cirugía</Titulo>
      {fecha ? (
        <Tarjeta>
          <p className="text-titulo-3 font-semibold text-balance">
            {`Su cirugía estaba programada para el ${diaCompleto(fecha).toLowerCase()}.`}
          </p>
          <p className="text-cuerpo text-texto-secundario">
            Estamos actualizando su información; vuelva a consultar más tarde.
          </p>
          {enPiso ? <Informes /> : null}
        </Tarjeta>
      ) : (
        <>
          <Pasos va={faltan.length ? 1 : 2} />
          <Tarjeta>
            <p className="text-cuerpo text-texto-secundario">Todavía no tiene fecha</p>
            <p className="text-titulo-grande font-bold text-balance">
              {faltan.length ? "Le falta algo" : "Está en espera"}
            </p>
          </Tarjeta>
          {loQueFalta("Sus estudios ya están. No le falta nada.")}
        </>
      )}
      {aviso}
      <Final>
        <div role="status">
          {pidio ? (
            <p className="esquina-continua flex gap-2.5 rounded-grupo bg-verde-suave px-4 py-3.5 text-cuerpo font-semibold text-verde-texto">
              <Icono nombre="cheque" tamano={20} className="mt-0.5 shrink-0" />
              Jefatura ya sabe que quiere su fecha. Mañana puede pedirla otra vez.
            </p>
          ) : null}
        </div>
        {pidio ? null : (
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
