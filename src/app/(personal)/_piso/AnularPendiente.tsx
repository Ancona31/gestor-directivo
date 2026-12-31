"use client";

/**
 * Quitar un pendiente = ANULAR o «NO APLICA», nunca borrar (docs/decisiones/
 * 2026-11-30-historial-de-pendientes.md, última sección; 0141, 0640). Motivo obligatorio de un toque
 * u «Otro» con texto corto; la base guarda quién, cuándo y por qué, y lo deja en la auditoría.
 *
 * Según el ORIGEN real del pendiente (0640), no según su tipo:
 * - Escrito a mano (`nace_solo` falso): ANULAR, para lo que se agregó por error. Quien lo escribió lo
 *   ve sus primeros 10 minutos con el tiempo dicho en palabras («quedan 8 minutos»); el jefe
 *   (titular o suplente vigente), siempre.
 * - Nacido por una regla, una cadena o un flujo (protocolo, Rx de control, Hb posquirúrgica…):
 *   «NO APLICA» con motivo, de cualquiera del servicio que completa pendientes (`puede_no_aplica`).
 *   No se anula: no es un error de captura, es que a este paciente no le toca.
 * Tras cualquiera de los dos, el aviso trae «Deshacer».
 */
import { enOrden, useGuardarEnOrden } from "./cierres-en-orden";
import { useState } from "react";
import { Aviso, Boton, Campo, FilaLista, Icono, Lista, Modal } from "@/componentes/ui";
import {
  fechaHoraMerida,
  MOTIVOS_ANULACION,
  nacimiento,
  ofreceNoAplica,
  type MotivoAnulacion,
  type PendienteAbierto,
} from "@/lib/dominio/censo";
import { tiempoRestanteEnPalabras, useAhora } from "@/componentes/censo/ingreso/AnularIngreso";
import { anularPendienteAccion, deshacerPendienteAccion } from "./acciones";
import { noAplicaPendienteAccion } from "./acciones-ciclo";
import { usePiso } from "./contexto";
import { textoEnProceso } from "./piezas";
import { guardarAccion } from "@/lib/navegacion/acciones";

/** ¿Se ofrece anular ahora? Personal: hasta su plazo; jefe: siempre que la base lo permita. */
export function anulableAhora(
  p: Pick<PendienteAbierto, "puede_anular" | "anulable_hasta">,
  ahora: number | null,
): boolean {
  if (!p.puede_anular) return false;
  if (!p.anulable_hasta) return true;
  return ahora !== null && Date.parse(p.anulable_hasta) > ahora;
}

/** Motivos de un toque de «No aplica» (0640); «Otro» pide el texto. */
export const MOTIVOS_NO_APLICA = [
  "No lo necesita",
  "Ya se hizo antes",
  "Lo resolvió otro servicio",
] as const;

/** ¿Se ofrece anular este pendiente ahora? Solo lo escrito a mano (0640). */
export function anularOfrecido(
  p: Pick<PendienteAbierto, "puede_anular" | "anulable_hasta" | "nace_solo">,
  ahora: number | null,
): boolean {
  return !p.nace_solo && anulableAhora(p, ahora);
}

/**
 * ¿Hay algo que ofrecer en «⋯»? Anular (escrito a mano) o «No aplica» («Cerrar la cirugía» nunca:
 * sale de Quirófano, p2).
 */
export function tieneOpciones(
  p: Pick<
    PendienteAbierto,
    | "puede_anular"
    | "anulable_hasta"
    | "nace_solo"
    | "puede_no_aplica"
    | "tipo"
    | "origen"
    | "datos"
  >,
  ahora: number | null,
): boolean {
  return anularOfrecido(p, ahora) || ofreceNoAplica(p);
}

/** Botón discreto (⋯) a la derecha del renglón abierto; solo si hay algo que ofrecer. */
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
  if (!tieneOpciones(p, ahora)) return null;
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

