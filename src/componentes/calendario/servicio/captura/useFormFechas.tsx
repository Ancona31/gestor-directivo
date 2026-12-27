"use client";

import { useEffect, useState } from "react";
import {
  cambiarFestivo,
  marcarSinVacaciones,
  quitarSinVacaciones,
} from "@/app/(personal)/administrativo/acciones";
import { Boton, Campo } from "@/componentes/ui";
import { textoDelAl } from "@/lib/dominio/agenda-calendario";
import { festivoDe } from "@/lib/dominio/agenda-captura";
import { inicioDeMes } from "@/lib/dominio/quirofano/dia";
import { Extremos, MesChico, Nota, UnDia } from "./partes";
import type { InicioAlta, Taller } from "./taller";
import type { FormaCaptura } from "./useFormAusencia";
import type { Lecturas } from "./useLeido";

interface Props {
  t: Taller;
  lecturas: Lecturas;
  inicio: InicioAlta;
  activa: boolean;
}

/** Un festivo de todo el hospital (los de Quirófano: cuentan en los días de espera). */
export function useFormFestivo({ t, lecturas, inicio, activa }: Props): FormaCaptura {
  const { guardarEnAgenda } = t;
  const { leido, pedir, estan, fallo } = lecturas;
  const [dia, setDia] = useState(inicio.dia);
  const [mes, setMes] = useState<string | null>(null);
  const [nombre, setNombre] = useState("");
  const suMes = inicioDeMes(dia);
  useEffect(() => {
    if (activa) pedir([suMes]);
  }, [activa, pedir, suMes]);
  const ya = festivoDe(leido, dia);
  const nuevo = nombre.replace(/\s+/g, " ").trim();
  const listo = estan([suMes]);
  return {
    escrito: !!nuevo,
    pie: (
      <>
        {fallo && !listo ? (
          <button type="button" className="ca-pie-nota naranja" onClick={() => pedir([suMes])}>
            No se pudo revisar ese día. Reintentar
          </button>
        ) : null}
        <Boton
          ancho="completo"
          cargando={t.guardando}
          disabled={!nuevo || !listo}
          onClick={() =>
            guardarEnAgenda({
              nombre: "Guardar el festivo",
              accion: cambiarFestivo,
              args: () => [dia, nuevo, ya],
              alGuardar: () => {
                t.cerrar();
                t.irA(dia, "festivos");
                return {
                  mensaje: "Festivo guardado",
                  deshacer: () =>
                    guardarEnAgenda({
                      nombre: "Deshacer el festivo",
                      accion: cambiarFestivo,
                      args: () => [dia, ya, nuevo],
                      alGuardar: () => ({
                        mensaje: ya ? `Volvió a decir «${ya}»` : "Se quitó el festivo",
                      }),
                    }),
                };
              },
            })
          }
        >
          Guardar
        </Boton>
      </>
    ),
    cuerpo: (
      <>
        <UnDia dia={dia} alCambiar={setDia} mes={mes} alCambiarMes={setMes} leido={leido} />
        {ya ? (
          <Nota icono="bandera">Ya es festivo: {ya}. Al guardar, cambia de nombre.</Nota>
        ) : null}
        <Campo
          etiqueta="Nombre"
          placeholder="Aniversario del hospital"
          value={nombre}
          maxLength={80}
          autoComplete="off"
          enterKeyHint="done"
          onChange={(e) => setNombre(e.currentTarget.value)}
        />
        <p className="ca-leve">Vale para todo el hospital.</p>
      </>
    ),
  };
}

/** Fechas en que los residentes no toman vacaciones. Solo avisa: no impide guardar. */
export function useFormSinVacaciones({ t, lecturas, inicio, activa }: Props): FormaCaptura {
  const { guardarEnAgenda } = t;
  const { leido, pedir } = lecturas;
  const [fechas, setFechas] = useState({
    desde: inicio.dia,
    hasta: inicio.dia,
    activo: inicio.puesto ? ("hasta" as const) : ("desde" as "desde" | "hasta"),
    mes: inicio.dia,
  });
  const [motivo, setMotivo] = useState("");
  const { desde, hasta } = fechas;
  const suMes = inicioDeMes(fechas.mes);
  useEffect(() => {
    if (activa) pedir([suMes]);
  }, [activa, pedir, suMes]);
  const encima = leido.sinVacaciones.find((f) => f.desde <= hasta && f.hasta >= desde);
  return {
    escrito: desde !== hasta || !!motivo,
    pie: (
      <Boton
        ancho="completo"
        cargando={t.guardando}
        disabled={!!encima}
        onClick={() =>
          guardarEnAgenda({
            nombre: "Guardar las fechas sin vacaciones",
            accion: marcarSinVacaciones,
            args: (clave) => [{ desde, hasta, motivo: motivo.trim() || null }, clave],
            alGuardar: ({ id }) => {
              t.cerrar();
              t.irA(desde, "ausencias");
              return {
                mensaje: "Fechas guardadas",
                deshacer: () =>
                  guardarEnAgenda({
                    nombre: "Deshacer las fechas sin vacaciones",
                    accion: quitarSinVacaciones,
                    args: () => [id],
                    alGuardar: () => ({ mensaje: "Se quitaron las fechas" }),
                  }),
              };
            },
          })
        }
      >
        Guardar
      </Boton>
    ),
    cuerpo: (
      <>
        <div className="ca-calc">
          <Extremos
            desde={desde}
            hasta={hasta}
            activo={fechas.activo}
            alActivar={(activo) => setFechas((f) => ({ ...f, activo }))}
          />
          <MesChico
            mes={fechas.mes}
            alCambiarMes={(mes) => setFechas((f) => ({ ...f, mes }))}
            leido={leido}
            desde={desde}
            hasta={hasta}
            conSinVacaciones
            alElegir={(d) =>
              setFechas((f) =>
                f.activo === "desde" || d < f.desde
                  ? { ...f, desde: d, hasta: d, activo: "hasta" }
                  : { ...f, hasta: d, activo: "desde" },
              )
            }
          />
        </div>
        {encima ? (
          <Nota tono="naranja" icono="candado">
            Ya hay fechas sin vacaciones {textoDelAl(encima.desde, encima.hasta)}
          </Nota>
        ) : null}
        <Campo
          etiqueta="Motivo (opcional)"
          placeholder="Exámenes"
          value={motivo}
          maxLength={80}
          autoComplete="off"
          onChange={(e) => setMotivo(e.currentTarget.value)}
        />
      </>
    ),
  };
}
