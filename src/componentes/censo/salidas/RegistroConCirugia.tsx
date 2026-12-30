"use client";

/**
 * «Retirar por error» y «Anular ingreso» a quien tiene cirugía programada (1497): la misma tarjeta del egreso (1475) dice cuál es y
 * qué se cancela, antes de confirmar. Cancelar no cambia nada. La de consulta externa conserva fecha, sala y material, y se dice. Si ya
 * pasó su hora sin cerrarse no se pide cerrarla, como al egresar: el registro fue un error. Solo se advierte.
 */
import { useEffect, useId, useRef, type ReactNode } from "react";
import { Aviso, Boton, TarjetaModal } from "@/componentes/ui";
import {
  alCancelar,
  cirugiaPrincipal,
  detalleDeLaAlerta,
  loQueSeCancela,
  tituloDeLaAlerta,
  type CirugiaDelEgreso,
} from "@/lib/dominio/censo/egreso-con-cirugia";
import { textosDelRegistro, type ComoSeQuita } from "@/lib/dominio/censo/registro-por-error";
import { Cancelar, Encabezado, cajaDesplazable, pieFijo } from "./PiezasDeLaAlerta";
import { RenglonesCirugia } from "./RenglonesCirugia";
import { PARA_VERLO_MS } from "./vigente";

export function RegistroConCirugia({
  abierto,
  como,
  paciente,
  cirugias,
  conserva,
  cambio,
  motivo,
  listo = true,
  guardando,
  error,
  alConfirmar,
  alCerrar,
}: {
  abierto: boolean;
  como: ComoSeQuita;
  paciente: string;
  cirugias: readonly CirugiaDelEgreso[];
  /** Qué pasa con la de consulta externa, si tiene. */
  conserva?: string | null;
  /** Cambió después de enseñarla: no se guardó nada. */
  cambio?: boolean;
  /** El campo del motivo, si lleva. */
  motivo?: ReactNode;
  listo?: boolean;
  guardando: boolean;
  error: string | null;
  alConfirmar: () => void;
  alCerrar: () => void;
}) {
  const idTitulo = useId();
  // El toque que guarda cuenta cuando el aviso ya se vio, como en los embudos.
  const aviso = useRef<HTMLDivElement>(null);
  const vistoEn = useRef(0);
  useEffect(() => {
    if (!cambio) return;
    vistoEn.current = performance.now() + PARA_VERLO_MS;
    aviso.current?.scrollIntoView({ block: "nearest" });
  }, [cambio, cirugias]);
  const confirmar = () => {
    if (!cambio || performance.now() >= vistoEn.current) alConfirmar();
  };
  const principal = cirugiaPrincipal(cirugias);
  if (!principal) return null;
  const t = textosDelRegistro(como, cirugias.length > 1);
  const cerrar = () => {
    if (!guardando) alCerrar();
  };
  return (
    <TarjetaModal
      abierto={abierto}
      alCerrar={cerrar}
      cerrarConGesto={!guardando && !motivo}
      ancho={500}
      className="rounded-[1.75rem]"
      aria-labelledby={idTitulo}
    >
      <div data-prueba="registro-con-cirugia" className="flex min-h-0 flex-1 flex-col">
        <div data-desplazable className={cajaDesplazable}>
          <Encabezado id={idTitulo} titulo={tituloDeLaAlerta(principal)}>
            {detalleDeLaAlerta(paciente, principal, cirugias)}
          </Encabezado>
          {cambio ? (
            <div ref={aviso}>
              <Aviso tono="atencion" titulo="Su cirugía cambió" anunciar="urgente">
                No se guardó nada. Revísala y vuelve a confirmar.
              </Aviso>
            </div>
          ) : null}
          {cirugias.some((c) => c.porCerrar) ? (
            <Aviso tono="atencion" titulo="Nadie la ha cerrado">
              Si sí lo operaron, cancela aquí y cierra primero la cirugía.
            </Aviso>
          ) : null}
          <RenglonesCirugia titulo={t.seCancela} renglones={loQueSeCancela(cirugias)} tono="rojo" />
          {principal.esHoy ? (
            <p className="mx-1.5 text-pie text-texto-secundario">
              Queda como registro por error: no cuenta como suspendida.
            </p>
          ) : null}
          {conserva ? <p className="mx-1.5 text-pie text-texto-secundario">{conserva}</p> : null}
          {motivo}
          {error ? (
            <Aviso tono="error" anunciar="urgente">
              {error}
            </Aviso>
          ) : null}
        </div>
        <div className={pieFijo}>
          <Boton
            variante="peligro"
            ancho="completo"
            tamano="grande"
            forma="redondeada"
            disabled={!listo}
            cargando={guardando}
            textoCargando="Guardando…"
            onClick={confirmar}
          >
            {t.boton}
          </Boton>
          <Cancelar texto={alCancelar(principal)} alCancelar={cerrar} disabled={guardando} />
        </div>
      </div>
    </TarjetaModal>
  );
}
