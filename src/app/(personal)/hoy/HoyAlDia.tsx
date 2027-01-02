"use client";

import { useMemo } from "react";
import type { CensoDelDia } from "@/lib/datos/censo";
import type { LoDeHoy } from "@/lib/datos/piso";
import {
  lesFaltaAlgo,
  listosParaProgramar,
  programadosPorDia,
} from "@/lib/dominio/hoy/programacion";
import { programadosConSuspendidas } from "@/lib/dominio/hoy/tablero";
import { cifrasPaseGuardia, ordenPase, resumenPase } from "@/lib/dominio/pase/pase";
import { leerAparte } from "@/lib/navegacion/fila";
import { usePorPaciente } from "../_piso/por-paciente";
import { HoyConVistos } from "./HoyConVistos";
import type { PropsHoy } from "./HoyEnElPiso";
import { ContinuarPase, EnlacePase, EnlacePendientesDeHoy } from "./pase/AccesoPase";

type Props = Pick<PropsHoy, "esJefe" | "miAcceso" | "pacienteInicial" | "rol" | "miId"> & {
  censo: CensoDelDia;
  resto: LoDeHoy;
};

const leer = (estancias: string[]) => leerAparte("hoyPorPaciente", { estancias });

/** Resumen de piso con lo que cambió después de leer la página, y las listas que salen de juntar el censo con lo demás. */
export function HoyAlDia({ esJefe, miAcceso, pacienteInicial, rol, miId, ...pagina }: Props) {
  const { censo: leido, resto } = usePorPaciente(pagina.censo, pagina.resto, leer);
  const censo = leido ?? pagina.censo;
  const { hoy, suspendidas, pase } = resto;
  // Listos para programar (con los días que llevan listos), programados por día y «Les falta algo» (a «Programar» le
  // falta algo o algo lo detiene: la otra mitad de lo que espera fecha), con el umbral de pendientes antiguos del
  // servicio para el naranja.
  const listas = useMemo(() => {
    const { pacientes, config } = censo;
    const ahora = hoy.generado_en;
    return {
      listos: listosParaProgramar(pacientes, ahora),
      programados: programadosConSuspendidas(
        programadosPorDia(pacientes, ahora),
        suspendidas,
        ahora,
      ),
      lesFalta: lesFaltaAlgo(pacientes, ahora, config.alerta_pendiente_horas),
    };
  }, [censo, hoy, suspendidas]);
  const delPase = useMemo(() => {
    const { pacientes } = censo;
    return {
      acceso: (
        <>
          <EnlacePase />
          <EnlacePendientesDeHoy />
        </>
      ),
      continuar: pase ? (
        <ContinuarPase resumen={resumenPase(pacientes, pase)} lectura={pase} />
      ) : null,
      // Las cifras del pase para «Cómo va la guardia» (el jefe): vistos, pendientes nuevos y las camas que no se
      // vieron ayer en pase (en el orden del pase).
      guardiaCifras:
        pase && esJefe
          ? {
              ...cifrasPaseGuardia(pase, pacientes),
              ayerSinVer: pase.hubo_pase_ayer
                ? ordenPase(pacientes.filter((p) => pase.ayer_sin_ver.includes(p.estancia_id))).map(
                    (p) => p.cama ?? (p.espera_cama ? "Esp." : "s/c"),
                  )
                : [],
            }
          : null,
    };
  }, [censo, pase, esJefe]);
  return (
    <HoyConVistos
      hoy={hoy}
      censo={censo}
      esJefe={esJefe}
      miAcceso={miAcceso}
      pacienteInicial={pacienteInicial}
      guardia={resto.guardia}
      ventanaEntrega={resto.ventana}
      estadoEntrega={resto.estado ?? null}
      rol={rol}
      miId={miId}
      {...listas}
      antiguos={resto.antiguos}
      suspendidas={suspendidas}
      prioritarios={resto.prioritarios}
      modo={resto.modo}
      pase={delPase}
    />
  );
}
