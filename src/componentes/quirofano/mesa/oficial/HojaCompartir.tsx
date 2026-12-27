"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { enlaceDelDiaAccion } from "@/app/(personal)/quirofano/colegiada/enlace-dia-acciones";
import { Alerta, Boton, copiarTexto, Esqueleto, Hoja, Icono, useZona } from "@/componentes/ui";
import { trazoQr } from "@/lib/acceso/qr";
import { compartirEnlace } from "@/lib/dominio/quirofano/compartir-enlace";
import {
  avisoDeChoque,
  ENLACE_ANTERIOR,
  type AccionEnlaceDia,
  type EnlaceDia,
  type EnlaceVisto,
  type QueEnlace,
} from "@/lib/dominio/quirofano/mesa/enlace-dia";
import { noSabemosSi } from "@/lib/dominio/quirofano/mesa/textos";
import { fallaDeAccionCallada } from "@/lib/navegacion/acciones";
import { DireccionCorta } from "./DireccionCorta";
import "./oficial.css";

export interface PedidoCompartir {
  /** Se acaba de liberar: «Programación liberada» o «Versión 2 liberada». */
  recien?: string;
}

/** Lo que dice de cada dirección fija. */
const TEXTOS: Record<QueEnlace, { titulo: string; manda: string; nota: string; cambiar: string }> =
  {
    programacion: {
      titulo: "Compartir la programación",
      manda: "Programación quirúrgica",
      nota: "Siempre es el mismo enlace, mientras no lo cambies por otro. Quien lo tenga lo abre sin cuenta, solo para leer, y ve nombres completos. Cada día deja de verse cuando termina.",
      cambiar: "La dirección guardada y el QR de ahora dejan de servir, para todos",
    },
    colegiada: {
      titulo: "Compartir la colegiada",
      manda: "Programación de la colegiada",
      nota: "Siempre es el mismo enlace, mientras no lo cambies por otro. Quien lo tenga lo abre sin cuenta, solo para leer, y ve nombres, NSS y diagnósticos. Enseña las semanas autorizadas hasta que terminan; antes del cierre no muestra nada.",
      cambiar: ENLACE_ANTERIOR,
    },
  };

/**
 * «Compartir la programación» (maqueta aprobada por Ángel el 26-dic): la dirección pública, siempre la misma,
 * solo para moderadores. Se crea la primera vez que se abre. La app no la manda a nadie: la comparte la persona
 * desde su celular o la copia. Apagarla y encenderla no la cambia; solo «Cambiarlo por otro».
 *
 * `que`: la de la programación (1394) o la semanal de la colegiada (1415). `alCambiar`: cómo quedó, cada vez;
 * que no cambie entre dibujos.
 */
