"use client";

import {
  errorVisibleComplemento,
  type CapturaCodigos,
  type FaltaCodigo,
} from "@/lib/dominio/quirofano/codigo-al-programar";
import type { CodigosDejados } from "@/lib/dominio/quirofano/choque-codigo";
import {
  buscarDiagnosticoAlProgramarAccion,
  buscarOperacionAlProgramarAccion,
} from "@/lib/servidor/quirofano/programar";
import { BuscadorCie } from "./BuscadorCie";
import { BuscadorProcedimiento } from "./BuscadorProcedimiento";
import { conTope } from "@/lib/navegacion/fila";

const buscarOperacionAlProgramarConTope = conTope(buscarOperacionAlProgramarAccion);
const buscarDiagnosticoAlProgramarConTope = conTope(buscarDiagnosticoAlProgramarAccion);

/**
 * 1138 (Ángel: «Pedirlo al programar»): el código que le falta a la cirugía de un paciente de Piso.
 * La operación (CIE-9, con el buscador de procedimientos de Quirófano) y, si la estancia no lo
 * tiene, el diagnóstico (CIE-10); cada uno con su «Complemento» obligatorio. Lo que Piso escribió
 * es la búsqueda inicial (salen las opciones sin teclear) y, al elegir el código, queda puesto en el
 * complemento (Ángel, 26-dic). El código nunca se elige solo. La usan la hoja de programar y «Sin código» (lo ya programado).
 */
export function PedirCodigo({
  falta,
  dejados = {},
  ahora = {},
  textoOperacion,
  textoDiagnostico,
  valor,
  alCambiar,
  alCompletar = false,
}: {
  falta: FaltaCodigo;
  /** Lo que otra persona puso mientras tanto y se dejó: se ve en su lugar. */
  dejados?: CodigosDejados;
  /** El que otra persona ya puso, si lo escrito aquí sigue sin guardar. */
  ahora?: CodigosDejados;
  /** Lo que se ve hoy de la operación (el texto de Piso): búsqueda inicial. */
  textoOperacion: string;
  textoDiagnostico: string;
  valor: CapturaCodigos;
  alCambiar: (v: CapturaCodigos) => void;
  /** Completar una ya programada (no «para programarla»). */
  alCompletar?: boolean;
}) {
  const para = alCompletar ? "" : " para programarla";
  return (
    <div data-pedir-codigo="">
      {falta.operacion ? (
        <>
          <div className="qx-gt">Operación</div>
          <div className="qx-grp">
            <div className="qx-set" data-columna="" data-codigo-operacion="">
              <p className="w-full text-pie break-words text-texto-secundario">
                {ahora.operacion
                  ? `Ya tiene ${ahora.operacion}. Lo tuyo no se ha guardado.`
                  : `Todavía no tiene su código CIE-9: elígelo${para}.`}
              </p>
              <div className="w-full min-w-0">
                <BuscadorProcedimiento
                  diagnostico={
                    falta.diagnostico
                      ? {
                          codigo: valor.diagnostico.codigo?.codigo,
                          texto: valor.diagnostico.texto,
                        }
                      : undefined
                  }
                  buscar={buscarOperacionAlProgramarConTope}
                  busquedaInicial={textoOperacion}
                  codigo={valor.operacion.codigo}
                  texto={valor.operacion.texto}
                  error={errorVisibleComplemento("cie9", valor.operacion)}
                  alCambiar={(v) => alCambiar({ ...valor, operacion: v })}
                />
              </div>
            </div>
          </div>
        </>
      ) : dejados.operacion ? (
        <CodigoDejado titulo="Operación" texto={dejados.operacion} />
      ) : null}
      {falta.diagnostico ? (
        <>
          <div className="qx-gt">Diagnóstico</div>
          <div className="qx-grp">
            <div className="qx-set" data-columna="" data-codigo-diagnostico="">
              <p className="w-full text-pie break-words text-texto-secundario">
                {ahora.diagnostico
                  ? `Ya tiene ${ahora.diagnostico}. Lo tuyo no se ha guardado.`
                  : `Su diagnóstico no tiene código CIE-10: elígelo${para}.`}
              </p>
              <div className="w-full min-w-0">
                <BuscadorCie
                  catalogo="cie10"
                  buscar={buscarDiagnosticoAlProgramarConTope}
                  busquedaInicial={textoDiagnostico}
                  // Solo falta el diagnóstico: la operación ya está escrita y el aviso va aquí.
                  operacionEscrita={falta.operacion ? undefined : textoOperacion}
                  codigo={valor.diagnostico.codigo}
                  texto={valor.diagnostico.texto}
                  error={errorVisibleComplemento("cie10", valor.diagnostico)}
                  alCambiar={(v) => alCambiar({ ...valor, diagnostico: v })}
                />
              </div>
            </div>
          </div>
        </>
      ) : dejados.diagnostico ? (
        <CodigoDejado titulo="Diagnóstico" texto={dejados.diagnostico} />
      ) : null}
    </div>
  );
}

function CodigoDejado({ titulo, texto }: { titulo: string; texto: string }) {
  return (
    <>
      <div className="qx-gt">{titulo}</div>
      <div className="qx-grp">
        <div className="qx-set" data-codigo-dejado="">
          <span className="min-w-0 break-words text-texto">{texto}</span>
        </div>
      </div>
    </>
  );
}
