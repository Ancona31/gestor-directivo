"use client";

import { useState, type ReactNode } from "react";
import { FilaLista, Lista, Pantalla } from "@/componentes/ui";
import {
  errorCamas,
  errorQuirofano,
  errorUmbral,
  leerQuirofano,
  UMBRALES_EDITABLES,
  valorUmbral,
  type ConfigQuirofano,
  type DefinicionUmbral,
} from "@/lib/dominio/configuracion";
import { fechaHoraMerida } from "@/lib/dominio/fechas";
import type { CargaReal } from "@/lib/dominio/tablero";
import { guardarConfiguracion } from "../acciones";
import type { VersionConfig } from "../datos";
import {
  Pregunta,
  type DefinicionPregunta,
  type RespuestaPregunta,
} from "../_componentes/Pregunta";
import { useCambios } from "../_componentes/useCambios";

interface Edicion {
  titulo: string;
  descripcion?: string;
  definicion: DefinicionPregunta;
  vaciable?: boolean;
  guardar: (v: RespuestaPregunta) => void;
}

function formato(n: number, def: { paso: number; unidad: string }) {
  return `${def.paso < 1 ? n.toFixed(1) : n} ${def.unidad}`;
}

/** Parámetros versionados del servicio: camas censables, umbrales y quirófano. */
export function Servicio({
  config,
  ocupacion,
  carga,
  versiones,
  censo,
  tipo,
  labs,
}: {
  config: { version: number; camas: number | null; umbrales: unknown; quirofano: unknown };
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
}) {
  const [edicion, setEdicion] = useState<Edicion | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const { guardar, ocupado, avisos, error } = useCambios();
  const quirofano = leerQuirofano(config.quirofano);
  const grupos = [...new Set(UMBRALES_EDITABLES.map((u) => u.grupo))];

  type Cambio = Parameters<typeof guardarConfiguracion>[1];
  function cambiar(cambio: Cambio, mensaje: string) {
    guardar(
      () => guardarConfiguracion(config.version, cambio),
      (r) => ({ mensaje, deshacer: () => guardarConfiguracion(r.version, r.inverso) }),
      (ok) => ok && setEdicion(null),
    );
  }

  function abrir(e: Edicion) {
    setAviso(null);
    setEdicion(e);
  }

  function editarCamas() {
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
          { tipo: "camas", valor },
          valor ? `Camas censables: ${valor}.` : "Camas censables sin configurar.",
        );
      },
    });
  }

  function editarUmbral(def: DefinicionUmbral, actual: number | null) {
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
        cambiar(
          { tipo: "umbral", clave: def.clave, valor },
          `${def.titulo}: ${formato(valor, def)}.`,
        );
      },
    });
  }

  function editarQuirofano(campo: keyof ConfigQuirofano) {
    const titulos: Record<keyof ConfigQuirofano, string> = {
      matutino: "Inicio del turno matutino",
      vespertino: "Inicio del turno vespertino",
      tiempoMuertoMin: "Tiempo muerto entre cirugías",
      cirugiasPorTurno: "Cirugías por turno sin aviso",
    };
    const definicion: DefinicionPregunta =
      campo === "matutino" || campo === "vespertino"
        ? { tipo: "hora", valor: quirofano[campo] }
        : campo === "tiempoMuertoMin"
          ? {
              tipo: "numero",
              valor: quirofano.tiempoMuertoMin,
              sufijo: "min",
              minimo: 0,
              maximo: 180,
              paso: 5,
            }
          : {
              tipo: "numero",
              valor: quirofano.cirugiasPorTurno,
              sufijo: "cirugías",
              minimo: 1,
              maximo: 10,
            };
    abrir({
      titulo: titulos[campo],
      descripcion:
        campo === "cirugiasPorTurno"
          ? "A partir de la siguiente, la programación avisa (no bloquea)."
          : undefined,
      definicion,
      guardar: (v) => {
        const nuevo = { ...quirofano, [campo]: v } as ConfigQuirofano;
        const error = errorQuirofano(nuevo);
        if (error) return setAviso(error);
        cambiar({ tipo: "quirofano", valor: nuevo }, `${titulos[campo]}: ${v}.`);
      },
    });
  }

  return (
    <Pantalla titulo="Servicio" subtitulo={`Configuración · versión ${config.version}`}>
      <div className="flex flex-col gap-8 pb-8">
        {avisos}

        {tipo}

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

        {censo}

        {grupos.map((grupo) => (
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
                  valor={actual === null ? "—" : formato(actual, def)}
                  onClick={() => editarUmbral(def, actual)}
                />
              );
            })}
          </Lista>
        ))}

        {labs}

        <Lista titulo="Quirófano">
          <FilaLista
            titulo="Turno matutino"
            valor={quirofano.matutino}
            onClick={() => editarQuirofano("matutino")}
          />
          <FilaLista
            titulo="Turno vespertino"
            valor={quirofano.vespertino}
            onClick={() => editarQuirofano("vespertino")}
          />
          <FilaLista
            titulo="Tiempo muerto"
            valor={`${quirofano.tiempoMuertoMin} min`}
            onClick={() => editarQuirofano("tiempoMuertoMin")}
          />
          <FilaLista
            titulo="Cirugías por turno sin aviso"
            valor={String(quirofano.cirugiasPorTurno)}
            onClick={() => editarQuirofano("cirugiasPorTurno")}
          />
        </Lista>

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
              valor={fechaHoraMerida(new Date(v.desde))}
            />
          ))}
        </Lista>
      </div>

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
    </Pantalla>
  );
}
