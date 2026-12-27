"use client";

import { useState } from "react";
import { HojaImprimirPDF } from "@/componentes/impresion/HojaImprimirPDF";
import { Boton, Icono, Interruptor } from "@/componentes/ui";
import { ElegirFotoOPdf } from "@/componentes/fotos/ElegirFotoOPdf";
import { RecorteDocumento } from "@/componentes/fotos/RecorteDocumento";
import { HojaCompartir } from "@/componentes/quirofano/mesa/oficial/HojaCompartir";
import type { Actas, ResumenActa } from "@/lib/datos/quirofano/colegiada-directorio";
import {
  momentoLargo,
  problemaFotoActa,
  textoSemana,
} from "@/lib/dominio/quirofano/acta-colegiada";
import { direccionCorta, type EnlaceDia } from "@/lib/dominio/quirofano/mesa/enlace-dia";
import { noSabemosSi } from "@/lib/dominio/quirofano/mesa/textos";
import { crearClaves } from "@/componentes/quirofano/mesa/claves";
import { TITULO_RECORTE, modoDeRecorteQuirofano } from "@/lib/dominio/quirofano/recorte-fotos";
import { comprimirFoto } from "@/lib/archivos/comprimir";
import { subirConProgreso } from "@/app/(personal)/_piso/subida";
import {
  confirmarFotoActaAccion,
  envioAutomaticoAccion,
  generarAnexoAccion,
  leerActasAccion,
  prepararFotoActaAccion,
  quitarFotoActaAccion,
  verFotoActaAccion,
} from "@/lib/servidor/quirofano/acta-colegiada";
import { fallaDeAccion, siFallaLaAccion } from "@/lib/navegacion/acciones";
import { useAviso } from "./estado";
import { Pie, Titulo } from "./Piezas";
import "./personas.css";

/**
 * Enlace público y actas de la colegiada (E4C; especificación §6.5–§6.7; maqueta
 * quirofano-colegiada.html, `cfgPub` y `vActa`).
 *
 *  - Enlace público (solo el moderador): siempre el mismo (1489); se comparte, se enciende o apaga y se
 *    cambia en la misma hoja que la programación (`HojaCompartir`). Antes del cierre el enlace no muestra
 *    nada. La app solo comparte el enlace: no envía nada a PHEDS ni a ningún sistema del IMSS.
 *  - Actas: cada una se guardó tal como se generó al cerrar; se imprime y se firma a mano. El
 *    moderador genera el anexo con los cambios posteriores y sube (opcional) la foto del acta
 *    firmada. Quien ve la colegiada las imprime.
 *  - La foto del acta pasa por el mismo recorte de Piso (RecorteDocumento): abre en los cuatro
 *    puntos para enderezar la hoja, con el marco recto (libre o cuadrado) a un toque; «Usar así»
 *    la comprime como una página de documento de Piso y la sube. Un PDF se sube tal cual.
 *    «Tomar foto», «Galería» y «PDF» separados, como en Piso (ElegirFotoOPdf). El archivo va directo
 *    del navegador a Storage con URL firmada (un PDF de varios MB no cabe en una acción de servidor).
 */
