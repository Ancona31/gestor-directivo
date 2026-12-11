"use client";

import { useEffect, useId, useMemo, useState } from "react";
import { BarraBusqueda, Icono, Insignia, Interruptor, Stepper, clases } from "@/componentes/ui";
import {
  A_MEDIDA,
  CANTIDAD_MAX,
  COMPLEMENTO_MAX,
  NOMBRE_OPCION,
  NOMBRE_OPCION_CORTO,
  OBSERVACIONES_MAX,
  OPCIONES_MAX,
  agregarPieza,
  cambiarRenglon,
  claveDeRenglon,
  opcionAMedida,
  opcionDeSistema,
  ordenarSugeridos,
  piezasPrendidas,
  type ClaveResumen,
  type OpcionPedido,
  type PedidoBorrador,
  type RenglonPedido,
  type SistemaDetalle,
  type SistemaResumen,
} from "@/lib/dominio/quirofano/material";
import { nombreDeRegion, ordenarRegiones } from "@/lib/material/sistemas";
import { sugerenciasDeLlenado, tieneSugerencia, tocarSugerencia } from "@/lib/material/sugerencias";
import { Desplazable } from "./Desplazable";
import { IconoCaja } from "./Piezas";

/** De dónde sale el catálogo (acciones del servidor, o datos de muestra). */
export interface FuentesMaterial {
  sistemas: (texto: string, region: string | null) => Promise<SistemaResumen[]>;
  sistema: (id: string) => Promise<SistemaDetalle | null>;
  claves: (texto: string) => Promise<ClaveResumen[]>;
}

export interface PropsPanelMaterial {
  valor: PedidoBorrador;
  alCambiar: (p: PedidoBorrador) => void;
  fuentes: FuentesMaterial;
  /** Operación planeada (CIE-9): los sistemas que la llevan salen primero. */
  cie9?: string | null;
  /** Marca lo que falta (tras intentar guardar). */
  intentado?: boolean;
}

const ESPERA_MS = 220;

/**
 * Panel único del pedido de material (Q5A): el mismo en consulta externa, en Piso y en el detalle
 * de la cirugía. Hasta tres opciones; cada una, un sistema de osteosíntesis (los sugeridos por la
 * operación, primero) o material a medida. Pedir un sistema: tocarlo y guardar. De cada pieza,
 * «¿Cuántas vas a ocupar?» y el complemento con sugerencias, al tocarla (detalle al tocar); los
 * juegos completos van sin campos; lo opcional del sistema llega apagado. Sin proveedor ni precios:
 * los pone la base.
 */
export function PanelMaterial({ valor, alCambiar, fuentes, cie9, intentado }: PropsPanelMaterial) {
  const [activa, setActiva] = useState(0);
  const [eligiendo, setEligiendo] = useState(valor.opciones.length === 0);
  const opciones = valor.opciones;
  const i = Math.min(activa, Math.max(0, opciones.length - (eligiendo ? 0 : 1)));
  const actual = eligiendo ? null : (opciones[i] ?? null);
  const idObs = useId();

  const poner = (n: number, o: OpcionPedido) => {
    const nuevas = [...opciones];
    nuevas[n] = o;
    alCambiar({ ...valor, opciones: nuevas });
  };
  const quitar = (n: number) => {
    const nuevas = opciones.filter((_, k) => k !== n);
    alCambiar({ ...valor, opciones: nuevas });
    setActiva(Math.max(0, Math.min(n, nuevas.length - 1)));
    setEligiendo(nuevas.length === 0);
  };

  return (
    <div className="qx flex flex-col gap-4" data-panel-material="">
      <div role="tablist" aria-label="Opciones de material" className="qx-mto">
        {opciones.map((o, n) => (
          <button
            key={n}
            type="button"
            role="tab"
            aria-selected={!eligiendo && n === i}
            data-opcion={n + 1}
            onClick={() => {
              setActiva(n);
              setEligiendo(false);
            }}
          >
            <b>{NOMBRE_OPCION_CORTO[n]}</b>
            <span>{o.nombre}</span>
          </button>
        ))}
        {opciones.length < OPCIONES_MAX ? (
          <button
            type="button"
            role="tab"
            aria-selected={eligiendo}
            data-agregar-opcion=""
            onClick={() => {
              setActiva(opciones.length);
              setEligiendo(true);
            }}
          >
            {opciones.length ? <Icono nombre="mas" tamano={14} grosor={2.6} /> : null}
            <span>{opciones.length ? NOMBRE_OPCION[opciones.length] : NOMBRE_OPCION[0]}</span>
          </button>
        ) : null}
      </div>

      {eligiendo ? (
        <ElegirSistema
          fuentes={fuentes}
          cie9={cie9}
          titulo={NOMBRE_OPCION[Math.min(i, OPCIONES_MAX - 1)]}
          alElegir={(o) => {
            const n = Math.min(activa, opciones.length);
            poner(n, o);
            setActiva(n);
            setEligiendo(false);
          }}
          alCancelar={
            opciones.length
              ? () => {
                  setActiva(Math.min(activa, opciones.length - 1));
                  setEligiendo(false);
                }
              : undefined
          }
        />
      ) : actual ? (
        <EditorOpcion
          key={`${i}-${actual.sistemaId ?? "medida"}`}
          n={i}
          opcion={actual}
          fuentes={fuentes}
          intentado={intentado}
          alCambiar={(o) => poner(i, o)}
          alCambiarSistema={() => {
            setActiva(i);
            setEligiendo(true);
          }}
          alQuitar={() => quitar(i)}
        />
      ) : null}

      <div className="flex flex-col gap-1.5">
        <label htmlFor={idObs} className="px-2 text-pie font-semibold text-texto-secundario">
          Observaciones
        </label>
        <textarea
          id={idObs}
          rows={1}
          maxLength={OBSERVACIONES_MAX}
          value={valor.observaciones}
          onChange={(e) =>
            alCambiar({ ...valor, observaciones: e.target.value.replace(/\n/g, " ") })
          }
          data-campo="observaciones"
          className="min-h-11 w-full resize-none rounded-[12px] bg-superficie px-3 py-2.5 text-cuerpo text-texto shadow-[0_0_0_0.5px_var(--color-separador)] [field-sizing:content] placeholder:text-texto-terciario focus-visible:outline-3 focus-visible:outline-foco"
        />
      </div>
    </div>
  );
}

