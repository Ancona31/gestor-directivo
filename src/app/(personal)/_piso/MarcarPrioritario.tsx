"use client";

import { enOrden, useGuardarEnOrden } from "./cierres-en-orden";
import { useEffect, useState, useTransition } from "react";
import { useUltimo } from "@/componentes/RelojDelHospital";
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
  RenglonConFoto,
  pedidoEscrito,
  TipoDelPendiente,
  useServicios,
  type EstadoEscrito,
} from "./PedidoConPreguntas";
import { deAlta, porQueNoSePide, type PedidoPendiente } from "@/lib/dominio/censo";
import { envioDe, useRegreso } from "./mandar-pendiente";
import type { PacienteParaDiferir } from "./DarDeAlta";
import { PieSeRepite, RenglonesSeRepite, useSerieNueva, type SerieEscrita } from "./Series";
import { GrupoAjustes, RenglonCampo, useRenglonAbierto } from "./AjustesDelPendiente";
import { fallaDeAccionCallada, guardarAccion } from "@/lib/navegacion/acciones";
import { soloLeer } from "@/lib/navegacion/fila";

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

/** Lo escrito en la hoja, para regresarlo si no se guardó. */
interface Borrador {
  objetivo: ObjetivoPrioritario;
  texto: string;
  escrito: EstadoEscrito;
  para: string | null;
  nota: string;
  serie: SerieEscrita;
}

