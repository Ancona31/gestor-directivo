"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Boton, Icono, Modal } from "@/componentes/ui";
import type { QuienTrae } from "@/lib/datos/material/pedido";
import {
  borradorDePedido,
  cargaDePedido,
  completarConSistema,
  faltaParaPedir,
  OBSERVACIONES_MAX,
  opcionAMedida,
  OPCIONES_MAX,
  opcionDeSistema,
  puestas,
  type OpcionBorrador,
  type PedidoBorrador,
  type PedidoMaterial,
} from "@/lib/material/pedido";
import type { FilaSistema } from "@/lib/material/sistemas";
import { plural } from "@/lib/material/contratos";
import { siFallaLaAccion } from "@/lib/navegacion/acciones";
import { EditorOpcion } from "./EditorOpcion";
import { ElegirSistema } from "./ElegirSistema";
import { GuardarComoSistema } from "./GuardarComoSistema";
import { claveDeEnvio, SIN_CONEXION, type FuentesDePedir, type GuardarPedido } from "./fuentes";
import "./material.css";

export interface PropsPanelPedirMaterial {
  abierto: boolean;
  alCerrar: () => void;
  /** «Tomás Prueba Uc · RAFI de cadera derecha». */
  descripcion?: ReactNode;
  /** Código de la operación: sus sistemas salen primero. */
  cie9?: string | null;
  /** Diagnóstico y operación en texto: entre los sugeridos, primero los de ese hueso. */
  contexto?: string;
  /** Día de la cirugía (para saber quién trae cada pieza; solo jefatura). */
  dia?: string | null;
  /** El pedido que se va a cambiar; null = nuevo. */
  pedido?: PedidoMaterial | null;
  /** Lo que ya se armó en un formulario que todavía no se envía. */
  borrador?: PedidoBorrador | null;
  fuentes: FuentesDePedir;
  alGuardar: GuardarPedido;
  /** Ya guardado: quien lo usa cierra y, si toca, imprime el vale. */
  alGuardado: (borrador: PedidoBorrador) => void;
  /** Por omisión, «Pedir e imprimir vale» (o «Guardar e imprimir vale»). */
  textoGuardar?: string;
  /** Una acción secundaria de quien lo usa, debajo del botón. Por omisión, nada. */
  accionExtra?: ReactNode;
}

/**
 * Pedir material de osteosíntesis: el mismo panel en consulta externa, Piso, urgencias y Mi servicio.
 * Lo mínimo: tocar el sistema sugerido y «Pedir». Hasta tres opciones, en orden. Nadie elige
 * proveedor; solo la jefatura ve quién trae cada cosa y puede guardar lo armado como sistema.
 */
export function PanelPedirMaterial(props: PropsPanelPedirMaterial) {
  const { abierto, alCerrar, descripcion, accionExtra } = props;
  // Cada vez que se abre empieza de lo guardado.
  const [vez, setVez] = useState(0);
  const [antes, setAntes] = useState(abierto);
  if (abierto !== antes) {
    setAntes(abierto);
    if (abierto) setVez(vez + 1);
  }
  const [pie, setPie] = useState<ReactNode>(null);
  return (
    <Modal
      abierto={abierto}
      alCerrar={alCerrar}
      tamano="grande"
      cerrarConVelo={false}
      titulo="Material de osteosíntesis"
      descripcion={descripcion}
      acciones={
        accionExtra ? (
          <>
            {pie}
            {accionExtra}
          </>
        ) : (
          pie
        )
      }
    >
      <Contenido key={vez} {...props} ponerPie={setPie} />
    </Modal>
  );
}

