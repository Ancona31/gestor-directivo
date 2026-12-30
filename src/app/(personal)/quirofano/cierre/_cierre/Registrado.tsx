import type { ReactNode } from "react";
import { Icono } from "@/componentes/ui";
import type { CierreBd } from "@/lib/datos/quirofano/cierre";
import { HERIDAS, SALIDAS_OPERADO, conCodigo } from "@/lib/dominio/quirofano/cierre";
import { fechaDiaMes } from "@/lib/dominio/quirofano/dia";
import { FilasCirugia } from "./Planeada";
import "./cierre.css";

const fechaHora = (iso: string | null, zona: string) =>
  iso
    ? new Intl.DateTimeFormat("es-MX", {
        timeZone: zona,
        day: "numeric",
        month: "short",
        hour: "2-digit",
        minute: "2-digit",
        hourCycle: "h23",
      }).format(new Date(iso))
    : "";
const hora = (iso: string | null, zona: string) =>
  iso
    ? new Intl.DateTimeFormat("es-MX", {
        timeZone: zona,
        hour: "2-digit",
        minute: "2-digit",
        hourCycle: "h23",
      }).format(new Date(iso))
    : "—";

function Fila({ k, v }: { k: string; v: ReactNode }) {
  return (
    <div className="cz-set">
      <span className="cz-k text-texto-secundario">{k}</span>
      <span className="min-w-0 text-right [overflow-wrap:anywhere]">{v}</span>
    </div>
  );
}

/**
 * Cómo terminó una cirugía ya registrada (cerrada, suspendida o cancelada): solo lectura. `antes` va
 * bajo el encabezado (la cerrada de un internado sin «¿Cómo sale?» pide ahí solo eso).
 */
export function Registrado({
  c,
  antes,
  despues,
}: {
  c: CierreBd;
  antes?: ReactNode;
  /** Bajo todo lo demás: «Anular cierre». */
  despues?: ReactNode;
}) {
  const x = c.cierre;
  const s = c.suspension;
  const titulo =
    c.estado === "realizada"
      ? "Cerrada"
      : c.estado === "suspendida"
        ? "Suspendida"
        : c.estado === "cancelada"
          ? s?.operada_el
            ? "Ya se operó"
            : "Cancelada"
          : "Sin fecha";
  return (
    <div className="cz" data-cierre-registrado={c.estado}>
      <header className="cz-top">
        <b>{c.paciente}</b>
        <small>
          {[c.origen === "urgencia" ? "Urgencia" : c.sala, c.inicio ? hora(c.inicio, c.zona) : null]
            .filter(Boolean)
            .join(" · ")}
        </small>
      </header>
      <div className="cz-fin">
        <span
          className="cz-okc"
          data-tono={
            c.estado === "suspendida" ? "naranja" : c.estado === "realizada" ? undefined : "gris"
          }
          aria-hidden="true"
        >
          <Icono
            nombre={
              c.estado === "realizada" || s?.operada_el
                ? "cheque"
                : c.estado === "suspendida"
                  ? "pausa"
                  : "cruz"
            }
            tamano={30}
          />
        </span>
        <h2>{titulo}</h2>
        {x?.por || s?.por ? (
          <p>
            {c.estado === "realizada" ? "Cerró" : "Registró"} {x?.por ?? s?.por} ·{" "}
            {fechaHora(x?.en ?? s?.en ?? null, c.zona)}
            {x?.tardio ? " · captura tardía" : ""}
          </p>
        ) : null}
      </div>
      {antes}
      {x ? (
        <div className="cz-grp mt-3">
          <FilasCirugia
            planeada={conCodigo(c.procedimiento_cie9, c.procedimiento)}
            realizada={
              x.fue_la_planeada
                ? null
                : conCodigo(x.procedimiento_realizado_cie9, x.procedimiento_realizado)
            }
          />
          <Fila
            k="Complicaciones"
            v={x.complicaciones ? (x.complicaciones_texto ?? "Sí") : "Sin complicaciones"}
          />
          <Fila k="Sangrado" v={`${x.sangrado_ml ?? 0} ml`} />
          <Fila k="Entró y salió" v={`${hora(x.entrada, c.zona)} a ${hora(x.salida, c.zona)}`} />
          <Fila k="Tipo de herida" v={HERIDAS.find((h) => h.clave === x.herida)?.texto ?? "—"} />
          {x.sale ? (
            <Fila
              k="Cómo sale"
              v={[SALIDAS_OPERADO.find((o) => o.clave === x.sale?.salida)?.texto, x.sale.motivo]
                .filter(Boolean)
                .join(" · ")}
            />
          ) : null}
          {x.material.length ? (
            <Fila
              k="Material usado"
              v={x.material.map((m) => `${m.descripcion} × ${m.cantidad}`).join(" · ")}
            />
          ) : null}
        </div>
      ) : null}
      {s ? (
        <div className="cz-grp mt-3">
          <Fila k="Causa" v={s.causa_texto} />
          {s.que_falta ? <Fila k="Lo que falta" v={s.que_falta} /> : null}
          {s.detalle ? <Fila k="Nota" v={s.detalle} /> : null}
          {s.salio_en ? (
            <Fila k="Ya no espera fecha" v="El paciente egresó" />
          ) : s.tipo === "suspendida" ? (
            <Fila
              k="Reprogramada"
              v={
                s.operada_el
                  ? `No: se operó de urgencia el ${fechaDiaMes(s.operada_el)}`
                  : s.resuelta
                    ? "Sí"
                    : "Todavía no"
              }
            />
          ) : null}
        </div>
      ) : null}
      {despues}
    </div>
  );
}
