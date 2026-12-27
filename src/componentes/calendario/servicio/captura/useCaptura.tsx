"use client";

import { useState, type ReactNode } from "react";
import {
  cambiarAusencia,
  cambiarFestivo,
  decidirR1,
  marcarSinVacaciones,
  ponerSuplenteDeGuardia,
  quitarAusencia,
  quitarEvento,
  quitarSinVacaciones,
  regresarAusencia,
  regresarEvento,
} from "@/app/(personal)/administrativo/acciones";
import type {
  AusenciaAgenda,
  DatosAusenciaAgenda,
  DatosEvento,
  DecisionR1,
  EventoAgenda,
  FechasSinVacaciones,
  GuardiaAgenda,
  PersonaAgenda,
  SuplenteDeFuera,
} from "@/lib/dominio/agenda";
import {
  conDia,
  motivoAusencia,
  textoDelAl,
  type Calendario,
  type CapaCalendario,
} from "@/lib/dominio/agenda-calendario";
import { escribirAusencia, escribirEvento, textoEvento } from "@/lib/dominio/agenda-captura";
import { textoR1 } from "@/lib/dominio/agenda-avisos";
import { congelar, vistoTrasChoque, type Visto } from "@/lib/dominio/guardado";
import { Hojas, type PonerSuplentes } from "./Hojas";
import type { InicioAlta, PasoCaptura, Taller } from "./taller";
import { useCambiosAgenda } from "./useCambiosAgenda";
import { datosDeEvento } from "./useFormEvento";

/** Lo que el jefe puede hacer desde el calendario. */
export interface Captura {
  guardando: boolean;
  puedeFestivos: boolean;
  agregar: (inicio: InicioAlta) => void;
  cambiarAusencia: (a: AusenciaAgenda) => void;
  quitarAusencia: (a: AusenciaAgenda) => void;
  ponerSuplente: (a: AusenciaAgenda) => void;
  /** Sus cirugías por operar en esas fechas; con `sinAcceso`, solo las de los días que no entra. */
  resolver: (
    de: { persona: PersonaAgenda; desde: string; hasta: string },
    sinAcceso?: boolean,
  ) => void;
  ponerSuplenteDeGuardia: (dias: string[]) => void;
  quitarSuplenteDeGuardia: (g: GuardiaAgenda) => void;
  cambiarEvento: (e: EventoAgenda) => void;
  /** Con `soloDia`, nada más el día que se abrió. */
  quitarEvento: (e: EventoAgenda, soloDia: boolean) => void;
  quitarFestivo: (dia: string, nombre: string) => void;
  quitarSinVacaciones: (f: FechasSinVacaciones) => void;
  /** Qué hacer con las guardias al entrar los R1; `antes`, lo que decía. */
  decidirR1: (anio: number, decision: DecisionR1, antes: DecisionR1 | null) => void;
}

const datosDe = (a: AusenciaAgenda): DatosAusenciaAgenda => ({
  tipo: a.tipo ?? "otro",
  desde: a.desde,
  hasta: a.hasta,
  suplente: a.suplente?.id ?? null,
  cubre: a.cubre ?? [],
});