/** Buscar o escoger un sistema (sugeridos, por región o por nombre) o «Material a medida». */
function ElegirSistema({
  fuentes,
  cie9,
  titulo,
  alElegir,
  alCancelar,
}: {
  fuentes: FuentesMaterial;
  cie9?: string | null;
  titulo: string;
  alElegir: (o: OpcionPedido) => void;
  alCancelar?: () => void;
}) {
  const [q, setQ] = useState("");
  const [region, setRegion] = useState<string | null>(null);
  const [todos, setTodos] = useState<SistemaResumen[] | null>(null);
  const [encontrados, setEncontrados] = useState<{ q: string; lista: SistemaResumen[] } | null>(
    null,
  );
  const [abriendo, setAbriendo] = useState<string | null>(null);
  const [fallo, setFallo] = useState(false);

  // Todos los activos una vez (para sugeridos y regiones); la búsqueda por texto va a la base.
  useEffect(() => {
    let vigente = true;
    fuentes
      .sistemas("", null)
      .then((l) => vigente && setTodos(l))
      .catch(() => vigente && setTodos([]));
    return () => {
      vigente = false;
    };
  }, [fuentes]);
  const consulta = q.trim();
  useEffect(() => {
    if (consulta.length < 2) return;
    let vigente = true;
    const t = window.setTimeout(() => {
      fuentes
        .sistemas(consulta, null)
        .then((lista) => vigente && setEncontrados({ q: consulta, lista: lista.slice(0, 12) }))
        .catch(() => vigente && setEncontrados({ q: consulta, lista: [] }));
    }, ESPERA_MS);
    return () => {
      vigente = false;
      window.clearTimeout(t);
    };
  }, [consulta, fuentes]);

  const { sugeridos } = useMemo(() => ordenarSugeridos(todos ?? [], cie9), [todos, cie9]);
  const regiones = useMemo(() => {
    const cuenta = new Map<string, number>();
    for (const s of todos ?? []) cuenta.set(s.region, (cuenta.get(s.region) ?? 0) + 1);
    return ordenarRegiones([...cuenta].map(([r, n]) => ({ region: r, sistemas: n })));
  }, [todos]);

  async function elegir(s: SistemaResumen) {
    setAbriendo(s.id);
    setFallo(false);
    const d = await fuentes.sistema(s.id).catch(() => null);
    setAbriendo(null);
    if (!d) {
      setFallo(true);
      return;
    }
    alElegir(opcionDeSistema(d));
  }

  const lista: SistemaResumen[] | null =
    consulta.length >= 2
      ? encontrados?.q === consulta
        ? encontrados.lista
        : null
      : region
        ? (todos ?? []).filter((s) => s.region === region)
        : sugeridos;

  return (
    <section
      className="flex flex-col gap-3"
      aria-label={`${titulo}: elegir sistema`}
      data-elegir-sistema=""
    >
      <div className="flex items-center gap-2">
        <BarraBusqueda
          className="min-w-0 flex-1"
          valor={q}
          alCambiar={setQ}
          marcador="Buscar sistema: DHS, radio, tibia…"
          etiqueta="Buscar sistema de osteosíntesis"
        />
        {alCancelar ? (
          <button
            type="button"
            className="min-h-toque px-1 text-cuerpo text-acento"
            onClick={alCancelar}
          >
            Cancelar
          </button>
        ) : null}
      </div>
      {consulta.length < 2 ? (
        <Desplazable
          aria-label="Regiones"
          claseInterior="qx-quick qx-mrg"
          datos={{ "data-regiones": "" }}
        >
          <button type="button" aria-pressed={region === null} onClick={() => setRegion(null)}>
            Sugeridos
          </button>
          {regiones.map((r) => (
            <button
              key={r.region}
              type="button"
              aria-pressed={region === r.region}
              onClick={() => setRegion(r.region)}
            >
              {nombreDeRegion(r.region)}
            </button>
          ))}
        </Desplazable>
      ) : null}
      {fallo ? (
        <p className="px-2 text-pie text-rojo-texto" role="alert">
          No se pudo abrir ese sistema. Vuelve a intentarlo.
        </p>
      ) : null}
      <ul className="qx-grp qx-mls" data-lista-sistemas="">
        {lista === null || todos === null ? (
          <li className="qx-set text-texto-secundario">Buscando…</li>
        ) : lista.length === 0 ? (
          <li className="qx-set text-texto-secundario">
            {consulta.length >= 2
              ? "Sin sistemas con ese nombre."
              : region
                ? "Sin sistemas en esa región."
                : "Sin sugeridos para esta operación: busca por nombre o elige la región."}
          </li>
        ) : (
          lista.map((s) => (
            <li key={s.id}>
              <button
                type="button"
                className="qx-set qx-mfila"
                data-sistema={s.nombre}
                disabled={abriendo !== null}
                onClick={() => void elegir(s)}
              >
                <span className="qx-k">
                  {s.nombre}
                  <small>
                    {s.para ?? nombreDeRegion(s.region)} · {s.piezas}{" "}
                    {s.piezas === 1 ? "pieza" : "piezas"}
                    {s.juegos ? ` · ${s.juegos} ${s.juegos === 1 ? "juego" : "juegos"}` : ""}
                  </small>
                </span>
                {abriendo === s.id ? (
                  <span className="text-pie text-texto-secundario">Abriendo…</span>
                ) : (
                  <Icono nombre="chevron-derecha" tamano={15} className="text-texto-terciario" />
                )}
              </button>
            </li>
          ))
        )}
        <li>
          <button
            type="button"
            className="qx-set qx-mfila"
            data-a-medida=""
            onClick={() => alElegir(opcionAMedida())}
          >
            <span className="qx-k">
              {A_MEDIDA}
              <small>Piezas sueltas del catálogo</small>
            </span>
            <Icono nombre="chevron-derecha" tamano={15} className="text-texto-terciario" />
          </button>
        </li>
      </ul>
    </section>
  );
}

