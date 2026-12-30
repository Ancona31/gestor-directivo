"use client";

import { useState, useTransition, type ReactNode } from "react";
import {
  MaterialEnRequisitos,
  type PedirEnRequisitos,
} from "@/app/(personal)/_material/MaterialEnRequisitos";
import { BurbujaIcono, Icono, clases } from "@/componentes/ui";
import {
  protocoloTras,
  requisitosDe,
  textoFaltaParaApartar,
  type Requisito,
} from "@/lib/dominio/quirofano/mesa/configuracion";
import { textoDonadores } from "@/lib/dominio/censo/donadores";
import type { ProtocoloMesa, RefCirugia } from "@/lib/dominio/quirofano/mesa/tipos";
import { noSabemosSi } from "@/lib/dominio/quirofano/mesa/textos";
import { textosDeRequisito, vistoAlPalomear } from "@/lib/dominio/quirofano/mesa/choque-requisito";
import { useChoque } from "../../useChoque";
import { siFallaLaAccion } from "@/lib/navegacion/acciones";
import { palomearRequisitosAccion } from "@/lib/servidor/quirofano/mesa/configuracion";
import "./requisitos.css";

export interface PropsRequisitosCirugia {
  /**
   * La cirugía (en el contrato P0 se llamaba `ref`; React 19 trata `ref` como referencia del DOM y
   * el compilador no deja leerla al pintar: se renombró, ver «CAMBIOS AL CONTRATO · P5»).
   */
  cirugia: RefCirugia;
  protocolo: ProtocoloMesa;
  /**
   * Versión de la cirugía en la cola o la ficha (contrato §3.8). No se manda al palomear: cada
   * palomita es independiente y la base guarda los requisitos aparte de la cirugía.
   */
  version: number;
  /** Una línea para la cola: las palomitas como pastillas. Sin él, la lista de la ficha. */
  compacto?: boolean;
  /**
   * Qué puede palomear quien mira (`edicionRequisitos` de `dominio/quirofano/mesa/configuracion`):
   * el protocolo, solo el servicio dueño en pendientes sin Piso; los donadores, el dueño o el
   * moderador. Sin él, solo se lee. La base lo vuelve a decidir.
   */
  edicion?: { protocolo: boolean; donadores: boolean };
  /**
   * La cirugía es del servicio de quien mira: su material se lee de su pedido en Argus. Sin esto (la de
   * otro servicio), el renglón dice lo que dice su protocolo. `marca` cambia al leerse de nuevo la mesa.
   * Con `pedir`, la jefatura pide desde aquí el material que falte.
   */
  propia?: { paciente: string; marca: string; pedir?: PedirEnRequisitos };
  /** Para la hora de «quién y cuándo», si otra persona ya lo cambió. */
  zona: string;
  /** El protocolo ya guardado (para que la cola o la ficha se pongan al día sin recargar). */
  alCambiar?(protocolo: ProtocoloMesa): void;
}

type Cambio = { vpo?: boolean; vpa?: boolean; labs?: boolean; donadores?: 0 | 1 | 2 };

/**
 * Requisitos de una cirugía de la mesa (mesa-decisiones §6): valoración preoperatoria, de anestesia y
 * laboratorios (los tres sin los que no se aparta), material (solo aviso) y la donación de
 * hemocomponentes (donadores 0 · 1 · 2; cumplida con 1; NO impide apartar ni cuenta para el
 * protocolo). Dice con claridad qué falta para poder apartar. Lo de Piso y de consulta externa se lee
 * de su origen (Piso no se toca desde aquí).
 */
