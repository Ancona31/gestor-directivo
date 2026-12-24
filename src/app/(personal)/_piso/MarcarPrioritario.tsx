"use client";

import { useEffect, useState, useTransition } from "react";
import { Alerta, Aviso, Boton, Campo, Modal } from "@/componentes/ui";
import {
  crearPrioritarioAccion,
  marcarPrioritarioAccion,
  prepararPrioritarioAccion,
  quitarPrioridadAccion,
} from "./acciones-prioritarios";
import type { ResidenteParaPedir } from "./residentes-para-asignar";
import { usePiso } from "./contexto";
import { RenglonPara } from "./PedirPendiente";
import {
  ESCRITO_INICIAL,
  hayPedidoEscrito,
  pedidoEscrito,
  TipoDelPendiente,
  useServicios,
  type EstadoEscrito,
} from "./PedidoConPreguntas";
import { porQueNoSePide } from "@/lib/dominio/censo";
import type { PacienteParaDiferir } from "./DarDeAlta";
import { PieSeRepite, RenglonesSeRepite, useSerieNueva } from "./Series";
import { GrupoAjustes, RenglonCampo, useRenglonAbierto } from "./AjustesDelPendiente";
import { fallaDeAccion, guardarAccion } from "@/lib/navegacion/acciones";

/**
 * Lo que hace el jefe (o su suplente) desde la ficha (0380):
 *  - «Agregar pendiente prioritario»: escribe el pendiente y elige su «Tipo» de la lista completa,
 *    igual que «Agregar pendiente» (n1: un solo camino, la lista se abre sola al escribir), y queda
 *    prioritario (y «del jefe»);
 *  - «Marcar como prioritario» un pendiente abierto, del tipo y origen que sea;
 *  - «Quitar prioridad»: el pendiente sigue abierto como uno más.
 * Opcionalmente lo dirige a un residente (la guardia de ahora primero) o lo deja «a quien lo tome».
 * Al confirmar, el aviso le recuerda cuántos prioritarios tiene abiertos (sin tope duro).
 */
export type ObjetivoPrioritario =
  | { tipo: "marcar"; pendienteId: string; texto: string }
  /**
   * `p`: el paciente, para preguntar «¿Se difiere el alta?» si está de alta (0550). Lo que ya tiene
   * abierto no apaga ningún tipo: puede llevar varios del mismo (q1).
   */
  | {
      tipo: "crear";
      estanciaId: string;
      p?: PacienteParaDiferir;
      /** Operado (0640): sin operar, la Hb posquirúrgica se ve apagada con «No está operado». */
      operado?: boolean;
    };