/** La hoja de quitar abierta desde otra hoja (0640: «No aplica…» o «Anular…»), con su reloj. */
export function ModalQuitar({
  alCerrar,
  p,
  texto,
  paciente,
}: {
  alCerrar: () => void;
  p: PendienteAbierto;
  texto: string;
  paciente: string;
}) {
  const ahora = useAhora();
  return (
    <ModalAnular
      abierto
      alCerrar={alCerrar}
      p={p}
      texto={texto}
      paciente={paciente}
      ahora={ahora}
    />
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
  const [paso, setPaso] = useState<"detalle" | "motivo" | "otro" | "no_aplica" | "no_aplica_otro">(
    "detalle",
  );
  const puedeAnular = anularOfrecido(p, ahora);
  const puedeNoAplica = ofreceNoAplica(p);
  const [detalle, setDetalle] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [ocupado, iniciar] = useGuardarEnOrden();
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

  const deshacer = () =>
    guardarAccion(
      iniciar,
      {
        nombre: "Deshacer el pendiente",
        sobre: `pendiente:${p.id}`,
        accion: deshacerPendienteAccion,
        args: (clave) => [p.id, clave],
        repetible: true,
      },
      (d) => {
        if (!piso.revisar(d)) return;
        piso.seReabrio(p.id, d.valor.pendienteId);
        piso.avisar({
          titulo: "Se deshizo",
          mensaje: texto,
          icono: "deshacer",
          tono: "acento",
        });
      },
    );

  function anular(motivo: MotivoAnulacion) {
    setError(null);
    guardarAccion(
      iniciar,
      {
        nombre: "Anular pendiente",
        sobre: `pendiente:${p.id}`,
        accion: enOrden(anularPendienteAccion),
        args: () => [p.id, motivo, motivo === "otro" ? detalle : undefined],
        repetible: true,
      },
      (r) => {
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
            alElegir: deshacer,
          },
        });
      },
    );
  }

  function noAplica(motivo: string) {
    setError(null);
    guardarAccion(
      iniciar,
      {
        nombre: "Marcar «No aplica»",
        sobre: `pendiente:${p.id}`,
        accion: enOrden(noAplicaPendienteAccion),
        args: () => [p.id, motivo],
        repetible: true,
      },
      (r) => {
        if (!r.ok) {
          setError(r.error);
          return;
        }
        cerrar();
        piso.avisar({
          enPagina: true,
          titulo: "No aplica",
          mensaje: texto,
          icono: "cheque",
          tono: "acento",
          accion: {
            etiqueta: "Deshacer",
            alElegir: deshacer,
          },
        });
      },
    );
  }

  const titulo =
    paso === "detalle"
      ? texto
      : paso === "no_aplica" || paso === "no_aplica_otro"
        ? "¿Por qué no aplica?"
        : "¿Por qué se anula?";

  return (
    <Modal
      abierto={abierto}
      alCerrar={cerrar}
      titulo={titulo}
      descripcion={paso === "detalle" ? paciente : `${texto} · ${paciente}`}
      tamano="chico"
      cerrarConVelo={!detalle}
      acciones={
        paso === "detalle" ? (
          <>
            {puedeNoAplica ? (
              <Boton
                variante="gris"
                ancho="completo"
                onClick={() => setPaso("no_aplica")}
                data-no-aplica-pendiente=""
              >
                No aplica
              </Boton>
            ) : null}
            {puedeAnular ? (
              <Boton
                variante="peligro-tintado"
                ancho="completo"
                onClick={() => setPaso("motivo")}
                data-anular-pendiente=""
              >
                {restante ? `Anular pendiente · ${restante}` : "Anular pendiente"}
              </Boton>
            ) : null}
          </>
        ) : paso === "no_aplica_otro" ? (
          <>
            <Boton
              onClick={() => noAplica(detalle)}
              cargando={ocupado}
              textoCargando="Guardando…"
              disabled={!detalle.trim()}
            >
              No aplica
            </Boton>
            <Boton variante="gris" onClick={() => setPaso("no_aplica")}>
              Atrás
            </Boton>
          </>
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
              valor={p.creado_por?.nombre ?? (p.origen === "manual" ? "—" : "Automático")}
            />
          </Lista>
        ) : null}
        {paso === "detalle" ? (
          <p className="px-1 text-pie text-texto-secundario">
            {puedeNoAplica && puedeAnular
              ? "«No aplica» es para lo que a este paciente no le toca; anular, para lo que se agregó por error. Ninguno se borra: queda en el historial con el motivo y quién fue."
              : !puedeNoAplica && !puedeAnular
                ? "Ya pasó el plazo para anularlo: pídeselo al jefe."
                : puedeNoAplica
                  ? "«No aplica» es para lo que a este paciente no le toca: no se borra, queda en el historial con el motivo y quién lo marcó."
                  : "Anular es para lo que se agregó por error: no se borra, queda en el historial con el motivo y quién lo anuló."}
          </p>
        ) : null}
        {paso === "no_aplica" ? (
          <Lista>
            {MOTIVOS_NO_APLICA.map((m) => (
              <FilaLista key={m} titulo={m} deshabilitada={ocupado} onClick={() => noAplica(m)} />
            ))}
            <FilaLista
              titulo="Otro"
              chevron
              deshabilitada={ocupado}
              onClick={() => setPaso("no_aplica_otro")}
            />
          </Lista>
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
        {paso === "otro" || paso === "no_aplica_otro" ? (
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
