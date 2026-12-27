"use client";

import { useState } from "react";
import { Boton, Icono, Modal, useVisto } from "@/componentes/ui";
import type { Choque, Visto } from "@/lib/dominio/guardado";
import {
  choqueDeMarca,
  folioDeVale,
  marcasVistas,
  notaDePedido,
  porQueDe,
  TEXTO_NO_CAMBIA,
  textoDePedido,
  type ChoqueEscrito,
  type EstadoPedido,
  type Impresion,
  type MarcasVistas,
  type OpcionPedida,
  type OtroPedido,
  type PedidoMaterial,
  type RenglonPedido,
} from "@/lib/material/pedido";
import { esViejo } from "@/lib/material/guardado";
import { loQueSeManda } from "@/lib/material/repetir";
import { claveCompleta } from "@/lib/material/terminaciones";
import { fechaCorta } from "@/lib/material/contratos";
import { siFallaLaAccion } from "@/lib/navegacion/acciones";
import { ChoqueDeMaterial } from "./ChoqueDeMaterial";
import { InsigniaMaterial } from "./InsigniaMaterial";
import { CorregirImpresion, useImprimirVale, type FuentesDeVale } from "./ImprimirVale";
import { SIN_CONEXION, type MarcarOpcion } from "./fuentes";
import "./material.css";

export interface PropsTarjetaMaterial {
  pedido: PedidoMaterial;
  /** «Tomás Prueba Uc». */
  paciente: string;
  /**
   * Pedir o cambiar (abre el panel). Sin esto, la tarjeta es de solo lectura. Quien no puede cambiarlo
   * (lo dice el pedido) no ve el botón: ve por qué.
   */
  alPedir?: () => void;
  /** «No requiere», mientras no haya pedido (lo guarda quien la usa). */
  alNoRequerir?: () => void;
  /** Jefatura: confirmar a mano. */
  alMarcar?: MarcarOpcion;
  /** El PDF del vale (`rutaDelVale`) y dónde se anota. Sin esto no se imprime. */
  vale?: {
    ruta: string;
    fuentes: FuentesDeVale;
    /** Cómo quedó lo impreso. null: hay que volver a leer el pedido. */
    alCambiar: (i: Impresion | null) => void;
  };
}

/** Dónde vive el vale de una cirugía o de un paciente. */
export const rutaDelVale = (d: { cirugiaId: string } | { estanciaId: string }): string =>
  "cirugiaId" in d
    ? `/api/material/vale?cirugia=${d.cirugiaId}`
    : `/api/material/vale?estancia=${d.estanciaId}`;

const ESTADO_OPCION: Record<OpcionPedida["estado"], { estado: EstadoPedido; texto?: string }> = {
  confirmada: { estado: "confirmado" },
  sin_existencia: { estado: "sin_existencia" },
  pendiente: { estado: "solicitado" },
};

const SIN_VALE: FuentesDeVale = {
  marcar: async () => SIN_CONEXION(),
  quitar: async () => SIN_CONEXION(),
};

/**
 * La tarjeta «Material» de una cirugía o de un paciente: el estado, cada opción con lo que se sabe de
 * ella y, a un toque, ver las piezas, imprimir el vale y cambiar. La jefatura ve además quién trae
 * cada opción y puede confirmar a mano. Lo que no viene en ningún contrato solo se dice en la gestión
 * del material (Ángel, 25-dic).
 */
