"use client";

import { useState } from "react";
import { Boton } from "@/componentes/ui";
import {
  CAPTURA_VACIA,
  faltaParaProgramar,
  type CapturaCodigos,
  type FaltaCodigo,
} from "@/lib/dominio/quirofano/codigo-al-programar";
import type { ItemCola } from "@/lib/dominio/quirofano/mesa/tipos";
import {
  dejarCodigo,
  faltaTrasDejar,
  type CodigosDejados,
} from "@/lib/dominio/quirofano/choque-codigo";
import { fallaDeAccionCallada } from "@/lib/navegacion/acciones";
import { SE_CORTO } from "@/lib/dominio/quirofano/sin-respuesta";
import { completarCodigoAccion } from "@/lib/servidor/quirofano/mesa/mesa";
import { PedirCodigo } from "../PedirCodigo";
import { useGuardarCodigo } from "../useGuardarCodigo";
import "../quirofano.css";

/** Lo que le falta a una cirugía de la cola para apartarse (null: nada). */
export function faltaCodigoDe(i: ItemCola): FaltaCodigo | null {
  const f = i.faltaCodigo;
  const operacion = f ? f.operacion : !i.codigo && i.ref.tipo !== "pendiente";
  const diagnostico = !!f?.diagnostico;
  return operacion || diagnostico ? { operacion, diagnostico } : null;
}

/**
 * 1185 («El código es obligatorio en todos lados»): antes de apartar a un paciente de Piso (o una
 * cirugía vieja de consulta externa) que no trae código, se pide aquí mismo con la pieza de la hoja
 * de programar (PedirCodigo, 1138): código del catálogo y su complemento. Al guardarlo, sigue lo que
 * se estaba haciendo (apartar, tomarla). También si otra persona ya lo puso y se deja el suyo.
 */
export function CapturaCodigo({
  item: i,
  falta: faltaba,
  textoBoton = "Guardar y apartar",
  zona,
  ajeno = false,
  alCambiar,
  alFallar,
  alListo,
  alCancelar,
}: {
  item: ItemCola;
  falta: FaltaCodigo;
  textoBoton?: string;
  /** Para la hora de «quién y cuándo». */
  zona?: string | null;
  /** La cirugía es de otro servicio: si ya tiene código, no se le pone otro encima. */
  ajeno?: boolean;
  /** Lo que se ve de la cola ya no es lo que hay (otra persona lo cambió, o no se sabe si quedó): hay que releer. */
  alCambiar?(): void;
  /** No se guardó, o no se sabe: ya lo dice aquí; es para quien pudo haber cerrado la hoja. */
  alFallar?(mensaje: string): void;
  /** `dejado`: con el código que otra persona ya había puesto. */
  alListo(dejado?: boolean): void;
  alCancelar(): void;
}) {
  const [codigos, setCodigos] = useState<CapturaCodigos>(CAPTURA_VACIA);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { guardarCodigo, tarjeta } = useGuardarCodigo(zona);
  const [dejados, setDejados] = useState<CodigosDejados>({});
  const [ahora, setAhora] = useState<CodigosDejados>({});
  const falta = faltaTrasDejar(faltaba, dejados);
  const faltaTexto = faltaParaProgramar(falta, codigos);
  const guardar = async () => {
    setGuardando(true);
    setError(null);
    const r = await guardarCodigo({
      de: i.ref,
      falta,
      codigos,
      descripcion: i.paciente?.nombre ?? i.paciente?.iniciales,
      ajeno,
      completar: (d) => completarCodigoAccion({ ref: i.ref, ...d }).catch(fallaDeAccionCallada),
      alDejar: (d, nombres) => {
        setCodigos((x) => dejarCodigo({ codigos: x, dejados: {} }, d, nombres).codigos);
        setDejados((x) => dejarCodigo({ codigos, dejados: x }, d, nombres).dejados);
      },
    });
    setGuardando(false);
    if (r.fin === "listo") return alListo(r.dejado);
    if (r.fin !== "error" || r.dejado || r.cambio) alCambiar?.();
    const fallo = r.fin === "no_se_sabe" ? SE_CORTO : r.fin === "error" ? r.mensaje : null;
    if (r.fin === "cerro") setAhora((x) => ({ ...x, ...r.ahora }));
    if (fallo === null) return;
    setError(fallo);
    alFallar?.(fallo);
  };
  return (
    <div className="qx mesa-codigo flex flex-col gap-2" data-mesa-codigo="">
      <p className="mesa-nota">
        Antes de apartar:{" "}
        {faltaba.operacion ? "esta cirugía no tiene su código" : "falta el código del diagnóstico"}.
        Elígelo con su complemento.
      </p>
      <PedirCodigo
        falta={falta}
        dejados={dejados}
        ahora={ahora}
        textoOperacion={i.complemento}
        textoDiagnostico=""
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
        <Boton variante="gris" onClick={alCancelar}>
          Cancelar
        </Boton>
        <Boton
          disabled={!!faltaTexto || guardando}
          onClick={() => void guardar()}
          data-guardar-codigo=""
        >
          {textoBoton}
        </Boton>
      </div>
      {tarjeta}
    </div>
  );
}