export function HojaPrioritario({
  objetivo,
  paciente,
  alCerrar,
}: {
  objetivo: ObjetivoPrioritario | null;
  paciente: string;
  alCerrar: () => void;
}) {
  const piso = usePiso();
  const abierto = objetivo !== null;
  const [residentes, setResidentes] = useState<ResidenteParaPedir[]>([]);
  const [para, setPara] = useState<string | null>(null);
  const [nota, setNota] = useState("");
  const [texto, setTexto] = useState("");
  const [escrito, setEscrito] = useState<EstadoEscrito>(ESCRITO_INICIAL);
  const servicios = useServicios(abierto);
  const [error, setError] = useState<string | null>(null);
  const [guardando, iniciar] = useTransition();
  // «Se repite» (0599): el prioritario marca la vuelta de ahora; las siguientes nacen normales.
  const serie = useSerieNueva(abierto && objetivo?.tipo === "crear");
  // Lista de ajustes (z1): el mismo orden que «Agregar pendiente», un renglón abierto a la vez.
  const renglones = useRenglonAbierto(abierto);

  // Cada apertura empieza en blanco EN EL ACTO, no cuando llega la lista de residentes: antes se
  // limpiaba al llegar la respuesta y se borraba lo que el jefe ya había escrito (defecto visto el
  // 6 dic, docs/especificacion/origen/modales-ordenados.md).
  const [abiertoAntes, setAbiertoAntes] = useState(abierto);
  if (abierto !== abiertoAntes) {
    setAbiertoAntes(abierto);
    if (abierto) {
      setPara(null);
      setNota("");
      setTexto("");
      setEscrito(ESCRITO_INICIAL);
      setError(null);
      setResidentes([]);
    }
  }

  useEffect(() => {
    if (!abierto) return;
    let vigente = true;
    void prepararPrioritarioAccion()
      .catch(fallaDeAccion)
      .then((r) => {
        if (!vigente) return;
        setResidentes(r && r.ok ? r.valor.residentes : []);
      });
    return () => {
      vigente = false;
    };
  }, [abierto]);

  const crear = objetivo?.tipo === "crear";
  const serieTipos = {
    activa: serie.activa,
    exigeFoto: serie.opciones.exigeFoto,
    admite: serie.admite,
  };
  const delPaciente = objetivo?.tipo === "crear" ? { operado: objetivo.operado } : null;
  const noVa = crear ? porQueNoSePide(escrito.categoria, serieTipos, delPaciente) : null;
  const pedido = crear && !noVa ? pedidoEscrito(texto, escrito) : null;
  const listo = crear ? pedido !== null && !serie.falta : true;

  function guardar() {
    if (!objetivo || !listo) return;
    const opciones = { nota: nota.trim() || null, para };
    const elegido = residentes.find((r) => r.id === para) ?? null;
    if (objetivo.tipo === "crear" && serie.activa && pedido) {
      return serie.crear(
        objetivo.estanciaId,
        pedido,
        { para, prioritario: true, nombrePara: elegido?.nombre ?? null },
        (r) => {
          if (!r.ok) return setError(r.error);
          alCerrar();
          if (objetivo.p) piso.preguntarSiDifiere(objetivo.p);
        },
      );
    }
    guardarAccion(
      iniciar,
      {
        nombre: objetivo.tipo === "crear" ? "Agregar prioritario" : "Marcar como prioritario",
        accion: (clave: string) =>
          objetivo.tipo === "crear"
            ? crearPrioritarioAccion(objetivo.estanciaId, pedido!, { ...opciones, clave })
            : marcarPrioritarioAccion(objetivo.pendienteId, { ...opciones, clave }),
        args: (clave) => [clave],
        datos: [
          objetivo.tipo === "crear" ? objetivo.estanciaId : objetivo.pendienteId,
          pedido,
          opciones,
        ],
        repetible: true,
      },
      (r) => {
        if (!r.ok) {
          // Ya lo cerró otra persona (0591): aviso con quién y cuándo, y la hoja se va.
          if (r.yaHecho) {
            piso.revisar(r);
            return alCerrar();
          }
          if (r.sesionVencida) piso.revisar(r);
          setError(r.error);
          return;
        }
        const n = r.valor.activos;
        piso.avisar({
          titulo: elegido ? `Prioritario para ${elegido.nombre}` : "Marcado como prioritario",
          mensaje: `Tienes ${n} ${n === 1 ? "prioritario abierto" : "prioritarios abiertos"} · se avisa a todos los residentes`,
          icono: "bandera",
          tono: "rojo",
        });
        alCerrar();
        if (objetivo.tipo === "crear" && objetivo.p) piso.preguntarSiDifiere(objetivo.p);
      },
    );
  }

  return (
    <Modal
      abierto={abierto}
      alCerrar={alCerrar}
      titulo={crear ? "Agregar pendiente prioritario" : "Marcar como prioritario"}
      descripcion={
        objetivo?.tipo === "marcar"
          ? `${objetivo.texto} · ${paciente} · a la brevedad: se avisa a todos y se realerta cada hora`
          : `${paciente} · a la brevedad: se avisa a todos y se realerta cada hora`
      }
      tamano="chico"
      cerrarConVelo={!texto && !nota}
      acciones={
        <>
          <Boton
            onClick={guardar}
            cargando={guardando || serie.guardando}
            disabled={!listo}
            data-confirmar-prioritario=""
          >
            {crear ? "Agregar prioritario" : "Marcar prioritario"}
          </Boton>
          {/* Junto a un pendiente que ya existe, «Cancelar» parecía quitarlo (0640): «Cerrar». */}
          <Boton variante="gris" onClick={alCerrar}>
            {crear ? "Cancelar" : "Cerrar"}
          </Boton>
        </>
      }
    >
      <form
        className="flex flex-col gap-3 pb-1"
        onSubmit={(e) => {
          e.preventDefault();
          guardar();
        }}
      >
        {crear ? (
          <Campo
            etiqueta="Pendiente"
            placeholder="Ej. Solicitar interconsulta a Hematología"
            value={texto}
            onChange={(e) => {
              // Como «Agregar pendiente»: la primera letra abre «Tipo» con su lista.
              if (!texto.trim() && e.target.value.trim() && !escrito.elegida)
                renglones.abrir("tipo");
              setTexto(e.target.value);
            }}
            maxLength={300}
            autoFocus
            error={error ?? undefined}
            data-campo-pendiente=""
          />
        ) : null}
        {crear && hayPedidoEscrito(texto, escrito) ? (
          <TipoDelPendiente
            alUsarSugerencia={() => setTexto("")}
            texto={texto}
            valor={escrito}
            alCambiar={setEscrito}
            servicios={servicios}
            renglones={renglones}
            serie={serieTipos}
            paciente={delPaciente}
            deshabilitado={guardando}
          />
        ) : null}
        {/* Un grupo (m3): «Para», «Se repite» (al crear) y la nota como último renglón. */}
        <GrupoAjustes data-opciones-pendiente="">
          <RenglonPara
            residentes={residentes}
            para={para}
            alElegir={setPara}
            renglones={renglones}
            deshabilitado={guardando}
            textoNadie="A quien lo tome"
          />
          {crear ? (
            <RenglonesSeRepite
              serie={serie}
              renglones={renglones}
              deshabilitado={guardando || serie.guardando}
            />
          ) : null}
          <RenglonCampo
            etiqueta="Nota (opcional)"
            placeholder="Ej. antes del pase"
            value={nota}
            onChange={(e) => setNota(e.target.value)}
            maxLength={140}
            enterKeyHint="done"
          />
        </GrupoAjustes>
        {crear ? <PieSeRepite serie={serie} /> : null}
        {!crear && error ? (
          <Aviso tono="error" anunciar="urgente">
            {error}
          </Aviso>
        ) : null}
      </form>
    </Modal>
  );
}