export function TarjetaMaterial({
  pedido: p,
  paciente,
  alPedir,
  alNoRequerir,
  alMarcar,
  vale,
}: PropsTarjetaMaterial) {
  const [viendo, setViendo] = useState(false);
  const [marcando, setMarcando] = useState(false);
  const delVale = useImprimirVale({
    ruta: vale?.ruta ?? "",
    paciente,
    fuentes: vale?.fuentes ?? SIN_VALE,
    alCambiar: vale?.alCambiar,
  });
  const imprimir = vale ? delVale : null;
  const nota = notaDePedido(p);
  const pedir = p.puedeCambiar ? alPedir : undefined;
  const porQueNo =
    alPedir && p.motivoNoCambia && p.motivoNoCambia !== "cerrado"
      ? TEXTO_NO_CAMBIA[p.motivoNoCambia]
      : null;
  const mano = p.esJefe && p.abierto && alMarcar && p.opciones.length > 0;
  const marcada = p.opciones.some((o) => o.aMano);
  const pedido = p.opciones.length > 0;
  // La nota es una por proveedor para todo el pedido: se enseña donde explica un «no», no en cada opción.
  const dichas = new Set(
    p.opciones.flatMap((o) =>
      o.respuestas.flatMap((r) => (r.estado === "sin_existencia" && r.nota ? [r.nota] : [])),
    ),
  );

  return (
    <div className="mto">
      <section className="mto-tarjeta" aria-label="Material" data-tarjeta-material={p.estado}>
        <header>
          {p.operada && !pedido && !p.enTexto ? (
            <small data-operada-sin-pedido="">Se operó sin pedido de material</small>
          ) : (
            <InsigniaMaterial
              grande
              estado={p.estado}
              opcion={p.opcionConfirmada}
              nombre={p.opciones.find((o) => o.orden === p.opcionConfirmada)?.nombre}
            />
          )}
          <span className="mto-acciones">
            {pedido ? (
              <>
                <button
                  type="button"
                  className="mto-icono"
                  aria-label="Ver las piezas pedidas"
                  title="Ver las piezas pedidas"
                  onClick={() => setViendo(true)}
                >
                  <Icono nombre="lista" tamano={19} />
                </button>
                {imprimir ? (
                  <button
                    type="button"
                    className="mto-icono"
                    aria-label="Imprimir solicitud"
                    title="Imprimir solicitud"
                    onClick={imprimir.abrir}
                  >
                    <Icono nombre="imprimir" tamano={19} />
                  </button>
                ) : null}
                {pedir ? (
                  <button
                    type="button"
                    className="mto-icono"
                    aria-label="Cambiar el pedido"
                    title="Cambiar el pedido"
                    onClick={pedir}
                  >
                    <Icono nombre="lapiz" tamano={18} />
                  </button>
                ) : null}
              </>
            ) : (
              <>
                {p.estado === "sin_contestar" && alNoRequerir ? (
                  <Boton tamano="compacto" variante="gris" onClick={alNoRequerir}>
                    No requiere
                  </Boton>
                ) : p.estado === "falta_pedir" && p.abierto && alNoRequerir ? (
                  // Se contestó «Sí» por error: la salida, sin competir con «Elegir material».
                  <button type="button" className="mto-plano" onClick={alNoRequerir}>
                    No requiere
                  </button>
                ) : null}
                {pedir ? (
                  <Boton
                    tamano="compacto"
                    variante={p.estado === "no_requiere" || p.enTexto ? "gris" : "primario"}
                    onClick={pedir}
                  >
                    {p.enTexto ? "Completar pedido" : "Elegir material"}
                  </Boton>
                ) : null}
              </>
            )}
          </span>
        </header>
        {p.enTexto && p.nombre ? (
          <p className="mt-2 [overflow-wrap:anywhere]">
            <b>{p.nombre}</b>
            {p.solicitadaPor ? <small>Lo pidió {p.solicitadaPor}</small> : null}
          </p>
        ) : null}
        <PorQue p={p} />
        {nota ? (
          <p className="mto-nota" data-aviso={nota.aviso || undefined}>
            <Icono nombre={nota.aviso ? "atencion" : "info"} tamano={15} />
            <span>{nota.texto}</span>
          </p>
        ) : null}
        {porQueNo ? (
          <p className="mto-nota" data-no-cambia={p.motivoNoCambia}>
            <Icono nombre="candado" tamano={15} />
            <span>{porQueNo}</span>
          </p>
        ) : null}
        {pedido ? (
          <div className="mto-ops">
            {p.opciones.map((o) => (
              <Opcion
                key={o.id}
                o={o}
                manda={o.orden === p.opcionConfirmada}
                esJefe={p.esJefe}
                dichas={dichas}
              />
            ))}
          </div>
        ) : null}
        {imprimir && pedido && p.impresion ? (
          <CorregirImpresion clave={p.impresion} vale={imprimir} />
        ) : null}
        {mano && (p.estado !== "confirmado" || marcada) ? (
          <div className="mto-pie">
            <Boton tamano="compacto" variante="gris" onClick={() => setMarcando(true)}>
              <Icono nombre="cheque" tamano={15} grosor={2.4} className="mr-1.5" />
              {marcada ? "Cambiar lo marcado a mano" : "Marcar confirmado a mano"}
            </Boton>
          </div>
        ) : null}
      </section>
      {p.otros.map((o) => (
        <Otro key={o.solicitudId} o={o} paciente={paciente} />
      ))}
      {imprimir?.piezas}
      <VerPedido
        abierto={viendo}
        alCerrar={() => setViendo(false)}
        pedido={p}
        paciente={paciente}
      />
      {mano ? (
        <MarcarAMano
          abierto={marcando}
          alCerrar={() => setMarcando(false)}
          pedido={p}
          paciente={paciente}
          alMarcar={alMarcar}
        />
      ) : null}
    </div>
  );
}

/** Por qué volvió a «Solicitado» o no se sabe de cuál cirugía es. */
const PorQue = ({ p }: { p: Parameters<typeof porQueDe>[0] }) =>
  porQueDe(p).map((x) => (
    <p key={x} className="mto-nota" data-por-que="">
      <Icono nombre="info" tamano={15} />
      <span>{x}</span>
    </p>
  ));