export function HojaPrioritario({
  objetivo: pedidoObjetivo,
  estanciaId,
  paciente,
  pendientes,
  alCerrar: alCerrarPorFuera,
}: {
  objetivo: ObjetivoPrioritario | null;
  /** Lo que se ve: de quién es la hoja y lo que ya tiene. */
  estanciaId: string;
  paciente: string;
  pendientes: readonly { id: string }[];
  alCerrar: () => void;
}) {
  const piso = usePiso();
  // Al agregar, se cierra al momento de guardar; si no se guardó, regresa con lo escrito.
  const { regreso, regresarCon, soltar } = useRegreso<Borrador>(
    pedidoObjetivo !== null,
    estanciaId,
  );
  const objetivo = pedidoObjetivo ?? regreso?.borrador.objetivo ?? null;
  const antes = regreso?.borrador;
  const abierto = objetivo !== null;
  const [residentes, setResidentes] = useState<ResidenteParaPedir[]>([]);
  const [para, setPara] = useState<string | null>(null);
  const [nota, setNota] = useState("");
  const [texto, setTexto] = useState("");
  const [escrito, setEscrito] = useState<EstadoEscrito>(ESCRITO_INICIAL);
  const servicios = useServicios(abierto);
  const [error, setError] = useState<string | null>(null);
  const [guardando, iniciar] = useGuardarEnOrden();
  // «Se repite» (0599): el prioritario marca la vuelta de ahora; las siguientes nacen normales.
  const serie = useSerieNueva(abierto && objetivo?.tipo === "crear", antes?.serie);
  // Lista de ajustes (z1): el mismo orden que «Agregar pendiente», un renglón abierto a la vez.
  const renglones = useRenglonAbierto(abierto);

  // Cada apertura empieza en blanco EN EL ACTO, no cuando llega la lista de residentes: antes se
  // limpiaba al llegar la respuesta y se borraba lo que el jefe ya había escrito (defecto visto el
  // 6 dic, docs/especificacion/origen/modales-ordenados.md).
  const [abiertoAntes, setAbiertoAntes] = useState(abierto);
  if (abierto !== abiertoAntes) {
    setAbiertoAntes(abierto);
    if (abierto) {
      setPara(antes?.para ?? null);
      setNota(antes?.nota ?? "");
      setTexto(antes?.texto ?? "");
      setEscrito(antes?.escrito ?? ESCRITO_INICIAL);
      setError(regreso?.motivo ?? null);
      setResidentes([]);
    }
  }
  const alCerrar = () => {
    soltar();
    if (pedidoObjetivo) alCerrarPorFuera();
  };

  useEffect(() => {
    if (!abierto) return;
    let vigente = true;
    void soloLeer(prepararPrioritarioAccion)
      .catch(fallaDeAccionCallada)
      .then((r) => {
        if (!vigente) return;
        setResidentes(r && r.ok ? r.valor.residentes : []);
      });
    return () => {
      vigente = false;
    };
  }, [abierto]);

  const crear = objetivo?.tipo === "crear";
  // Con «Se repite», la foto la pide cada vuelta (0599), no el pedido.
  const soloSinSerie = serie.activa ? { ...escrito, conFoto: false } : escrito;
  const serieTipos = {
    activa: serie.activa,
    admite: serie.admite,
    conFoto: escrito.conFoto,
  };
  const delPaciente = objetivo?.tipo === "crear" ? { operado: objetivo.operado } : null;
  const noVa = crear ? porQueNoSePide(escrito.categoria, serieTipos, delPaciente) : null;
  const pedido = crear && !noVa ? pedidoEscrito(texto, soloSinSerie) : null;
  const listo = crear ? pedido !== null && !serie.falta : true;

  function avisarPrioritario(n: number, elegido: ResidenteParaPedir | null) {
    piso.avisar({
      titulo: elegido ? `Prioritario para ${elegido.nombre}` : "Marcado como prioritario",
      mensaje: `Tienes ${n} ${n === 1 ? "prioritario abierto" : "prioritarios abiertos"} · se avisa a todos los residentes`,
      icono: "bandera",
      tono: "rojo",
    });
  }

  function agregar(o: ObjetivoPrioritario & { tipo: "crear" }, que: PedidoPendiente) {
    const elegido = residentes.find((r) => r.id === para) ?? null;
    const envio = serie.activa
      ? serie.envio(o.estanciaId, que, {
          para,
          prioritario: true,
          nombrePara: elegido?.nombre ?? null,
        })
      : envioDe(
          que,
          {
            nombre: "Agregar prioritario",
            accion: crearPrioritarioAccion,
            args: (clave) => [o.estanciaId, que, { nota: nota.trim() || null, para, clave }],
            repetible: true,
          },
          (v) => {
            avisarPrioritario(v.activos, elegido);
            return null;
          },
          piso.revisar,
        );
    const { p } = o;
    // De alta: sigue «¿Se difiere el alta?», que necesita que el pendiente ya exista.
    if (p && deAlta(p))
      return envio.esperando(iniciar, (r) => {
        if (!r.ok) return setError(r.error);
        alCerrar();
        piso.preguntarSiDifiere(p);
      });
    const noSalio = envio.alMomento({
      estanciaId: o.estanciaId,
      paciente,
      prioritario: true,
      antes: new Set(pendientes.map((x) => x.id)),
      ...regresarCon(o.estanciaId, {
        objetivo: o,
        texto,
        escrito,
        para,
        nota,
        serie: serie.escrita,
      }),
    });
    if (noSalio) return setError(noSalio);
    alCerrar();
  }

  const agregarLoDeAhora = useUltimo(() => {
    if (objetivo?.tipo === "crear" && pedido) agregar(objetivo, pedido);
  });

  function guardar() {
    if (!objetivo || !listo || serie.confirmando) return;
    if (objetivo.tipo === "crear") {
      setError(null);
      return serie.cuidar(agregarLoDeAhora, setError);
    }
    const opciones = { nota: nota.trim() || null, para };
    const elegido = residentes.find((r) => r.id === para) ?? null;
    guardarAccion(
      iniciar,
      {
        nombre: "Marcar como prioritario",
        accion: enOrden(marcarPrioritarioAccion, { cierra: false }),
        args: (clave) => [objetivo.pendienteId, { ...opciones, clave }],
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
        avisarPrioritario(r.valor.activos, elegido);
        alCerrar();
      },
    );
  }

  return (
    <Modal
      abierto={abierto}
      alCerrar={() => {
        if (!serie.confirmando) alCerrar();
      }}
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
            cargando={guardando || serie.confirmando}
            textoCargando="Guardando…"
            disabled={!listo}
            data-confirmar-prioritario=""
          >
            {crear ? "Agregar prioritario" : "Marcar prioritario"}
          </Boton>
          {/* Junto a un pendiente que ya existe, «Cancelar» parecía quitarlo (0640): «Cerrar». */}
          <Boton variante="gris" onClick={alCerrar} disabled={serie.confirmando}>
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
          {crear && !serie.activa ? (
            <RenglonConFoto valor={escrito} alCambiar={setEscrito} deshabilitado={guardando} />
          ) : null}
          {crear ? (
            <RenglonesSeRepite serie={serie} renglones={renglones} deshabilitado={guardando} />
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
