"use client";

import { useState } from "react";
import {
  Alerta,
  Avatar,
  Boton,
  Campo,
  EstadoVacio,
  FilaLista,
  GrupoOpciones,
  Insignia,
  Interruptor,
  Lista,
  Modal,
  Pantalla,
  useZona,
} from "@/componentes/ui";
import { horaDe } from "@/lib/acceso/cuando";
import { DIAS_SEMANA } from "@/lib/dominio/plantilla";
import {
  describirDias,
  errorConfigTurnos,
  TURNOS_INICIALES,
  type ConfigTurnos,
} from "@/lib/dominio/turnos";
import { guardarConfiguracion, turnoFueraDeCupo, type MotivoTurno } from "../acciones";
import type { TurnoDelDia } from "../datos";
import {
  Pregunta,
  type DefinicionPregunta,
  type RespuestaPregunta,
} from "../_componentes/Pregunta";
import { useCambios } from "../_componentes/useCambios";
import { NOMBRE_HORARIO_JEFATURA } from "@/lib/navegacion/configuracion";

const MOTIVOS: Record<MotivoTurno, string> = {
  fecha_cirugia: "Fecha de cirugía",
  duda: "Pregunta",
  conflicto: "Conflicto",
  otro: "Otra cosa",
};

interface Edicion {
  titulo: string;
  definicion: DefinicionPregunta;
  guardar: (v: RespuestaPregunta) => void;
}

/**
 * Turnos de atención de la jefatura: el jefe fija días, horario y cupo; al llegar al cupo o a la
 * hora se corta hasta el día siguiente. Solo el jefe mete un turno fuera de cupo (queda marcado).
 */
export function Turnos({
  version,
  config,
  turnos,
}: {
  version: number;
  config: ConfigTurnos | null;
  turnos: TurnoDelDia[];
}) {
  const zona = useZona();
  const [edicion, setEdicion] = useState<Edicion | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [apagar, setApagar] = useState(false);
  // El interruptor cambia al instante; el servidor lo confirma o lo regresa.
  const [encendidoOptimista, setEncendidoOptimista] = useState<boolean | null>(null);
  const [valvula, setValvula] = useState(false);
  const [nombre, setNombre] = useState("");
  const [motivo, setMotivo] = useState<MotivoTurno | null>(null);
  const { guardar, ocupado, avisos, error } = useCambios();
  const dentroDeCupo = turnos.filter((t) => !t.fueraDeCupo).length;

  function guardarTurnos(valor: ConfigTurnos | null, mensaje: string) {
    if (valor) {
      const e = errorConfigTurnos(valor);
      if (e) return setAviso(e);
    }
    guardar(
      () => guardarConfiguracion(version, { tipo: "turnos", valor }),
      (r) => ({ mensaje, deshacer: () => guardarConfiguracion(r.version, r.inverso) }),
      (ok) => {
        setEncendidoOptimista(null);
        if (ok) {
          setEdicion(null);
          setApagar(false);
        }
      },
    );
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
        );
      },
    });
  }

  function darTurno() {
    if (!motivo) return setAviso("Elige el motivo.");
    setAviso(null);
    guardar(
      () => turnoFueraDeCupo(nombre, motivo),
      (r) => ({
        mensaje: r.fueraDeCupo
          ? `Turno ${r.numero} para ${nombre.trim()}, marcado fuera de cupo.`
          : `Turno ${r.numero} para ${nombre.trim()}.`,
      }),
      (ok) => {
        if (ok) {
          setValvula(false);
          setNombre("");
          setMotivo(null);
        }
      },
    );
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
            detalle={config ? undefined : "Apagado: el kiosko no da turnos"}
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

        <Lista
          titulo={config ? `Hoy · ${dentroDeCupo} de ${config.cupo}` : `Hoy · ${turnos.length}`}
          pie="El panel para llamar al siguiente, el kiosko y la pantalla de la sala llegan en otra entrega."
        >
          {turnos.length === 0 ? (
            <li className="px-4 py-6">
              <EstadoVacio
                icono="reloj"
                titulo="Sin turnos hoy"
                descripcion="Los turnos del día aparecen aquí en orden."
              />
            </li>
          ) : (
            turnos.map((t) => (
              <FilaLista
                key={t.id}
                inicio={<Avatar texto={String(t.numero)} semilla={t.id} />}
                titulo={
                  <span className="flex flex-wrap items-center gap-2">
                    <span>{t.nombre}</span>
                    {t.fueraDeCupo ? <Insignia tono="naranja">Fuera de cupo</Insignia> : null}
                  </span>
                }
                detalle={`${MOTIVOS[t.motivo as MotivoTurno] ?? t.motivo} · ${horaDe(t.tomado, zona)}`}
              />
            ))
          )}
          <FilaLista
            accion
            titulo="Dar un turno fuera de cupo…"
            onClick={() => (setAviso(null), setValvula(true))}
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

      <Modal
        abierto={valvula}
        alCerrar={() => setValvula(false)}
        titulo="Turno fuera de cupo"
        descripcion="Solo tú puedes darlo; queda marcado si no hay cupo o es fuera de horario."
        tamano="chico"
        cerrarConVelo={!ocupado}
        acciones={
          <>
            <Boton
              tamano="grande"
              cargando={ocupado}
              textoCargando="Dando turno…"
              onClick={darTurno}
            >
              Dar turno
            </Boton>
            <Boton
              variante="gris"
              tamano="grande"
              onClick={() => setValvula(false)}
              disabled={ocupado}
            >
              Cancelar
            </Boton>
          </>
        }
      >
        <div className="flex flex-col gap-4 pt-1">
          <Campo
            etiqueta="Nombre del paciente"
            value={nombre}
            onChange={(e) => setNombre(e.currentTarget.value)}
            autoComplete="off"
            placeholder="Paciente de prueba"
          />
          <GrupoOpciones
            etiqueta="¿A qué viene?"
            opciones={(Object.entries(MOTIVOS) as [MotivoTurno, string][]).map(
              ([valor, etiqueta]) => ({
                valor,
                etiqueta,
              }),
            )}
            valor={motivo}
            alCambiar={(v) => setMotivo(v as MotivoTurno)}
            error={aviso ?? error}
          />
        </div>
      </Modal>

      <Alerta
        abierto={apagar}
        alCerrar={() => setApagar(false)}
        icono="reloj"
        tonoIcono="naranja"
        titulo="¿Apagar los turnos?"
        mensaje="El kiosko deja de dar turnos. Los de hoy se conservan."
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
    </Pantalla>
  );
}
