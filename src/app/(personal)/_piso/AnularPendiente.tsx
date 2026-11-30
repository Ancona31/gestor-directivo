"use client";

/**
 * Quitar un pendiente agregado por error = ANULAR, no borrar (docs/decisiones/
 * 2026-11-30-historial-de-pendientes.md, última sección; 0141). Motivo obligatorio de un toque
 * ("Repetido", "Paciente equivocado", "No se pidió") u "Otro" con texto corto; la base guarda
 * quién y cuándo y lo deja en la auditoría.
 *
 * Misma mecánica y textos que los demás "deshacer con plazo" de la app (Anular ingreso): quien lo
 * agregó lo ve durante sus primeros 10 minutos con el tiempo dicho en palabras ("quedan 8
 * minutos") y, pasado el plazo, la opción desaparece; el jefe (titular o suplente vigente) puede
 * siempre. Los que nacen solos (protocolo, Rx de control, Hb posquirúrgica…) no los anula el
 * personal: la base no lo deja y aquí no se ofrece. Tras anular, el aviso trae "Deshacer".
 */
import { useState, useTransition } from "react";
import { Aviso, Boton, Campo, FilaLista, Icono, Lista, Modal } from "@/componentes/ui";
import {
  fechaHoraMerida,
  MOTIVOS_ANULACION,
  nacimiento,
  type MotivoAnulacion,
  type PendienteAbierto,
} from "@/lib/dominio/censo";
import { tiempoRestanteEnPalabras, useAhora } from "@/componentes/censo/ingreso/AnularIngreso";
import { anularPendienteAccion, deshacerPendienteAccion } from "./acciones";
import { usePiso } from "./contexto";
import { textoEnProceso } from "./piezas";

/** ¿Se ofrece anular ahora? Personal: hasta su plazo; jefe: siempre que la base lo permita. */
export function anulableAhora(
  p: Pick<PendienteAbierto, "puede_anular" | "anulable_hasta">,
  ahora: number | null,
): boolean {
  if (!p.puede_anular) return false;
  if (!p.anulable_hasta) return true;
  return ahora !== null && Date.parse(p.anulable_hasta) > ahora;
}

/** Botón discreto (⋯) a la derecha del renglón abierto; solo si se puede anular. */
export function OpcionesPendiente({
  p,
  texto,
  paciente,
}: {
  p: PendienteAbierto;
  texto: string;
  paciente: string;
}) {
  const ahora = useAhora();
  const [abierto, setAbierto] = useState(false);
  if (!anulableAhora(p, ahora)) return null;
  return (
    <>
      <button
        type="button"
        aria-label={`Opciones: ${texto}`}
        onClick={() => setAbierto(true)}
        data-opciones-pendiente={p.id}
        className="boton-resorte relative inline-flex size-9 shrink-0 items-center justify-center rounded-full text-texto-secundario after:absolute after:-inset-1 after:content-[''] hover:bg-relleno"
      >
        <Icono nombre="mas-opciones" tamano={18} grosor={2.1} />
      </button>
      <ModalAnular
        abierto={abierto}
        alCerrar={() => setAbierto(false)}
        p={p}
        texto={texto}
        paciente={paciente}
        ahora={ahora}
      />
    </>
  );
}