export function RequisitosCirugia({
  cirugia,
  protocolo,
  version,
  compacto = false,
  edicion,
  propia,
  zona,
  alCambiar,
}: PropsRequisitosCirugia) {
  void version;
  const [p, setP] = useState(protocolo);
  const [error, setError] = useState<string | null>(null);
  const [guardando, iniciar] = useTransition();
  const { guardar, tarjeta } = useChoque(zona);
  // La cola o la ficha traen otro protocolo (tiempo real): manda el suyo.
  const [base, setBase] = useState(protocolo);
  if (base !== protocolo) {
    setBase(protocolo);
    setP(protocolo);
  }

  const lista = requisitosDe(cirugia, p);
  const falta = textoFaltaParaApartar(p);
  const porQueNo = falta?.startsWith("Falta")
    ? `Para apartar ${falta.replace(/^F/, "f")}`
    : `Todavía no se puede apartar: ${falta}`;
  const puedeProtocolo = !!edicion?.protocolo && p.editable;
  const puedeDonadores = !!edicion?.donadores;

  function palomear(cambio: Cambio) {
    const antes = p;
    const pintado = protocoloTras(p, cambio);
    setP(pintado);
    setError(null);
    iniciar(async () => {
      const r = await guardar({
        envio: [cirugia, cambio],
        visto: vistoAlPalomear(antes, cambio),
        lanzar: (visto, clave) =>
          palomearRequisitosAccion({ ref: cirugia, datos: cambio, visto, clave }).catch(
            siFallaLaAccion(() => ({
              ok: false as const,
              mensaje: noSabemosSi(),
              codigo: null,
              choque: null,
            })),
          ),
        textos: (d, visto) => textosDeRequisito(d, cambio, visto),
      });
      if (!r.ok && r.choque?.tipo === "cambio") {
        // Se dejó lo que puso la otra persona: se enseña eso.
        const { dato, ahora } = r.choque.datos[0];
        setP((x) => (x === pintado ? protocoloTras(antes, { [dato]: ahora } as Cambio) : x));
        alCambiar?.(antes);
        return;
      }
      if (!r.ok) {
        // Si mientras tanto se leyó la mesa, lo que se leyó manda.
        setP((x) => (x === pintado ? antes : x));
        setError(r.mensaje);
        // Otra persona lo cambió: se vuelve a leer, para que se vea lo de ahora.
        if (r.codigo === "conflicto") alCambiar?.(antes);
        return;
      }
      setP(r.protocolo);
      alCambiar?.(r.protocolo);
    });
  }

  const material = lista.find((r) => r.clave === "material");
  const renglonMaterial = (respaldo: ReactNode) =>
    propia && material && cirugia.tipo !== "pendiente" ? (
      <MaterialEnRequisitos
        key="material"
        destino={
          cirugia.tipo === "estancia" ? { estanciaId: cirugia.id } : { cirugiaId: cirugia.id }
        }
        paciente={propia.paciente}
        marca={propia.marca}
        respaldo={respaldo}
        pedir={propia.pedir}
      >
        <Ayuda r={material} />
      </MaterialEnRequisitos>
    ) : (
      respaldo
    );

  // Lo que cuenta Piso, junto a los de aquí: ninguno cambia al otro.
  const enPiso = textoDonadores(p.donadoresPiso);

  const estado = (
    <p
      className="rq-estado"
      data-listo={p.completo ? "" : undefined}
      role="status"
      aria-live="polite"
    >
      <Icono nombre={p.completo ? "exito" : "atencion"} tamano={16} grosor={2.2} />
      <span>{p.completo ? "Lista para apartar" : porQueNo}</span>
    </p>
  );

  if (compacto)
    return (
      <div className="rq rq-compacto" data-requisitos="" aria-busy={guardando || undefined}>
        <div className="rq-pastillas" role="group" aria-label="Requisitos">
          {lista
            .filter((r) => r.bloquea)
            .map((r) => (
              <Pastilla
                key={r.clave}
                r={r}
                editable={puedeProtocolo}
                alTocar={() => palomear({ [r.clave as "vpo"]: !r.cumplido })}
              />
            ))}
          <Donadores
            valor={p.donadores}
            editable={puedeDonadores}
            compacto
            alCambiar={(n) => palomear({ donadores: n as 0 | 1 | 2 })}
          />
        </div>
        {enPiso ? (
          <p className="rq-en-piso" data-donadores-piso="" data-tono={enPiso.tono}>
            En Piso · {enPiso.texto}
          </p>
        ) : null}
        {propia && (propia.pedir || p.material !== "no_requiere") ? (
          <ul className="rq-lista">{renglonMaterial(null)}</ul>
        ) : null}
        {p.completo ? null : <p className="rq-falta">{falta}</p>}
        {error ? (
          <p className="rq-error" role="alert">
            {error}
          </p>
        ) : null}
        {tarjeta}
      </div>
    );

  return (
    <section
      className="rq"
      aria-label="Requisitos"
      data-requisitos=""
      aria-busy={guardando || undefined}
    >
      {estado}
      <ul className="rq-lista">
        {lista.map((r) =>
          r.clave === "donacion" ? (
            <li key={r.clave} className="rq-fila" data-requisito={r.clave}>
              <Marca r={r} />
              <span className="rq-k">
                <b>{r.nombre}</b>
                <small>No impide apartar</small>
                {enPiso ? (
                  <small className="rq-en-piso" data-donadores-piso="" data-tono={enPiso.tono}>
                    En Piso · {enPiso.texto}
                  </small>
                ) : null}
              </span>
              <Ayuda r={r} />
              <Donadores
                valor={p.donadores}
                editable={puedeDonadores}
                alCambiar={(n) => palomear({ donadores: n as 0 | 1 | 2 })}
              />
            </li>
          ) : r.clave === "material" ? (
            renglonMaterial(
              <li key={r.clave} className="rq-fila" data-requisito={r.clave}>
                <Marca r={r} aviso />
                <span className="rq-k">
                  <b>{r.nombre}</b>
                  <small>
                    {p.material === "no_requiere"
                      ? "No pide"
                      : p.material === "confirmado"
                        ? "Confirmado"
                        : "Sin confirmar · no impide apartar"}
                  </small>
                </span>
                <Ayuda r={r} />
              </li>,
            )
          ) : (
            <li key={r.clave} className="rq-fila" data-requisito={r.clave}>
              {puedeProtocolo ? (
                <button
                  type="button"
                  role="checkbox"
                  aria-checked={r.cumplido === true}
                  className="rq-palomita"
                  onClick={() => palomear({ [r.clave as "vpo"]: !r.cumplido })}
                >
                  <Marca r={r} />
                  <span className="rq-k">
                    <b>{r.nombre}</b>
                  </span>
                </button>
              ) : (
                <>
                  <Marca r={r} />
                  <span className="rq-k">
                    <b>{r.nombre}</b>
                    <small>
                      {cirugia.tipo === "estancia"
                        ? "Se ve en Piso"
                        : cirugia.tipo === "cirugia"
                          ? "De la solicitud de consulta externa"
                          : "Lo palomea su servicio"}
                    </small>
                  </span>
                </>
              )}
              <Ayuda r={r} />
            </li>
          ),
        )}
      </ul>
      {error ? (
        <p className="rq-error" role="alert">
          {error}
        </p>
      ) : null}
      {tarjeta}
    </section>
  );
}

