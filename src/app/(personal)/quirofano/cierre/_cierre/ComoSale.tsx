"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Aviso, Boton, Icono } from "@/componentes/ui";
import type { CierreBd } from "@/lib/datos/quirofano/cierre";
import type { SalidaQueQuedo } from "@/lib/datos/quirofano/cierre-operaciones";
import {
  RAZONES_EVOLUCION,
  SALIDAS_OPERADO,
  faltaSale,
  motivoDeSalida,
  nombreDeLoQueFalta,
  type ComoSale as ValorComoSale,
} from "@/lib/dominio/quirofano/cierre";
import { quienYCuando } from "@/lib/dominio/guardado";
import { SIN_SABER_SI_SE_GUARDO } from "@/lib/dominio/quirofano/sin-respuesta";
import { fallaDeAccionCallada } from "@/lib/navegacion/acciones";
import { comoSaleAccion } from "@/lib/servidor/quirofano/cierre";
import { Pregunta } from "./Pregunta";
import {
  BloqueResultado,
  ReintentarResultado,
  renglonResultado,
  useResultadoPosquirurgico,
  type DesenlaceResultado,
} from "./ResultadoPosquirurgico";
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

/** «Lo dijo Ana López · 10:42, hace 2 min». */
function textoDeOtra(otra: NonNullable<SalidaQueQuedo["otra"]>, zona: string): string {
  const { por, en } = otra;
  const quien = por ? (por.tu ? "Lo dijiste tú" : `Lo dijo ${por.nombre}`) : null;
  return [quien, quienYCuando({ por: null, en }, zona)].filter(Boolean).join(" · ");
}

/**
 * Cirugía ya cerrada de un internado sin salida del operado (las que se cerraron antes de que el
 * cierre lo preguntara): solo «¿Cómo sale?» y Guardar. Se guarda como la salida del operado de Piso
 * (`app.fn_como_sale`), a nombre de quien la llena; Piso ya no la pide. Si otra persona ya dijo otra
 * cosa, queda la suya y aquí se dice cuál, de quién y cuándo.
 */
export function ComoSale({
  c,
  nombre,
  pendiente,
}: {
  c: CierreBd;
  nombre: string | null;
  /** Le falta la salida. Ya dicha no se pinta nada, salvo el aviso de que quedó la de otra persona. */
  pendiente: boolean;
}) {
  const router = useRouter();
  const [, iniciar] = useTransition();
  const [e, setE] = useState<ValorComoSale>({ sale: null, razon: null, razonTexto: "" });
  const [intento, setIntento] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [listo, setListo] = useState<{
    sale: string;
    motivo: string | null;
    /** «Lo dijo Ana López · 10:42, hace 2 min», si quedó otra cosa y no lo que se mandó. */
    otra: string | null;
    resultado: DesenlaceResultado;
  } | null>(null);
  const resultado = useResultadoPosquirurgico();
  const falta = faltaSale(e);

  async function guardar() {
    if (falta) {
      setIntento(true);
      return;
    }
    setGuardando(true);
    setError(null);
    const r = await comoSaleAccion(c.cirugia_id, e).catch(fallaDeAccionCallada);
    if (!r || !r.ok) {
      setGuardando(false);
      return setError(r ? r.mensaje : SIN_SABER_SI_SE_GUARDO);
    }
    // 1129: el resultado posquirúrgico, después de la salida y sin deshacerla.
    const d = await resultado.guardar(c.cirugia_id);
    setGuardando(false);
    setListo({
      sale: r.sale,
      motivo: r.motivo,
      otra: r.otra && textoDeOtra(r.otra, c.zona),
      resultado: d,
    });
    // Si las fotos fallaron, sin refrescar: el aviso y «Reintentar las fotos» se quedan a la vista.
    if (d.tipo !== "fallo") iniciar(() => router.refresh());
  }

  if (!pendiente && !listo?.otra) return null;

  if (listo) {
    const rr = renglonResultado(listo.resultado);
    const texto = (sale: string | null) =>
      SALIDAS_OPERADO.find((o) => o.clave === sale)?.texto ?? sale;
    const quedo = [texto(listo.sale), listo.motivo].filter(Boolean).join(" · ");
    return (
      <>
        {listo.otra ? (
          <Aviso
            tono="atencion"
            className="mt-3"
            anunciar="urgente"
            titulo={`Ya estaba dicho: ${quedo}`}
          >
            <p>{listo.otra}</p>
            <p>
              Lo tuyo no se guardó: {[texto(e.sale), motivoDeSalida(e)].filter(Boolean).join(" · ")}
            </p>
          </Aviso>
        ) : null}
        <div className="cz-grp mt-3" data-como-sale-listo="">
          {listo.otra ? null : (
            <div className="cz-set">
              <span className="cz-mi" aria-hidden="true">
                <Icono nombre="cheque" tamano={16} />
              </span>
              <span className="cz-k">
                Sale: {texto(listo.sale)}
                <small>{listo.motivo ?? "Queda registrado en Piso"}</small>
              </span>
            </div>
          )}
          <div className="cz-set" data-resultado-listo={listo.resultado.tipo}>
            <span className="cz-mi" data-tono={rr.icono === "error" ? "rojo" : undefined}>
              <Icono nombre={rr.icono} tamano={16} />
            </span>
            <span className="cz-k">
              {rr.texto}
              {rr.detalle ? <small>{rr.detalle}</small> : null}
            </span>
          </div>
        </div>
        <ReintentarResultado
          r={resultado}
          desenlace={listo.resultado}
          alTerminar={(d) => {
            setListo((x) => (x ? { ...x, resultado: d } : x));
            if (d.tipo !== "fallo") iniciar(() => router.refresh());
          }}
          cirugiaId={c.cirugia_id}
        />
      </>
    );
  }

  return (
    <div data-como-sale="">
      <BloqueResultado r={resultado} />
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
            ? `Falta: ${nombreDeLoQueFalta(falta)}`
            : nombre
              ? `Queda a nombre de ${nombre}`
              : "Queda a tu nombre"}
        </small>
      </footer>
    </div>
  );
}
