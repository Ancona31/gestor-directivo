import { Icono } from "@/componentes/ui";
import type { ProximoPorProgramar } from "@/lib/material/proveedor";
import { Pieza } from "./piezas";

/** Lo que todavía no tiene fecha: solo para que lo sepa. No hay nada que contestar. */
export function Proximos({ lista }: { lista: ProximoPorProgramar[] }) {
  return (
    <section className="prv-col" aria-label="Próximos por programar">
      <h2 className="prv-titulo">Próximos por programar</h2>
      <p className="prv-sub">Puede haber cambios en el material.</p>
      {lista.length === 0 ? <p className="prv-vacio">Nada por ahora.</p> : null}
      <ul role="list" className="prv-proximos">
        {lista.map((p) => (
          <li key={p.id} className="prv-tarjeta">
            <span className="prv-proximo-t">
              <b>{p.paciente}</b>
              <span className="mto-est" data-tono="gris">
                <Icono nombre="calendario" tamano={12} grosor={2.2} />
                Sin fecha
              </span>
            </span>
            <small>{[p.diagnostico, p.medico].filter(Boolean).join(" · ")}</small>
            <p>{p.texto}</p>
            <details>
              <summary>Ver material</summary>
              {p.opciones.map((o) => (
                <div key={o.id} className="prv-previa">
                  <h3>{p.opciones.length > 1 ? `Opción ${o.orden}: ${o.nombre}` : o.nombre}</h3>
                  {o.renglones.map((r) => (
                    <div key={r.id} className="prv-fila">
                      <Pieza r={r} />
                    </div>
                  ))}
                </div>
              ))}
              {p.observaciones ? (
                <p className="prv-obs">
                  <small>Observaciones</small>
                  {p.observaciones}
                </p>
              ) : null}
            </details>
          </li>
        ))}
      </ul>
    </section>
  );
}
