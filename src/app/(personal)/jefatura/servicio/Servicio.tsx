"use client";

import { useState, type ReactNode } from "react";
import { FilaLista, Lista, Pantalla, useZona } from "@/componentes/ui";
import {
  errorCamas,
  errorUmbral,
  escribirUmbral,
  UMBRALES_EDITABLES,
  valorUmbral,
  type DatosDelServicio,
  type DefinicionUmbral,
} from "@/lib/dominio/configuracion";
import { fechaHoraEn } from "@/lib/dominio/fechas";
import { congelar, type Visto } from "@/lib/dominio/guardado";
import type { CargaReal } from "@/lib/dominio/tablero";
import { RUTA_QUIROFANO_CONFIGURACION } from "@/lib/navegacion/bloques";
import type { ClaveGrupoPiso } from "@/lib/navegacion/configuracion";
import type { VersionConfig } from "../datos";
import {
  Pregunta,
  type DefinicionPregunta,
  type RespuestaPregunta,
} from "../_componentes/Pregunta";
import { useAjustesDelServicio } from "../_componentes/useAjustesDelServicio";
import { useCambios } from "../_componentes/useCambios";

interface Edicion {
  titulo: string;
  descripcion?: string;
  definicion: DefinicionPregunta;
  vaciable?: boolean;
  guardar: (v: RespuestaPregunta) => void;
}

/**
 * Parámetros versionados del servicio: camas censables y umbrales. Los turnos del quirófano ya no se
 * editan aquí (decisión del jefe, 11 dic): son del hospital y viven en Quirófano › Configuración;
 * queda un renglón que lleva ahí. Lo guardado en `configuracion_servicio.quirofano` no se borra.
 */
