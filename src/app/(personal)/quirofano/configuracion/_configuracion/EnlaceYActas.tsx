"use client";

import { useEffect, useEffectEvent, useRef, useState } from "react";
import { HojaImprimirPDF } from "@/componentes/impresion/HojaImprimirPDF";
import { Boton, Icono, useZona } from "@/componentes/ui";
import { ElegirFotoOPdf } from "@/componentes/fotos/ElegirFotoOPdf";
import { RecorteDocumento } from "@/componentes/fotos/RecorteDocumento";
import { useChoque } from "@/componentes/quirofano/useChoque";
import { DireccionCorta } from "@/componentes/quirofano/mesa/oficial/DireccionCorta";
import { HojaCompartir } from "@/componentes/quirofano/mesa/oficial/HojaCompartir";
import type { Actas, ResumenActa } from "@/lib/datos/quirofano/colegiada-directorio";
import {
  momentoLargo,
  problemaFotoActa,
  textoSemana,
} from "@/lib/dominio/quirofano/acta-colegiada";
import type { EnlaceDia } from "@/lib/dominio/quirofano/mesa/enlace-dia";
import { textosDeFoto, vistoDeLaFoto } from "@/lib/dominio/quirofano/choque-acta";
import { noSabemosSi } from "@/lib/dominio/quirofano/mesa/textos";
import { crearClaves } from "@/componentes/quirofano/mesa/claves";
import { TITULO_RECORTE, modoDeRecorteQuirofano } from "@/lib/dominio/quirofano/recorte-fotos";
import { comprimirFoto } from "@/lib/archivos/comprimir";
import { subirConProgreso } from "@/app/(personal)/_piso/subida";
import {
  confirmarFotoActaAccion,
  descartarFotoActaAccion,
  generarAnexoAccion,
  leerActasAccion,
  prepararFotoActaAccion,
  quitarFotoActaAccion,
  verFotoActaAccion,
} from "@/lib/servidor/quirofano/acta-colegiada";
import { fallaDeAccion, fallaDeAccionCallada, siFallaLaAccion } from "@/lib/navegacion/acciones";
import { useAviso } from "./estado";
import { Pie, Titulo } from "./Piezas";
import "./personas.css";
import { sinCambiarLoVisto, soloLeer } from "@/lib/navegacion/fila";

