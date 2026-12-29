"use client";

import { useEffect, useState } from "react";
import { Boton, Esqueleto } from "@/componentes/ui";
import { HojaMaterialUsado, InsigniaFaltaUsado } from "@/componentes/material";
import { SIN_CONEXION } from "@/componentes/material/fuentes";
import {
  textoDeFalta,
  textoDeUsada,
  type MaterialUsadoVista,
  type PiezaRegistrada,
} from "@/lib/material/usado";
import { claveCompleta } from "@/lib/material/terminaciones";
import { siFallaLaAccion } from "@/lib/navegacion/acciones";
import { leerMaterialUsado } from "./acciones";
import { fuentesDeUsado } from "./fuentes";

/** Lee el material usado de una cirugía (null mientras llega). */
export function useMaterialUsado(cirugiaId: string, inicial: MaterialUsadoVista | null = null) {
  const [vista, setVista] = useState(inicial);
  const [error, setError] = useState<string | null>(null);
  const [vez, setVez] = useState(0);
  const lee = !inicial || vez > 0;
  useEffect(() => {
    if (!lee) return;
    let vivo = true;
    void leerMaterialUsado(cirugiaId)
      .catch(siFallaLaAccion(SIN_CONEXION))
      .then((r) => {
        if (!vivo) return;
        setError(r.ok ? null : r.error);
        if (r.ok) setVista(r.valor);
      });
    return () => {
      vivo = false;
    };
  }, [cirugiaId, lee, vez]);
  return { vista, error, setVista, releer: () => setVez((n) => n + 1) };
}

/**
 * «Material usado» de una cirugía ya cerrada: lo anotado, lo que falta con «Completarlo», y «Cambiar».
 * Lo mismo en el cierre recién guardado, en su página y en la ficha de Mi servicio. No sale si no se
 * pidió material ni se anotó nada.
 */
export function MaterialUsadoDe({
  cirugiaId,
  vista: inicial = null,
  pedidoEscrito,
  alGuardar,
}: {
  cirugiaId: string;
  /** Si quien lo usa ya lo leyó. */
  vista?: MaterialUsadoVista | null;
  /** Lo que se pidió solo en texto («DHS»). */
  pedidoEscrito?: string | null;
  alGuardar?: () => void;
}) {
  const { vista, error, setVista, releer } = useMaterialUsado(cirugiaId, inicial);
  const [abierta, setAbierta] = useState(false);
  if (!vista)
    return error ? (
      <div className="mto">
        <p className="mto-error" role="alert">
          {error}
        </p>
        <Boton variante="gris" tamano="compacto" onClick={releer}>
          Reintentar
        </Boton>
      </div>
    ) : (
      <Esqueleto forma="bloque" className="h-14 w-full" />
    );
  const falta = vista.falta.length > 0;
  if (!falta && vista.version === null) return null;
  return (
    <div className="mto">
      <section
        className="mto-tarjeta"
        aria-label="Material usado"
        data-material-usado-de={cirugiaId}
        data-falta={falta || undefined}
      >
        <header>
          {falta ? <InsigniaFaltaUsado grande /> : <b className="mto-usado-t">Material usado</b>}
          <span className="mto-acciones">
            <Boton
              tamano="compacto"
              variante={falta ? "primario" : "gris"}
              onClick={() => setAbierta(true)}
            >
              {falta ? "Completarlo" : "Cambiar"}
            </Boton>
          </span>
        </header>
        {falta ? <p className="mto-mini">{textoDeFalta(vista.falta)}</p> : null}
        {vista.noSeUso ? (
          <p className="mto-mini">No se usó ningún implante.</p>
        ) : vista.renglones.length ? (
          <ul role="list" className="mto-usadas">
            {vista.renglones.map((r) => (
              <Usada key={`${claveCompleta(r)}|${r.medida}`} r={r} />
            ))}
          </ul>
        ) : null}
      </section>
      <HojaMaterialUsado
        abierto={abierta}
        alCerrar={() => setAbierta(false)}
        vista={vista}
        fuentes={fuentesDeUsado(cirugiaId)}
        pedidoEscrito={pedidoEscrito}
        alGuardado={(v) => {
          setVista(v);
          setAbierta(false);
          alGuardar?.();
        }}
      />
    </div>
  );
}

function Usada({ r }: { r: PiezaRegistrada }) {
  const medidas = textoDeUsada(r);
  return (
    <li>
      <span className="mto-cr">
        {r.nombre}
        {r.terminacion ? <small>{claveCompleta(r)}</small> : null}
        {medidas ? (
          <small>{medidas}</small>
        ) : r.pide ? (
          <span className="mto-falta block">
            {r.pide === "mm" ? "Falta la longitud" : "Faltan los orificios"}
          </span>
        ) : null}
      </span>
      <b>{r.cantidad ?? "—"}</b>
    </li>
  );
}
