"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { enlaceDelDiaAccion } from "@/app/(personal)/quirofano/colegiada/enlace-dia-acciones";
import { Alerta, Boton, copiarTexto, Esqueleto, Hoja, Icono } from "@/componentes/ui";
import { trazoQr } from "@/lib/acceso/qr";
import { compartirEnlace } from "@/lib/dominio/quirofano/compartir-enlace";
import {
  cuandoCaduca,
  direccionCorta,
  type AccionEnlaceDia,
  type EnlaceDia,
} from "@/lib/dominio/quirofano/mesa/enlace-dia";
import { cuandoFranja, laDe } from "@/lib/dominio/quirofano/mesa/franja";
import { noSabemosSi } from "@/lib/dominio/quirofano/mesa/textos";
import { fallaDeAccionCallada } from "@/lib/navegacion/acciones";
import "./oficial.css";

export interface PedidoCompartir {
  /** Un día de la liberación: el enlace es de todos los que se liberaron con él. */
  dia: string;
  /** Se acaba de liberar: «Programación liberada» o «Versión 2 liberada». */
  recien?: string;
}

const OTRA_PERSONA = "Otra persona ya lo había cambiado. Este es el de ahora.";

/**
 * «Compartir la del día» (maqueta aprobada por Ángel el 25-dic): el enlace público de lo ya liberado,
 * solo para moderadores. Se crea la primera vez que se abre. La app no lo manda a nadie: lo comparte
 * la persona desde su celular o lo copia. Apagarlo o cambiarlo es de ese enlace, el que se ve.
 */