/** Capturar en el calendario: abre la hoja que toca y guarda lo que se hace en un toque. */
export function useCaptura({
  calendario,
  hoy,
  puedeFestivos,
  irA,
}: {
  calendario: Calendario;
  hoy: string;
  puedeFestivos: boolean;
  irA: (dia: string, capa: CapaCalendario) => void;
}): { captura: Captura; elementos: ReactNode } {
  const { guardarEnAgenda, guardando, aviso, tarjeta } = useCambiosAgenda();
  // Al cerrar se conserva lo que decía, mientras la hoja sale.
  const [hoja, setHoja] = useState<{ n: number; paso: PasoCaptura; abierta: boolean } | null>(null);
  const abrir = (paso: PasoCaptura) =>
    setHoja((h) => ({ n: (h?.n ?? 0) + 1, paso, abierta: true }));
  const cerrar = () => setHoja((h) => h && { ...h, abierta: false });

  const personas = [
    ...calendario.agenda.ausencias.flatMap((a) => [a.persona, ...(a.suplente ? [a.suplente] : [])]),
  ];

  const suplente: PonerSuplentes["suplente"] = (a, elegido) => {
    const { preguntar, ...fuera } = typeof elegido === "object" && elegido ? elegido : {};
    const nuevo = typeof elegido === "string" ? elegido : null;
    const deFuera = "nombre" in fuera ? (fuera as SuplenteDeFuera) : null;
    const intentar = (visto: Visto<{ suplente: string | null }>) =>
      guardarEnAgenda({
        nombre: "Poner suplente",
        accion: cambiarAusencia,
        args: (clave) => [
          a.id,
          a.persona.id,
          deFuera ? { fuera: deFuera } : { suplente: nuevo },
          { visto: congelar({ ...visto, guardias: {} }), clave },
        ],
        alConfirmar: preguntar,
        alChocar: (choque) => ({
          modo: "elegir",
          titulo: "La ausencia ya cambió",
          descripcion: a.persona.nombre,
          escribir: escribirAusencia(personas),
          tuyo: elegido ? "Poner al suplente que elegiste" : "Sin suplente",
          textoDejar: "Dejar lo de ahora",
          textoPoner: "Poner lo mío",
          alDejar: cerrar,
          alPoner: () => intentar(vistoTrasChoque(visto, choque)),
        }),
        alGuardar: ({ suplente: alta }) => {
          cerrar();
          return {
            mensaje: elegido ? "Suplente guardado" : "Quedó sin suplente",
            deshacer: () =>
              guardarEnAgenda({
                nombre: "Deshacer el suplente",
                accion: cambiarAusencia,
                args: (clave) => [
                  a.id,
                  a.persona.id,
                  { suplente: visto.suplente },
                  { visto: congelar({ suplente: alta ?? nuevo, guardias: {} }), clave },
                ],
                alGuardar: () => ({ mensaje: "El suplente volvió a como estaba" }),
              }),
          };
        },
      });
    intentar(congelar({ suplente: a.suplente?.id ?? null }));
  };

  const deGuardia: PonerSuplentes["deGuardia"] = (g, nuevo, alCambiar) => {
    const antes = g.suplente?.id ?? null;
    const poner = (id: string | null, visto: string | null) => (clave: string) =>
      [
        g.dia,
        id,
        { visto: congelar<{ residente: string | null }>({ residente: visto }), clave },
      ] as Parameters<typeof ponerSuplenteDeGuardia>;
    guardarEnAgenda({
      nombre: "Poner suplente de guardia",
      accion: ponerSuplenteDeGuardia,
      args: poner(nuevo, antes),
      alGuardar: () => {
        alCambiar?.(true);
        return {
          mensaje: nuevo
            ? `Suplente de guardia del ${conDia(g.dia)} guardado`
            : "Suplente de guardia quitado",
          deshacer: () =>
            guardarEnAgenda({
              nombre: "Deshacer el suplente de guardia",
              accion: ponerSuplenteDeGuardia,
              args: poner(antes, nuevo),
              alGuardar: () => {
                alCambiar?.(false);
                return { mensaje: "La guardia volvió a como estaba" };
              },
            }),
        };
      },
    });
  };

  const captura: Captura = {
    guardando,
    puedeFestivos,
    agregar: (inicio) => abrir({ tipo: "alta", ...inicio }),
    cambiarAusencia: (ausencia) => abrir({ tipo: "ausencia", ausencia }),
    ponerSuplente: (ausencia) => abrir({ tipo: "suplente", ausencia }),
    resolver: ({ persona, desde, hasta }, sinAcceso) =>
      abrir({ tipo: "cirugias", persona, fechas: { desde, hasta }, sinAcceso }),
    ponerSuplenteDeGuardia: (dias) => abrir({ tipo: "guardias", dias }),
    quitarSuplenteDeGuardia: (g) => deGuardia(g, null),
    cambiarEvento: (evento) => abrir({ tipo: "evento", evento }),

    quitarAusencia: (a) => {
      const intentar = (visto: Visto<DatosAusenciaAgenda>) =>
        guardarEnAgenda({
          nombre: "Quitar la ausencia",
          accion: quitarAusencia,
          args: (clave) => [a.id, { visto, clave }],
          alChocar: (choque) => ({
            modo: "elegir",
            titulo: "La ausencia ya cambió",
            descripcion: a.persona.nombre,
            escribir: escribirAusencia(personas),
            tuyo: "Quitarla",
            alAbrir: `Al abrir decía «${motivoAusencia(a)}, ${textoDelAl(a.desde, a.hasta)}»`,
            textoDejar: "Dejarla como está",
            textoPoner: "Quitarla",
            alPoner: () => intentar(vistoTrasChoque(visto, choque)),
          }),
          alGuardar: (quitada) => ({
            mensaje: "Ausencia quitada",
            // Si ya la había quitado otra persona, no hay nada suyo que deshacer.
            deshacer: quitada.datos
              ? () =>
                  guardarEnAgenda({
                    nombre: "Regresar la ausencia",
                    accion: regresarAusencia,
                    args: (clave) => [quitada, clave],
                    alGuardar: () => ({ mensaje: "La ausencia volvió a como estaba" }),
                  })
              : undefined,
          }),
        });
      intentar(congelar(datosDe(a)));
    },

    quitarEvento: (e, soloDia) => {
      const dia = soloDia ? e.dia : undefined;
      const intentar = (visto: Visto<DatosEvento>) =>
        guardarEnAgenda({
          nombre: "Quitar el evento",
          accion: quitarEvento,
          args: (clave) => [e.id, { visto, clave }, dia],
          alChocar: (choque) => ({
            modo: "elegir",
            titulo: "El evento ya cambió",
            descripcion: textoEvento(e),
            escribir: escribirEvento,
            tuyo: soloDia ? "Quitar ese día" : "Quitarlo",
            textoDejar: "Dejarlo como está",
            textoPoner: soloDia ? "Quitar ese día" : "Quitarlo",
            alPoner: () => intentar(vistoTrasChoque(visto, choque)),
          }),
          alGuardar: ({ quitado }) => ({
            mensaje: soloDia ? "Evento quitado ese día" : "Evento quitado",
            // Si ya lo había quitado otra persona, no hay nada suyo que deshacer.
            deshacer: quitado
              ? () =>
                  guardarEnAgenda({
                    nombre: "Regresar el evento",
                    accion: regresarEvento,
                    args: () => [e.id, dia],
                    alGuardar: () => ({ mensaje: "El evento volvió a como estaba" }),
                  })
              : undefined,
          }),
        });
      intentar(congelar(datosDeEvento(e)));
    },

    quitarFestivo: (dia, nombre) =>
      guardarEnAgenda({
        nombre: "Quitar el festivo",
        accion: cambiarFestivo,
        args: () => [dia, null, nombre],
        alGuardar: () => ({
          mensaje: "Festivo quitado",
          deshacer: () =>
            guardarEnAgenda({
              nombre: "Regresar el festivo",
              accion: cambiarFestivo,
              args: () => [dia, nombre, null],
              alGuardar: () => ({ mensaje: "El festivo volvió a como estaba" }),
            }),
        }),
      }),

    decidirR1: (anio, decision, antes) => {
      const escribir = (_: string, v: unknown) => textoR1((v as DecisionR1 | null) ?? null);
      const intentar = (visto: Visto<{ decision: DecisionR1 | null }>) =>
        guardarEnAgenda({
          nombre: "Decidir las guardias de los R1",
          accion: decidirR1,
          args: (clave) => [anio, decision, { visto, clave }],
          alChocar: (choque) => ({
            modo: "elegir",
            titulo: "Las guardias de marzo ya se decidieron",
            descripcion: "Entran los R1 el 1 mar",
            escribir,
            tuyo: textoR1(decision),
            textoDejar: "Dejar lo de ahora",
            textoPoner: "Poner lo mío",
            alPoner: () => intentar(vistoTrasChoque(visto, choque)),
          }),
          alGuardar: () => ({
            mensaje: textoR1(decision),
            deshacer: () =>
              guardarEnAgenda({
                nombre: "Deshacer la decisión de los R1",
                accion: decidirR1,
                args: (clave) => [
                  anio,
                  visto.decision,
                  { visto: congelar<{ decision: DecisionR1 | null }>({ decision }), clave },
                ],
                alGuardar: () => ({ mensaje: "Volvió a como estaba" }),
              }),
          }),
        });
      intentar(congelar({ decision: antes }));
    },

    quitarSinVacaciones: ({ id, desde, hasta, motivo }) =>
      guardarEnAgenda({
        nombre: "Quitar las fechas sin vacaciones",
        accion: quitarSinVacaciones,
        args: () => [id],
        alGuardar: () => ({
          mensaje: "Fechas quitadas",
          deshacer: () =>
            guardarEnAgenda({
              nombre: "Regresar las fechas sin vacaciones",
              accion: marcarSinVacaciones,
              args: (clave) => [{ desde, hasta, motivo }, clave],
              alGuardar: () => ({ mensaje: "Las fechas volvieron a como estaban" }),
            }),
        }),
      }),
  };

  const t: Taller = {
    calendario,
    hoy,
    puedeFestivos,
    guardarEnAgenda,
    guardando,
    aviso,
    abierta: !!hoja?.abierta,
    abrir,
    cerrar,
    irA,
  };
  return {
    captura,
    elementos: (
      <>
        {hoja ? (
          <Hojas key={`hoja-${hoja.n}`} t={t} paso={hoja.paso} poner={{ suplente, deGuardia }} />
        ) : null}
        {hoja?.abierta ? null : aviso}
        {tarjeta}
      </>
    ),
  };
}
