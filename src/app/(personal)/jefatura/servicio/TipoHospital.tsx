"use client";

import { useState } from "react";
import { Aviso, FilaLista, Lista } from "@/componentes/ui";
import {
  NOMBRE_NIVEL,
  nivelDeTipo,
  textoTipo,
  TIPO_HOSPITAL,
  TIPOS_HOSPITAL,
  UMBRAL_URGENCIAS_POR_NIVEL,
  juegoDeNivel,
  type TipoDelServicio,
  type TipoHospital as Tipo,
} from "@/lib/dominio/tipo-hospital";
import { CandadoTitular } from "../../configuracion/_comun/candado";
import { Pregunta } from "../_componentes/Pregunta";
import { useCambios } from "../_componentes/useCambios";
import { tipoHospitalAccion } from "./acciones-tipo";

/**
 * Tipo de hospital (Configuración › Servicio; 0205). El jefe lo elige con un toque y de él salen
 * solos el nivel de atención, el juego de indicadores y el umbral de espera de cama en urgencias.
 * Sin elegirlo todo sigue como hoy; un aviso sobrio invita a hacerlo. Solo el jefe titular lo
 * cambia (1100): el suplente lo ve con candado, sin la hoja de elegir.
 */
export function TipoHospital({
  actual,
  esperaHoras,
  titular,
}: {
  actual: TipoDelServicio;
  /** El jefe titular (no su suplente): solo él elige el tipo de hospital (1100). */
  titular: boolean;
  /** Umbral vigente de espera de cama (app.umbral_espera_cama): distinto si el jefe lo ajustó. */
  esperaHoras?: number;
}) {
  const ajustado =
    actual.umbralUrgenciasHoras != null &&
    esperaHoras != null &&
    esperaHoras !== actual.umbralUrgenciasHoras;
  const [abierta, setAbierta] = useState(false);
  const { guardar, ocupado, avisos, error } = useCambios();

  function elegir(tipo: Tipo) {
    if (tipo === actual.tipo) return setAbierta(false);
    const anterior = actual.tipo;
    guardar(
      () => tipoHospitalAccion(tipo),
      (v) => ({
        mensaje: `Tipo de hospital: ${textoTipo(tipo)}. ${NOMBRE_NIVEL[v.nivel]}, indicadores ${v.juego}.`,
        deshacer: () => tipoHospitalAccion(anterior),
      }),
      (ok) => ok && setAbierta(false),
    );
  }

  return (
    <div className="flex flex-col gap-2">
      {actual.tipo === null ? (
        <Aviso
          tono="info"
          titulo={titular ? "Elige el tipo de hospital" : "Falta el tipo de hospital"}
        >
          De él dependen el nivel de atención, el juego de indicadores y el aviso de espera de cama
          en urgencias. Mientras tanto todo sigue con los valores de hoy.
          {titular ? null : " Lo elige el jefe titular."}
        </Aviso>
      ) : null}
      {avisos}
      <Lista
        titulo="Hospital"
        pie={
          actual.tipo
            ? "Lo demás se deriva del tipo de hospital. Al cambiarlo, el aviso de espera en urgencias vuelve al del tipo."
            : undefined
        }
      >
        <FilaLista
          icono="edificio"
          colorIcono="indigo"
          titulo="Tipo de hospital"
          valor={actual.tipo ? TIPO_HOSPITAL[actual.tipo].sigla : "Sin elegir"}
          detalle={actual.tipo ? TIPO_HOSPITAL[actual.tipo].nombre : undefined}
          onClick={titular ? () => setAbierta(true) : undefined}
          accesorio={titular ? undefined : <CandadoTitular />}
        />
        <FilaLista
          titulo="Nivel de atención"
          valor={NOMBRE_NIVEL[actual.nivel]}
          detalle={actual.tipo ? "Según el tipo" : "De fábrica"}
        />
        <FilaLista
          titulo="Indicadores"
          valor={actual.juego}
          detalle={
            actual.juego === "CUMAE"
              ? "Unidades Médicas de Alta Especialidad"
              : "Atención Integral en Segundo Nivel"
          }
        />
        <FilaLista
          titulo="Espera de cama en urgencias"
          valor={actual.umbralUrgenciasHoras ? `${actual.umbralUrgenciasHoras} h` : "Sin asignar"}
          detalle={
            ajustado
              ? `Lo asigna el tipo de hospital; ajustado a mano a ${esperaHoras} h en «Esperando cama»`
              : actual.umbralUrgenciasHoras
                ? "Lo asigna el tipo de hospital, para el aviso y el indicador"
                : "Se asigna al elegir el tipo de hospital"
          }
        />
      </Lista>

      <Pregunta
        abierta={titular && abierta}
        titulo="Tipo de hospital"
        descripcion="Con un toque se guarda. De aquí salen el nivel, los indicadores y la espera en urgencias."
        definicion={{
          tipo: "opcion",
          valor: actual.tipo,
          opciones: TIPOS_HOSPITAL.map((t) => {
            const nivel = nivelDeTipo(t);
            return {
              valor: t,
              etiqueta: textoTipo(t),
              descripcion: `${NOMBRE_NIVEL[nivel]} · ${juegoDeNivel(nivel)} · urgencias ${UMBRAL_URGENCIAS_POR_NIVEL[nivel]} h`,
            };
          }),
        }}
        alCerrar={() => setAbierta(false)}
        alGuardar={(v) => typeof v === "string" && elegir(v as Tipo)}
        guardando={ocupado}
        error={error}
        guardarConToque
      />
    </div>
  );
}
