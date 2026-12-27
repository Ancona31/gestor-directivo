"use client";

import { useEffect, useState } from "react";
import { Boton, clases, Icono, type NombreIcono } from "@/componentes/ui";
import type { AusenciaAgenda, EventoAgenda, GuardiaAgenda } from "@/lib/dominio/agenda";
import { conDia, textoCorta, textoDelAl } from "@/lib/dominio/agenda-calendario";
import { candidatosDeGuardia, mesesDe } from "@/lib/dominio/agenda-captura";
import { mayuscula, sumarDias } from "@/lib/dominio/quirofano/dia";
import { HojaCirugias } from "./HojaCirugias";
import { Grupo, HojaCaptura, Nota, Opciones, opcionesDeSuplente } from "./partes";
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

/** Lo que hacen las hojas al elegir a un suplente. */
export interface PonerSuplentes {
  suplente: (a: AusenciaAgenda, id: string | null) => void;
  deGuardia: (g: GuardiaAgenda, id: string | null) => void;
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
    case "guardia":
      return <HojaGuardia t={t} dia={paso.dia} alPoner={poner.deGuardia} />;
    case "cirugias":
      return <HojaCirugias t={t} persona={paso.persona} fechas={paso.fechas} />;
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
  return (
    <HojaCaptura
      t={t}
      titulo={`Suplente de ${a.persona.nombre}`}
      descripcion={`${mayuscula(textoDelAl(a.desde, a.hasta))} · consulta y quirófano`}
    >
      {para ? (
        <Opciones
          etiqueta="Suplente"
          opciones={opcionesDeSuplente(para, leido, a.persona.id, a)}
          valor={a.suplente?.id ?? ""}
          ocupado={t.guardando}
          alElegir={(v) => (v === (a.suplente?.id ?? "") ? t.cerrar() : alPoner(a, v || null))}
        />
      ) : (
        <p className="ca-leve">{fallo ? "No se pudo leer al personal" : "Cargando…"}</p>
      )}
    </HojaCaptura>
  );
}

function HojaGuardia({
  t,
  dia,
  alPoner,
}: {
  t: Taller;
  dia: string;
  alPoner: PonerSuplentes["deGuardia"];
}) {
  const { leido, pedir } = useLeido(t.calendario);
  const { para, fallo } = useParaCapturar();
  // El día de antes y el de después dicen quién sale y quién entra.
  const porLeer = mesesDe(sumarDias(dia, -1), sumarDias(dia, 1)).join();
  useEffect(() => pedir(porLeer.split(",")), [pedir, porLeer]);
  const g = leido.guardias.get(dia);
  const candidatos = para && g ? candidatosDeGuardia(leido, para.personas, dia, null) : [];
  return (
    <HojaCaptura
      t={t}
      titulo="Suplente de guardia"
      pie={
        <Boton variante="plano" ancho="completo" onClick={t.cerrar}>
          Dejar para después
        </Boton>
      }
    >
      {g?.guardia ? (
        <Grupo titulo={`${mayuscula(conDia(dia))} · guardia ${g.guardia.nombre}`}>
          <p className={clases("ca-leve", g.corta && "naranja")}>
            {textoCorta(g, leido.reglas) || `Quedan ${g.cubren.length + (g.suplente ? 1 : 0)}`}
          </p>
          {para ? (
            candidatos.length ? (
              <Opciones
                etiqueta="Suplente de guardia"
                opciones={candidatos.map((p) => ({
                  valor: p.id,
                  etiqueta: p.nombre,
                  nota: p.nota,
                }))}
                valor={g.suplente?.id}
                ocupado={t.guardando}
                alElegir={(id) => alPoner(g, id)}
              />
            ) : (
              <p className="ca-leve">Ningún residente está libre ese día</p>
            )
          ) : (
            <p className="ca-leve">{fallo ? "No se pudo leer al personal" : "Cargando…"}</p>
          )}
        </Grupo>
      ) : (
        <p className="ca-leve">Ese día no tiene guardia</p>
      )}
    </HojaCaptura>
  );
}
