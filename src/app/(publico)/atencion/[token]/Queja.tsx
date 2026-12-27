"use client";

import { useState, type FormEvent, type ReactNode } from "react";
import { HojaPorDireccion } from "@/componentes/atencion/HojaPorDireccion";
import { Aviso, Boton, Campo, Icono, Selector } from "@/componentes/ui";
import {
  LARGO_CAMBIO,
  LARGO_TEXTO,
  type InicioDelPaciente,
  type SuQueja,
} from "@/lib/dominio/atencion-paciente";
import { Atras, Ayuda, Contesto, Final, Opcion, Tarjeta, Titulo, useEnvio } from "./piezas";
import type { Pedir } from "./usePaciente";

const largo = (texto: string) => texto.trim().length;

export function Queja({
  medicos,
  pedir,
  alVolver,
  alEnviar,
}: {
  medicos: InicioDelPaciente["medicos"];
  pedir: Pedir;
  alVolver: () => void;
  alEnviar: () => void;
}) {
  const [medico, setMedico] = useState("");
  const [texto, setTexto] = useState("");
  const { enviando, enviar, aviso } = useEnvio(pedir);
  return (
    <form
      className="flex flex-1 flex-col gap-5"
      onSubmit={(e) => {
        e.preventDefault();
        void enviar({ que: "queja", medico, texto }, alEnviar);
      }}
    >
      <Atras alVolver={alVolver} />
      <Titulo>¿Qué pasó?</Titulo>
      <Selector
        etiqueta="¿Con qué médico?"
        marcador="Elija"
        opciones={medicos.map((m) => ({ valor: m.id, etiqueta: m.nombre }))}
        value={medico}
        onChange={(e) => setMedico(e.currentTarget.value)}
        autoComplete="off"
      />
      <Campo
        variante="area"
        etiqueta="Cuéntenos qué pasó"
        rows={6}
        maxLength={LARGO_TEXTO}
        value={texto}
        onChange={(e) => setTexto(e.currentTarget.value)}
      />
      {aviso}
      <Final>
        <Boton
          type="submit"
          tamano="grande"
          ancho="completo"
          cargando={enviando}
          disabled={!medico || largo(texto) < 3}
        >
          Enviar
        </Boton>
      </Final>
    </form>
  );
}

/** Para volver a ella. Nada dice antes si hay alguna. */
export function PedirFolio({
  pedir,
  alVolver,
  alVer,
}: {
  pedir: Pedir;
  alVolver: () => void;
  alVer: () => void;
}) {
  const [folio, setFolio] = useState("");
  const { enviando, enviar, aviso } = useEnvio(pedir);
  return (
    <form
      className="flex flex-1 flex-col gap-5"
      onSubmit={(e) => {
        e.preventDefault();
        void enviar({ que: "verQueja", folio }, alVer);
      }}
    >
      <Atras alVolver={alVolver} />
      <div>
        <Titulo>¿Cuál es el folio de su queja?</Titulo>
        <Ayuda>Bastan las últimas cuatro letras o números.</Ayuda>
      </div>
      <Campo
        etiqueta="Folio"
        autoCapitalize="characters"
        autoCorrect="off"
        autoComplete="off"
        spellCheck={false}
        maxLength={24}
        value={folio}
        onChange={(e) => setFolio(e.currentTarget.value)}
      />
      {aviso}
      <Final>
        <Boton
          type="submit"
          tamano="grande"
          ancho="completo"
          cargando={enviando}
          disabled={largo(folio) < 4}
        >
          Ver mi queja
        </Boton>
      </Final>
    </form>
  );
}

