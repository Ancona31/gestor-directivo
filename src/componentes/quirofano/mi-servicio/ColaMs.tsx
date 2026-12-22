"use client";

import { useState, type ReactNode } from "react";
import { Icono } from "@/componentes/ui";
import { textoSubida } from "@/lib/dominio/quirofano/mi-servicio/fechas";
import type { ItemColaMs } from "@/lib/dominio/quirofano/mi-servicio/tipos";
import type { ModoPanel } from "../mesa/contexto";
import { useMiServicio } from "./contexto";
import { RetirarMs } from "./RetirarMs";
import { PedirMaterialMs } from "./DatosFichaMs";
import {
  duracionCorta,
  duracionDeItem,
  marcasItem,
  ordenarCola,
  porQueNoSeToma,
  type OrdenColaMs,
  type PestanaCola,
} from "./util";

const NOMBRES: Record<PestanaCola, { largo: string; corto: string }> = {
  piso: { largo: "Piso", corto: "Piso" },
  externa: { largo: "Externa", corto: "Externa" },
  suspendidas: { largo: "Suspendidas", corto: "Susp." },
};
const PESTANAS: PestanaCola[] = ["piso", "externa", "suspendidas"];

export interface PropsColaMs {
  modo: ModoPanel;
  /** El cajón (tira u hoja) está abierto. */
  abierto: boolean;
  pestana: PestanaCola;
  alPestana(p: PestanaCola): void;
  /** Abrir o cerrar el cajón (tira u hoja). */
  alAbrir(abierto: boolean): void;
  /** Fijar, plegar o cerrar el panel (los pone la pantalla según el modo). */
  controles: ReactNode;
}

/**
 * La cola «Por programar» (Piso · Externa · Suspendidas) con sus órdenes y filtros de siempre: fija
 * a la izquierda con tablero ancho (≥ 1500 px); si no, una tira angosta con un botón por cola que
 * abre un cajón encima del calendario (se pliega solo al tomar una cirugía); bajo 1000 px, hoja desde
 * abajo. Cada renglón: nombre, edad, código + complemento, duración, marcas y «Subida …». Tocar uno
 * lo toma (luego se toca un «+»); también se arrastra a un «+».
 */
export function ColaMs(p: PropsColaMs) {
  const m = useMiServicio();
  const cuenta = (x: PestanaCola) => m.cola[x].length;
  const abierto = p.modo === "fijo" || p.abierto;
  return (
    <aside className="mesa-izq" aria-label="Por programar" data-ms-cola-panel={p.modo}>
      {p.modo === "tira" ? (
        <div className="mesa-tira ms-tira" data-ms-tira="">
          <span className="ms-tira-t">Por programar</span>
          <span className="ms-tira-sep" aria-hidden="true" />
          {PESTANAS.map((x) => (
            <button
              key={x}
              type="button"
              className="mesa-tira-c ms-tira-c"
              aria-pressed={p.abierto && p.pestana === x}
              data-ms-tira-cola={x}
              onClick={() => {
                if (p.abierto && p.pestana === x) p.alAbrir(false);
                else {
                  p.alPestana(x);
                  p.alAbrir(true);
                }
              }}
              aria-label={`${NOMBRES[x].largo}: ${cuenta(x)} por programar`}
              data-mesa-pista={`${NOMBRES[x].largo}: ${cuenta(x)} por programar`}
            >
              <small>{NOMBRES[x].corto}</small>
              <b>{cuenta(x)}</b>
            </button>
          ))}
        </div>
      ) : null}
      <div
        key={p.modo}
        className="mesa-cajon"
        data-lado="izq"
        data-abierto={abierto || undefined}
        data-capa-encima={(p.modo !== "fijo" && p.abierto) || undefined}
        inert={!abierto || undefined}
        data-ms-cajon=""
        data-ms-cola-abierta={abierto ? p.pestana : undefined}
      >
        <PanelCola {...p} />
      </div>
    </aside>
  );
}

