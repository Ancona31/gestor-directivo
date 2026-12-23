"use client";

import { useState } from "react";
import { Boton, ControlSegmentado } from "@/componentes/ui";
import type { PaginaDelProveedor } from "@/lib/datos/material/proveedor";
import { plural } from "@/lib/material/contratos";
import {
  lunesDe,
  mayuscula,
  diaLargo,
  sumarDias,
  type SolicitudDelProveedor,
} from "@/lib/material/proveedor";

/** Todo lo que le están pidiendo con fecha, sumado (todas las opciones). */
export function Concentrado({
  dia,
  solicitudes,
  concentrado,
}: {
  dia: PaginaDelProveedor["dia"];
  solicitudes: SolicitudDelProveedor[];
  concentrado: PaginaDelProveedor["concentrado"];
}) {
  const [rango, setRango] = useState<"semana" | "mes">("semana");
  const hasta = rango === "semana" ? sumarDias(lunesDe(dia.hoy), 6) : dia.tope;
  const lista = concentrado[rango];
  const cirugias = solicitudes.filter((s) => s.fecha <= hasta).length;
  return (
    <section className="prv-col prv-cc" aria-label="Concentrado de material">
      <div className="prv-cc-h">
        <h2 className="prv-titulo">Concentrado de material</h2>
        <div className="prv-cc-c" data-no-imprimir="">
          <ControlSegmentado
            etiqueta="Periodo"
            opciones={[
              { valor: "semana", etiqueta: "Esta semana" },
              { valor: "mes", etiqueta: "Hasta un mes" },
            ]}
            valor={rango}
            alCambiar={(v) => setRango(v === "mes" ? "mes" : "semana")}
          />
          <Boton variante="gris" tamano="compacto" icono="imprimir" onClick={() => window.print()}>
            Imprimir
          </Boton>
        </div>
      </div>
      <p className="prv-sub">
        {plural(cirugias, "cirugía", "cirugías")} con fecha. Suma todas las opciones.
        <span className="prv-solo-papel">
          {" "}
          {mayuscula(diaLargo(dia.hoy))} al {diaLargo(hasta)}.
        </span>
      </p>
      <div className="prv-tarjeta prv-tabla">
        {lista.length ? (
          <table>
            <thead>
              <tr>
                <th scope="col">Pieza</th>
                <th scope="col">Medidas</th>
                <th scope="col">Total</th>
              </tr>
            </thead>
            <tbody>
              {lista.map((r) => (
                <tr key={r.id}>
                  <td>
                    <b>{r.nombre}</b>
                    <small>{r.claves.join(" · ")}</small>
                  </td>
                  <td>
                    {r.complementos.length
                      ? r.complementos.map((c) => <div key={c}>{c}</div>)
                      : r.tipo === "juego"
                        ? "Todas"
                        : "—"}
                  </td>
                  <td>
                    {r.cantidad ? <b>{r.cantidad}</b> : null}
                    {r.sinNumero ? (
                      <small className="prv-sin">
                        {r.cantidad ? "+ " : ""}
                        {r.sinNumero} sin número
                      </small>
                    ) : null}
                    <small>{plural(r.cirugias, "cirugía", "cirugías")}</small>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p className="prv-vacio">Nada en este periodo.</p>
        )}
      </div>
    </section>
  );
}
