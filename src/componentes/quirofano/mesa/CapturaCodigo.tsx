"use client";

import { useState } from "react";
import { Boton } from "@/componentes/ui";
import {
  CAPTURA_VACIA,
  codigosParaProgramar,
  faltaParaProgramar,
  type CapturaCodigos,
  type FaltaCodigo,
} from "@/lib/dominio/quirofano/codigo-al-programar";
import type { ItemCola } from "@/lib/dominio/quirofano/mesa/tipos";
import {
  dejarCodigo,
  faltaTrasDejar,
  textosDeCodigo,
  vistoSinCodigo,
  type CodigosDejados,
} from "@/lib/dominio/quirofano/choque-codigo";
import { fallaDeAccionCallada } from "@/lib/navegacion/acciones";
import { completarCodigoAccion } from "@/lib/servidor/quirofano/mesa/mesa";
import { PedirCodigo } from "../PedirCodigo";
import { useChoque } from "../useChoque";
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
  alListo,
  alCancelar,
}: {
  item: ItemCola;
  falta: FaltaCodigo;
  textoBoton?: string;
  /** Para la hora de «quién y cuándo». */
  zona?: string | null;
  /** `dejado`: con el código que otra persona ya había puesto. */
  alListo(dejado?: boolean): void;
  alCancelar(): void;
}) {
  const [codigos, setCodigos] = useState<CapturaCodigos>(CAPTURA_VACIA);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { guardar: guardarSinPisar, tarjeta } = useChoque(zona);
  const [dejados, setDejados] = useState<CodigosDejados>({});
  const falta = faltaTrasDejar(faltaba, dejados);
  const faltaTexto = faltaParaProgramar(falta, codigos);
  const guardar = async () => {
    setGuardando(true);
    setError(null);
    const datos = codigosParaProgramar(falta, codigos);
    const r = await guardarSinPisar({
      envio: [i.ref, datos],
      visto: vistoSinCodigo(datos),
      lanzar: (visto, clave) =>
        completarCodigoAccion({ ref: i.ref, ...datos, visto, clave }).catch(fallaDeAccionCallada),
      textos: (d, _visto, nombres) =>
        textosDeCodigo(d, datos, {
          nombres,
          descripcion: i.paciente?.nombre ?? i.paciente?.iniciales,
        }),
    });
    setGuardando(false);
    if (!r) return setError("No se pudo. Vuelve a intentarlo.");
    if (!r.ok && r.choque && r.choque.tipo !== "egresado") {
      if (!r.dejo) return;
      const x = dejarCodigo({ codigos, dejados }, r.choque.datos[0], r.nombres);
      setCodigos(x.codigos);
      setDejados(x.dejados);
      const queda = faltaTrasDejar(faltaba, x.dejados);
      return queda.operacion || queda.diagnostico ? undefined : alListo(true);
    }
    if (!r.ok) return setError(r.mensaje);
    alListo();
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
