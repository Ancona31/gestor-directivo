"use client";

/**
 * Las placas de la tarjeta del paciente (Ángel, 18 dic: «la radiografía de la lesión como
 * protagonista; a su lado el control posquirúrgico»; maqueta aprobada «Tarjeta · propuesta B»).
 *
 *  - Se abren solas al entrar a la tarjeta, sin toque: la de la lesión y la del control elegido
 *    (por omisión, el más reciente). Solo las del paciente abierto; las vecinas no se piden.
 *    Cada apertura queda en la bitácora de lecturas por el mecanismo de siempre (URL firmada de
 *    60 s); dentro de la tarjeta y su comparativa, cada foto se abre UNA vez (ProveedorImagenes).
 *  - Mientras llega la completa se ve su miniatura, con «Cargando la imagen completa…» y sin poder
 *    ampliar ni comparar: la chica no sirve para leer una radiografía. Si la completa falla, se dice y
 *    la chica se quita.
 *  - La «lesión» son las fotos del pendiente `rx_lesion`; a su lado, el resultado posquirúrgico
 *    (el del cierre de la cirugía) o el control (`rx_control`), cada uno con su nombre. Varias
 *    fotos de un estudio: con el dato de vista (1129), «AP / Lateral»; sin él, «Foto 1 / Foto 2»
 *    por orden de subida; los cortes de TAC o resonancia junto a la radiografía de control. Las
 *    reglas, en `censo/estudios-de-imagen.ts` (las mismas del ingreso y del cierre).
 *  - Sin foto de la lesión, el hueco invita a subirla con su vista. Si el estudio se marcó «No
 *    aplica», lo dice sin invitar; si ingresó sin estudio, dice el motivo e invita a subirlo.
 *  - Una sola proyección es válida: queda a la vista «Agregar …» para subir la que falta al mismo
 *    estudio ya cerrado, sin que nazca un pendiente.
 */
import { useState } from "react";
import { clases, Icono } from "@/componentes/ui";
import { PPP_GRANDE, VisorFotos } from "@/componentes/censo/fotos/Galeria";
import { ProveedorImagenes, useImagen, type CargaImagen } from "@/componentes/censo/fotos/imagenes";
import { useMiniatura } from "@/componentes/censo/fotos/useMiniatura";
import { formatoDiagnostico, textoAdjunto, type FotosDePendiente } from "@/lib/dominio/censo";
import type { PacienteDelCenso } from "@/lib/datos/censo";
import type { Adjunto } from "@/lib/dominio/censo";
import { cuadrosDeFotos } from "@/lib/dominio/evolucion-fotos";
import {
  controlElegido,
  ETIQUETA_VISTA,
  NOMBRE_MOMENTO,
  opcionesDePlaca,
  placasDelPaciente,
  proyeccionQueFalta,
  type HuecoDeLesion,
  type OpcionPlaca,
} from "@/lib/dominio/censo/estudios-de-imagen";
import { ComparativaPlacas, etiquetaControl, Segmentos } from "./ComparativaPlacas";
import { usePiso } from "./contexto";
import { ErrorDeLectura } from "./HistorialPendientes";
import { HojaEstudioDeImagen } from "./HojaEstudioDeImagen";
import { fechaCorta, hora } from "./piezas";

export function PlacasDelPaciente(props: {
  p: PacienteDelCenso;
  /** `app.fotos_de_pendientes` (null mientras se lee). */
  fotos: FotosDePendiente[] | null;
  error: string | null;
  alReintentar: () => void;
  /** Sin foto de la lesión: «No aplica» o «Ingresó sin estudio · motivo» (1129). */
  huecoLesion: HuecoDeLesion;
  /** El control se contestó «No aplica» (1314). */
  controlNoAplica?: boolean;
  /** Sin pendiente de la lesión: lleva a «Estudios y documentos». */
  alIrAEstudios: () => void;
  /** «Comparar» desde «Resultado de la cirugía»: ese control, y la comparativa abierta. */
  pedidoComparar?: { control: string; n: number } | null;
}) {
  // Lo abierto vive mientras la tarjeta muestra a ESTE paciente (quien llama pone la llave).
  return (
    <ProveedorImagenes activo>
      <Placas {...props} />
    </ProveedorImagenes>
  );
}