export function HojaCompartir({
  pedido = {},
  que = "programacion",
  alCambiar,
}: {
  pedido?: PedidoCompartir;
  que?: QueEnlace;
  alCambiar?: (e: EnlaceDia) => void;
}) {
  const [abierta, setAbierta] = useState(true);
  const [e, setE] = useState<EnlaceDia | null>(null);
  const [ocupado, setOcupado] = useState<AccionEnlaceDia | null>("compartir");
  const [aviso, setAviso] = useState<{ texto: string; mal: boolean } | null>(null);
  const [cambiar, setCambiar] = useState(false);
  const zona = useZona();
  const vivo = useRef(true);
  useEffect(() => {
    vivo.current = true;
    return () => {
      vivo.current = false;
    };
  }, []);

  const recibir = useCallback(
    (
      r: Awaited<ReturnType<typeof enlaceDelDiaAccion>> | null,
      exito?: string,
      antes: EnlaceVisto | null = null,
    ) => {
      if (!vivo.current) return;
      setOcupado(null);
      if (!r?.ok) return setAviso({ texto: r?.mensaje ?? noSabemosSi(), mal: true });
      setE(r.enlace);
      alCambiar?.(r.enlace);
      setAviso(
        r.enlace.choque
          ? { texto: avisoDeChoque(r.enlace, antes, zona), mal: true }
          : exito
            ? { texto: exito, mal: false }
            : null,
      );
    },
    [zona, alCambiar],
  );
  const hacer = (accion: AccionEnlaceDia, exito?: string) => {
    const visto = e?.visto ?? null;
    setOcupado(accion);
    setAviso(null);
    void enlaceDelDiaAccion({ que, accion, visto })
      .catch(fallaDeAccionCallada)
      .then((r) => recibir(r, exito, visto));
  };
  useEffect(() => {
    void enlaceDelDiaAccion({ que, accion: "compartir" })
      .catch(fallaDeAccionCallada)
      .then((r) => recibir(r));
  }, [que, recibir]);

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
    const r = await compartirEnlace({ titulo: TEXTOS[que].manda, url }, navigator, copiarTexto);
    if (r === "copiado") setAviso({ texto: "Enlace copiado", mal: false });
    else if (r === "fallo") setAviso({ texto: "No se pudo compartir el enlace.", mal: true });
  };

  const cambiarlo = (detalle: string) => (
    <button
      type="button"
      disabled={ocupado !== null}
      onClick={() => setCambiar(true)}
      data-cambiar-dia=""
    >
      <span>
        Cambiarlo por otro
        <small>{detalle}</small>
      </span>
      <Icono nombre="repetir" tamano={18} />
    </button>
  );

  return (
    <>
      <Hoja
        abierto={abierta}
        alCerrar={() => setAbierta(false)}
        titulo={TEXTOS[que].titulo}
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
              disabled={ocupado !== null}
              onClick={() => hacer("encender", "Enlace encendido. Es el mismo de siempre")}
              data-encender-dia=""
            >
              Encender el enlace
            </Boton>
          ) : null
        }
      >
        <div className="po-hoja" data-hoja-compartir="">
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
          ) : e.apagado ? (
            <>
              <p className="po-nota" data-enlace-dia-apagado="">
                El enlace está apagado: nadie puede abrirlo. Al encenderlo vuelve el mismo; nadie
                tiene que guardarlo otra vez.
              </p>
              <div className="po-op">
                {cambiarlo(
                  "Si llegó a quien no debía: sale uno nuevo, ya encendido, y el apagado no vuelve a abrir",
                )}
              </div>
            </>
          ) : (
            <>
              {url && computadora ? <QrDelDia url={url} /> : null}
              <div className="po-op">
                {url && !computadora ? (
                  <button type="button" onClick={() => void copiar()} data-copiar-dia="">
                    <span>
                      Copiar enlace
                      <small className="po-url">
                        <DireccionCorta url={url} />
                      </small>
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
                {cambiarlo(TEXTOS[que].cambiar)}
                <button
                  type="button"
                  disabled={ocupado !== null}
                  onClick={() => hacer("apagar", "Enlace apagado")}
                  data-apagar-dia=""
                >
                  <span>
                    Apagar el enlace
                    <small>
                      Ya no abre y a quien lo esté viendo se le quita. Al encenderlo vuelve el mismo
                    </small>
                  </span>
                  <Icono nombre="candado" tamano={18} />
                </button>
              </div>
              <p className="po-nota">
                {url
                  ? TEXTOS[que].nota
                  : "El enlace sigue abriendo, pero ya no se puede volver a copiar. Cámbialo por otro para compartirlo."}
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
        mensaje={
          e?.apagado
            ? "Sale uno nuevo, ya encendido. El apagado y su código QR no vuelven a abrir. Todos tendrán que guardar el nuevo."
            : "La dirección que la gente guardó y el código QR anterior dejan de servir. Todos tendrán que guardar la nueva."
        }
        acciones={[
          { etiqueta: "Cancelar", estilo: "cancelar", alElegir: () => setCambiar(false) },
          {
            etiqueta: "Cambiar",
            alElegir: () => {
              setCambiar(false);
              hacer("cambiar", "Enlace nuevo. El anterior y su código QR ya no abren");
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
        <small>Se escanea o se manda el enlace. Se guarda una sola vez.</small>
        <small className="po-url">
          <DireccionCorta url={url} />
        </small>
      </div>
    </div>
  );
}