export function HojaCompartir({ pedido, hoy }: { pedido: PedidoCompartir; hoy: string }) {
  const [abierta, setAbierta] = useState(true);
  const [e, setE] = useState<EnlaceDia | null>(null);
  const [ocupado, setOcupado] = useState<AccionEnlaceDia | null>("compartir");
  const [aviso, setAviso] = useState<{ texto: string; mal: boolean } | null>(null);
  const [cambiar, setCambiar] = useState(false);
  const { dia } = pedido;
  const vivo = useRef(true);
  useEffect(() => {
    vivo.current = true;
    return () => {
      vivo.current = false;
    };
  }, []);

  const recibir = useCallback(
    (r: Awaited<ReturnType<typeof enlaceDelDiaAccion>> | null, exito?: string) => {
      if (!vivo.current) return;
      setOcupado(null);
      if (!r?.ok) return setAviso({ texto: r?.mensaje ?? noSabemosSi(), mal: true });
      setE(r.enlace);
      setAviso(
        r.enlace.choque
          ? { texto: OTRA_PERSONA, mal: true }
          : exito
            ? { texto: exito, mal: false }
            : null,
      );
    },
    [],
  );
  const hacer = (accion: AccionEnlaceDia, exito?: string) => {
    setOcupado(accion);
    setAviso(null);
    void enlaceDelDiaAccion({ accion, dia, visto: e?.id })
      .catch(fallaDeAccionCallada)
      .then((r) => recibir(r, exito));
  };
  useEffect(() => {
    void enlaceDelDiaAccion({ accion: "compartir", dia })
      .catch(fallaDeAccionCallada)
      .then((r) => recibir(r));
  }, [dia, recibir]);

  const url = e?.url ?? null;
  // Se abre con un toque: aquí ya hay ventana.
  const computadora = window.matchMedia("(min-width: 640px) and (hover: hover)").matches;
  const copiar = async () =>
    setAviso(
      url && (await copiarTexto(url))
        ? { texto: "Enlace copiado", mal: false }
        : { texto: "No se pudo copiar el enlace.", mal: true },
    );
  const compartir = async () => {
    if (!url) return;
    const r = await compartirEnlace(
      { titulo: "Programación quirúrgica", url },
      navigator,
      copiarTexto,
    );
    if (r === "copiado") setAviso({ texto: "Enlace copiado", mal: false });
    else if (r === "fallo") setAviso({ texto: "No se pudo compartir el enlace.", mal: true });
  };

  const dias = e?.dias ?? [dia];
  return (
    <>
      <Hoja
        abierto={abierta}
        alCerrar={() => setAbierta(false)}
        titulo={dias.length > 1 ? `Compartir ${laDe(dias, hoy)}` : "Compartir la del día"}
        descripcion={dias.length > 1 ? undefined : cuandoFranja(dias)}
        estiloTitulo="grande"
        justa
        acciones={
          url ? (
            <Boton
              icono={computadora ? "copiar" : "compartir"}
              ancho="movil"
              onClick={() => void (computadora ? copiar() : compartir())}
              data-compartir-dia=""
            >
              {computadora ? "Copiar enlace" : "Compartir enlace"}
            </Boton>
          ) : e?.apagado ? (
            <Boton
              ancho="movil"
              cargando={ocupado === "encender"}
              onClick={() => hacer("encender", "Enlace nuevo encendido")}
              data-encender-dia=""
            >
              Encender el enlace
            </Boton>
          ) : null
        }
      >
        <div className="po-hoja" data-hoja-compartir={e?.dias.join(",") ?? ""}>
          {pedido.recien ? (
            <div className="po-op">
              <div className="po-camb" data-tono="verde">
                <b>{pedido.recien}</b>
              </div>
            </div>
          ) : null}
          {aviso ? (
            <p className="po-paq" data-tono={aviso.mal ? "naranja" : "verde"} role="status">
              {aviso.texto}
            </p>
          ) : null}
          {!e ? (
            ocupado ? (
              <Esqueleto forma="bloque" className="h-40 w-full" />
            ) : (
              <div className="po-op">
                <button type="button" onClick={() => hacer("compartir")}>
                  <span className="text-acento">Volver a intentar</span>
                </button>
              </div>
            )
          ) : e.caducado ? (
            <p className="po-nota">Esa programación ya terminó y su enlace dejó de abrir.</p>
          ) : e.apagado ? (
            <p className="po-nota" data-enlace-dia-apagado="">
              El enlace está apagado: nadie puede abrirlo. Al encenderlo sale uno nuevo; el que ya
              compartiste no vuelve a abrir.
            </p>
          ) : (
            <>
              {url && computadora ? <QrDelDia url={url} /> : null}
              <div className="po-op">
                {url && !computadora ? (
                  <button type="button" onClick={() => void copiar()} data-copiar-dia="">
                    <span>
                      Copiar enlace
                      <small className="po-url">{direccionCorta(url)}</small>
                    </span>
                    <Icono nombre="copiar" tamano={18} />
                  </button>
                ) : null}
                {url ? (
                  <a
                    href={url}
                    target="_blank"
                    rel="noreferrer"
                    className="po-op-enlace"
                    data-ver-publica=""
                  >
                    <span>Ver lo que ven los demás</span>
                    <Icono nombre="chevron-derecha" tamano={15} />
                  </a>
                ) : null}
                <button
                  type="button"
                  disabled={ocupado !== null}
                  onClick={() => setCambiar(true)}
                  data-cambiar-dia=""
                >
                  <span>
                    Cambiarlo por otro
                    <small>El que ya compartiste deja de abrir, para todos</small>
                  </span>
                  <Icono nombre="repetir" tamano={18} />
                </button>
                <button
                  type="button"
                  disabled={ocupado !== null}
                  onClick={() => hacer("apagar", "Enlace apagado")}
                  data-apagar-dia=""
                >
                  <span>
                    Apagar el enlace
                    <small>
                      Ya no abre. A quien lo esté viendo se le quita en 30 segundos; sin red, en 2
                      minutos
                    </small>
                  </span>
                  <Icono nombre="candado" tamano={18} />
                </button>
              </div>
              <p className="po-nota">
                {url
                  ? "Quien tenga el enlace lo abre sin cuenta, solo para leer, y ve nombres completos. "
                  : "El enlace sigue abriendo, pero ya no se puede volver a copiar. Cámbialo por otro para compartirlo. "}
                {dias.length > 1 ? "Cada día deja de verse cuando termina." : cuandoCaduca(dias)}
              </p>
            </>
          )}
        </div>
      </Hoja>
      <Alerta
        abierto={cambiar}
        alCerrar={() => setCambiar(false)}
        icono="repetir"
        titulo="¿Cambiar el enlace?"
        mensaje="El que ya compartiste deja de abrir. Comparte el nuevo."
        acciones={[
          { etiqueta: "Cancelar", estilo: "cancelar", alElegir: () => setCambiar(false) },
          {
            etiqueta: "Cambiar",
            alElegir: () => {
              setCambiar(false);
              hacer("cambiar", "Enlace nuevo. El anterior ya no abre");
            },
          },
        ]}
      />
    </>
  );
}

function QrDelDia({ url }: { url: string }) {
  const { lado, d } = useMemo(() => trazoQr(url), [url]);
  return (
    <div className="po-qr">
      <svg
        viewBox={`-1 -1 ${lado + 2} ${lado + 2}`}
        shapeRendering="crispEdges"
        role="img"
        aria-label="Código QR del enlace"
      >
        <path fill="#000" d={d} />
      </svg>
      <div>
        <b>Para abrirla en un celular</b>
        <small>Se escanea o se manda el enlace.</small>
        <small className="po-url">{direccionCorta(url)}</small>
      </div>
    </div>
  );
}
