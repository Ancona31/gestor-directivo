"use client";

import { useState } from "react";
import { Aviso, FilaLista, Lista, useVisto } from "@/componentes/ui";
import { textosDelChoque, type TipoHospitalVisto } from "@/lib/acceso/guardado-datos";
import { congelar, vistoTrasChoque, type Visto } from "@/lib/dominio/guardado";
import {
  NOMBRE_NIVEL,
  nivelDeTipo,
  textoTipo,
  TIPO_HOSPITAL,
  TIPOS_HOSPITAL,
  UMBRAL_URGENCIAS_POR_NIVEL,
  juegoDeNivel,
  esTipoHospital,
  type TipoDelServicio,
  type TipoHospital as Tipo,
} from "@/lib/dominio/tipo-hospital";
import { CandadoTitular } from "../../configuracion/_comun/candado";
import { Pregunta } from "../_componentes/Pregunta";
import { useCambios } from "../_componentes/useCambios";
import { loPusisteALas, useTarjetaDeChoque } from "../_componentes/useTarjetaDeChoque";
import { tipoHospitalAccion } from "./acciones-tipo";

/** La espera de cama en urgencias mientras no hay tipo ni ajuste (app.umbral_espera_cama). */
const ESPERA_SIN_TIPO = 8;

const NOMBRES_DE_DATOS = {
  tipo: { nombre: "Tipo", cambio: "El tipo de hospital ya cambió" },
  espera: { nombre: "Espera de cama", cambio: "La espera de cama ya cambió" },
};
const escribir = (dato: string, valor: unknown) =>
  dato === "espera"
    ? typeof valor === "number"
      ? `${valor} h`
      : "La del tipo de hospital"
    : typeof valor === "string" && esTipoHospital(valor)
      ? textoTipo(valor)
      : "Sin elegir";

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
  const { guardar, ocupado, avisos, error, limpiar } = useCambios();
  const { visto, clave, soltarClave } = useVisto<TipoHospitalVisto>(abierta ? "tipo" : null, {
    tipo: actual.tipo,
    espera: esperaHoras === (actual.umbralUrgenciasHoras ?? ESPERA_SIN_TIPO) ? null : esperaHoras,
  });
  const { abrir, tarjeta } = useTarjetaDeChoque(limpiar);

  function elegir(tipo: Tipo, v: Visto<TipoHospitalVisto>) {
    if (tipo === actual.tipo) return setAbierta(false);
    const mio: TipoHospitalVisto = { tipo, espera: null };
    guardar(
      async () => {
        const r = await tipoHospitalAccion(tipo, { visto: v, clave: clave([tipo, v]) });
        if (r.ok || !r.choque) return r;
        const choque = r.choque;
        setAbierta(false);
        abrir(choque, {
          modo: "elegir",
          descripcion: "Configuración del hospital",
          ...textosDelChoque(choque, { nombres: NOMBRES_DE_DATOS, escribir, mio, visto: v }),
          alPoner: () => {
            soltarClave(choque);
            elegir(tipo, vistoTrasChoque(v, choque));
          },
        });
        return r;
      },
      (quedo) => {
        const claveDeshacer = crypto.randomUUID();
        const cuandoTuyo = loPusisteALas();
        return {
          mensaje: `Tipo de hospital: ${textoTipo(tipo)}. ${NOMBRE_NIVEL[quedo.nivel]}, indicadores ${quedo.juego}.`,
          // Regresa el tipo y la espera de cama a mano que se retiró al elegirlo.
          deshacer: async () => {
            const r = await tipoHospitalAccion(v.tipo, {
              visto: congelar(mio),
              clave: claveDeshacer,
              espera: quedo.esperaAntes,
            });
            if (!r.ok && r.choque)
              abrir(r.choque, {
                modo: "deshacer",
                descripcion: "Configuración del hospital",
                ...textosDelChoque(r.choque, {
                  nombres: NOMBRES_DE_DATOS,
                  escribir,
                  mio,
                  visto: v,
                }),
                cuandoTuyo,
              });
            return r;
          },
        };
      },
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
      {tarjeta}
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
        alGuardar={(v) => typeof v === "string" && elegir(v as Tipo, visto)}
        guardando={ocupado}
        error={error}
        guardarConToque
      />
    </div>
  );
}
