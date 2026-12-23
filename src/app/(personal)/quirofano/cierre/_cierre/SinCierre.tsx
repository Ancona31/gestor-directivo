import { Icono } from "@/componentes/ui";
import { EnlaceTransicion } from "@/componentes/ui/navegacion-transicion";
import type { SinCierreBd } from "@/lib/datos/quirofano/cierre";
import { RUTA_CIERRE } from "@/lib/navegacion/bloques";
import "./cierre.css";

const cuando = (iso: string, zona: string) =>
  new Intl.DateTimeFormat("es-MX", {
    timeZone: zona,
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(new Date(iso));

/**
 * «Sin cierre registrado» (regla del 30-nov; quirofano-dia.md §3): la lista del jefe. Se calcula al
 * leer (fin programado + 6 h; urgencia: solicitud + 6 h); nunca se inventa una hora. Poco texto a la
 * vista: un renglón que se despliega con cada cirugía y su «Cerrar».
 */
export function SinCierre({ lista, zona }: { lista: readonly SinCierreBd[]; zona: string }) {
  if (!lista.length) return null;
  return (
    <details className="cz-sin" data-sin-cierre="">
      <summary>
        <span className="cz-mi" data-tono="rojo" aria-hidden="true">
          <Icono nombre="atencion" tamano={16} />
        </span>
        <span className="cz-k">
          {lista.length === 1 ? "1 cirugía sin cierre" : `${lista.length} cirugías sin cierre`}
          <small>Pasaron más de 6 horas de su fin sin registrar cómo terminó</small>
        </span>
        <Icono nombre="chevron-abajo" tamano={16} className="cz-sin-ch" />
      </summary>
      <ListaSinCierre lista={lista} zona={zona} />
    </details>
  );
}

/** La lista de «Sin cierre registrado» (en el desplegable o en la hoja del botón de «Mi servicio»). */
export function ListaSinCierre({ lista, zona }: { lista: readonly SinCierreBd[]; zona: string }) {
  return (
    <div className="cz-grp" data-lista-sin-cierre="">
      {lista.map((x) => (
        <div className="cz-set" key={x.cirugia_id}>
          <span className="cz-k">
            {x.paciente}
            <small>
              {[
                x.sala ?? (x.origen === "urgencia" ? "Urgencia" : null),
                cuando(x.inicio, zona),
                x.procedimiento,
              ]
                .filter(Boolean)
                .join(" · ")}
            </small>
          </span>
          <EnlaceTransicion
            href={`${RUTA_CIERRE}/${x.cirugia_id}`}
            transicion="avanzar"
            className="cz-cerrar"
          >
            Cerrar
          </EnlaceTransicion>
        </div>
      ))}
    </div>
  );
}
