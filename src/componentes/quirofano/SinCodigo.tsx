"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Boton, Hoja, Icono } from "@/componentes/ui";
import {
  CAPTURA_VACIA,
  faltaParaProgramar,
  type CapturaCodigos,
  type FaltaCodigo,
} from "@/lib/dominio/quirofano/codigo-al-programar";
import {
  dejarCodigo,
  faltaTrasDejar,
  type CodigosDejados,
} from "@/lib/dominio/quirofano/choque-codigo";
import { fallaDeAccionCallada } from "@/lib/navegacion/acciones";
import { SE_CORTO } from "@/lib/dominio/quirofano/sin-respuesta";
import { completarCodigoAccion, type CirugiaSinCodigo } from "@/lib/servidor/quirofano/programar";
import { CodigoYTexto } from "./CodigoYTexto";
import { PedirCodigo } from "./PedirCodigo";
import { useGuardarCodigo } from "./useGuardarCodigo";
import "./quirofano.css";

/**
 * «N sin código» (1138, jefe y suplente): las cirugías de Piso que se programaron antes de que el
 * código se pidiera al programar. No se inventa ningún código: se completa aquí con la misma pieza
 * de la hoja de programar (código del catálogo y su complemento). No impide moverlas ni publicar.
 * Solo aparece si hay.
 */
export function BotonSinCodigo({
  lista,
  zona,
}: {
  lista: readonly CirugiaSinCodigo[];
  zona?: string;
}) {
  const [abierta, setAbierta] = useState(false);
  if (!lista.length && !abierta) return null;
  const n = lista.length;
  return (
    <>
      <button
        type="button"
        className="qy-pill"
        aria-haspopup="dialog"
        aria-expanded={abierta}
        onClick={() => setAbierta(true)}
        data-sin-codigo=""
        aria-label={`${n === 1 ? "1 cirugía programada" : `${n} cirugías programadas`} sin código`}
      >
        <Icono nombre="atencion" tamano={14} className="text-naranja-texto" />
        {n === 1 ? "1 sin código" : `${n} sin código`}
      </button>
      <Hoja
        abierto={abierta}
        alCerrar={() => setAbierta(false)}
        titulo="Sin código"
        descripcion="Se programaron antes de que se pidiera el código. Complétalo: no impide moverlas ni publicar."
      >
        <ListaSinCodigo lista={lista} zona={zona} />
      </Hoja>
    </>
  );
}

export function ListaSinCodigo({
  lista: hay,
  zona,
}: {
  lista: readonly CirugiaSinCodigo[];
  /** Para la hora de «quién y cuándo». */
  zona?: string;
}) {
  const [abierta, setAbierta] = useState<CirugiaSinCodigo | null>(null);
  // La que se está completando no se quita aunque otra persona le ponga el código: se perdería lo escrito.
  const lista =
    abierta && !hay.some((c) => c.cirugiaId === abierta.cirugiaId) ? [abierta, ...hay] : hay;
  if (!lista.length)
    return (
      <p className="mx-1 text-subencabezado text-texto-secundario" role="status">
        Listo: ya no queda ninguna sin código.
      </p>
    );
  return (
    <div className="qx flex flex-col gap-3 pb-2" data-lista-sin-codigo="">
      {lista.map((c) =>
        abierta?.cirugiaId === c.cirugiaId ? (
          <CompletarCodigo
            key={c.cirugiaId}
            cirugia={c}
            zona={zona}
            alCerrar={() => setAbierta(null)}
          />
        ) : (
          <div className="qx-grp" key={c.cirugiaId}>
            <div className="qx-set" data-sin-codigo-cirugia={c.cirugiaId}>
              <span className="qx-k">
                <b className="break-words text-texto">{c.paciente}</b>
                <small className="break-words">
                  {[c.nombre, c.cama ? `cama ${c.cama}` : null].filter(Boolean).join(" · ")}
                </small>
                <small className="break-words">
                  <CodigoYTexto codigo={c.procedimientoCie9} texto={c.procedimiento} />
                </small>
              </span>
              <Boton variante="tintado" tamano="compacto" onClick={() => setAbierta(c)}>
                Completar
              </Boton>
            </div>
          </div>
        ),
      )}
    </div>
  );
}