/** Una opción ya elegida: sus piezas y juegos, y «Agregar pieza». */
function EditorOpcion({
  n,
  opcion,
  fuentes,
  intentado,
  alCambiar,
  alCambiarSistema,
  alQuitar,
}: {
  n: number;
  opcion: OpcionPedido;
  fuentes: FuentesMaterial;
  intentado?: boolean;
  alCambiar: (o: OpcionPedido) => void;
  alCambiarSistema: () => void;
  alQuitar: () => void;
}) {
  const [abierta, setAbierta] = useState<string | null>(null);
  const [agregando, setAgregando] = useState(opcion.sistemaId === null && !opcion.renglones.length);
  const vacia = piezasPrendidas(opcion) === 0;
  return (
    <section
      className="flex flex-col gap-2"
      aria-label={NOMBRE_OPCION[n]}
      data-editor-opcion={n + 1}
    >
      <div className="flex items-center gap-2 px-2">
        <IconoCaja className="size-5 flex-none text-texto-secundario" />
        <h3 className="min-w-0 flex-1 text-cuerpo font-semibold text-texto [overflow-wrap:anywhere]">
          {opcion.nombre}
        </h3>
        <button
          type="button"
          className="min-h-toque px-1 text-subencabezado text-acento"
          onClick={alCambiarSistema}
        >
          Cambiar
        </button>
        <button
          type="button"
          className="min-h-toque px-1 text-subencabezado text-rojo-texto"
          onClick={alQuitar}
          data-quitar-opcion=""
        >
          Quitar
        </button>
      </div>
      {opcion.renglones.length ? (
        <ul className="qx-grp" data-renglones="">
          {opcion.renglones.map((r) => {
            const k = claveDeRenglon(r);
            return (
              <RenglonEditor
                key={k}
                r={r}
                abierto={abierta === k}
                alAbrir={() => setAbierta(abierta === k ? null : k)}
                alCambiar={(c) => alCambiar(cambiarRenglon(opcion, k, () => c))}
              />
            );
          })}
        </ul>
      ) : null}
      {intentado && vacia ? (
        <p className="px-2 text-pie text-rojo-texto" role="alert">
          Elige al menos una pieza.
        </p>
      ) : null}
      {agregando ? (
        <AgregarPieza
          fuentes={fuentes}
          alAgregar={(c) => {
            alCambiar(agregarPieza(opcion, c));
            setAbierta(c.clave);
            setAgregando(false);
          }}
          alCancelar={opcion.renglones.length ? () => setAgregando(false) : undefined}
        />
      ) : (
        <button
          type="button"
          className="flex min-h-11 items-center gap-2 self-start rounded-full px-3 text-subencabezado font-semibold text-acento active:bg-acento-suave"
          onClick={() => setAgregando(true)}
          data-agregar-pieza=""
        >
          <Icono nombre="mas" tamano={15} grosor={2.6} />
          Agregar pieza
        </button>
      )}
    </section>
  );
}