/** Ya quedó registrada: su folio y lo que sigue. */
export function Folio({
  queja,
  inicio: { turno, haySuTurno, horario },
  aviso,
  sacando,
  alHablar,
  alCambiar,
  alTerminar,
}: {
  queja: SuQueja;
  inicio: InicioDelPaciente;
  aviso: ReactNode;
  sacando: boolean;
  alHablar: () => void;
  alCambiar: () => void;
  alTerminar: () => void;
}) {
  return (
    <>
      <Titulo>Sentimos mucho lo que le pasó</Titulo>
      <p className="text-titulo-3 font-normal">
        Gracias por decírnoslo. Todos los días nos esforzamos por darle un mejor servicio.
      </p>
      <Tarjeta>
        <p className="text-cuerpo text-texto-secundario">Su queja quedó registrada con el folio</p>
        <p className="text-titulo-grande font-bold tabular-nums">{queja.folio}</p>
        <p className="text-cuerpo text-texto-secundario">Guárdelo: con él vuelve a verla aquí.</p>
      </Tarjeta>
      {queja.respuesta ? <Contesto respuesta={queja.respuesta} /> : null}
      <section className="esquina-continua flex gap-3 rounded-grupo bg-acento-suave p-4">
        <Icono nombre="documento" tamano={24} className="shrink-0 text-acento" />
        <p className="min-w-0 text-cuerpo">
          Si el problema está relacionado con la expedición de incapacidades, le recomendamos sacar
          turno con el jefe
        </p>
      </section>
      {aviso}
      <Opcion
        icono="personas"
        color="indigo"
        titulo="Hablar con el jefe"
        detalle={
          turno
            ? `Su turno es el ${turno.numero}`
            : haySuTurno
              ? "Hay turno para hoy"
              : horario
                ? `${horario}, en jefatura`
                : undefined
        }
        ocupada={sacando}
        onClick={alHablar}
      />
      {/* La que ya venció no se vuelve a hacer. */}
      {queja.cambio && !queja.solicitud ? null : (
        <Opcion
          icono="estetoscopio"
          color="verde"
          titulo="Cambiar de médico tratante"
          detalle={
            queja.solicitud ? "Su solicitud ya está lista" : "Le damos el documento aquí mismo"
          }
          onClick={alCambiar}
        />
      )}
      <Final>
        <Boton variante="gris" tamano="grande" ancho="completo" onClick={alTerminar}>
          Terminar
        </Boton>
      </Final>
    </>
  );
}

/** Hoy no puede sacar turno desde aquí. */
export function Venga({
  conQr,
  horario,
  alVolver,
  alTerminar,
}: {
  conQr: boolean;
  horario: string | null;
  alVolver: () => void;
  alTerminar: () => void;
}) {
  return (
    <>
      <Atras alVolver={alVolver} />
      <Titulo>Venga a hablar con el jefe</Titulo>
      {conQr ? <Aviso tono="atencion">Por hoy ya no hay turnos.</Aviso> : null}
      <Tarjeta>
        {horario ? (
          <>
            <p className="text-cuerpo text-texto-secundario">Jefatura atiende</p>
            <p className="text-titulo-1 font-bold tabular-nums">{horario}</p>
          </>
        ) : null}
        <p className="text-cuerpo text-texto-secundario">
          Saque su turno allá, con el QR de la pantalla. Hay pocos por día: llegue temprano.
        </p>
      </Tarjeta>
      <Final>
        <Boton tamano="grande" ancho="completo" onClick={alTerminar}>
          Terminar
        </Boton>
      </Final>
    </>
  );
}

export function Cambio({
  medico,
  pedir,
  alVolver,
  alHacer,
}: {
  medico: string;
  pedir: Pedir;
  alVolver: () => void;
  alHacer: () => void;
}) {
  const [texto, setTexto] = useState("");
  const { enviando, enviar, aviso } = useEnvio(pedir);
  function hacer(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    void enviar({ que: "cambio", texto }, alHacer);
  }
  return (
    <form className="flex flex-1 flex-col gap-5" onSubmit={hacer}>
      <Atras alVolver={alVolver} />
      <div>
        <Titulo>¿Por qué quiere cambiar de médico?</Titulo>
        <Ayuda>{`Ahora lo atiende ${medico}.`}</Ayuda>
      </div>
      <Campo
        variante="area"
        etiqueta="Escríbalo con sus palabras"
        rows={6}
        maxLength={LARGO_CAMBIO}
        value={texto}
        onChange={(e) => setTexto(e.currentTarget.value)}
      />
      {aviso}
      <Final>
        <Boton
          type="submit"
          tamano="grande"
          ancho="completo"
          cargando={enviando}
          disabled={largo(texto) < 3}
        >
          Hacer mi solicitud
        </Boton>
      </Final>
    </form>
  );
}

export const Solicitud = ({
  token,
  folio,
  alTerminar,
}: {
  token: string;
  folio: string;
  alTerminar: () => void;
}) => (
  <>
    <Titulo>Su solicitud está lista</Titulo>
    <div className="esquina-continua flex items-center gap-3 rounded-grupo bg-acento-suave px-4 py-3.5">
      <Icono nombre="persona" tamano={24} className="shrink-0 text-acento" />
      <p className="min-w-0 text-titulo-3 font-semibold">
        Enséñela en el módulo de TAOD y Trato Digno
        <small className="block text-subencabezado font-normal text-texto-secundario">
          Ahí le ayudan con su cita
        </small>
      </p>
    </div>
    <HojaPorDireccion token={token} />
    <p className="px-2 text-center text-cuerpo text-texto-secundario">
      {`Para volver a verla, toque «Ver mi queja» y ponga su folio ${folio}.`}
    </p>
    <Final>
      <Boton tamano="grande" ancho="completo" onClick={alTerminar}>
        Terminar
      </Boton>
    </Final>
  </>
);