export function Servicio({
  config,
  ocupacion,
  carga,
  versiones,
  censo,
  tipo,
  labs,
  grupo,
}: {
  config: { version: number; camas: number | null; umbrales: unknown };
  ocupacion: {
    estancias_activas: number;
    en_cama_ajena: number;
    camas_censables: number | null;
    porcentaje: number | null;
  } | null;
  /** Carga real y camas propias (el cálculo del tablero); null si no se pudo leer el censo. */
  carga?: CargaReal | null;
  versiones: VersionConfig[];
  /** Catálogo de camas, médico tratante y restituciones (CensoServicio). */
  censo?: ReactNode;
  /** Tipo de hospital y lo que se deriva de él (TipoHospital). */
  tipo?: ReactNode;
  /** «Rangos de laboratorio» y los 5 de la tarjeta del pase (0710). */
  labs?: ReactNode;
  /**
   * Configuración › Piso (siete partes): solo ese grupo, sin la Pantalla (la pone la página del
   * grupo). Sin él, la pantalla «Servicio» completa, como siempre. Las piezas recibidas (tipo,
   * censo, labs) se pintan si llegan: la página decide cuáles manda.
   */
  grupo?: ClaveGrupoPiso;
}) {
  const [edicion, setEdicion] = useState<Edicion | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const { guardar, ocupado, avisos, error, limpiar } = useCambios();
  const { guardarAjuste, tarjeta } = useAjustesDelServicio({ guardar, limpiar });
  const zona = useZona();
  const grupos = [...new Set(UMBRALES_EDITABLES.map((u) => u.grupo))];
  const ver = (g: ClaveGrupoPiso) => !grupo || grupo === g;

  function cambiar(nuevo: DatosDelServicio, visto: Visto<DatosDelServicio>, mensaje: string) {
    guardarAjuste({
      nuevo,
      visto,
      mensaje,
      alTerminar: (ok) => ok && setEdicion(null),
      dejar: () => setEdicion(null),
    });
  }

  function abrir(e: Edicion) {
    setAviso(null);
    setEdicion(e);
  }

  function editarCamas() {
    const visto = congelar<DatosDelServicio>({ camas: config.camas });
    abrir({
      titulo: "Camas censables",
      descripcion:
        "Camas del servicio para calcular la carga real y las camas propias ocupadas. Déjalo vacío si aún no lo sabes.",
      definicion: { tipo: "numero", valor: config.camas, sufijo: "camas", minimo: 1, maximo: 999 },
      vaciable: true,
      guardar: (v) => {
        const valor = typeof v === "number" ? v : null;
        const error = errorCamas(valor);
        if (error) return setAviso(error);
        cambiar(
          { camas: valor },
          visto,
          valor ? `Camas censables: ${valor}.` : "Camas censables sin configurar.",
        );
      },
    });
  }

  function editarUmbral(def: DefinicionUmbral, actual: number | null) {
    const visto = congelar<DatosDelServicio>({ [def.clave]: actual });
    abrir({
      titulo: def.titulo,
      descripcion: def.ayuda,
      definicion: {
        tipo: "numero",
        valor: actual,
        sufijo: def.unidad,
        minimo: def.minimo,
        maximo: def.maximo,
        paso: def.paso,
      },
      guardar: (v) => {
        const valor = typeof v === "number" ? v : Number.NaN;
        const error = errorUmbral(def, valor);
        if (error) return setAviso(error);
        cambiar({ [def.clave]: valor }, visto, `${def.titulo}: ${escribirUmbral(valor, def)}.`);
      },
    });
  }

  const contenido = (
    <div className="flex flex-col gap-8 pb-8">
      {avisos}

      {tipo}

      {ver("camas") ? (
        <Lista
          titulo="Camas"
          pie="Carga real: todos los pacientes a cargo del servicio, en sus camas, en camas prestadas de otro servicio (o fuera del catálogo) y los que esperan cama (en urgencias o en recuperación), entre las camas censables; puede pasar de 100 %. Camas propias: las camas del servicio ocupadas. Quien salió de la unidad y liberó su cama no cuenta mientras está fuera."
        >
          <FilaLista
            icono="cama"
            colorIcono="azul"
            titulo="Camas censables"
            valor={config.camas ? String(config.camas) : "Sin configurar"}
            onClick={editarCamas}
          />
          {carga ? (
            <>
              <FilaLista
                icono="grafica"
                colorIcono={(carga.porcentaje ?? 0) > 100 ? "naranja" : "verde"}
                titulo="Carga real hoy"
                valor={
                  carga.porcentaje !== null ? (
                    <span
                      data-carga-real=""
                      data-aviso={carga.porcentaje > 100 ? "sobreocupacion" : undefined}
                      className={
                        carga.porcentaje > 100 ? "font-semibold text-naranja-texto" : undefined
                      }
                    >
                      {`${carga.aCargo} de ${carga.camasPropias.censables} · ${carga.porcentaje} %`}
                    </span>
                  ) : (
                    `${carga.aCargo} pacientes`
                  )
                }
                detalle={[
                  `${carga.enPiso} en piso`,
                  `${carga.prestadas} en cama prestada`,
                  `${carga.enUrgencias} en urgencias`,
                  carga.enRecuperacion ? `${carga.enRecuperacion} en recuperación` : null,
                  carga.enOtroLugar ? `${carga.enOtroLugar} esperan cama en otro lugar` : null,
                  carga.fueraSinCama ? `${carga.fueraSinCama} fuera sin cama (no cuenta)` : null,
                ]
                  .filter(Boolean)
                  .join(" · ")}
              />
              {carga.camasPropias.porcentaje !== null ? (
                <FilaLista
                  icono="cama"
                  colorIcono="gris"
                  titulo="Camas propias ocupadas"
                  valor={
                    <span data-camas-propias="">
                      {`${carga.camasPropias.ocupadas} de ${carga.camasPropias.censables} · ${carga.camasPropias.porcentaje} %`}
                    </span>
                  }
                />
              ) : null}
            </>
          ) : (
            <FilaLista
              icono="grafica"
              colorIcono="verde"
              titulo="Ocupación hoy"
              valor={
                ocupacion?.camas_censables
                  ? `${ocupacion.estancias_activas} de ${ocupacion.camas_censables} · ${ocupacion.porcentaje} %`
                  : `${ocupacion?.estancias_activas ?? 0} pacientes`
              }
              detalle={
                ocupacion?.en_cama_ajena
                  ? `${ocupacion.en_cama_ajena} en cama de otro servicio`
                  : undefined
              }
            />
          )}
        </Lista>
      ) : null}

      {censo}

      {ver("alertas")
        ? grupos.map((grupo) => (
            <Lista
              key={grupo}
              titulo={grupo}
              pie={grupo === "Clínicos" ? "Solo señalan en el censo; nunca bloquean." : undefined}
            >
              {UMBRALES_EDITABLES.filter((u) => u.grupo === grupo).map((def) => {
                const actual = valorUmbral(config.umbrales, def.clave);
                return (
                  <FilaLista
                    key={def.clave}
                    titulo={def.titulo}
                    valor={actual === null ? "—" : escribirUmbral(actual, def)}
                    onClick={() => editarUmbral(def, actual)}
                  />
                );
              })}
            </Lista>
          ))
        : null}

      {labs}

      {!grupo ? (
        <Lista
          titulo="Quirófano"
          pie="Las salas, los turnos y los festivos son del hospital; las vigencias del protocolo, del servicio."
        >
          <FilaLista
            icono="bisturi"
            colorIcono="rosa"
            titulo="Configuración del quirófano"
            href={RUTA_QUIROFANO_CONFIGURACION}
            transicion="pestana"
          />
        </Lista>
      ) : null}

      {ver("historial") ? (
        <Lista
          titulo="Versiones"
          pie="Cada cambio guarda una versión: así se sabe con qué valores se veía el censo de una fecha pasada."
        >
          {versiones.map((v) => (
            <FilaLista
              key={v.version}
              icono="documento"
              colorIcono="gris"
              titulo={`Versión ${v.version}`}
              detalle={v.cambios.length ? v.cambios.join(", ") : "Configuración inicial"}
              valor={fechaHoraEn(new Date(v.desde), zona)}
            />
          ))}
        </Lista>
      ) : null}
    </div>
  );

  const pregunta = (
    <Pregunta
      abierta={edicion !== null}
      titulo={edicion?.titulo ?? ""}
      descripcion={edicion?.descripcion}
      definicion={edicion?.definicion ?? null}
      vaciable={edicion?.vaciable}
      alCerrar={() => setEdicion(null)}
      alGuardar={(v) => edicion?.guardar(v)}
      guardando={ocupado}
      error={aviso ?? error}
    />
  );

  if (grupo)
    return (
      <>
        {contenido}
        {pregunta}
        {tarjeta}
      </>
    );
  return (
    <Pantalla titulo="Servicio" subtitulo={`Configuración · versión ${config.version}`}>
      {contenido}
      {pregunta}
      {tarjeta}
    </Pantalla>
  );
}
