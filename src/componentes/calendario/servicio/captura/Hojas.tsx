"use client";

import { useEffect, useState } from "react";
import { Boton, Icono, type NombreIcono } from "@/componentes/ui";
import type {
  AusenciaAgenda,
  EventoAgenda,
  GuardiaAgenda,
  SuplenteDeFuera,
} from "@/lib/dominio/agenda";
import { conDia, textoDelAl } from "@/lib/dominio/agenda-calendario";
import { candidatosDeGuardia, mesesDe } from "@/lib/dominio/agenda-captura";
import { mayuscula, sumarDias } from "@/lib/dominio/quirofano/dia";
import { HojaCirugias } from "./HojaCirugias";
import { CamposDeFuera, useDeFuera } from "./DeFuera";
import {
  DE_FUERA,
  HojaCaptura,
  Nota,
  Opciones,
  opcionesDeSuplente,
  RenglonGuardia,
} from "./partes";
import type { ClaseAlta, InicioAlta, PasoCaptura, Taller } from "./taller";
import { useFormAusencia } from "./useFormAusencia";
import { useFormEvento } from "./useFormEvento";
import { useFormFestivo, useFormSinVacaciones } from "./useFormFechas";
import { useLeido, useParaCapturar } from "./useLeido";

const CLASES: { clase: ClaseAlta; etiqueta: string; icono: NombreIcono }[] = [
  { clase: "ausencia", etiqueta: "Ausencia", icono: "calendario" },
  { clase: "evento", etiqueta: "Evento", icono: "personas" },
  { clase: "festivo", etiqueta: "Festivo", icono: "bandera" },
  { clase: "bloqueo", etiqueta: "Fechas sin vacaciones", icono: "candado" },
];

/** Un suplente de fuera por dar de alta; `preguntar`, si esa matrícula ya es de alguien. */
export interface DeFueraNuevo extends SuplenteDeFuera {
  preguntar: (persona: { id: string; nombre: string }) => void;
}

/** Lo que hacen las hojas al elegir a un suplente. */
export interface PonerSuplentes {
  suplente: (a: AusenciaAgenda, nuevo: string | null | DeFueraNuevo) => void;
  /** `alCambiar`: al guardar, con `true`, y al deshacer. */
  deGuardia: (g: GuardiaAgenda, id: string | null, alCambiar?: (puesto: boolean) => void) => void;
}

export function Hojas({ t, paso, poner }: { t: Taller; paso: PasoCaptura; poner: PonerSuplentes }) {
  switch (paso.tipo) {
    case "alta":
      return <HojaAlta t={t} inicio={paso} />;
    case "ausencia":
      return (
        <HojaAlta
          t={t}
          inicio={{ dia: paso.ausencia.desde, clase: "ausencia" }}
          ausencia={paso.ausencia}
        />
      );
    case "evento":
      return (
        <HojaAlta t={t} inicio={{ dia: paso.evento.dia, clase: "evento" }} evento={paso.evento} />
      );
    case "suplente":
      return <HojaSuplente t={t} a={paso.ausencia} alPoner={poner.suplente} />;
    case "guardias":
      return <HojaGuardias t={t} dias={paso.dias} alPoner={poner.deGuardia} />;
    case "cirugias":
      return <HojaCirugias t={t} {...paso} />;
  }
}

/** «Agregar», o cambiar una ausencia o un evento. */
function HojaAlta({
  t,
  inicio,
  ausencia = null,
  evento = null,
}: {
  t: Taller;
  inicio: InicioAlta;
  ausencia?: AusenciaAgenda | null;
  evento?: EventoAgenda | null;
}) {
  const [clase, setClase] = useState<ClaseAlta>(inicio.clase ?? "ausencia");
  const lecturas = useLeido(t.calendario);
  const { para, fallo } = useParaCapturar();
  const comun = { t, lecturas, inicio };
  // Lo escrito en cada una se conserva al pasar de una a otra.
  const formas = {
    ausencia: useFormAusencia({
      ...comun,
      para,
      edita: ausencia,
      activa: t.abierta && clase === "ausencia",
    }),
    evento: useFormEvento({ ...comun, edita: evento }),
    festivo: useFormFestivo({ ...comun, activa: t.abierta && clase === "festivo" }),
    bloqueo: useFormSinVacaciones({ ...comun, activa: t.abierta && clase === "bloqueo" }),
  };
  const { cuerpo, pie, escrito } = formas[clase];
  const edita = ausencia ?? evento;
  return (
    <HojaCaptura
      t={t}
      titulo={evento ? "Cambiar evento" : ausencia ? "Cambiar ausencia" : "Agregar"}
      pie={pie}
      escrito={escrito}
    >
      {edita ? null : (
        <div className="ca-clases" role="group" aria-label="Qué agregar">
          {CLASES.filter((c) => c.clase !== "festivo" || t.puedeFestivos).map((c) => (
            <button
              key={c.clase}
              type="button"
              aria-pressed={clase === c.clase}
              onClick={() => setClase(c.clase)}
            >
              <Icono nombre={c.icono} tamano={18} />
              {c.etiqueta}
            </button>
          ))}
        </div>
      )}
      {clase === "ausencia" && fallo ? (
        <Nota tono="naranja" icono="atencion">
          No se pudo leer al personal. Cierra y vuelve a intentarlo.
        </Nota>
      ) : (
        cuerpo
      )}
    </HojaCaptura>
  );
}