function RenglonEditor({
  r,
  abierto,
  alAbrir,
  alCambiar,
}: {
  r: RenglonPedido;
  abierto: boolean;
  alAbrir: () => void;
  alCambiar: (r: RenglonPedido) => void;
}) {
  const id = useId();
  const nombre = r.nombre;
  const resumen =
    r.tipo === "juego"
      ? "Juego completo"
      : [r.cantidad ? `${r.cantidad}` : null, r.complemento.trim() || null]
          .filter(Boolean)
          .join(" · ") || "Toca para decir cuántas";
  const sugerencias = r.tipo === "pieza" ? sugerenciasDeLlenado(r.tipoClave, r.nombre) : [];
  return (
    <li
      className="qx-set qx-mren"
      data-renglon={claveDeRenglon(r)}
      data-prendida={r.prendida || undefined}
    >
      <button
        type="button"
        className="qx-k flex min-w-0 items-center gap-2 text-left"
        aria-expanded={r.tipo === "pieza" ? abierto : undefined}
        aria-controls={r.tipo === "pieza" ? `${id}-detalle` : undefined}
        onClick={r.tipo === "pieza" ? alAbrir : undefined}
        disabled={r.tipo === "juego" || !r.prendida}
      >
        <span className="min-w-0 flex-1">
          <span className="block text-texto [overflow-wrap:anywhere]">{nombre}</span>
          <small
            className={clases(r.tipo === "pieza" && !r.cantidad && r.prendida && "text-acento")}
          >
            {r.prendida ? resumen : "No va en el pedido"}
            {r.tipo === "pieza" ? <span className="qx-cie">{r.clave}</span> : null}
          </small>
        </span>
        {r.tipo === "pieza" && r.prendida ? (
          <Icono
            nombre={abierto ? "chevron-arriba" : "chevron-abajo"}
            tamano={14}
            className="flex-none text-texto-terciario"
          />
        ) : null}
      </button>
      {r.tipo === "juego" ? (
        <Insignia tono="gris" icono="capas">
          {r.claves.length ? `${r.claves.length} claves` : "Juego"}
        </Insignia>
      ) : null}
      {r.opcional ? <Insignia tono="acento">Opcional</Insignia> : null}
      <Interruptor
        etiquetaAccesible={`Pedir ${nombre}`}
        checked={r.prendida}
        onChange={(e) => alCambiar({ ...r, prendida: e.currentTarget.checked })}
      />
      {r.tipo === "pieza" && r.prendida && abierto ? (
        <div id={`${id}-detalle`} className="flex w-full flex-col gap-2 pt-1" data-detalle-pieza="">
          <div className="flex min-h-11 items-center justify-between gap-3">
            <span className="text-subencabezado text-texto">¿Cuántas vas a ocupar?</span>
            <Stepper
              etiqueta={`cuántas de ${nombre}`}
              valor={r.cantidad ?? 0}
              minimo={0}
              maximo={CANTIDAD_MAX}
              formato={(v) => (v ? String(v) : "—")}
              alCambiar={(v) => alCambiar({ ...r, cantidad: v || null })}
            />
          </div>
          <label className="flex flex-col">
            <span className="sr-only">Complemento de {nombre}</span>
            <input
              value={r.complemento}
              onChange={(e) => alCambiar({ ...r, complemento: e.currentTarget.value })}
              maxLength={COMPLEMENTO_MAX}
              autoComplete="off"
              placeholder={`p. ej. ${sugerencias[0] ?? "todas las medidas"}`}
              data-campo="complemento"
              className="min-h-11 w-full rounded-[10px] bg-relleno px-3 text-cuerpo text-texto outline-none placeholder:text-texto-terciario focus-visible:outline-3 focus-visible:outline-foco"
            />
          </label>
          <div
            role="group"
            aria-label={`Sugerencias para ${nombre}`}
            className="flex flex-wrap gap-1.5"
          >
            {sugerencias.map((s) => {
              const puesta = tieneSugerencia(r.complemento, s);
              return (
                <button
                  key={s}
                  type="button"
                  aria-pressed={puesta}
                  onClick={() =>
                    alCambiar({
                      ...r,
                      complemento: tocarSugerencia(r.complemento, s, COMPLEMENTO_MAX),
                    })
                  }
                  className={clases(
                    "inline-flex min-h-9 items-center rounded-full px-3 text-subencabezado whitespace-nowrap focus-visible:outline-3 focus-visible:outline-foco",
                    puesta
                      ? "bg-acento-suave font-semibold text-acento"
                      : "bg-relleno text-texto active:bg-relleno-fuerte",
                  )}
                >
                  {puesta ? (
                    <Icono nombre="cheque" tamano={13} grosor={2.8} className="mr-1" />
                  ) : null}
                  {s}
                </button>
              );
            })}
          </div>
        </div>
      ) : null}
    </li>
  );
}