/** «M-000002», siempre en un renglón: el guion lo partía. */
const Folio = ({ n }: { n: number }) => <span className="whitespace-nowrap">{folioDeVale(n)}</span>;

/** Otro pedido vivo del mismo paciente, para otra cirugía: se ve completo, sin cambiarlo aquí. */
function Otro({ o, paciente }: { o: OtroPedido; paciente: string }) {
  const [viendo, setViendo] = useState(false);
  return (
    <section
      className="mto-tarjeta mt-2"
      aria-label="Otro pedido de material"
      data-otro-pedido={o.solicitudId}
    >
      <header>
        <InsigniaMaterial
          grande
          estado={o.estado}
          opcion={o.opcionConfirmada}
          nombre={o.opciones.find((x) => x.orden === o.opcionConfirmada)?.nombre}
        />
        {o.opciones.length ? (
          <span className="mto-acciones">
            <button
              type="button"
              className="mto-icono"
              aria-label="Ver las piezas del otro pedido"
              title="Ver las piezas del otro pedido"
              onClick={() => setViendo(true)}
            >
              <Icono nombre="lista" tamano={19} />
            </button>
          </span>
        ) : null}
      </header>
      <p className="mt-2 [overflow-wrap:anywhere]">
        <b>{o.opciones.map((x) => x.nombre).join(" · ") || o.nombre}</b>
        <small>
          {["Otro pedido", o.dia ? `para el ${fechaCorta(o.dia)}` : "por programar"].join(" · ")}
          {o.folio ? (
            <>
              {" · solicitud "}
              <Folio n={o.folio} />
            </>
          ) : null}
        </small>
      </p>
      <PorQue p={o} />
      <VerPedido
        abierto={viendo}
        alCerrar={() => setViendo(false)}
        pedido={o}
        paciente={paciente}
      />
    </section>
  );
}

function Opcion({
  o,
  manda,
  esJefe,
  dichas,
}: {
  o: OpcionPedida;
  manda: boolean;
  esJefe: boolean;
  dichas: ReadonlySet<string>;
}) {
  const varias = o.respuestas.length > 1;
  const conQueja = o.respuestas.filter(
    (r) => r.estado === "sin_existencia" || (r.nota && !dichas.has(r.nota)),
  );
  const e = ESTADO_OPCION[o.estado];
  return (
    <div className="mto-opcion" data-manda={manda || undefined} data-estado={o.estado}>
      <i>{o.orden}</i>
      <span className="mto-cr">
        <b>{o.nombre}</b>
        {o.aMano ? (
          <small>{o.aMano}, a mano</small>
        ) : esJefe && !varias && o.respuestas[0]?.empresa ? (
          <small>{o.respuestas[0].empresa}</small>
        ) : null}
        {esJefe && varias && !o.aMano
          ? o.respuestas.map((r) => (
              <small key={r.empresa} className="mto-quien">
                <Icono
                  nombre={
                    r.estado === "confirmada"
                      ? "cheque"
                      : r.estado === "sin_existencia"
                        ? "cruz"
                        : "reloj"
                  }
                  tamano={13}
                  grosor={2.4}
                />
                <span>
                  {r.empresa}:{" "}
                  {r.estado === "confirmada"
                    ? "confirmó"
                    : r.estado === "sin_existencia"
                      ? "no tiene"
                      : "falta que conteste"}
                </span>
              </small>
            ))
          : null}
        {conQueja.map((r, i) => (
          <small key={i} className={r.estado === "sin_existencia" ? "mto-rojo" : undefined}>
            {[
              r.estado === "sin_existencia"
                ? r.sinNada || !r.faltan.length
                  ? "No tiene el sistema"
                  : `No tiene: ${r.faltan.join(", ")}`
                : null,
              r.nota ? `«${r.nota}»` : null,
            ]
              .filter(Boolean)
              .join(" · ")}
          </small>
        ))}
      </span>
      <InsigniaMaterial estado={e.estado} />
    </div>
  );
}

const detalle = (r: RenglonPedido) =>
  r.tipo === "juego"
    ? "Juego completo"
    : [claveCompleta(r), r.complemento].filter(Boolean).join(" · ");