function HojaSuplente({
  t,
  a,
  alPoner,
}: {
  t: Taller;
  a: AusenciaAgenda;
  alPoner: PonerSuplentes["suplente"];
}) {
  const { leido, pedir } = useLeido(t.calendario);
  const { para, fallo } = useParaCapturar();
  const porLeer = mesesDe(a.desde, a.hasta).join();
  useEffect(() => pedir(porLeer.split(",")), [pedir, porLeer]);
  const [esDeFuera, setEsDeFuera] = useState(false);
  const fuera = useDeFuera();
  const ponerDeFuera = (misma?: string) =>
    alPoner(a, { ...fuera.escrito, misma, preguntar: fuera.preguntar });
  return (
    <HojaCaptura
      t={t}
      escrito={esDeFuera}
      pie={
        esDeFuera ? (
          <Boton
            ancho="completo"
            cargando={t.guardando}
            disabled={!fuera.listo || !!fuera.yaEs}
            onClick={() => ponerDeFuera()}
          >
            Guardar
          </Boton>
        ) : undefined
      }
      titulo={`Suplente de ${a.persona.nombre}`}
      descripcion={`${mayuscula(textoDelAl(a.desde, a.hasta))} · consulta y quirófano`}
    >
      {para ? (
        <>
          <Opciones
            etiqueta="Suplente"
            opciones={opcionesDeSuplente(para, leido, a.persona.id, a, a.suplente?.id)}
            valor={esDeFuera ? DE_FUERA : (a.suplente?.id ?? "")}
            ocupado={t.guardando}
            alElegir={(v) => {
              setEsDeFuera(v === DE_FUERA);
              if (v === DE_FUERA) return;
              if (v === (a.suplente?.id ?? "")) t.cerrar();
              else alPoner(a, v || null);
            }}
          />
          {esDeFuera ? (
            <CamposDeFuera
              fuera={fuera}
              fechas={a}
              ocupado={t.guardando}
              alConfirmar={ponerDeFuera}
            />
          ) : null}
        </>
      ) : (
        <p className="ca-leve">{fallo ? "No se pudo leer al personal" : "Cargando…"}</p>
      )}
    </HojaCaptura>
  );
}

/** Una guardia, o todas las que tienen poca gente: se resuelven de corrido. */
function HojaGuardias({
  t,
  dias,
  alPoner,
}: {
  t: Taller;
  dias: string[];
  alPoner: PonerSuplentes["deGuardia"];
}) {
  const { leido, pedir, releer, fallo: sinLeer } = useLeido(t.calendario);
  const { para, fallo } = useParaCapturar();
  const [elige, setElige] = useState(dias.length === 1 ? dias[0] : null);
  const [puestas, setPuestas] = useState<readonly string[]>([]);
  // El día de antes y el de después dicen quién sale y quién entra.
  const porLeer = [
    ...new Set(dias.flatMap((d) => mesesDe(sumarDias(d, -1), sumarDias(d, 1)))),
  ].join();
  useEffect(() => pedir(porLeer.split(",")), [pedir, porLeer]);

  const poner = (g: GuardiaAgenda, id: string) => {
    if (id === g.suplente?.id) return setElige(null);
    alPoner(g, id, (puesto) => {
      const ya = puesto ? [...puestas, g.dia] : puestas;
      setPuestas(ya);
      setElige(null);
      releer();
      if (puesto && dias.every((d) => ya.includes(d))) t.cerrar();
    });
  };
  return (
    <HojaCaptura
      t={t}
      titulo={dias.length === 1 ? "Suplente de guardia" : "Falta gente en guardia"}
      pie={
        <Boton variante="plano" ancho="completo" onClick={t.cerrar}>
          {puestas.length ? "Listo" : "Dejar para después"}
        </Boton>
      }
    >
      <ul role="list" className="ca-lista">
        {dias.map((dia) => {
          const g = leido.guardias.get(dia);
          return g?.guardia && para ? (
            <RenglonGuardia
              key={dia}
              g={g}
              reglas={leido.reglas}
              candidatos={
                elige === dia ? candidatosDeGuardia(leido, para.personas, dia, null) : null
              }
              ocupado={t.guardando}
              alElegir={() => setElige(dia)}
              alPoner={(id) => poner(g, id)}
            />
          ) : (
            <li key={dia}>
              <div className="ca-g-ren">
                <span>
                  <b>{mayuscula(conDia(dia))}</b>
                  <small>
                    {fallo || sinLeer
                      ? "No se pudo leer"
                      : g && !g.guardia
                        ? "Ese día no tiene guardia"
                        : "Cargando…"}
                  </small>
                </span>
              </div>
            </li>
          );
        })}
      </ul>
    </HojaCaptura>
  );
}
