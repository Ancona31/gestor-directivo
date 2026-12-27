"use client";

import { useState } from "react";
import { Alerta, FilaLista, Interruptor, Lista, Pantalla } from "@/componentes/ui";
import { datosDelHorario, type DatosDelServicio } from "@/lib/dominio/configuracion";
import { congelar } from "@/lib/dominio/guardado";
import { DIAS_SEMANA } from "@/lib/dominio/plantilla";
import {
  configParaGuardar,
  describirDias,
  errorConfigTurnos,
  TURNOS_INICIALES,
  type ConfigTurnos,
} from "@/lib/dominio/turnos";
import {
  Pregunta,
  type DefinicionPregunta,
  type RespuestaPregunta,
} from "../_componentes/Pregunta";
import { useAjustesDelServicio } from "../_componentes/useAjustesDelServicio";
import { useCambios } from "../_componentes/useCambios";
import { RUTA_ATENCION } from "@/lib/navegacion/bloques";
import { NOMBRE_HORARIO_JEFATURA } from "@/lib/navegacion/configuracion";

interface Edicion {
  titulo: string;
  definicion: DefinicionPregunta;
  guardar: (v: RespuestaPregunta) => void;
}

/**
 * Turnos de atención de la jefatura: el jefe fija días, horario y cupo; al llegar al cupo o a la
 * hora se corta hasta el día siguiente. Los turnos de hoy se atienden en «Atención a pacientes» (Administrativo).
 */
export function Turnos({ config }: { config: ConfigTurnos | null }) {
  const [edicion, setEdicion] = useState<Edicion | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [apagar, setApagar] = useState(false);
  // El interruptor cambia al instante; el servidor lo confirma o lo regresa.
  const [encendidoOptimista, setEncendidoOptimista] = useState<boolean | null>(null);
  const { guardar, ocupado, avisos, error, limpiar } = useCambios();
  const { guardarAjuste, tarjeta } = useAjustesDelServicio({ guardar, limpiar });

  /** `campo`: lo único que se tocó; sin él, el horario entero (encender o apagar). */
  function guardarTurnos(valor: ConfigTurnos | null, mensaje: string, campo?: keyof ConfigTurnos) {
    if (valor) {
      const e = errorConfigTurnos(valor);
      if (e) return setAviso(e);
    }
    const entero = datosDelHorario(valor && configParaGuardar(valor));
    const seVeia = datosDelHorario(config);
    const solo = (d: DatosDelServicio) => (campo ? { [campo]: d[campo] } : d);
    guardarAjuste({
      nuevo: solo(entero),
      visto: congelar<DatosDelServicio>(solo(seVeia)),
      mensaje,
      alTerminar: (ok) => {
        setEncendidoOptimista(null);
        if (ok) {
          setEdicion(null);
          setApagar(false);
        }
      },
      // La pregunta de apagar no se queda detrás de la tarjeta.
      alChocar: () => setApagar(false),
      dejar: () => setEdicion(null),
      // Si mientras tanto apagaron los turnos, «Poner lo mío» los enciende con lo que se veía y el cambio.
      alPoner: (choque) =>
        campo && choque.tipo === "cambio" && choque.datos[0].ahora === null
          ? { nuevo: entero, visto: congelar<DatosDelServicio>(datosDelHorario(null)) }
          : null,
    });
  }

  function editar(campo: keyof ConfigTurnos) {
    if (!config) return;
    setAviso(null);
    const titulos: Record<keyof ConfigTurnos, string> = {
      dias: "Días de atención",
      abre: "Hora de apertura",
      cierra: "Hora de cierre",
      cupo: "Turnos por día",
    };
    const definicion: DefinicionPregunta =
      campo === "dias"
        ? {
            tipo: "varias",
            valor: config.dias.map(String),
            opciones: DIAS_SEMANA.map((d) => ({ valor: String(d.dia), etiqueta: d.nombre })),
          }
        : campo === "cupo"
          ? { tipo: "numero", valor: config.cupo, sufijo: "turnos", minimo: 1, maximo: 500 }
          : { tipo: "hora", valor: config[campo], finDelDia: campo === "cierra" };
    setEdicion({
      titulo: titulos[campo],
      definicion,
      guardar: (v) => {
        const nuevo: ConfigTurnos = {
          ...config,
          [campo]: campo === "dias" ? (Array.isArray(v) ? v.map(Number) : []) : v,
        };
        guardarTurnos(
          nuevo,
          campo === "dias"
            ? `Días de atención: ${describirDias(nuevo.dias)}.`
            : `${titulos[campo]}: ${v}.`,
          campo,
        );
      },
    });
  }

  return (
    <Pantalla titulo={NOMBRE_HORARIO_JEFATURA} subtitulo="Atención de pacientes en la jefatura">
      <div className="flex flex-col gap-8 pb-8">
        {avisos}

        <Lista
          titulo="Atención con turnos"
          pie="Al llegar al cupo o a la hora de cierre ya no se dan turnos hasta el día siguiente. Se pasa en orden de llegada."
        >
          <FilaLista
            icono="reloj"
            colorIcono="naranja"
            titulo="Dar turnos"
            detalle={config ? undefined : "Apagado: no se dan turnos"}
            accesorio={
              <Interruptor
                etiquetaAccesible="Dar turnos"
                checked={encendidoOptimista ?? config !== null}
                disabled={ocupado}
                onChange={(e) => {
                  if (!e.currentTarget.checked) return setApagar(true);
                  setEncendidoOptimista(true);
                  guardarTurnos(
                    TURNOS_INICIALES,
                    "Turnos encendidos. Revisa días, horario y cupo.",
                  );
                }}
              />
            }
          />
          {config ? (
            <>
              <FilaLista
                titulo="Días"
                valor={describirDias(config.dias)}
                onClick={() => editar("dias")}
              />
              <FilaLista titulo="Abre" valor={config.abre} onClick={() => editar("abre")} />
              <FilaLista titulo="Cierra" valor={config.cierra} onClick={() => editar("cierra")} />
              <FilaLista
                titulo="Turnos por día"
                valor={String(config.cupo)}
                onClick={() => editar("cupo")}
              />
            </>
          ) : null}
        </Lista>

        <Lista>
          <FilaLista
            icono="personas"
            colorIcono="indigo"
            titulo="Atención a pacientes"
            detalle="Quién está afuera, agregar un turno y la tele"
            href={RUTA_ATENCION}
          />
        </Lista>
      </div>

      <Pregunta
        abierta={edicion !== null}
        titulo={edicion?.titulo ?? ""}
        definicion={edicion?.definicion ?? null}
        alCerrar={() => setEdicion(null)}
        alGuardar={(v) => edicion?.guardar(v)}
        guardando={ocupado}
        error={aviso ?? error}
      />

      <Alerta
        abierto={apagar}
        alCerrar={() => setApagar(false)}
        icono="reloj"
        tonoIcono="naranja"
        titulo="¿Apagar los turnos?"
        mensaje="Ya no se dan turnos. Los de hoy se conservan."
        acciones={[
          { etiqueta: "Cancelar", estilo: "cancelar", alElegir: () => setApagar(false) },
          {
            etiqueta: "Apagar",
            estilo: "destructiva",
            alElegir: () => {
              setEncendidoOptimista(false);
              guardarTurnos(null, "Turnos apagados.");
            },
          },
        ]}
      />
      {tarjeta}
    </Pantalla>
  );
}