function PanelCola(p: PropsColaMs) {
  const m = useMiServicio();
  const [ordenes, setOrdenes] = useState<Record<PestanaCola, OrdenColaMs>>({
    piso: { modo: "sugerido" },
    externa: { modo: "sugerido" },
    suspendidas: { modo: "sugerido" },
  });
  const [filtro, setFiltro] = useState({ RT: false, EG: false });
  const x = p.pestana;
  const orden = ordenes[x];
  const lista = ordenarCola(m.cola[x], orden, x === "externa" ? filtro : undefined);
  const elegir = (modo: OrdenColaMs["modo"]) =>
    setOrdenes((o) => {
      const prev = o[x];
      if (modo === "sugerido") return { ...o, [x]: { modo } };
      const sentido = prev.modo === modo && prev.sentido === 1 ? -1 : 1;
      return { ...o, [x]: { modo, sentido } };
    });
  const opciones: { modo: OrdenColaMs["modo"]; texto: string }[] =
    x === "piso"
      ? [
          { modo: "sugerido", texto: "Sugerido" },
          { modo: "estancia", texto: "Estancia" },
        ]
      : x === "externa"
        ? [
            { modo: "sugerido", texto: "Sugerido" },
            { modo: "incapacidad", texto: "Incapacidad" },
            { modo: "espera", texto: "Espera" },
          ]
        : [];
  return (
    <div className="mesa-panel ms-panel">
      <div className="mesa-ph">
        <div className="mesa-ph-l">
          <h2>Por programar</h2>
          <span className="mesa-gap" />
          {p.controles}
        </div>
      </div>
      <div className="mesa-stabs ms-stabs" role="group" aria-label="Colas">
        {PESTANAS.map((y) => (
          <button
            key={y}
            type="button"
            className="mesa-stab"
            aria-pressed={x === y}
            data-ms-pestana={y}
            onClick={() => p.alPestana(y)}
          >
            {NOMBRES[y].largo} <span className="mesa-cnt">{m.cola[y].length}</span>
          </button>
        ))}
      </div>
      {opciones.length ? (
        <div className="ms-orden" role="group" aria-label="Ordenar la cola">
          <span>Orden</span>
          {opciones.map((o) => (
            <button
              key={o.modo}
              type="button"
              aria-pressed={orden.modo === o.modo}
              onClick={() => elegir(o.modo)}
              data-ms-orden={o.modo}
            >
              {o.texto}
              {orden.modo === o.modo && orden.modo !== "sugerido" ? (
                <Icono
                  nombre={orden.sentido === 1 ? "chevron-abajo" : "chevron-arriba"}
                  tamano={12}
                />
              ) : null}
            </button>
          ))}
          {x === "externa"
            ? (["RT", "EG"] as const).map((k) => (
                <button
                  key={k}
                  type="button"
                  data-filtro
                  aria-pressed={filtro[k]}
                  onClick={() => setFiltro((f) => ({ ...f, [k]: !f[k] }))}
                  aria-label={`Solo ${k === "RT" ? "riesgo de trabajo" : "enfermedad general"}`}
                  data-mesa-pista={`Solo ${k === "RT" ? "riesgo de trabajo" : "enfermedad general"}`}
                >
                  {k}
                </button>
              ))
            : null}
        </div>
      ) : null}
      <div className="mesa-pb mesa-scroll ms-lista" data-ms-desplaza="" data-ms-cola={x}>
        {lista.length ? (
          lista.map((i) => <RenglonCola key={i.ref.id} item={i} />)
        ) : (
          <p className="mesa-calma">Nada por programar aquí.</p>
        )}
      </div>
    </div>
  );
}

function RenglonCola({ item: i }: { item: ItemColaMs }) {
  const m = useMiServicio();
  const no = porQueNoSeToma(i);
  const marcas = marcasItem(i);
  const subida = textoSubida(i.subidaEn, m.zona);
  const nombre = i.paciente.nombre ?? i.paciente.iniciales;
  const toma = m.puede && !no;
  const actual = m.tomada && m.tomada.tipo !== "mover" && m.tomada.item.ref.id === i.ref.id;
  const lugar =
    i.cola === "piso"
      ? [i.cama, i.diasEstancia !== null ? `${i.diasEstancia} d` : null].filter(Boolean).join(" · ")
      : i.cola === "externa"
        ? [i.incapacidad, i.esperaDias !== null ? `espera ${i.esperaDias} d` : null]
            .filter(Boolean)
            .join(" · ")
        : "";
  const contenido = (
    <>
      {toma ? (
        <span className="ms-qi-asa" aria-hidden="true">
          <Icono nombre="asa" tamano={15} />
        </span>
      ) : (
        <span />
      )}
      <span className="ms-qi-t">
        <span className="ms-qi-n">
          <b>{nombre}</b>
          {i.paciente.edad !== null ? <span> {i.paciente.edad} a</span> : null}
        </span>
        <span className="ms-qi-c">
          {i.codigo ? <b className="ms-cod">{i.codigo}</b> : null}
          {i.complemento || "Sin procedimiento"}
        </span>
        {lugar || marcas.length ? (
          <span className="ms-qi-m">
            {lugar ? <span>{lugar}</span> : null}
            {marcas.map((t) => (
              <span
                key={t}
                className="ms-tag"
                data-tono={t === "Sin código" ? "naranja" : undefined}
              >
                {t}
              </span>
            ))}
          </span>
        ) : null}
        {no ? <span className="ms-qi-no">{no}</span> : null}
        {subida ? <small className="ms-qi-s">{subida}</small> : null}
      </span>
      <span className="ms-qi-du">{duracionCorta(duracionDeItem(i))}</span>
    </>
  );
  if (!toma)
    return (
      <div className="ms-qi" data-ms-cola-item={i.ref.id} data-detenido={no ? "" : undefined}>
        {contenido}
        {m.puede && i.material === "falta_pedir" && i.ref.tipo === "estancia" ? (
          <span className="ms-qi-pedir">
            <PedirMaterialMs estanciaId={i.ref.id} alGuardar={m.refrescar} />
          </span>
        ) : m.puede && i.cola === "externa" ? (
          <span className="ms-qi-pedir">
            <RetirarMs item={i} alHecho={m.refrescar} />
          </span>
        ) : null}
      </div>
    );
  return (
    <button
      type="button"
      className="ms-qi"
      data-ms-cola-item={i.ref.id}
      data-ms-arrastrable={`cola:${i.ref.id}`}
      aria-current={actual || undefined}
      aria-label={`${nombre}${i.complemento ? `, ${i.complemento}` : ""}, ${duracionCorta(duracionDeItem(i))}: tócalo y luego toca un lugar, o arrástralo`}
      onClick={() =>
        m.tomar(
          actual
            ? null
            : { tipo: "cola", item: i, duracionMin: duracionDeItem(i), completo: false },
        )
      }
    >
      {contenido}
    </button>
  );
}
