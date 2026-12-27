"use client";

/**
 * «Retirar por error» y «Anular ingreso» a quien tiene cirugía programada (1464): la misma tarjeta del egreso (1461) dice cuál es y
 * qué se cancela, antes de confirmar. Cancelar no cambia nada. La de consulta externa no sale aquí: conserva fecha, sala y material.
 */
import { useId, type ReactNode } from "react";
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
import { Cancelar, Encabezado, PorCerrar, cajaDesplazable, pieFijo } from "./PiezasDeLaAlerta";
import { RenglonesCirugia } from "./RenglonesCirugia";

export function RegistroConCirugia({
  abierto,
  como,
  paciente,
  cirugias,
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
        {principal.porCerrar ? (
          <PorCerrar
            paciente={paciente}
            cirugia={principal}
            idTitulo={idTitulo}
            antes={t.cerrarAntes}
            alCancelar={cerrar}
          />
        ) : (
          <>
            <div data-desplazable className={cajaDesplazable}>
              <Encabezado id={idTitulo} titulo={tituloDeLaAlerta(principal)}>
                {detalleDeLaAlerta(paciente, principal, cirugias)}
              </Encabezado>
              {cambio ? (
                <Aviso tono="atencion" titulo="Su cirugía cambió" anunciar="urgente">
                  No se guardó nada. Revísala y vuelve a confirmar.
                </Aviso>
              ) : null}
              <RenglonesCirugia
                titulo={t.seCancela}
                renglones={loQueSeCancela(cirugias)}
                tono="rojo"
              />
              {principal.esHoy ? (
                <p className="mx-1.5 text-pie text-texto-secundario">
                  Queda como registro por error: no cuenta como suspendida.
                </p>
              ) : null}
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
                onClick={alConfirmar}
              >
                {t.boton}
              </Boton>
              <Cancelar texto={alCancelar(principal)} alCancelar={cerrar} disabled={guardando} />
            </div>
          </>
        )}
      </div>
    </TarjetaModal>
  );
}