/** Una sola cirugía: lo que le falte (operación o diagnóstico). También la usa la ficha de «Mi servicio». */
export function CompletarCodigo({
  cirugia: c,
  zona,
  alCerrar,
  alHecho,
}: {
  cirugia: CirugiaSinCodigo;
  /** Para la hora de «quién y cuándo». */
  zona?: string;
  alCerrar: () => void;
  /** Tras guardar (por omisión, refresca la ruta). */
  alHecho?: () => void;
}) {
  const router = useRouter();
  const [, iniciar] = useTransition();
  // Lo que faltaba al abrir: si otra persona lo pone mientras tanto, se dice al guardar.
  const [faltaba] = useState<FaltaCodigo>({
    operacion: !c.procedimientoCie9,
    diagnostico: !c.diagnosticoCie10,
  });
  const { guardarCodigo, tarjeta } = useGuardarCodigo(zona);
  const [cambio, setCambio] = useState(false);
  const [codigos, setCodigos] = useState<CapturaCodigos>(CAPTURA_VACIA);
  const [dejados, setDejados] = useState<CodigosDejados>({});
  const [ahora, setAhora] = useState<CodigosDejados>({});
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const falta = faltaTrasDejar(faltaba, dejados);
  const faltaTexto = faltaParaProgramar(falta, codigos);
  const refrescar = () => {
    if (alHecho) alHecho();
    else iniciar(() => router.refresh());
  };
  const cancelar = () => {
    alCerrar();
    if (cambio) refrescar();
  };
  const guardar = async () => {
    setGuardando(true);
    setError(null);
    const r = await guardarCodigo({
      de: c.cirugiaId,
      falta,
      codigos,
      descripcion: c.paciente,
      completar: (d) => completarCodigoAccion(c.cirugiaId, d).catch(fallaDeAccionCallada),
      alDejar: (d, nombres) => {
        setCodigos((x) => dejarCodigo({ codigos: x, dejados: {} }, d, nombres).codigos);
        setDejados((x) => dejarCodigo({ codigos, dejados: x }, d, nombres).dejados);
      },
    });
    setGuardando(false);
    if (r.fin !== "listo") {
      // Aquí se vio que cambió, o no se sabe si quedó: al cerrar se vuelve a leer.
      if (r.fin !== "error" || r.dejado) setCambio(true);
      if (r.fin === "no_se_sabe") setError(SE_CORTO);
      if (r.fin === "cerro") setAhora((x) => ({ ...x, ...r.ahora }));
      if (r.fin === "error") {
        setError(r.mensaje);
        if (r.cambio) refrescar();
      }
      return;
    }
    alCerrar();
    refrescar();
  };
  return (
    <div className="flex flex-col gap-2" data-completar-codigo={c.cirugiaId}>
      <p className="mx-1 text-pie break-words text-texto-secundario">
        <b className="text-texto">{c.paciente}</b>
        {c.nombre ? ` · ${c.nombre}` : null}
      </p>
      <PedirCodigo
        falta={falta}
        dejados={dejados}
        ahora={ahora}
        textoOperacion={c.procedimiento}
        textoDiagnostico={c.diagnostico}
        valor={codigos}
        alCambiar={setCodigos}
        alCompletar
      />
      {error ? (
        <p className="mx-1 text-pie font-medium break-words text-rojo-texto" role="alert">
          {error}
        </p>
      ) : faltaTexto ? (
        <p className="mx-1 text-pie break-words text-texto-secundario" role="status">
          {faltaTexto}
        </p>
      ) : null}
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Boton variante="gris" onClick={cancelar}>
          Cancelar
        </Boton>
        <Boton disabled={!!faltaTexto || guardando} onClick={guardar} data-guardar-codigo="">
          Guardar
        </Boton>
      </div>
      {tarjeta}
    </div>
  );
}
