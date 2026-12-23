"use client";

import { useRouter } from "next/navigation";
import { useId, useState, useTransition } from "react";
import { Aviso, Boton, Icono, clasesBoton } from "@/componentes/ui";
import { EnlaceTransicion } from "@/componentes/ui/navegacion-transicion";
import type { CierreBd } from "@/lib/datos/quirofano/cierre";
import { COMPLEMENTO_MAX } from "@/lib/dominio/censo/diagnostico";
import { errorComplemento } from "@/lib/dominio/complemento";
import {
  DESTINOS,
  FALTA_INGRESAR,
  SIN_INGRESO,
  type Destino,
  type EstadoCierre,
} from "@/lib/dominio/quirofano/cierre";
import { fallaDeAccionCallada } from "@/lib/navegacion/acciones";
import { cambiarDestinoAccion } from "@/lib/servidor/quirofano/cierre";
import { Pregunta } from "./Pregunta";
import "./cierre.css";

const NO_SE_PUDO = "No se pudo guardar. Vuelve a intentarlo.";

const horaDe = (iso: string, zona: string) =>
  new Intl.DateTimeFormat("es-MX", {
    timeZone: zona,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(new Date(iso));

/** La ficha del internamiento en la bitácora. */
const rutaCenso = (estanciaId: string) => `/censo?paciente=${estanciaId}`;

/**
 * «¿A dónde va?» del operado de consulta externa (Ángel, 23-dic; maqueta «Ingreso tras la cirugía»):
 * viene contestado según la solicitud. Si se queda, cómo (en evolución o prealta); si falleció, la
 * hora, que nunca viene puesta.
 */
export function PreguntaDestino({
  valor: e,
  externa,
  marca,
  alCambiar,
}: {
  valor: EstadoCierre;
  externa: NonNullable<CierreBd["externa"]>;
  marca: (k: string) => boolean;
  alCambiar: (v: Partial<EstadoCierre>) => void;
}) {
  const idHora = useId();
  const pedida = externa.ruta === "con_ingreso" ? "interna" : externa.ruta ? "casa" : null;
  if (externa.situacion === "otro_servicio")
    return (
      <Aviso tono="info" titulo="Está internado en otro servicio" className="mt-4">
        No se crea otro ingreso aquí. La cirugía queda cerrada.
      </Aviso>
    );
  return (
    <Pregunta
      titulo="¿A dónde va?"
      nota={
        externa.sugerido && e.destino === externa.sugerido ? (
          <span className="cz-pre">según la solicitud</span>
        ) : undefined
      }
      pendiente={e.destino === null}
      falta={
        marca("a dónde va")
          ? "Falta decir a dónde va."
          : marca("hora de la defunción")
            ? "Falta la hora de la defunción."
            : null
      }
      id="destino"
    >
      <div className="cz-ml" role="group" aria-label="¿A dónde va?">
        {DESTINOS.map((o) => (
          <div key={o.clave} className="contents">
            <button
              type="button"
              className="cz-op"
              data-destino={o.clave}
              aria-pressed={e.destino === o.clave}
              onClick={() => alCambiar({ destino: o.clave })}
            >
              <span className="cz-ck" aria-hidden="true" />
              <span className="cz-dest">
                {o.texto}
                <small>{o.nota}</small>
              </span>
            </button>
            {o.clave === "interna" && e.destino === "interna" ? (
              <div className="cz-yn" role="group" aria-label="¿Cómo se queda?">
                {(
                  [
                    ["en_evolucion", "En evolución"],
                    ["prealta", "Prealta, 24 h"],
                  ] as const
                ).map(([v, t]) => (
                  <button
                    key={v}
                    type="button"
                    aria-pressed={e.como === v}
                    onClick={() => alCambiar({ como: v })}
                  >
                    {t}
                  </button>
                ))}
              </div>
            ) : null}
            {o.clave === "defuncion" && e.destino === "defuncion" ? (
              <div className="cz-grp">
                <label className="cz-set" htmlFor={idHora}>
                  <span className="cz-k">Hora de la defunción</span>
                  <input
                    id={idHora}
                    type="time"
                    className="cz-in cz-num cz-hora"
                    value={e.horaDefuncion}
                    onChange={(ev) => alCambiar({ horaDefuncion: ev.target.value.slice(0, 5) })}
                  />
                </label>
              </div>
            ) : null}
          </div>
        ))}
      </div>
      {pedida && e.destino && e.destino !== pedida && e.destino !== "defuncion" ? (
        <p className="cz-nota">
          La solicitud decía «{pedida === "interna" ? "con ingreso" : "ambulatoria"}».
        </p>
      ) : null}
    </Pregunta>
  );
}

function Fila({ k, v }: { k: string; v: string }) {
  return (
    <div className="cz-set">
      <span className="cz-k text-texto-secundario">{k}</span>
      <span className="min-w-0 text-right [overflow-wrap:anywhere]">{v}</span>
    </div>
  );
}

/**
 * Cómo quedó su ingreso, con la cirugía ya cerrada: dónde está, lo que falta y cambiarlo si se quedó
 * o se fue. «Falta ingresarlo» pide solo lo que falte y reintenta.
 */
export function DestinoRegistrado({ c }: { c: CierreBd }) {
  const x = c.externa;
  const router = useRouter();
  const [refrescando, iniciar] = useTransition();
  const [enviando, setEnviando] = useState<Destino | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tratante, setTratante] = useState<string | null>(null);
  const [complemento, setComplemento] = useState(x?.complemento ?? "");
  const idComplemento = useId();
  if (!x || (!x.destino && !x.resultado)) return null;

  async function mandar(destino: Destino) {
    setEnviando(destino);
    setError(null);
    const r = await cambiarDestinoAccion(c.cirugia_id, {
      destino,
      tratanteId: tratante,
      complemento: x?.resultado === "falta_complemento" ? complemento.trim() : null,
    }).catch(fallaDeAccionCallada);
    setEnviando(null);
    if (!r || !r.ok) return setError(r ? r.mensaje : NO_SE_PUDO);
    iniciar(() => router.refresh());
  }
  const ocupado = enviando !== null || refrescando;
  const cambiar = (destino: Destino, texto: string) => (
    <Boton
      variante="gris"
      tamano="grande"
      ancho="completo"
      disabled={ocupado}
      cargando={enviando === destino}
      onClick={() => void mandar(destino)}
    >
      {texto}
    </Boton>
  );
  const falla = error ? (
    <Aviso tono="error" anunciar="urgente">
      {error}
    </Aviso>
  ) : null;

  if (x.falta_ingresar) {
    const largo = complemento.trim().length;
    const malo =
      x.resultado === "falta_complemento" ? errorComplemento("cie10", complemento) : null;
    return (
      <section className="cz-destino" data-destino-registrado="falta" aria-label="Falta ingresarlo">
        <Aviso tono="atencion" titulo="Falta ingresarlo">
          {FALTA_INGRESAR[x.resultado!]}
        </Aviso>
        {x.resultado === "falta_tratante" ? (
          <div className="cz-quick" role="group" aria-label="Médico tratante">
            {x.tratantes.map((t) => (
              <button
                key={t.id}
                type="button"
                aria-pressed={tratante === t.id}
                onClick={() => setTratante(t.id)}
              >
                {t.nombre}
              </button>
            ))}
          </div>
        ) : null}
        {x.resultado === "falta_complemento" ? (
          <div className="flex flex-col gap-1.5">
            <label htmlFor={idComplemento} className="px-1 text-pie text-texto-secundario">
              Complemento de {c.diagnostico_cie10}
            </label>
            {/* Sin tope al teclear: el que ya venía largo se ve entero y se acorta a mano. */}
            <textarea
              id={idComplemento}
              className="cz-ta [field-sizing:content]"
              value={complemento}
              onChange={(ev) => setComplemento(ev.target.value)}
            />
            <p
              className={
                largo > COMPLEMENTO_MAX
                  ? "px-1 text-pie font-semibold text-rojo-texto"
                  : "px-1 text-pie text-texto-secundario"
              }
              aria-live="polite"
            >
              {largo} de {COMPLEMENTO_MAX} letras
              {largo > COMPLEMENTO_MAX ? `. Sobran ${largo - COMPLEMENTO_MAX}.` : ""}
            </p>
          </div>
        ) : null}
        {falla}
        {x.resultado === "falta_dato" ? null : (
          <Boton
            variante="relleno"
            tamano="grande"
            ancho="completo"
            disabled={ocupado || (x.resultado === "falta_tratante" && !tratante) || malo !== null}
            cargando={enviando === "interna" || enviando === "defuncion"}
            onClick={() => void mandar(x.destino === "defuncion" ? "defuncion" : "interna")}
          >
            {x.resultado === "error" ? "Reintentar" : "Ingresarlo"}
          </Boton>
        )}
        {x.destino === "interna" ? cambiar("casa", "No se quedó, se fue a casa") : null}
      </section>
    );
  }

  const dentro = !!c.estancia_id && !x.retirado;
  return (
    <section
      className="cz-destino"
      data-destino-registrado={x.resultado ?? x.destino ?? ""}
      aria-label="A dónde fue"
    >
      {x.destino === "defuncion" && dentro ? (
        <Aviso tono="info" titulo="Defunción registrada">
          {x.defuncion_en ? `A las ${horaDe(x.defuncion_en, c.zona)}. ` : ""}Ya cuenta como egreso
          del servicio.
        </Aviso>
      ) : x.destino === "interna" && dentro ? (
        <>
          <div className="cz-grp">
            <div className="cz-set">
              <span className="cz-mi" aria-hidden="true">
                <Icono nombre="cheque" tamano={16} />
              </span>
              <span className="cz-k font-semibold">Ya está en la bitácora</span>
            </div>
            <Fila k="Lugar" v={c.cama ? `Cama ${c.cama}` : "Recuperación, espera cama"} />
            {x.desde ? <Fila k="Desde" v={horaDe(x.desde, c.zona)} /> : null}
            <Fila k="Médico tratante" v={x.tratante ?? "Por elegir"} />
            <Fila
              k="Por completar en Piso"
              v={
                x.faltan.length === 0
                  ? "Nada"
                  : x.faltan.length === 1
                    ? "1 dato"
                    : `${x.faltan.length} datos`
              }
            />
          </div>
          {falla}
          <EnlaceTransicion
            href={rutaCenso(c.estancia_id!)}
            transicion="avanzar"
            className={clasesBoton({ variante: "relleno", tamano: "grande", ancho: "completo" })}
          >
            Ver en la bitácora
          </EnlaceTransicion>
          {x.puede_retirar && !x.tocado ? cambiar("casa", "No se quedó, se fue a casa") : null}
        </>
      ) : x.resultado === "ligado" ? (
        <Aviso tono="exito" titulo="Ya estaba internado">
          La cirugía quedó en su mismo ingreso{c.cama ? `, cama ${c.cama}` : ""}.
        </Aviso>
      ) : x.destino === "casa" ? (
        <>
          <Aviso tono="info" titulo="Se fue a casa">
            No generó ingreso.
          </Aviso>
          {falla}
          {cambiar("interna", "Se quedó internado")}
        </>
      ) : (
        <>
          <Aviso tono="info" titulo="Sin ingreso nuevo">
            {x.retirado
              ? "El jefe retiró su ingreso en Piso."
              : ((x.resultado && SIN_INGRESO[x.resultado]) ?? "No tiene ingreso en la bitácora.")}
          </Aviso>
          {falla}
          {x.retirado || x.resultado === "retirado" || x.resultado === "otro_servicio"
            ? cambiar(x.destino ?? "interna", "Ingresarlo aquí")
            : null}
        </>
      )}
    </section>
  );
}