export function VerPedido({
  abierto,
  alCerrar,
  pedido: p,
  paciente,
}: {
  abierto: boolean;
  alCerrar: () => void;
  pedido: PedidoMaterial | OtroPedido;
  paciente: string;
}) {
  return (
    <Modal
      abierto={abierto}
      alCerrar={alCerrar}
      titulo="Material pedido"
      descripcion={`${paciente} · ${textoDePedido(p)}`}
    >
      <div className="mto">
        {p.opciones.map((o) => (
          <section key={o.id}>
            <h3 className="mto-sub">
              Opción {o.orden} · {o.nombre}
            </h3>
            <ul role="list" className="mto-pedido">
              {o.renglones.map((r, i) => (
                <li key={i}>
                  <span className="mto-cr">
                    {r.nombre}
                    <small>{detalle(r)}</small>
                  </span>
                  {r.tipo === "juego" ? null : r.cantidad ? (
                    <b>{r.cantidad}</b>
                  ) : (
                    <span className="mto-falta flex-none">Sin número</span>
                  )}
                </li>
              ))}
            </ul>
          </section>
        ))}
        {p.observaciones ? (
          <>
            <h3 className="mto-sub">Observaciones</h3>
            <p className="px-0.5 [overflow-wrap:anywhere]">{p.observaciones}</p>
          </>
        ) : null}
        {p.solicitadaPor ? <p className="mto-mini mt-3!">Lo pidió {p.solicitadaPor}</p> : null}
        {p.folio ? (
          <p className="mto-mini">
            Solicitud <Folio n={p.folio} />, {p.impreso ? "impresa" : "sin imprimir"}
          </p>
        ) : null}
      </div>
    </Modal>
  );
}

function MarcarAMano({
  abierto,
  alCerrar,
  pedido: p,
  paciente,
  alMarcar,
}: {
  abierto: boolean;
  alCerrar: () => void;
  pedido: PedidoMaterial;
  paciente: string;
  alMarcar: MarcarOpcion;
}) {
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { visto, clave, trasChoque, guardado } = useVisto(
    abierto ? (p.solicitudId ?? "pedido") : null,
    marcasVistas(p),
  );
  const [choco, setChoco] = useState<{
    opcion: OpcionPedida;
    estado: "confirmada" | "pendiente";
    choque: Choque;
    escrito: ChoqueEscrito;
    abierto: boolean;
  } | null>(null);
  async function marcar(
    o: OpcionPedida,
    estado: "confirmada" | "pendiente",
    loVisto: Visto<MarcasVistas> = visto,
    tras: Choque | null = null,
  ) {
    setOcupado(true);
    setError(null);
    const r = await alMarcar(
      o.id,
      estado,
      p.version,
      loVisto,
      clave(loQueSeManda([o.id, estado], loVisto, tras)),
    ).catch(siFallaLaAccion(SIN_CONEXION));
    setOcupado(false);
    const choque = !r.ok && "choque" in r && r.choque;
    if (choque) {
      const escrito = choqueDeMarca(p, o.id, estado, choque);
      return setChoco({ opcion: o, estado, choque, escrito, abierto: true });
    }
    setChoco((x) => x && { ...x, abierto: false });
    if (r.ok) return alCerrar();
    // Alguien cambió el pedido: la lista ya trae lo de ahora, y marcar de nuevo es otro guardado.
    if (esViejo(r)) guardado(marcasVistas(p));
    setError(r.error);
  }
  return (
    <Modal
      abierto={abierto}
      alCerrar={alCerrar}
      tamano="chico"
      titulo="Marcar confirmado a mano"
      descripcion="Queda a tu nombre"
    >
      <div className="mto">
        <p className="mto-mini mt-0!">¿Cuál opción ya está segura?</p>
        <div className="mto-lista">
          {p.opciones.map((o) => (
            <button
              key={o.id}
              type="button"
              className="mto-fila"
              disabled={ocupado}
              onClick={() => void marcar(o, o.aMano ? "pendiente" : "confirmada")}
            >
              <span className="mto-cr">
                <b>
                  {o.orden}. {o.nombre}
                </b>
                {o.aMano ? <small>Quitar la marca de {o.aMano}</small> : null}
              </span>
              <Icono nombre={o.aMano ? "cruz" : "chevron-derecha"} tamano={15} />
            </button>
          ))}
        </div>
        {error ? (
          <p className="mto-error mt-2" role="alert">
            {error}
          </p>
        ) : null}
        <ChoqueDeMaterial
          escrito={choco?.escrito ?? null}
          abierto={abierto && (choco?.abierto ?? false)}
          descripcion={`Material · ${paciente}`}
          guardando={ocupado}
          alPoner={() =>
            choco && void marcar(choco.opcion, choco.estado, trasChoque(choco.choque), choco.choque)
          }
          // No hay nada escrito: con la X se vuelve a la lista, y marcar otra vez vuelve a chocar.
          alCerrar={() => setChoco((x) => x && { ...x, abierto: false })}
          alDejar={() => {
            setChoco((x) => x && { ...x, abierto: false });
            alCerrar();
          }}
        />
      </div>
    </Modal>
  );
}
