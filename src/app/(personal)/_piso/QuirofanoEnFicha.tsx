import { HojaImprimirPDF } from "@/componentes/impresion/HojaImprimirPDF";
import { Boton, Icono } from "@/componentes/ui";
import {
  detencionDeSuspension,
  lineaOperado,
  lineaSuspension,
  rutaReimprimirHoja,
  type QuirofanoEnPiso,
} from "@/lib/dominio/censo/quirofano-en-piso";

/**
 * «Operado» en la ficha, a la vista y sin plegar (Ángel, 15 dic: «en su ficha en ningún lado sale
 * que fue operado… operado tal día, tal procedimiento»): cada cirugía realizada del internamiento,
 * la más reciente primero. Debajo, la suspensión o cancelación vigente con su causa oficial (Q3B) y,
 * si fue por causa del paciente, que sigue detenido para programar hasta cerrar su pendiente.
 * Con cirugía programada, justo bajo «Programado · día, turno, hora», «Imprimir hoja quirúrgica»
 * para cualquiera del servicio, la primera vez o de nuevo (0972; el servidor decide si puede: su
 * 403 se muestra tal cual).
 */
export function QuirofanoEnFicha({
  q,
  pendientes,
}: {
  q: QuirofanoEnPiso | null | undefined;
  pendientes: readonly { id: string; tipo: string; datos: Record<string, unknown> | null }[];
}) {
  const ruta = rutaReimprimirHoja(q);
  if (!q || (!q.operaciones.length && !q.suspension && !ruta)) return null;
  const detenido = detencionDeSuspension(q.suspension, pendientes);
  return (
    <div data-quirofano-ficha="" className="flex flex-col gap-1">
      {ruta ? (
        <div>
          <HojaImprimirPDF
            ruta={ruta}
            titulo="Imprimir hoja quirúrgica"
            descripcion="Carta vertical. Si ya se había impreso, lleva la marca «Reimpresa»: sustituye a la que se entregó y su QR nuevo y el anterior abren la misma cirugía."
            orientacion="vertical"
            sujeto="La hoja"
            tituloVista="Vista previa de la hoja quirúrgica"
            archivo="hoja-quirurgica.pdf"
            errorGenerico="No se pudo generar la hoja quirúrgica. Vuelve a intentarlo."
            datosBoton={{ "data-imprimir-hoja-ficha": "" }}
            disparador={
              <Boton
                variante="gris"
                tamano="compacto"
                icono="imprimir"
                data-reimprimir-hoja-quirurgica=""
              >
                Imprimir hoja quirúrgica
              </Boton>
            }
          />
        </div>
      ) : null}
      {q.operaciones.map((o) => (
        <p
          key={o.cirugia_id}
          data-operado=""
          className="flex items-start gap-1.5 text-subencabezado font-semibold text-texto"
        >
          <Icono
            nombre="tijeras"
            tamano={15}
            grosor={2.4}
            className="mt-0.5 shrink-0 text-[color:var(--color-sistema-azul)]"
          />
          <span className="min-w-0 select-text">{lineaOperado(o, q.zona)}</span>
        </p>
      ))}
      {q.suspension ? (
        <p data-suspension-ficha={q.suspension.tipo} className={clasesSuspension(!!detenido)}>
          <Icono nombre="atencion" tamano={15} grosor={2.4} className="mt-0.5 shrink-0" />
          <span className="min-w-0">
            {lineaSuspension(q.suspension, q.zona)}
            <span className="block font-normal text-texto-secundario">
              {detenido
                ? "Detenido para programar: se reprograma al completar su pendiente."
                : q.suspension.tipo === "cancelada"
                  ? "Sin cirugía pendiente."
                  : "Regresa a la cola para reprogramar."}
            </span>
          </span>
        </p>
      ) : null}
    </div>
  );
}

function clasesSuspension(detenido: boolean): string {
  return `flex items-start gap-1.5 text-subencabezado font-semibold ${
    detenido ? "text-naranja-texto" : "text-texto-secundario"
  }`;
}
