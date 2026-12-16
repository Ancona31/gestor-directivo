"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Boton, Icono } from "@/componentes/ui";
import type { CierreBd } from "@/lib/datos/quirofano/cierre";
import {
  RAZONES_EVOLUCION,
  SALIDAS_OPERADO,
  faltaSale,
  type ComoSale as ValorComoSale,
} from "@/lib/dominio/quirofano/cierre";
import { fallaDeAccionCallada } from "@/lib/navegacion/acciones";
import { comoSaleAccion } from "@/lib/servidor/quirofano/cierre";
import { Pregunta } from "./Pregunta";
import "./cierre.css";

/**
 * «¿Cómo sale?» del internado (el jefe, 15-dic: lo decide quien operó, en Quirófano, no Piso): alta,
 * prealta o en evolución; en evolución, por qué (las razones de Piso y «Por petición del médico de
 * base», con su razón escrita). Las mismas preguntas en el cierre y en una cirugía ya cerrada que se
 * quedó sin salida del operado.
 */
export function PreguntasSale({
  valor: e,
  marca,
  alCambiar,
}: {
  valor: ValorComoSale;
  /** Lo que falta, ya marcado en rojo (solo tras intentar guardar). */
  marca: ReturnType<typeof faltaSale>;
  alCambiar: (v: Partial<ValorComoSale>) => void;
}) {
  return (
    <>
      <Pregunta
        titulo="¿Cómo sale?"
        pendiente={e.sale === null}
        falta={marca === "cómo sale" ? "Falta decir cómo sale." : null}
        id="sale"
      >
        <div className="cz-yn cz-3" role="group" aria-label="¿Cómo sale?">
          {SALIDAS_OPERADO.map((o) => (
            <button
              key={o.clave}
              type="button"
              aria-pressed={e.sale === o.clave}
              onClick={() => alCambiar({ sale: o.clave })}
            >
              {o.texto}
              <small>{o.nota}</small>
            </button>
          ))}
        </div>
      </Pregunta>
      {e.sale === "en_evolucion" ? (
        <Pregunta
          titulo="¿Por qué sigue en evolución?"
          pendiente={e.razon === null || (e.razon === "peticion_base" && !e.razonTexto.trim())}
          falta={
            marca === "por qué sigue en evolución"
              ? e.razon === "peticion_base"
                ? "Escribe la razón del médico de base."
                : "Falta decir por qué."
              : null
          }
          id="razon"
        >
          <div className="cz-ml" role="group" aria-label="¿Por qué sigue en evolución?">
            {RAZONES_EVOLUCION.map((r) => (
              <button
                key={r.clave}
                type="button"
                className="cz-op"
                aria-pressed={e.razon === r.clave}
                onClick={() => alCambiar({ razon: r.clave })}
              >
                <span className="cz-ck" aria-hidden="true" />
                {r.texto}
              </button>
            ))}
          </div>
          {e.razon === "peticion_base" ? (
            <div className="cz-grp mt-2">
              <div className="cz-set">
                <input
                  className="cz-in"
                  value={e.razonTexto}
                  maxLength={250}
                  autoFocus
                  placeholder="La razón, en pocas palabras"
                  aria-label="Razón del médico de base"
                  onChange={(ev) => alCambiar({ razonTexto: ev.target.value })}
                />
              </div>
            </div>
          ) : null}
        </Pregunta>
      ) : null}
    </>
  );
}

/**
 * Cirugía ya cerrada de un internado sin salida del operado (las que se cerraron antes de que el
 * cierre lo preguntara): solo «¿Cómo sale?» y Guardar. Se guarda con la salida del operado de Piso
 * (`app.fn_salida_operado`), a nombre de quien la llena; Piso ya no la pide.
 */
export function ComoSale({ c, nombre }: { c: CierreBd; nombre: string | null }) {
  const router = useRouter();
  const [, iniciar] = useTransition();
  const [e, setE] = useState<ValorComoSale>({ sale: null, razon: null, razonTexto: "" });
  const [intento, setIntento] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [listo, setListo] = useState<{ sale: string; motivo: string | null } | null>(null);
  const falta = faltaSale(e);

  async function guardar() {
    if (falta) {
      setIntento(true);
      return;
    }
    setGuardando(true);
    setError(null);
    const r = await comoSaleAccion(c.cirugia_id, e).catch(fallaDeAccionCallada);
    setGuardando(false);
    if (!r) return setError("No se pudo guardar. Vuelve a intentarlo.");
    if (!r.ok) return setError(r.mensaje);
    setListo({ sale: r.sale, motivo: r.motivo });
    iniciar(() => router.refresh());
  }

  if (listo)
    return (
      <div className="cz-grp mt-3" data-como-sale-listo="">
        <div className="cz-set">
          <span className="cz-mi" aria-hidden="true">
            <Icono nombre="cheque" tamano={16} />
          </span>
          <span className="cz-k">
            Sale: {SALIDAS_OPERADO.find((o) => o.clave === listo.sale)?.texto ?? listo.sale}
            <small>{listo.motivo ?? "Queda registrado en Piso"}</small>
          </span>
        </div>
      </div>
    );

  return (
    <div data-como-sale="">
      <PreguntasSale
        valor={e}
        marca={intento ? falta : null}
        alCambiar={(v) => {
          setError(null);
          setE((x) => ({ ...x, ...v }));
        }}
      />
      <footer className="cz-g">
        {error ? (
          <p className="cz-qf mb-2" role="alert">
            <Icono nombre="error" tamano={15} />
            {error}
          </p>
        ) : null}
        <Boton
          variante="relleno"
          tamano="grande"
          ancho="completo"
          disabled={guardando}
          cargando={guardando}
          onClick={() => void guardar()}
        >
          Guardar
        </Boton>
        <small>
          {intento && falta
            ? `Falta: ${falta}`
            : nombre
              ? `Queda a nombre de ${nombre}`
              : "Queda a tu nombre"}
        </small>
      </footer>
    </div>
  );
}
