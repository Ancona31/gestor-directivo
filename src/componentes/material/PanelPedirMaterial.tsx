"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Boton, Icono, Modal, useVisto } from "@/componentes/ui";
import type { QuienTrae } from "@/lib/datos/material/pedido";
import {
  borradorDePedido,
  cargaDePedido,
  choqueDePedido,
  dejarPedidoDeAhora,
  completarConSistema,
  conSuTerminacion,
  faltaParaPedir,
  OBSERVACIONES_MAX,
  opcionAMedida,
  OPCIONES_MAX,
  opcionDeSistema,
  pedidoVisto,
  puestas,
  type ChoqueEscrito,
  type OpcionBorrador,
  type PedidoBorrador,
  type PedidoMaterial,
  type PedidoVisto,
} from "@/lib/material/pedido";
import { loQueSeManda } from "@/lib/material/repetir";
import type { Terminaciones } from "@/lib/material/terminaciones";
import type { Choque, Visto } from "@/lib/dominio/guardado";
import type { FilaSistema } from "@/lib/material/sistemas";
import { plural } from "@/lib/material/contratos";
import { siFallaLaAccion } from "@/lib/navegacion/acciones";
import { EditorOpcion } from "./EditorOpcion";
import { ElegirSistema } from "./ElegirSistema";
import { GuardarComoSistema } from "./GuardarComoSistema";
import { ChoqueDeMaterial } from "./ChoqueDeMaterial";
import { SIN_CONEXION, type FuentesDePedir, type GuardarPedido } from "./fuentes";
import "./material.css";

export interface PropsPanelPedirMaterial {
  abierto: boolean;
  alCerrar: () => void;
  /** «Tomás Prueba Uc · RAFI de cadera derecha». */
  descripcion?: ReactNode;
  /** Para la tarjeta de cuando alguien cambió antes el pedido. */
  paciente?: string;
  /** Alguien lo cambió antes y se queda lo de esa persona: vuelve a leer el pedido (null: no se pudo). Sin esto, se cierra. */
  alDejar?: () => Promise<PedidoMaterial | null>;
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
  /** Ya guardado: quien lo usa cierra o enseña lo que sigue (`despues`). */
  alGuardado: (borrador: PedidoBorrador) => void;
  /** Por omisión, «Guardar material»; en un formulario que todavía no se envía, otro. */
  textoGuardar?: string;
  /** Ya guardado sin cerrar el panel: lo que se ve en lugar del pedido (`PanelConVale`). */
  despues?: { titulo: string; contenido: ReactNode; acciones: ReactNode } | null;
}

/**
 * Pedir material de osteosíntesis: el mismo panel en consulta externa, Piso, urgencias y Mi servicio.
 * Lo mínimo: tocar el sistema sugerido y «Pedir». Hasta tres opciones, en orden. Nadie elige
 * proveedor; solo la jefatura ve quién trae cada cosa y puede guardar lo armado como sistema.
 */