function Placas({
  p,
  fotos,
  error,
  alReintentar,
  huecoLesion,
  controlNoAplica = false,
  alIrAEstudios,
  pedidoComparar = null,
}: Parameters<typeof PlacasDelPaciente>[0]) {
  const piso = usePiso();
  const placas = placasDelPaciente(fotos ?? []);
  const [elegido, setElegido] = useState<string | null>(null);
  const control = controlElegido(placas.controles, elegido);
  const opciones = opcionesDePlaca(placas.lesion?.fotos ?? [], control?.fotos ?? []);
  const [clave, setClave] = useState<string | null>(null);
  const opcion: OpcionPlaca | null = opciones.find((o) => o.clave === clave) ?? opciones[0] ?? null;
  // Se abren al entrar, sin esperar a que se vean ni a un toque (Ángel).
  const [intentoLesion, setIntentoLesion] = useState(0);
  const [intentoControl, setIntentoControl] = useState(0);
  const cargaLesion = useImagen(opcion?.lesion ?? null, true, PPP_GRANDE, intentoLesion);
  const cargaControl = useImagen(opcion?.control ?? null, true, PPP_GRANDE, intentoControl);
  const [comparar, setComparar] = useState(false);
  const [pedidoVisto, setPedidoVisto] = useState(pedidoComparar?.n ?? 0);
  if (pedidoComparar && pedidoComparar.n !== pedidoVisto) {
    setPedidoVisto(pedidoComparar.n);
    setElegido(pedidoComparar.control);
    setComparar(true);
  }
  const [visor, setVisor] = useState<string | null>(null);
  const lesion = placas.lesion;
  const falta = proyeccionQueFalta(lesion?.fotos ?? []);
  // La foto de la lesión va con su vista, al pendiente de sus fotos (o al más reciente): también
  // la proyección que falta, al estudio ya cerrado.
  const [hoja, setHoja] = useState<{
    estanciaId: string;
    pendienteId: string;
    falta: "ap" | "lateral" | null;
  } | null>(null);
  const subirLesion = placas.pendienteLesion
    ? () =>
        setHoja({
          estanciaId: p.estancia_id,
          pendienteId: placas.pendienteLesion!,
          falta: lesion ? falta : null,
        })
    : null;
  const cuadrosLesion = cuadrosDeFotos(lesion?.fotos ?? [], {});

  if (error && !fotos)
    return <ErrorDeLectura que="las radiografías" error={error} alReintentar={alReintentar} />;

  const hayAlgo = Boolean(opcion?.lesion || opcion?.control);
  // Ver en grande y comparar, solo con las completas ya aquí (si una falló, se puede ver la otra).
  const cargas = [cargaLesion, cargaControl].filter((_, i) =>
    i === 0 ? opcion?.lesion : opcion?.control,
  );
  const seAbre = cargas.every((c) => c !== null) && cargas.some((c) => c?.url);
  const abrir = () => {
    if (opcion?.lesion && opcion.control) setComparar(true);
    else if (opcion?.lesion) setVisor(opcion.lesion.id);
    else if (opcion?.control) setComparar(true);
  };

  return (
    <section
      aria-label="Radiografías"
      data-placas-tarjeta=""
      className="flex min-w-0 flex-col gap-2"
    >
      <div className="flex min-h-8 flex-wrap items-center gap-2">
        <b className="text-pie font-semibold text-texto-secundario">Radiografías</b>
        {opciones.length > 1 ? (
          <Segmentos
            etiqueta="Vista o foto"
            opciones={opciones.map((o) => ({ valor: o.clave, etiqueta: o.etiqueta }))}
            valor={opcion?.clave ?? null}
            alCambiar={setClave}
            datos={{ "data-vista-placa": "" }}
          />
        ) : null}
        <span className="flex-1" />
        {hayAlgo ? (
          <button
            type="button"
            onClick={abrir}
            disabled={!seAbre}
            data-abrir-comparativa=""
            className="boton-resorte disabled:opacity-40 relative inline-flex min-h-8 items-center gap-1 text-subencabezado font-semibold text-acento after:absolute after:-inset-1.5 after:content-['']"
          >
            <Icono nombre="capas" tamano={15} grosor={2.2} />
            {opcion?.lesion && opcion.control ? "Antes / después" : "Ver en grande"}
          </button>
        ) : null}
      </div>

      <div className="grid grid-cols-2 gap-2">
        {/* La lesión, a la izquierda. */}
        <div className="h-[13.625rem] min-w-0 sm:h-[14.75rem]">
          {fotos === null ? (
            <div
              role="status"
              aria-label="Abriendo las radiografías"
              className="esquina-continua size-full rounded-[0.875rem] bg-relleno motion-safe:animate-pulse"
            />
          ) : opcion?.lesion ? (
            <Placa
              foto={opcion.lesion}
              carga={cargaLesion}
              seAbre={seAbre}
              alReintentar={() => setIntentoLesion((n) => n + 1)}
              que={`Lesión${opcion.vista ? ` · ${ETIQUETA_VISTA[opcion.vista]}` : opciones.length > 1 ? ` · ${opcion.etiqueta}` : ""}`}
              alAbrir={abrir}
              lado="lesion"
            />
          ) : huecoLesion?.tipo === "no_aplica" ? (
            <Hueco
              datos="no-aplica"
              icono="radiografia"
              titulo="No aplica"
              texto="Se marcó que esta lesión no requiere estudio de imagen."
            />
          ) : huecoLesion?.tipo === "sin_estudio" && subirLesion ? (
            <Hueco
              datos="sin-estudio"
              icono="camara"
              titulo={`Ingresó sin estudio · ${huecoLesion.motivo}`}
              texto="Toca para subir la foto del estudio."
              alTocar={subirLesion}
              invita
            />
          ) : subirLesion ? (
            <Hueco
              datos="subir-lesion"
              icono="camara"
              titulo="Subir radiografía de la lesión"
              texto="Toma la foto de la placa o de la pantalla."
              alTocar={subirLesion}
              invita
            />
          ) : (
            <Hueco
              datos="sin-lesion"
              icono="camara"
              titulo="Sin radiografía de la lesión"
              texto="Súbela en «Estudios y documentos»."
              alTocar={alIrAEstudios}
              invita
            />
          )}
        </div>
        {/* Después de la cirugía, a la derecha. */}
        <div className="h-[13.625rem] min-w-0 sm:h-[14.75rem]">
          {fotos === null ? (
            <div
              role="status"
              aria-label="Abriendo las radiografías"
              className="esquina-continua size-full rounded-[0.875rem] bg-relleno motion-safe:animate-pulse"
            />
          ) : opcion?.control ? (
            <Placa
              foto={opcion.control}
              carga={cargaControl}
              seAbre={seAbre}
              alReintentar={() => setIntentoControl((n) => n + 1)}
              que={`${NOMBRE_MOMENTO[control?.momento ?? "control"].largo}${opcion.vista ? ` · ${ETIQUETA_VISTA[opcion.vista]}` : ""}`}
              alAbrir={abrir}
              lado="control"
            />
          ) : (
            <Hueco
              datos={controlNoAplica ? "control-no-aplica" : "sin-control"}
              icono="radiografia"
              titulo={controlNoAplica ? "No aplica" : "Después de la cirugía"}
              texto={
                controlNoAplica
                  ? "Se marcó que no requiere radiografía de control."
                  : p.operado
                    ? "Aquí aparece la radiografía de control cuando se suba."
                    : "Aquí aparece el resultado posquirúrgico."
              }
            />
          )}
        </div>
      </div>

      {placas.controles.length > 1 ? (
        <div className="flex min-w-0 items-center gap-2">
          <span className="shrink-0 text-pie text-texto-secundario">Comparar con</span>
          <Segmentos
            etiqueta="Qué control"
            opciones={placas.controles.map((c, i) => ({
              valor: c.pendienteId,
              etiqueta: etiquetaControl(c, i, placas.controles.length),
            }))}
            valor={control?.pendienteId ?? null}
            alCambiar={setElegido}
            datos={{ "data-control-placa": "" }}
          />
        </div>
      ) : null}

      {lesion && subirLesion ? (
        // Una sola proyección es válida; la que falta se puede agregar después (Ángel).
        <button
          type="button"
          onClick={subirLesion}
          data-agregar-proyeccion={falta ?? "foto"}
          className="self-start text-pie font-semibold text-acento active:opacity-60"
        >
          {falta ? `Agregar ${ETIQUETA_VISTA[falta]}` : "Agregar otra foto de la lesión"}
        </button>
      ) : null}

      <ComparativaPlacas
        abierta={comparar}
        alCerrar={() => setComparar(false)}
        titulo={[
          p.paciente.nombre,
          p.cama ? `cama ${p.cama}` : null,
          formatoDiagnostico(p.diagnostico),
        ]
          .filter(Boolean)
          .join(" · ")}
        opciones={opciones}
        opcion={opcion}
        alCambiarOpcion={setClave}
        controles={placas.controles}
        control={control}
        alElegirControl={setElegido}
      />
      <HojaEstudioDeImagen
        destino={hoja}
        paciente={p.paciente.nombre}
        alCerrar={() => setHoja(null)}
        alGuardar={(resumen) => {
          setHoja(null);
          alReintentar();
          piso.avisar({
            titulo: "Estudio guardado",
            mensaje: resumen || "Foto del estudio de la lesión",
            icono: "cheque",
            tono: "verde",
          });
        }}
      />
      <VisorFotos
        cuadros={cuadrosLesion}
        abierto={visor}
        nombre="Radiografía de la lesión"
        alCerrar={() => setVisor(null)}
        alCambiar={setVisor}
        esJefe={piso.esJefe}
        alAnular={(a) => {
          setVisor(null);
          alReintentar();
          piso.avisar({
            titulo: "Foto anulada",
            mensaje: textoAdjunto(a),
            icono: "deshacer",
            tono: "acento",
          });
        }}
      />
    </section>
  );
}