/**
 * Enlace público y actas de la colegiada (E4C; especificación §6.5–§6.7; maqueta
 * quirofano-colegiada.html, `cfgPub` y `vActa`).
 *
 *  - Enlace público (solo el moderador): siempre el mismo (1415); se comparte, se enciende o apaga y se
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
}: {
  /** Null si quien mira no modera o no se pudo leer. */
  enlace: EnlaceDia | null;
  actas: Actas | null;
}) {
  const [enlace, setEnlace] = useState(enlaceInicial);
  const [actas, setActas] = useState(actasIniciales);
  const { avisar, aviso } = useAviso();
  const zona = useZona();
  const choque = useChoque(zona);
  /** Cada vez que se abre lee cómo está ahora. */
  const [compartir, setCompartir] = useState(0);

  async function recargarActas() {
    const a = await soloLeer(leerActasAccion).catch(fallaDeAccion);
    if (a) setActas(a);
  }

  return (
    <>
      {aviso}
      {choque.tarjeta}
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
                  {enlace.url ? (
                    <DireccionCorta url={enlace.url} />
                  ) : !enlace.visto ? (
                    enlace.deSemana ? (
                      "El que se repartió para la semana sigue abriendo hasta que termina. Compártelo y cámbialo para que deje de servir"
                    ) : (
                      "Se crea al compartirlo o al cerrar la colegiada"
                    )
                  ) : enlace.apagado ? (
                    "Nadie puede abrirlo"
                  ) : (
                    "Ya no se puede volver a copiar: cámbialo por otro para compartirlo"
                  )}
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

interface FotoElegida {
  id: string;
  foto: Blob;
  mime: string;
  /** «Tu foto», o el nombre del PDF. */
  nombre: string;
  vista: string | null;
  /** La foto del acta como se veía al elegirla. */
  visto: ReturnType<typeof vistoDeLaFoto>;
}
/** Lo que vale una subida sin ponerse es media hora (privilegiado/foto-acta.ts). */
const SUBIDA_VIGENTE_MS = 25 * 60_000;

function TarjetaActa({
  a,
  moderador,
  avisar,
  alCambiar,
}: {
  a: ResumenActa;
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
  // La que se eligió y aún no queda en el acta: se cerró la tarjeta o se cortó la conexión.
  const [elegida, setElegida] = useState<FotoElegida | null>(null);
  /** Su archivo, si ya subió. */
  const subida = useRef<{ ficha: string; en: number } | null>(null);
  const vista = elegida?.vista;
  useEffect(() => () => (vista ? URL.revokeObjectURL(vista) : undefined), [vista]);
  const semana = textoSemana(a.desde, a.hasta);
  const zona = useZona();
  const choque = useChoque(zona);

  async function elegir(f: File) {
    let foto: Blob = f;
    const visto = vistoDeLaFoto(a.foto);
    const esFoto = f.type !== "application/pdf";
    if (esFoto) {
      // Como una página de documento de Piso (Adjuntos.tsx, SubirDocumento).
      setProgreso(0);
      const jpeg = await comprimirFoto(f, { ladoMaximo: 1600, calidad: 0.72 }).catch(() => null);
      setProgreso(null);
      if (!jpeg)
        return avisar({ titulo: "No se pudo preparar la foto. Tómala de nuevo.", tono: "rojo" });
      foto = jpeg;
    }
    const mime = foto.type || f.type;
    // Antes de subir: el mensaje claro si pesa de más (la base lo vuelve a revisar).
    const problema = problemaFotoActa(mime, foto.size);
    if (problema) return avisar({ titulo: problema, tono: "rojo" });
    const x: FotoElegida = {
      id: crypto.randomUUID(),
      foto,
      mime,
      nombre: esFoto ? "Tu foto" : f.name,
      vista: esFoto ? URL.createObjectURL(foto) : null,
      visto,
    };
    subida.current = null;
    setElegida(x);
    await poner(x);
  }

  /** Da de baja lo que ya se había subido y no se va a poner. */
  function descartar() {
    const ficha = subida.current?.ficha;
    subida.current = null;
    if (ficha) void descartarFotoActaAccion(a.id, ficha).catch(fallaDeAccionCallada);
  }
  // Al irse de la pantalla no se deja un archivo suelto.
  const alIrse = useEffectEvent(descartar);
  useEffect(() => () => alIrse(), []);
  function soltar() {
    descartar();
    setElegida(null);
  }

  /** Sube la elegida, si aún no está arriba, y la pone. Repetirlo no la sube otra vez. */
  async function poner(x: FotoElegida) {
    if (subida.current && Date.now() - subida.current.en > SUBIDA_VIGENTE_MS) descartar();
    const r = await choque.guardar({
      envio: [a.id, x.id],
      visto: x.visto,
      lanzar: async (visto, clave) => {
        if (!subida.current) {
          setProgreso(0);
          // Compara antes de reservar: si ya hay otra foto, se pregunta sin haber subido nada.
          const p = await prepararFotoActaAccion(a.id, x.mime, x.foto.size, visto).catch(
            fallaDeAccion,
          );
          if (!p?.ok) {
            setProgreso(null);
            return p;
          }
          try {
            await subirConProgreso(p.urlFirmada, x.foto, x.mime, setProgreso);
          } catch {
            setProgreso(null);
            void descartarFotoActaAccion(a.id, p.ficha).catch(fallaDeAccionCallada);
            return {
              ok: false as const,
              error: "No se pudo subir. Revisa la conexión y vuelve a intentarlo.",
            };
          }
          subida.current = { ficha: p.ficha, en: Date.now() };
        }
        setProgreso(1);
        const c = await confirmarFotoActaAccion(a.id, subida.current.ficha, { visto, clave }).catch(
          fallaDeAccion,
        );
        setProgreso(null);
        return c;
      },
      textos: (d) => textosDeFoto(d, "poner", `Acta núm. ${a.numero}`),
    });
    if (r?.ok) {
      subida.current = null;
      setElegida(null);
      avisar({ titulo: "Foto del acta guardada." });
    } else if (r?.choque) {
      // «Dejar…»: se enseña la de la otra persona. Con la X, la elegida sigue aquí para volver a intentarlo.
      if (r.dejo) soltar();
    } else avisar({ titulo: r?.error ?? "No se pudo guardar la foto.", tono: "rojo" });
    // También tras un error: si solo se perdió la respuesta, la foto ya quedó y se enseña.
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
              const r = await sinCambiarLoVisto(verFotoActaAccion, a.id).catch(fallaDeAccion);
              if (r?.ok) window.open(r.url, "_blank", "noopener,noreferrer");
              else avisar({ titulo: r?.error ?? "No se pudo abrir la foto.", tono: "rojo" });
            }}
          >
            Ver foto
          </Boton>
        ) : null}
        {moderador && !elegida ? (
          a.foto ? (
            <Boton
              variante="plano"
              tamano="compacto"
              disabled={ocupado}
              onClick={async () => {
                setOcupado(true);
                const r = await choque.guardar({
                  envio: [a.id, "quitar", a.foto],
                  visto: vistoDeLaFoto(a.foto),
                  lanzar: (visto, clave) =>
                    quitarFotoActaAccion(a.id, { visto, clave }).catch(fallaDeAccion),
                  textos: (d) => textosDeFoto(d, "quitar", `Acta núm. ${a.numero}`),
                });
                setOcupado(false);
                if (!r?.ok && !r?.choque)
                  avisar({ titulo: r?.error ?? "No se pudo.", tono: "rojo" });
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
                    else void elegir(f);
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
                  void elegir(new File([b], "acta-firmada.jpg", { type: "image/jpeg" }));
                }}
                alCancelar={() => setRecortar(null)}
              />
            </>
          )
        ) : null}
        {choque.tarjeta}
      </div>
      {elegida ? (
        <div className="cq-fila" data-foto-elegida="">
          {elegida.vista ? (
            // eslint-disable-next-line @next/next/no-img-element -- vista previa local (blob:)
            <img
              src={elegida.vista}
              alt=""
              className="size-11 shrink-0 rounded-[8px] bg-relleno-fuerte object-cover"
            />
          ) : (
            <Icono nombre="clip" tamano={18} className="text-texto-secundario" />
          )}
          <span className="cq-k">
            <span className="break-words">{elegida.nombre}</span>
            <small aria-live="polite" className="tabular-nums">
              {progreso !== null ? `Subiendo… ${Math.round(progreso * 100)} %` : "Sin guardar"}
            </small>
          </span>
          {progreso === null ? (
            <>
              <Boton
                variante="gris"
                tamano="compacto"
                onClick={() => {
                  soltar();
                  void alCambiar();
                }}
              >
                Descartar
              </Boton>
              <Boton tamano="compacto" onClick={() => void poner(elegida)}>
                Guardar foto
              </Boton>
            </>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