export function PanelPedirMaterial(props: PropsPanelPedirMaterial) {
  const { abierto, alCerrar, descripcion, despues } = props;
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
      cerrarConVelo={Boolean(despues)}
      titulo={despues?.titulo ?? "Material de osteosíntesis"}
      descripcion={descripcion}
      acciones={despues ? despues.acciones : pie}
    >
      {despues ? despues.contenido : <Contenido key={vez} {...props} ponerPie={setPie} />}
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
  textoGuardar = "Guardar material",
  paciente = "",
  alCerrar,
  alDejar,
  ponerPie,
}: PropsPanelPedirMaterial & { ponerPie: (pie: ReactNode) => void }) {
  const [b, setB] = useState<PedidoBorrador>(() => inicial ?? borradorDePedido(pedido));
  /** La opción desplegada; `opciones.length` = se está eligiendo la siguiente. */
  const [abierta, setAbierta] = useState(0);
  /** «Cambiar» el sistema de una opción ya elegida. */
  const [cambiando, setCambiando] = useState(false);
  const [sistemas, setSistemas] = useState<FilaSistema[] | null>(null);
  const [quienTrae, setQuienTrae] = useState<QuienTrae | null>(null);
  const [terminaciones, setTerminaciones] = useState<Terminaciones>({});
  const [errorLista, setErrorLista] = useState<string | null>(null);
  const [abriendo, setAbriendo] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);
  const [paraSistema, setParaSistema] = useState<OpcionBorrador | null>(null);
  const [choco, setChoco] = useState<{
    choque: Choque;
    escrito: ChoqueEscrito;
    abierto: boolean;
  } | null>(null);
  // La del pedido que se abrió: si se relee con el panel abierto, lo de otra persona no se pisa.
  const [original, setOriginal] = useState(pedido);
  const [aviso, setAviso] = useState<string | null>(null);
  /** Sube al tomar el pedido de ahora: sus sistemas se completan otra vez. */
  const [lectura, setLectura] = useState(0);
  const { visto, clave, trasChoque, guardado } = useVisto("pedido", pedidoVisto(pedido));
  const f = useRef(fuentes);
  const vivo = useRef(true);

  useEffect(() => {
    vivo.current = true;
    void f.current
      .alAbrir({ dia, sistemas: b.opciones.flatMap((o) => (o.sistemaId ? [o.sistemaId] : [])) })
      .catch(siFallaLaAccion(SIN_CONEXION))
      .then((r) => {
        if (!vivo.current) return;
        if (!r.ok) return setErrorLista(r.error);
        const { sistemas: lista, quienTrae: trae, terminaciones: suyas, detalles } = r.valor;
        if (lista.ok) setSistemas(lista.valor);
        else setErrorLista(lista.error);
        setQuienTrae(trae);
        setTerminaciones(suyas ?? {});
        // Al cambiar un pedido, cada opción ofrece también lo que su sistema tiene y no se pidió.
        if (detalles.length)
          setB((x) => ({
            ...x,
            opciones: x.opciones.map((o) => {
              const s = detalles.find((d) => d.id === o.sistemaId);
              return s ? completarConSistema(o, s) : o;
            }),
          }));
      });
    return () => {
      vivo.current = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- al abrir y al tomar el pedido de ahora
  }, [lectura]);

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
    setB((x) => ({ ...x, opciones: x.opciones.filter((_, k) => k !== i) }));
    setCambiando(false);
    setAbierta(Math.max(0, Math.min(i, n - 2)));
  }

  async function guardar(
    loVisto: Visto<PedidoVisto> = visto,
    escribi: PedidoBorrador = b,
    tras: Choque | null = null,
  ) {
    if (falta || guardando) return;
    const lo = conSuTerminacion(escribi, terminaciones);
    setGuardando(true);
    setError(null);
    setAviso(null);
    const carga = cargaDePedido(lo);
    const r = await alGuardar(
      carga,
      original?.version ?? null,
      clave(loQueSeManda(carga, loVisto, tras)),
      loVisto,
    ).catch(siFallaLaAccion(SIN_CONEXION));
    if (!vivo.current) return;
    setGuardando(false);
    const choque = !r.ok && "choque" in r && r.choque;
    if (choque)
      return setChoco({ choque, escrito: choqueDePedido(lo, choque, original), abierto: true });
    setChoco((x) => x && { ...x, abierto: false });
    if (r.ok) alGuardado(lo);
    else setError(r.error);
  }

  /** Se queda lo que chocó; lo demás que escribió sigue en el panel, listo para guardar. */
  async function dejar(choque: Choque) {
    setChoco((x) => x && { ...x, abierto: false });
    if (!alDejar) return alCerrar();
    setGuardando(true);
    const nuevo = await alDejar();
    if (!vivo.current) return;
    setGuardando(false);
    if (!nuevo) return setError("No se pudo leer el pedido de ahora. Vuelve a guardar.");
    const r = dejarPedidoDeAhora(escrito.current, original, visto, nuevo, choque);
    setB(r.borrador);
    setOriginal(r.original);
    guardado(r.visto);
    setCambiando(false);
    setAbierta(0);
    setLectura((x) => x + 1);
    setAviso(
      r.queda
        ? "Quedó el de ahora. Lo demás que cambiaste sigue aquí: falta guardarlo."
        : "Quedó el pedido de ahora.",
    );
  }

  const accion = useRef(guardar);
  const escrito = useRef(b);
  useEffect(() => {
    accion.current = guardar;
    escrito.current = b;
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
        ) : aviso ? (
          <p className="mto-mini text-center" role="status">
            {aviso}
          </p>
        ) : null}
        <Boton
          tamano="grande"
          disabled={falta !== null}
          cargando={guardando}
          textoCargando="Guardando…"
          onClick={() => void accion.current()}
        >
          {textoGuardar}
        </Boton>
      </>,
    );
  }, [ponerPie, error, falta, aviso, guardando, textoGuardar]);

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
      <ChoqueDeMaterial
        escrito={choco?.escrito ?? null}
        abierto={choco?.abierto ?? false}
        descripcion={paciente ? `Material · ${paciente}` : "Material"}
        guardando={guardando}
        alPoner={() => choco && void guardar(trasChoque(choco.choque), b, choco.choque)}
        alJuntar={(observaciones) => {
          if (!choco) return;
          const lo = { ...b, observaciones };
          setB(lo);
          void guardar(trasChoque(choco.choque), lo, choco.choque);
        }}
        alDejar={() => choco && void dejar(choco.choque)}
        alCerrar={() => setChoco((x) => x && { ...x, abierto: false })}
      />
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
                terminaciones={terminaciones}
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