/** «Quitar prioridad» (jefe): confirma, porque volver a marcar empieza un reloj nuevo. */
export function QuitarPrioridad({ prioridadId, texto }: { prioridadId: string; texto: string }) {
  const piso = usePiso();
  const [abierto, setAbierto] = useState(false);
  const [, iniciar] = useTransition();
  return (
    <>
      <button
        type="button"
        data-quitar-prioridad={prioridadId}
        onClick={() => setAbierto(true)}
        className="boton-resorte inline-flex h-8 shrink-0 items-center rounded-full px-2.5 text-pie font-semibold text-acento"
      >
        Quitar prioridad
      </button>
      <Alerta
        abierto={abierto}
        alCerrar={() => setAbierto(false)}
        titulo="¿Quitar la prioridad?"
        mensaje={`${texto} sigue abierto como un pendiente más. Si lo vuelves a marcar, su reloj empieza de nuevo.`}
        acciones={[
          { etiqueta: "Cancelar", estilo: "cancelar", alElegir: () => setAbierto(false) },
          {
            etiqueta: "Quitar prioridad",
            estilo: "destructiva",
            alElegir: () => {
              setAbierto(false);
              guardarAccion(
                iniciar,
                {
                  nombre: "Quitar la prioridad",
                  accion: quitarPrioridadAccion,
                  args: () => [prioridadId],
                  repetible: true,
                },
                (r) => {
                  if (piso.revisar(r))
                    piso.avisar({
                      titulo: "Ya no es prioritario",
                      mensaje: texto,
                      icono: "bandera",
                      tono: "acento",
                    });
                },
              );
            },
          },
        ]}
      />
    </>
  );
}
