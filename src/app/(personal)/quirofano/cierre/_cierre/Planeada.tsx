"use client";

import { useId, useLayoutEffect, useRef, useState } from "react";

/**
 * La cirugía planeada, a la vista dentro de «¿Se hizo la cirugía planeada?» (Ángel, 18-dic: «si el
 * médico que está completando no sabe qué cirugía fue la planeada, ¿cómo va a contestar?»). Un
 * recuadro de lista de ajustes: «Planeada», el procedimiento con su código (en negritas) y el
 * diagnóstico con el suyo (en gris). Cada texto ocupa a lo más dos renglones; si no cabe, termina en
 * «…» y «Ver todo» lo abre ahí mismo (y «Ver menos» lo cierra). El texto completo siempre está en la
 * página: el recorte es solo visual, los lectores de pantalla lo leen entero.
 */
export function TarjetaPlaneada({
  procedimiento,
  diagnostico,
}: {
  /** «79.32 · RAFI de radio distal derecho con placa volar» (ya con su código). */
  procedimiento: string;
  /** «Dx S52.5 · Fractura de radio distal derecho», o vacío si no hay. */
  diagnostico: string;
}) {
  const id = useId();
  const refTextos = useRef<HTMLDivElement>(null);
  const [abierta, setAbierta] = useState(false);
  const [desborda, setDesborda] = useState(false);

  // ¿Algún texto pasa de dos renglones? Se mide con el recorte puesto (cerrada) y se vuelve a medir
  // al cambiar el ancho (girar el teléfono, abrir la barra lateral).
  useLayoutEffect(() => {
    const caja = refTextos.current;
    if (!caja || abierta) return;
    const medir = () =>
      setDesborda(
        [...caja.querySelectorAll<HTMLElement>("[data-recorte]")].some(
          (el) => el.scrollHeight > el.clientHeight + 1,
        ),
      );
    medir();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(medir);
    ro.observe(caja);
    return () => ro.disconnect();
  }, [abierta, procedimiento, diagnostico]);

  return (
    <div className="cz-grp cz-plan" data-planeada="">
      <div className="cz-plan-in" id={id} ref={refTextos} data-abierta={abierta ? "" : undefined}>
        <span className="cz-plan-k">Planeada</span>
        <p className="cz-plan-p" data-recorte="">
          <span data-procedimiento-planeado="">
            {procedimiento || "Sin procedimiento registrado"}
          </span>
        </p>
        {diagnostico ? (
          <p className="cz-plan-dx" data-recorte="">
            <span data-diagnostico-planeado="">{diagnostico}</span>
          </p>
        ) : null}
      </div>
      {desborda || abierta ? (
        <button
          type="button"
          className="cz-plan-ver"
          aria-expanded={abierta}
          aria-controls={id}
          onClick={() => setAbierta((v) => !v)}
        >
          {abierta ? "Ver menos" : "Ver todo"}
        </button>
      ) : null}
    </div>
  );
}

/**
 * Qué cirugía quedó registrada, en renglones de lista: si fue la planeada, un renglón «Cirugía»;
 * si se hizo otra, «Planeada» y «Realizada», cada una con su código y su complemento.
 */
export function FilasCirugia({
  planeada,
  realizada,
}: {
  /** La planeada, ya con su código. */
  planeada: string;
  /** Lo que se hizo, ya con su código; null si fue la planeada. */
  realizada: string | null;
}) {
  const filas: [string, string][] =
    realizada === null
      ? [["Cirugía", planeada || "—"]]
      : [
          ["Planeada", planeada || "—"],
          ["Realizada", realizada || "Otra"],
        ];
  return (
    <>
      {filas.map(([k, v]) => (
        <div className="cz-set cz-cx" key={k} data-cirugia-fila={k}>
          <span className="cz-cx-k">{k}</span>
          <span className="cz-cx-v">{v}</span>
        </div>
      ))}
    </>
  );
}