/** Buscador de piezas del catálogo (lista angosta: hasta 12 resultados). */
function AgregarPieza({
  fuentes,
  alAgregar,
  alCancelar,
}: {
  fuentes: FuentesMaterial;
  alAgregar: (c: ClaveResumen) => void;
  alCancelar?: () => void;
}) {
  const [q, setQ] = useState("");
  const [r, setR] = useState<{ q: string; lista: ClaveResumen[] } | null>(null);
  const consulta = q.trim();
  useEffect(() => {
    if (consulta.length < 2) return;
    let vigente = true;
    const t = window.setTimeout(() => {
      fuentes
        .claves(consulta)
        .then((lista) => vigente && setR({ q: consulta, lista }))
        .catch(() => vigente && setR({ q: consulta, lista: [] }));
    }, ESPERA_MS);
    return () => {
      vigente = false;
      window.clearTimeout(t);
    };
  }, [consulta, fuentes]);
  const lista = consulta.length >= 2 && r?.q === consulta ? r.lista : null;
  return (
    <section
      className="flex flex-col gap-2"
      aria-label="Agregar pieza"
      data-agregar-pieza-buscador=""
    >
      <div className="flex items-center gap-2">
        <BarraBusqueda
          className="min-w-0 flex-1"
          valor={q}
          alCambiar={setQ}
          marcador="Buscar pieza: tornillo cortical, placa…"
          etiqueta="Buscar pieza del catálogo"
        />
        {alCancelar ? (
          <button
            type="button"
            className="min-h-toque px-1 text-cuerpo text-acento"
            onClick={alCancelar}
          >
            Listo
          </button>
        ) : null}
      </div>
      {consulta.length >= 2 ? (
        <ul className="qx-grp qx-mls" data-lista-claves="">
          {lista === null ? (
            <li className="qx-set text-texto-secundario">Buscando…</li>
          ) : lista.length === 0 ? (
            <li className="qx-set text-texto-secundario">Sin piezas con ese nombre.</li>
          ) : (
            lista.map((c) => (
              <li key={c.clave}>
                <button
                  type="button"
                  className="qx-set qx-mfila"
                  data-clave={c.clave}
                  title={c.descripcion}
                  onClick={() => alAgregar(c)}
                >
                  <span className="qx-k">
                    {c.nombre}
                    <small className="tabular-nums">{c.clave}</small>
                  </span>
                  <Icono nombre="mas" tamano={15} grosor={2.6} className="text-acento" />
                </button>
              </li>
            ))
          )}
        </ul>
      ) : null}
    </section>
  );
}