function Placa({
  foto,
  carga,
  que,
  seAbre,
  alAbrir,
  alReintentar,
  lado,
}: {
  foto: Adjunto;
  /** La imagen completa. */
  carga: CargaImagen;
  que: string;
  /** Ya se puede ver en grande. */
  seAbre: boolean;
  alAbrir: () => void;
  alReintentar: () => void;
  lado: "lesion" | "control";
}) {
  const { src: miniatura } = useMiniatura(foto, true);
  const fallo = Boolean(carga?.error);
  const t = foto.subido_en ?? foto.creado_en;
  const quien = foto.creado_por?.nombre ?? null;
  return (
    <button
      type="button"
      onClick={fallo ? alReintentar : alAbrir}
      disabled={!fallo && !seAbre}
      aria-label={`${que} · ${fechaCorta(t)} ${hora(t)}${quien ? ` · ${quien}` : ""}. ${
        fallo ? "No se pudo cargar la imagen completa. Reintentar" : "Ver en grande"
      }`}
      data-placa={lado}
      data-placa-estado={carga?.url ? "lista" : carga?.error ? "error" : "cargando"}
      className="boton-resorte esquina-continua relative flex size-full items-center justify-center overflow-hidden rounded-[0.875rem] bg-black"
    >
      {carga?.url ? (
        // eslint-disable-next-line @next/next/no-img-element -- imagen en memoria (blob:)
        <img
          src={carga.url}
          alt=""
          draggable={false}
          className="panel-foto-entra pointer-events-none size-full object-contain"
        />
      ) : fallo ? (
        <span className="flex flex-col items-center gap-1 px-3 pb-8 text-pie text-white">
          <Icono nombre="atencion" tamano={20} grosor={2.4} className="text-sistema-naranja" />
          No se pudo cargar la imagen completa
          <b className="font-semibold">Reintentar</b>
        </span>
      ) : (
        <>
          {miniatura ? (
            // eslint-disable-next-line @next/next/no-img-element -- imagen en memoria (data:)
            <img
              src={miniatura}
              alt=""
              draggable={false}
              data-placa-miniatura=""
              className="pointer-events-none size-full object-contain opacity-70"
            />
          ) : null}
          <span
            role="status"
            data-cargando-completa=""
            className="absolute inset-x-2 top-2 rounded-md bg-black/70 px-1.5 py-1 text-center text-leyenda font-semibold text-white"
          >
            Cargando la imagen completa…
          </span>
        </>
      )}
      {carga?.url ? (
        <span
          aria-hidden="true"
          className="absolute top-2 right-2 grid size-7 place-items-center rounded-full bg-black/45 text-white"
        >
          <Icono nombre="lupa" tamano={14} grosor={2.4} />
        </span>
      ) : null}
      <span
        aria-hidden="true"
        className="absolute inset-x-2 bottom-2 flex flex-col items-start gap-1 text-left"
      >
        <span className="max-w-full truncate rounded-md bg-black/60 px-1.5 py-0.5 text-leyenda font-semibold text-white">
          {que}
        </span>
        <span className="max-w-full truncate rounded-md bg-black/60 px-1.5 py-0.5 text-leyenda text-white/90 tabular-nums">
          {fechaCorta(t)}, {hora(t)}
          {quien ? ` · ${quien}` : ""}
        </span>
      </span>
    </button>
  );
}

function Hueco({
  icono,
  titulo,
  texto,
  alTocar,
  invita = false,
  datos,
}: {
  icono: "camara" | "radiografia";
  titulo: string;
  texto: string;
  alTocar?: () => void;
  invita?: boolean;
  datos: string;
}) {
  const clase = clases(
    "esquina-continua flex size-full flex-col items-center justify-center gap-1.5 rounded-[0.875rem] border-[1.5px] border-dashed px-3 text-center",
    invita
      ? "border-acento-borde bg-acento-suave text-acento"
      : "border-separador bg-relleno-suave text-texto-secundario",
  );
  const cuerpo = (
    <>
      <Icono nombre={icono} tamano={invita ? 26 : 22} />
      <b className={clases("text-subencabezado", invita ? "text-acento" : "text-texto")}>
        {titulo}
      </b>
      <span className="text-pie text-texto-secundario">{texto}</span>
    </>
  );
  return alTocar ? (
    <button type="button" onClick={alTocar} data-hueco-placa={datos} className={clase}>
      {cuerpo}
    </button>
  ) : (
    <div data-hueco-placa={datos} className={clase}>
      {cuerpo}
    </div>
  );
}