export function EnlaceYActas({
  enlace: enlaceInicial,
  actas: actasIniciales,
  zona,
}: {
  /** Null si quien mira no modera o no se pudo leer. */
  enlace: EnlaceDia | null;
  actas: Actas | null;
  zona: string | null;
}) {
  const [enlace, setEnlace] = useState(enlaceInicial);
  const [actas, setActas] = useState(actasIniciales);
  const { avisar, aviso } = useAviso();
  /** Cada vez que se abre lee cómo está ahora. */
  const [compartir, setCompartir] = useState(0);

  async function recargarActas() {
    const a = await leerActasAccion().catch(fallaDeAccion);
    if (a) setActas(a);
  }

  return (
    <>
      {aviso}
      {enlace ? (
        <>
          <Titulo>Enlace público de la programación</Titulo>
          <div className="cq-grupo" data-enlace-publico="">
            <div className="cq-fila">
              <span className="cq-k">
                {!enlace.visto
                  ? "Aún no se crea"
                  : enlace.apagado
                    ? "Apagado"
                    : "Encendido, siempre el mismo"}
                <small className={enlace.url ? "po-url" : undefined}>
                  {enlace.url
                    ? direccionCorta(enlace.url)
                    : !enlace.visto
                      ? "Se crea al compartirlo o al cerrar la colegiada"
                      : enlace.apagado
                        ? "Nadie puede abrirlo"
                        : "Ya no se puede volver a copiar: cámbialo por otro para compartirlo"}
                </small>
              </span>
              <Boton
                variante="tintado"
                tamano="compacto"
                icono="compartir"
                onClick={() => setCompartir((n) => n + 1)}
                data-abrir-compartir=""
              >
                {enlace.visto && !enlace.url ? "Ver opciones" : "Compartir"}
              </Boton>
            </div>
            <div className="cq-fila">
              <span className="cq-k">
                Enviar solo al cerrar la colegiada
                <small>Todavía no sale ningún mensaje: compártelo tú</small>
              </span>
              <Interruptor
                etiquetaAccesible="Enviar solo al cerrar la colegiada"
                checked={enlace.envioAutomatico === true}
                onChange={(e) => {
                  const v = e.currentTarget.checked;
                  setEnlace({ ...enlace, envioAutomatico: v });
                  void envioAutomaticoAccion(v)
                    .catch(fallaDeAccion)
                    .then((r) => {
                      if (!r?.ok) {
                        setEnlace((x) => (x ? { ...x, envioAutomatico: !v } : x));
                        if (r) avisar({ titulo: r.error, tono: "rojo" });
                      }
                    });
                }}
              />
            </div>
          </div>
          <Pie>
            Enseña las semanas autorizadas hasta que terminan; antes del cierre no muestra nada. No
            pide cuenta ni clave, es de solo lectura y no aparece en buscadores. Quien lo tenga ve
            nombres, NSS y diagnósticos. La app no envía nada a otros sistemas.
          </Pie>
          {compartir ? (
            <HojaCompartir key={compartir} que="colegiada" alCambiar={setEnlace} />
          ) : null}
        </>
      ) : null}

      {actas ? (
        <>
          <Titulo>Actas de la colegiada</Titulo>
          {actas.actas.length ? (
            <div className="ea-actas">
              {actas.actas.map((a) => (
                <TarjetaActa
                  key={a.id}
                  a={a}
                  zona={zona}
                  moderador={actas.moderador}
                  avisar={avisar}
                  alCambiar={recargarActas}
                />
              ))}
            </div>
          ) : (
            <div className="cq-grupo">
              <div className="cq-fila">
                <span className="cq-k">
                  Aún no hay actas
                  <small>
                    El acta nace sola al cerrar la colegiada y se guarda tal como se generó.
                  </small>
                </span>
              </div>
            </div>
          )}
        </>
      ) : null}
    </>
  );
}

function BotonImprimir({
  id,
  titulo,
  descripcion,
  archivo,
  texto,
}: {
  id: string;
  titulo: string;
  descripcion: string;
  archivo: string;
  texto: string;
}) {
  return (
    <HojaImprimirPDF
      ruta={`/api/quirofano/pdf?tipo=acta&acta=${id}`}
      titulo={titulo}
      descripcion={descripcion}
      orientacion="horizontal"
      sujeto="El acta"
      tituloVista={`Vista previa: ${titulo}`}
      archivo={archivo}
      errorGenerico="No se pudo generar el acta. Vuelve a intentarlo."
      disparador={
        <Boton variante="tintado" tamano="compacto" icono="imprimir">
          {texto}
        </Boton>
      }
      datosBoton={{ "data-imprimir-acta": id }}
    />
  );
}