function Contenido({
  cie9 = null,
  contexto = "",
  dia = null,
  pedido = null,
  borrador: inicial = null,
  fuentes,
  alGuardar,
  alGuardado,
  textoGuardar,
  ponerPie,
}: PropsPanelPedirMaterial & { ponerPie: (pie: ReactNode) => void }) {
  const [b, setB] = useState<PedidoBorrador>(() => inicial ?? borradorDePedido(pedido));
  /** La opción desplegada; `opciones.length` = se está eligiendo la siguiente. */
  const [abierta, setAbierta] = useState(0);
  /** «Cambiar» el sistema de una opción ya elegida. */
  const [cambiando, setCambiando] = useState(false);
  const [sistemas, setSistemas] = useState<FilaSistema[] | null>(null);
  const [quienTrae, setQuienTrae] = useState<QuienTrae | null>(null);
  const [errorLista, setErrorLista] = useState<string | null>(null);
  const [abriendo, setAbriendo] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);
  const [paraSistema, setParaSistema] = useState<OpcionBorrador | null>(null);
  const clave = useRef("");
  const f = useRef(fuentes);
  const vivo = useRef(true);

  useEffect(() => {
    vivo.current = true;
    const actual = f.current;
    void actual
      .sistemas()
      .catch(siFallaLaAccion(SIN_CONEXION))
      .then((r) => {
        if (!vivo.current) return;
        if (r.ok) setSistemas(r.valor);
        else setErrorLista(r.error);
      });
    void actual
      .quienTrae?.(dia)
      .catch(siFallaLaAccion(SIN_CONEXION))
      .then((r) => {
        if (vivo.current && r.ok) setQuienTrae(r.valor);
      });
    // Al cambiar un pedido, cada opción ofrece también lo que su sistema tiene y no se pidió.
    for (const o of b.opciones)
      if (o.sistemaId)
        void actual
          .sistema(o.sistemaId)
          .catch(siFallaLaAccion(SIN_CONEXION))
          .then((r) => {
            if (vivo.current && r.ok)
              setB((x) => ({
                ...x,
                opciones: x.opciones.map((y) =>
                  y.uid === o.uid ? completarConSistema(y, r.valor) : y,
                ),
              }));
          });
    return () => {
      vivo.current = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- solo al abrir
  }, []);

  const n = b.opciones.length;
  const eligiendo = cambiando || abierta === n;
  const falta = faltaParaPedir(b, eligiendo);
  const elegidos = useMemo(
    () =>
      new Set(
        b.opciones.flatMap((o, i) =>
          o.sistemaId && !(cambiando && i === abierta) ? [o.sistemaId] : [],
        ),
      ),
    [b.opciones, cambiando, abierta],
  );

  const poner = (i: number, o: OpcionBorrador) => {
    clave.current = "";
    setError(null);
    setB((x) => {
      const opciones = [...x.opciones];
      opciones[i] = o;
      return { ...x, opciones };
    });
  };
  const elegir = (o: OpcionBorrador) => {
    poner(abierta, o);
    setCambiando(false);
  };

  async function abrirSistema(s: FilaSistema) {
    setAbriendo(s.id);
    setErrorLista(null);
    const r = await fuentes.sistema(s.id).catch(siFallaLaAccion(SIN_CONEXION));
    if (!vivo.current) return;
    setAbriendo(null);
    if (r.ok) elegir(opcionDeSistema(r.valor));
    else setErrorLista(r.error);
  }

  function quitar(i: number) {
    clave.current = "";
    setB((x) => ({ ...x, opciones: x.opciones.filter((_, k) => k !== i) }));
    setCambiando(false);
    setAbierta(Math.max(0, Math.min(i, n - 2)));
  }

  async function guardar() {
    if (falta || guardando) return;
    clave.current ||= claveDeEnvio();
    setGuardando(true);
    setError(null);
    const r = await alGuardar(cargaDePedido(b), pedido?.version ?? null, clave.current).catch(
      siFallaLaAccion(SIN_CONEXION),
    );
    if (!vivo.current) return;
    setGuardando(false);
    if (r.ok) alGuardado(b);
    else setError(r.error);
  }

  const yaPedido = pedido !== null && pedido.opciones.length > 0;
  const accion = useRef(guardar);
  useEffect(() => {
    accion.current = guardar;
  });
  // El pie vive en el modal (siempre a la vista); aquí solo se dice qué lleva.
  useEffect(() => {
    ponerPie(
      <>
        {error ? (
          <p className="mto-error text-center" role="alert">
            {error}
          </p>
        ) : falta ? (
          <p className="mto-falta text-center" role="status">
            {falta}
          </p>
        ) : null}
        <Boton
          tamano="grande"
          disabled={falta !== null}
          cargando={guardando}
          textoCargando="Pidiendo…"
          onClick={() => void accion.current()}
        >
          {textoGuardar ? null : <Icono nombre="imprimir" tamano={17} className="mr-1.5" />}
          {textoGuardar ?? (yaPedido ? "Guardar e imprimir vale" : "Pedir e imprimir vale")}
        </Boton>
      </>,
    );
  }, [ponerPie, error, falta, guardando, textoGuardar, yaPedido]);

  const elector = (
    <ElegirSistema
      sistemas={sistemas}
      error={errorLista}
      cie9={cie9}
      contexto={contexto}
      yaElegidos={elegidos}
      quienTrae={quienTrae}
      buscar={fuentes.buscarSistemas}
      abriendo={abriendo}
      alElegir={(s) => void abrirSistema(s)}
      alMedida={() => elegir(opcionAMedida())}
    />
  );
  const cuantas = Math.max(n, abierta + 1);

  return (
    <div className="mto pb-2" data-panel-material="">
      {pedido?.enTexto && pedido.nombre ? (
        <p className="mto-nota mt-0! mb-2.5">
          <Icono nombre="info" tamano={15} />
          <span>Se había pedido escrito: «{pedido.nombre}». Elige aquí su sistema.</span>
        </p>
      ) : null}
      {Array.from({ length: cuantas }, (_, i) => {
        const o = b.opciones[i];
        const esta = abierta === i;
        return (
          <section
            key={o?.uid ?? "nueva"}
            className="mto-op"
            data-opcion={i + 1}
            data-abierta={esta || undefined}
          >
            <header>
              <i className="mto-num not-italic">{i + 1}</i>
              <button
                type="button"
                className="mto-cr mto-op-t"
                aria-expanded={esta}
                onClick={() => {
                  setCambiando(false);
                  setAbierta(i);
                }}
              >
                <small>{i ? `Opción ${i + 1}, si no hay la ${i}` : "Opción 1"}</small>
                <b>{o?.nombre ?? "Elige el sistema"}</b>
                {o && !esta ? (
                  <small>{plural(puestas(o).length, "renglón", "renglones")}</small>
                ) : null}
              </button>
              {o && esta ? (
                <button
                  type="button"
                  className="mto-plano"
                  onClick={() => setCambiando(!cambiando)}
                >
                  {cambiando ? "Cancelar" : "Cambiar"}
                </button>
              ) : null}
              {i || (o && n > 1) ? (
                <button
                  type="button"
                  className="mto-icono"
                  aria-label={`Quitar la opción ${i + 1}`}
                  title="Quitar esta opción"
                  onClick={() => (o ? quitar(i) : setAbierta(n - 1))}
                >
                  <Icono nombre="cruz" tamano={15} grosor={2.4} />
                </button>
              ) : null}
            </header>
            {!esta ? null : o && !cambiando ? (
              <EditorOpcion
                opcion={o}
                alCambiar={(x) => poner(i, x)}
                piezas={fuentes.piezas}
                quienTrae={quienTrae}
                alGuardarSistema={fuentes.guardarComoSistema ? () => setParaSistema(o) : undefined}
              />
            ) : (
              elector
            )}
          </section>
        );
      })}
      {cuantas < OPCIONES_MAX ? (
        <button
          type="button"
          className="mto-otra"
          disabled={falta !== null}
          onClick={() => setAbierta(n)}
        >
          <Icono nombre="mas" tamano={17} grosor={2.4} />
          Agregar opción {cuantas + 1}
        </button>
      ) : null}
      <label className="mto-campo">
        <span>Observaciones</span>
        <textarea
          rows={2}
          maxLength={OBSERVACIONES_MAX}
          value={b.observaciones}
          onChange={(e) => {
            clave.current = "";
            const observaciones = e.target.value;
            setB((x) => ({ ...x, observaciones }));
          }}
        />
      </label>
      {fuentes.guardarComoSistema ? (
        <GuardarComoSistema
          opcion={paraSistema}
          sistemas={sistemas ?? []}
          guardar={fuentes.guardarComoSistema}
          alCerrar={() => setParaSistema(null)}
          alGuardado={(s) => {
            // La opción ya es ese sistema: conserva lo que se escribió.
            const id = paraSistema?.uid;
            setParaSistema(null);
            setB((x) => ({
              ...x,
              opciones: x.opciones.map((o) =>
                o.uid === id
                  ? completarConSistema(
                      {
                        ...o,
                        sistemaId: s.id,
                        nombre: s.nombre,
                        piezas: o.piezas.map((p) => ({ ...p, opcional: !p.puesta })),
                      },
                      s,
                    )
                  : o,
              ),
            }));
            void fuentes
              .sistemas()
              .catch(siFallaLaAccion(SIN_CONEXION))
              .then((r) => r.ok && vivo.current && setSistemas(r.valor));
          }}
        />
      ) : null}
    </div>
  );
}
