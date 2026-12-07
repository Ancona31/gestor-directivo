import type { Metadata } from "next";
import { Suspense } from "react";
import { Pantalla } from "@/componentes/ui";
import { leerPendientesAntiguos } from "@/lib/datos/censo";
import { armarAntiguos } from "@/lib/dominio/censo";
import {
  lesFaltaAlgo,
  listosParaProgramar,
  programadosPorDia,
} from "@/lib/dominio/hoy/programacion";
import {
  capturaDeLaPeticion,
  cargarGuardiaHoy,
  cargarHoy,
  cargarMisAsignados,
  cargarModo,
  cargarPrioritarios,
  leerQuien,
} from "../_piso/datos";
import { ErrorCarga } from "../_piso/Estados";
import { CargandoPiso, MarcoPiso } from "../_piso/MarcoPiso";
import { HoyEnElPiso } from "./HoyEnElPiso";
import { leerPaseDeVisita } from "@/lib/datos/pase";
import { cifrasPaseGuardia, resumenPase } from "@/lib/dominio/pase/pase";
import {
  ContinuarPase,
  EnlacePase,
  EnlacePendientesDeHoy,
  LineaPaseGuardia,
} from "./pase/AccesoPase";

export const metadata: Metadata = { title: "Resumen de piso" };

/**
 * Resumen de piso (antes «Hoy en el piso»; decisión 30 del 2 dic), opción B «Lo urgente primero»:
 * la pantalla de entrada del personal (y visible para el jefe). Tarjeta «Ahora», requiere atención,
 * listos para programar, les falta algo, el piso ahora, pendientes por tipo con los más antiguos,
 * cómo va la guardia, salidas, preparar para mañana y programados (`app.hoy_en_el_piso()`, el censo
 * del día y, aparte, `app.pendientes_antiguos()` para el renglón de los más antiguos).
 */
export default function PaginaHoy({ searchParams }: PageProps<"/hoy">) {
  return (
    <Suspense
      fallback={
        <MarcoPiso activo="/hoy" quien={null}>
          <CargandoPiso titulo="Resumen de piso" columnas={3} />
        </MarcoPiso>
      }
    >
      <Hoy searchParams={searchParams} />
    </Suspense>
  );
}

async function Hoy({ searchParams }: Pick<PageProps<"/hoy">, "searchParams">) {
  const [
    quien,
    lectura,
    params,
    { guardia, ventana, estado: estadoEntrega },
    { captura },
    antiguos,
    prioritarios,
    modo,
    pase,
    asignados,
  ] = await Promise.all([
    leerQuien(),
    cargarHoy(),
    searchParams,
    cargarGuardiaHoy(),
    capturaDeLaPeticion(),
    // «Pendientes más antiguos» (punto 31 del 2 dic; 0370), en paralelo con lo demás: si falla, su
    // renglón dice «No se pudo leer» y el resto de la pantalla se ve.
    capturaDeLaPeticion()
      .then(({ cliente }) => leerPendientesAntiguos(cliente))
      .then((a) => armarAntiguos(a))
      .catch(() => null),
    // Prioritarios del jefe (0380): la misma lectura que marca el censo (una vez por petición).
    cargarPrioritarios(),
    // Modo pendientes (0491): la tarjeta «Ahora» propone lo mismo que el modo al entrar.
    cargarModo(),
    // Pase de visita (0480): «Continuar en la 305» y la línea del jefe. Si falla, no se ven.
    capturaDeLaPeticion()
      .then(({ cliente }) => leerPaseDeVisita(cliente))
      .catch(() => null),
    // Lo asignado a quien mira (0595): la franja «El jefe te asignó…».
    cargarMisAsignados(),
  ]);
  // Listos para programar (con los días que llevan listos) y programados por día: se arman aquí,
  // en la lectura del servidor, con los renglones del censo que ya recibe todo el personal.
  const ahora = lectura.ok ? lectura.datos.hoy.generado_en : "";
  const listos = lectura.ok ? listosParaProgramar(lectura.datos.censo.pacientes, ahora) : [];
  const programados = lectura.ok
    ? programadosPorDia(lectura.datos.censo.pacientes, ahora)
    : { total: 0, dias: [] };
  // «Les falta algo» (a «Programar» le falta algo o algo lo detiene): la otra mitad de lo que espera fecha, con el
  // umbral de pendientes antiguos del servicio para el naranja.
  const lesFalta = lectura.ok
    ? lesFaltaAlgo(
        lectura.datos.censo.pacientes,
        ahora,
        lectura.datos.censo.config.alerta_pendiente_horas,
      )
    : [];
  const paciente = typeof params.paciente === "string" ? params.paciente : null;
  const pacientes = lectura.ok ? lectura.datos.censo.pacientes : [];
  return (
    <MarcoPiso
      activo="/hoy"
      quien={quien}
      asignados={asignados}
      enVivo={{}}
      servicio={lectura.ok ? (lectura.datos.censo.servicio?.nombre ?? null) : null}
    >
      {lectura.ok ? (
        <HoyEnElPiso
          hoy={lectura.datos.hoy}
          censo={lectura.datos.censo}
          esJefe={quien.esJefe}
          miAcceso={quien.miAcceso}
          pacienteInicial={paciente}
          guardia={guardia}
          ventanaEntrega={ventana}
          estadoEntrega={estadoEntrega ?? null}
          rol={quien.tipo ?? (quien.esJefe ? "jefe" : null)}
          miId={captura.tipo === "jefe" ? null : (captura.personalId ?? null)}
          listos={listos}
          lesFalta={lesFalta}
          antiguos={antiguos}
          programados={programados}
          prioritarios={prioritarios}
          modo={modo}
          pase={{
            acceso: (
              <>
                <EnlacePase />
                <EnlacePendientesDeHoy />
              </>
            ),
            continuar: pase ? (
              <ContinuarPase resumen={resumenPase(pacientes, pase)} lectura={pase} />
            ) : null,
            guardia:
              pase && quien.esJefe ? (
                <LineaPaseGuardia lectura={pase} pacientes={pacientes} />
              ) : null,
            guardiaCifras: pase && quien.esJefe ? cifrasPaseGuardia(pase, pacientes) : null,
          }}
          // Qué secciones deja abiertas, recordado en este aparato por persona (S1).
          usuario={
            captura.tipo === "jefe"
              ? `jefe:${captura.jefe.id}`
              : captura.personalId
                ? `personal:${captura.personalId}`
                : null
          }
        />
      ) : (
        <Pantalla titulo="Resumen de piso">
          <ErrorCarga mensaje={lectura.error} />
        </Pantalla>
      )}
    </MarcoPiso>
  );
}