function TarjetaActa({
  a,
  zona,
  moderador,
  avisar,
  alCambiar,
}: {
  a: ResumenActa;
  zona: string | null;
  moderador: boolean;
  avisar: (x: { titulo: string; mensaje?: string; tono?: "rojo" }) => void;
  alCambiar: () => Promise<void>;
}) {
  const [ocupado, setOcupado] = useState(false);
  const [claves] = useState(crearClaves);
  // Avance de la subida de la foto o el PDF (0–1), o null si no se está subiendo.
  const [progreso, setProgreso] = useState<number | null>(null);
  // Foto recién elegida, en el paso de recorte: lo que se sube es solo el acta, enderezada.
  const [recortar, setRecortar] = useState<File | null>(null);
  const semana = textoSemana(a.desde, a.hasta);

  async function subir(f: File) {
    let foto: Blob = f;
    if (f.type !== "application/pdf") {
      // Como una página de documento de Piso (Adjuntos.tsx, SubirDocumento).
      setProgreso(0);
      const jpeg = await comprimirFoto(f, { ladoMaximo: 1600, calidad: 0.72 }).catch(() => null);
      if (!jpeg) {
        setProgreso(null);
        return avisar({ titulo: "No se pudo preparar la foto. Tómala de nuevo.", tono: "rojo" });
      }
      foto = jpeg;
    }
    const mime = foto.type || f.type;
    // Antes de subir: el mensaje claro si pesa de más (la base lo vuelve a revisar).
    const problema = problemaFotoActa(mime, foto.size);
    if (problema) {
      setProgreso(null);
      return avisar({ titulo: problema, tono: "rojo" });
    }
    setProgreso(0);
    const r = await prepararFotoActaAccion(a.id, mime, foto.size).catch(fallaDeAccion);
    if (!r?.ok) {
      setProgreso(null);
      return avisar({ titulo: r?.error ?? "No se pudo subir la foto.", tono: "rojo" });
    }
    try {
      await subirConProgreso(r.urlFirmada, foto, mime, setProgreso);
    } catch {
      setProgreso(null);
      return avisar({
        titulo: "No se pudo subir la foto. Revisa la conexión y vuelve a intentarlo.",
        tono: "rojo",
      });
    }
    const c = await confirmarFotoActaAccion(a.id, r.ficha).catch(fallaDeAccion);
    setProgreso(null);
    if (!c?.ok) return avisar({ titulo: c?.error ?? "No se pudo subir la foto.", tono: "rojo" });
    avisar({ titulo: "Foto del acta guardada." });
    await alCambiar();
  }
  return (
    <div className="cq-grupo ea-acta" data-acta={a.numero}>
      <div className="cq-fila">
        <Icono nombre="documento" tamano={20} className="text-acento" />
        <span className="cq-k">
          <b>Acta núm. {a.numero}</b>
          <small>
            {semana.charAt(0).toUpperCase() + semana.slice(1)} · generada el{" "}
            {momentoLargo(a.generadaEn, zona)}
          </small>
        </span>
        <BotonImprimir
          id={a.id}
          titulo={`Acta núm. ${a.numero}`}
          descripcion="Carta horizontal. Tal como se guardó al cerrar: asistentes, compromisos, firmas y la semana como quedó. Se firma a mano."
          archivo={`acta-colegiada-${a.numero.replace(/[^0-9A-Za-z-]+/g, "-")}.pdf`}
          texto="Imprimir acta"
        />
      </div>
      {a.anexos.map((n) => (
        <div className="cq-fila" key={n.id}>
          <span className="cq-k">
            Anexo al acta núm. {n.numero}
            <small>
              {n.cambios === 1 ? "1 cambio" : `${n.cambios} cambios`} después del cierre ·{" "}
              {momentoLargo(n.generadaEn, zona)}
            </small>
          </span>
          <BotonImprimir
            id={n.id}
            titulo={`Anexo al acta núm. ${n.numero}`}
            descripcion="Carta horizontal. Los cambios posteriores al cierre, con su motivo. Se firma a mano junto con el acta."
            archivo={`anexo-acta-${n.numero.replace(/[^0-9A-Za-z-]+/g, "-")}.pdf`}
            texto="Imprimir anexo"
          />
        </div>
      ))}
      {moderador && a.cambiosSinAnexo > 0 ? (
        <div className="cq-fila">
          <span className="cq-k">
            {a.cambiosSinAnexo === 1
              ? "1 cambio después del cierre sin anexo"
              : `${a.cambiosSinAnexo} cambios después del cierre sin anexo`}
            <small>El anexo los congela para imprimirlos y firmarlos con el acta.</small>
          </span>
          <Boton
            variante="tintado"
            tamano="compacto"
            cargando={ocupado}
            onClick={async () => {
              setOcupado(true);
              const r = await claves
                .enviar({ anexo: a.cicloId, hechos: a.anexos.length }, (clave) =>
                  generarAnexoAccion(a.cicloId, clave),
                )
                .catch(siFallaLaAccion(() => ({ ok: false as const, error: noSabemosSi() })));
              setOcupado(false);
              if (!r.ok)
                return avisar({
                  titulo: r.error,
                  tono: "rojo",
                });
              avisar({ titulo: `Anexo núm. ${r.numero} listo para imprimir.` });
              await alCambiar();
            }}
          >
            Generar anexo
          </Boton>
        </div>
      ) : null}
      <div className="cq-fila">
        <Icono
          nombre={a.foto ? "cheque" : "camara"}
          tamano={18}
          className="text-texto-secundario"
        />
        <span className="cq-k">
          {a.foto ? "Foto del acta firmada" : "Foto del acta firmada · opcional"}
          <small>
            {a.foto
              ? `Subida el ${momentoLargo(a.foto.subidaEn, zona)}${a.foto.por ? ` por ${a.foto.por}` : ""}. El papel sigue siendo el original.`
              : "Después de firmarla en papel, puedes subir una foto para tenerla en la app."}
          </small>
        </span>
        {a.foto ? (
          <Boton
            variante="gris"
            tamano="compacto"
            onClick={async () => {
              const r = await verFotoActaAccion(a.id).catch(fallaDeAccion);
              if (r?.ok) window.open(r.url, "_blank", "noopener,noreferrer");
              else avisar({ titulo: r?.error ?? "No se pudo abrir la foto.", tono: "rojo" });
            }}
          >
            Ver foto
          </Boton>
        ) : null}
        {moderador ? (
          a.foto ? (
            <Boton
              variante="plano"
              tamano="compacto"
              disabled={ocupado}
              onClick={async () => {
                setOcupado(true);
                const r = await quitarFotoActaAccion(a.id).catch(fallaDeAccion);
                setOcupado(false);
                if (!r?.ok) avisar({ titulo: r?.error ?? "No se pudo.", tono: "rojo" });
                await alCambiar();
              }}
            >
              Quitar
            </Boton>
          ) : (
            <>
              {progreso !== null ? (
                <span
                  className="text-pie text-texto-secundario tabular-nums"
                  aria-live="polite"
                  data-subiendo-acta=""
                >
                  Subiendo… {Math.round(progreso * 100)} %
                </span>
              ) : (
                <ElegirFotoOPdf
                  aspecto="botones"
                  etiqueta="Foto del acta firmada"
                  deshabilitado={ocupado}
                  data-foto-acta=""
                  alElegir={([f]) => {
                    // La foto (cámara o galería) pasa por el recorte; el PDF, tal cual.
                    if (f.type.startsWith("image/")) setRecortar(f);
                    else void subir(f);
                  }}
                />
              )}
              <RecorteDocumento
                foto={recortar}
                titulo={TITULO_RECORTE.acta_colegiada}
                modoInicial={modoDeRecorteQuirofano("acta_colegiada")}
                ladoSalida={1600}
                alUsar={(b) => {
                  setRecortar(null);
                  void subir(new File([b], "acta-firmada.jpg", { type: "image/jpeg" }));
                }}
                alCancelar={() => setRecortar(null)}
              />
            </>
          )
        ) : null}
      </div>
    </div>
  );
}
