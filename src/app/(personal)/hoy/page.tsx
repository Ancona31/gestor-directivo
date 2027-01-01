import type { Metadata } from "next";
import { Suspense } from "react";
import { ProveedorReloj } from "@/componentes/RelojDelHospital";
import { Pantalla } from "@/componentes/ui";
import { leerPendientesAntiguos, leerSuspendidasDelPiso } from "@/lib/datos/censo";
import { armarAntiguos } from "@/lib/dominio/censo";
import {
  lesFaltaAlgo,
  listosParaProgramar,
  programadosPorDia,
} from "@/lib/dominio/hoy/programacion";
import { programadosConSuspendidas } from "@/lib/dominio/hoy/tablero";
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
import { AlInstante } from "../_piso/AlInstante";
import { CargandoPiso, MarcoPiso } from "../_piso/MarcoPiso";
import { HoyConVistos } from "./HoyConVistos";
import { leerPaseDeVisita } from "@/lib/datos/pase";
import { cifrasPaseGuardia, ordenPase, resumenPase } from "@/lib/dominio/pase/pase";
import { ContinuarPase, EnlacePase, EnlacePendientesDeHoy } from "./pase/AccesoPase";

export const metadata: Metadata = { title: "Resumen de piso" };

/**
 * Resumen de piso (antes «Hoy en el piso»; decisión 30 del 2 dic), como tablero (propuesta A,
 * aprobada el 16 dic): la pantalla de entrada del personal (y visible para el jefe). Arriba, cómo va
 * la guardia y las cifras clave (ocupación, ingresos que entregó la guardia pasada, ingresos de hoy,
 * programados, salidas y pendientes); abajo, requiere atención, quirófano en pestañas (mañana,
 * programados, listos, les falta algo), salidas y pendientes por tipo con los más antiguos
 * (`app.hoy_en_el_piso()`, el censo del día y, aparte, `app.pendientes_antiguos()`).
 */
export default function PaginaHoy({ searchParams }: PageProps<"/hoy">) {
  const cargando = (
    <MarcoPiso activo="/hoy" quien={null}>
      <CargandoPiso titulo="Resumen de piso" columnas={3} />
    </MarcoPiso>
  );
  return (
    <Suspense fallback={cargando}>
      <AlInstante modulo="/hoy" respaldo={cargando}>
        <Hoy searchParams={searchParams} />
      </AlInstante>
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
    suspendidas,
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
    // Las cirugías suspendidas o canceladas (Quirófano, 0940), con su motivo: siguen a la vista en
    // su día y avisan en «Requiere atención». Si falla, no se ven.
    capturaDeLaPeticion()
      .then(({ cliente }) => leerSuspendidasDelPiso(cliente))
      .catch(() => []),
  ]);
  // Listos para programar (con los días que llevan listos) y programados por día: se arman aquí,
  // en la lectura del servidor, con los renglones del censo que ya recibe todo el personal.
  const ahora = lectura.ok ? lectura.datos.hoy.generado_en : "";
  const listos = lectura.ok ? listosParaProgramar(lectura.datos.censo.pacientes, ahora) : [];
  const programados = lectura.ok
    ? programadosConSuspendidas(
        programadosPorDia(lectura.datos.censo.pacientes, ahora),
        suspendidas,
        ahora,
      )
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
  // Las cifras del pase para «Cómo va la guardia» (el jefe): vistos, pendientes nuevos y las camas
  // que no se vieron ayer en pase (en el orden del pase).
  const cifrasPase =
    pase && quien.esJefe
      ? {
          ...cifrasPaseGuardia(pase, pacientes),
          ayerSinVer: pase.hubo_pase_ayer
            ? ordenPase(pacientes.filter((p) => pase.ayer_sin_ver.includes(p.estancia_id))).map(
                (p) => p.cama ?? (p.espera_cama ? "Esp." : "s/c"),
              )
            : [],
        }
      : null;
  return (
    <MarcoPiso
      activo="/hoy"
      quien={quien}
      asignados={asignados}
      enVivo={{ pantalla: "hoy" }}
      servicio={lectura.ok ? (lectura.datos.censo.servicio?.nombre ?? null) : null}
    >
      {lectura.ok ? (
        <ProveedorReloj
          instante={lectura.datos.censo.generadoEn}
          zona={lectura.datos.censo.zonaHoraria}
        >
          <HoyConVistos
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
            suspendidas={suspendidas}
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
              guardiaCifras: cifrasPase,
            }}
          />
        </ProveedorReloj>
      ) : (
        <Pantalla titulo="Resumen de piso">
          <ErrorCarga mensaje={lectura.error} />
        </Pantalla>
      )}
    </MarcoPiso>
  );
}