function ModalAnular({
  abierto,
  alCerrar,
  p,
  texto,
  paciente,
  ahora,
}: {
  abierto: boolean;
  alCerrar: () => void;
  p: PendienteAbierto;
  texto: string;
  paciente: string;
  ahora: number | null;
}) {
  const piso = usePiso();
  const [paso, setPaso] = useState<"detalle" | "motivo" | "otro">("detalle");
  const [detalle, setDetalle] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [ocupado, iniciar] = useTransition();
  const restante =
    p.anulable_hasta && ahora !== null
      ? tiempoRestanteEnPalabras(Date.parse(p.anulable_hasta) - ahora)
      : null;
  const nacio = nacimiento(p);
  const enProceso = textoEnProceso(nacio, p.proceso_desde);

  function cerrar() {
    alCerrar();
    setPaso("detalle");
    setDetalle("");
    setError(null);
  }

  function anular(motivo: MotivoAnulacion) {
    setError(null);
    iniciar(async () => {
      const r = await anularPendienteAccion(p.id, motivo, motivo === "otro" ? detalle : undefined);
      if (!r.ok) {
        // La base decide (quién, plazo, si nació solo): el motivo se muestra aquí, sin cerrar.
        setError(r.error);
        return;
      }
      cerrar();
      // El aviso (con Deshacer) va a la página: la hoja se cierra y su renglón desaparece.
      piso.avisar({
        enPagina: true,
        titulo: "Pendiente anulado",
        mensaje: texto,
        icono: "basura",
        tono: "acento",
        accion: {
          etiqueta: "Deshacer",
          alElegir: () =>
            void deshacerPendienteAccion(p.id).then((d) => {
              if (piso.revisar(d))
                piso.avisar({
                  titulo: "Se deshizo",
                  mensaje: texto,
                  icono: "deshacer",
                  tono: "acento",
                });
            }),
        },
      });
    });
  }

  return (
    <Modal
      abierto={abierto}
      alCerrar={cerrar}
      titulo={paso === "detalle" ? texto : "¿Por qué se anula?"}
      descripcion={paso === "detalle" ? paciente : `${texto} · ${paciente}`}
      tamano="chico"
      cerrarConVelo={!detalle}
      acciones={
        paso === "detalle" ? (
          <Boton
            variante="peligro-tintado"
            ancho="completo"
            onClick={() => setPaso("motivo")}
            data-anular-pendiente=""
          >
            {restante ? `Anular pendiente · ${restante}` : "Anular pendiente"}
          </Boton>
        ) : paso === "otro" ? (
          <>
            <Boton
              variante="peligro"
              onClick={() => anular("otro")}
              cargando={ocupado}
              textoCargando="Anulando…"
              disabled={!detalle.trim()}
            >
              Anular
            </Boton>
            <Boton variante="gris" onClick={() => setPaso("motivo")}>
              Atrás
            </Boton>
          </>
        ) : undefined
      }
    >
      <div className="flex flex-col gap-3 pb-1">
        {paso === "detalle" ? (
          <Lista>
            <FilaLista titulo="Nació" valor={fechaHoraMerida(nacio)} />
            {enProceso ? (
              <FilaLista titulo="En proceso" valor={enProceso.replace(/^en proceso /, "")} />
            ) : null}
            <FilaLista
              titulo="Lo pidió"
              valor={p.creado_por?.nombre ?? (p.origen === "manual" ? "—" : "Nació solo")}
            />
          </Lista>
        ) : null}
        {paso === "detalle" ? (
          <p className="px-1 text-pie text-texto-secundario">
            Anular es para lo que se agregó por error: no se borra, queda en el historial con el
            motivo y quién lo anuló.
          </p>
        ) : null}
        {paso === "motivo" ? (
          <Lista>
            {MOTIVOS_ANULACION.map((m) => (
              <FilaLista
                key={m.valor}
                titulo={m.etiqueta}
                chevron={m.valor === "otro"}
                deshabilitada={ocupado}
                onClick={() => (m.valor === "otro" ? setPaso("otro") : anular(m.valor))}
              />
            ))}
          </Lista>
        ) : null}
        {paso === "otro" ? (
          <Campo
            etiqueta="Motivo"
            placeholder="Ej. Lo pidió otro servicio"
            value={detalle}
            maxLength={120}
            onChange={(e) => setDetalle(e.target.value)}
            autoFocus
          />
        ) : null}
        {error ? (
          <Aviso tono="atencion" anunciar="urgente">
            {error}
          </Aviso>
        ) : null}
      </div>
    </Modal>
  );
}