function Marca({ r, aviso = false }: { r: Requisito; aviso?: boolean }) {
  const tono =
    r.cumplido === true
      ? "si"
      : r.cumplido === null
        ? "nose"
        : aviso || !r.bloquea
          ? "aviso"
          : "no";
  return (
    <span className="rq-marca" data-tono={tono} aria-hidden="true">
      {r.cumplido === true ? (
        <Icono nombre="cheque" tamano={14} grosor={2.8} />
      ) : r.cumplido === null ? (
        <Icono nombre="menos" tamano={14} grosor={2.6} />
      ) : null}
    </span>
  );
}

function Ayuda({ r }: { r: Requisito }) {
  return (
    <BurbujaIcono titulo={r.nombre} texto={r.fuente} className="rq-ayuda">
      <Icono nombre="info" tamano={16} />
    </BurbujaIcono>
  );
}

function Pastilla({ r, editable, alTocar }: { r: Requisito; editable: boolean; alTocar(): void }) {
  const corto = {
    vpo: "VPO",
    vpa: "VPA",
    labs: "Labs",
    material: "Material",
    donacion: "Donación",
  }[r.clave];
  const contenido = (
    <>
      {r.cumplido === true ? <Icono nombre="cheque" tamano={12} grosor={3} /> : null}
      {corto}
    </>
  );
  const datos = { "data-tono": r.cumplido === true ? "si" : r.cumplido === null ? "nose" : "no" };
  return editable ? (
    <button
      type="button"
      role="checkbox"
      aria-checked={r.cumplido === true}
      aria-label={r.nombre}
      className="rq-pastilla"
      onClick={alTocar}
      {...datos}
    >
      {contenido}
    </button>
  ) : (
    <span
      className="rq-pastilla"
      {...datos}
      aria-label={`${r.nombre}: ${r.cumplido === true ? "sí" : r.cumplido === null ? "lo dice Piso" : "falta"}`}
    >
      {contenido}
    </span>
  );
}

function Donadores({
  valor,
  editable,
  compacto = false,
  alCambiar,
}: {
  valor: number;
  editable: boolean;
  compacto?: boolean;
  alCambiar(n: number): void;
}) {
  if (!editable)
    return (
      <span
        className={clases("rq-don-lectura", compacto && "rq-pastilla")}
        data-tono={valor >= 1 ? "si" : "aviso"}
      >
        {compacto ? "Donadores " : ""}
        <b>{valor}</b>
        {compacto ? "" : valor === 1 ? " donador" : " donadores"}
      </span>
    );
  return (
    <span
      className={clases("rq-donadores", compacto && "rq-donadores-compacto")}
      role="radiogroup"
      aria-label="Donadores de hemocomponentes"
    >
      {compacto ? (
        <span className="rq-don-k" aria-hidden="true">
          Donadores
        </span>
      ) : null}
      {[0, 1, 2].map((n) => (
        <button
          key={n}
          type="button"
          role="radio"
          aria-checked={valor === n}
          aria-label={n === 1 ? "1 donador" : `${n} donadores`}
          onClick={() => {
            if (valor !== n) alCambiar(n);
          }}
        >
          {n}
        </button>
      ))}
    </span>
  );
}
