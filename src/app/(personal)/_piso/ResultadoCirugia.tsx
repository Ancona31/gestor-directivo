"use client";

/**
 * «Resultado de la cirugía»: las dos imágenes del operado (Ángel, 25 dic 2026), un renglón cada una:
 * «Lesión, antes» y «Control, después». Cada una se contesta con su foto (y su pendiente queda hecho)
 * o con «No aplica» (p. ej. la resección de un ganglión, sin radiografías), que se puede cambiar. Con
 * «No aplica» no se piden ni se enseñan fotos; las guardadas no se borran. Con la foto ya puesta,
 * agregar otra es opcional. Qué pendiente manda en cada renglón lo dice `imagenesDelOperado`.
 */
import { enOrden, useGuardarEnOrden } from "./cierres-en-orden";
import { useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { FilaLista, Icono, IconoRecuadro, Menu, type ElementoMenu } from "@/componentes/ui";
import { VisorAdjuntos } from "@/componentes/censo/VisorAdjuntos";
import { MOTIVOS_SIN_ESTUDIO, textoMotivoSinEstudio } from "@/lib/dominio/censo/estudios-de-imagen";
import {
  TITULO_IMAGEN,
  estadoRenglon,
  pasoDe,
  resumenImagenes,
  textoAdjunto,
  type ImagenDelOperado,
  type ImagenesDelOperado,
} from "@/lib/dominio/censo";
import { pideFoto } from "@/lib/dominio/pendientes-recurrentes";
import type { PacienteDelCenso } from "@/lib/datos/censo";
import { guardarAccion } from "@/lib/navegacion/acciones";
import { deshacerRespuestaDeImagenAccion, responderEstudioAccion } from "./acciones-adjuntos";
import { usePiso } from "./contexto";
import { SeccionPlegableFicha, type SeccionesFicha } from "./SeccionesFicha";
import { fechaCorta, iconoDePendiente } from "./piezas";

type Pendiente = PacienteDelCenso["pendientes"][number];
type Imagen = ImagenDelOperado<Pendiente>;

const BOTON =
  "boton-resorte relative inline-flex size-9 shrink-0 items-center justify-center rounded-full text-acento after:absolute after:-inset-1 after:content-[''] active:bg-relleno disabled:opacity-40";
const TEXTO =
  "boton-resorte relative shrink-0 rounded-full px-2 py-1.5 text-pie font-semibold whitespace-nowrap text-acento after:absolute after:-inset-1 after:content-[''] active:bg-relleno disabled:opacity-40";

export function ResultadoCirugia({
  imagenes,
  cargando,
  lecturaHistorial,
  detalleAbierto,
  alAsignar,
  alResolver,
  alYaEstaSinFoto,
  alPrioritario,
  alAbrir,
  alCambiar,
  estanciaId,
  paciente,
  secciones,
  alComparar,
}: {
  /** El bloque de la tarjeta (se pliega como los demás). */
  secciones: SeccionesFicha;
  imagenes: ImagenesDelOperado<Pendiente>;
  /** Aún no llega el historial: no se sabe si ya se contestó. */
  cargando: boolean;
  /** El historial con que se armaron `imagenes`: cambia con cada lectura. */
  lecturaHistorial: unknown;
  /** La segunda línea de un pendiente abierto, la misma de los demás renglones. */
  detalleAbierto: (p: Pendiente) => ReactNode;
  /** Asignarlo (jefe o médico de base); null si quien mira no asigna. */
  alAsignar: ((p: Pendiente) => void) | null;
  /** Imprimir su solicitud. */
  alResolver: (p: Pendiente) => void;
  alYaEstaSinFoto: (p: Pendiente) => void;
  /** Marcarlo como prioritario (solo el jefe). */
  alPrioritario: ((p: Pendiente) => void) | null;
  /** El detalle de lo ya contestado. */
  alAbrir: (id: string) => void;
  /** Se cambió una respuesta: volver a leer. */
  alCambiar: () => void;
  estanciaId: string;
  paciente: string;
  /** «Comparar» del control con foto: abre el antes y después de la tarjeta. */
  alComparar?: (pendienteId: string) => void;
}) {
  const piso = usePiso();
  const router = useRouter();
  const [ocupado, iniciar] = useGuardarEnOrden();
  const [visor, setVisor] = useState<{
    tipo: Imagen["tipo"];
    id: string;
  } | null>(null);
  const filas: Imagen[] = [imagenes.lesion, imagenes.control];
  // Lo contestado aquí llega en dos lecturas, el censo y el historial. Entre una y otra puede no verse ninguna respuesta:
  // no es que falte, y ofrecer contestarla acabaría en «Alguien más cambió esta respuesta» sin que nadie más lo hiciera.
  const [contestadaCon, setContestadaCon] = useState<
    Partial<Record<Imagen["tipo"], { historial: unknown; censo: string | undefined }>>
  >({});
  const [ultimos, setUltimos] = useState<Partial<Record<Imagen["tipo"], string>>>({});
  for (const i of filas) {
    const id = i.abierto?.id ?? i.hecho?.id;
    if (id && ultimos[i.tipo] !== id) setUltimos((x) => ({ ...x, [i.tipo]: id }));
  }
  const porLeer = (i: Imagen) => {
    if (i.abierto || i.hecho) return false;
    const con = contestadaCon[i.tipo];
    const ultimo = ultimos[i.tipo];
    return (
      (con &&
        (con.historial === lecturaHistorial || con.censo === piso.versionCenso(estanciaId))) ||
      Boolean(ultimo && piso.oculto(ultimo))
    );
  };
  const contestada = (tipo: Imagen["tipo"]) =>
    setContestadaCon((x) => ({
      ...x,
      [tipo]: { historial: lecturaHistorial, censo: piso.versionCenso(estanciaId) },
    }));
  const enVisor = filas.find((i) => i.tipo === visor?.tipo)?.fotos ?? [];

  function responder(
    tipo: Imagen["tipo"],
    aplica: boolean,
    visto: Parameters<typeof responderEstudioAccion>[0]["visto"],
  ) {
    const titulo = TITULO_IMAGEN[tipo];
    guardarAccion(
      iniciar,
      {
        nombre: `${titulo}: ${aplica ? "sí aplica" : "no aplica"} · ${paciente}`,
        sobre: `imagen:${estanciaId}:${tipo}`,
        accion: enOrden(responderEstudioAccion, {
          de: (d) => d.visto?.pendienteId ?? { estanciaId, tipos: [tipo] },
        }),
        args: () => [{ estanciaId, tipo, aplica, visto }],
        repetible: true,
      },
      (r) => {
        router.refresh();
        alCambiar();
        if (!piso.revisar(r)) return;
        contestada(tipo);
        piso.avisar({
          titulo: aplica ? `${titulo}: sí aplica` : `${titulo}: no aplica`,
          mensaje: paciente,
          icono: "cheque",
          tono: "verde",
          // Si ya estaba así, la respuesta es de otra persona: no se deshace desde aquí.
          ...(r.valor.repetido
            ? {}
            : {
                accion: {
                  etiqueta: "Deshacer",
                  alElegir: () => deshacer(tipo, r.valor.pendienteId),
                },
              }),
        });
      },
    );
  }

  /** Regresa justo a lo que había (1314): sin contestar, abierto o la respuesta anterior. */
  function deshacer(tipo: Imagen["tipo"], pendienteId: string) {
    guardarAccion(
      iniciar,
      {
        nombre: `Deshacer ${TITULO_IMAGEN[tipo]} · ${paciente}`,
        sobre: `imagen:${estanciaId}:${tipo}`,
        accion: deshacerRespuestaDeImagenAccion,
        args: () => [pendienteId],
        repetible: true,
      },
      (r) => {
        router.refresh();
        alCambiar();
        if (!piso.revisar(r)) return;
        contestada(tipo);
        piso.avisar({
          titulo: "Se deshizo",
          mensaje: paciente,
          icono: "deshacer",
          tono: "acento",
        });
      },
    );
  }

  const subir = (i: Imagen) =>
    piso.subirEstudio({
      estanciaId,
      pendienteId: i.abierto?.id ?? i.hecho?.id ?? null,
      tipo: i.tipo,
      paciente,
    });

  return (
    <>
      <SeccionPlegableFicha
        seccion="resultado"
        secciones={secciones}
        titulo="Resultado de la cirugía"
        etiqueta="Resultado de la cirugía"
        icono="cheque"
        color="verde"
        resumen={secciones.abierta("resultado") || cargando ? null : resumenImagenes(imagenes)}
      >
        {filas.map((i) => {
          const titulo = TITULO_IMAGEN[i.tipo];
          // Recién cerrado aquí: se ve hecho de inmediato, sin esperar al servidor.
          const leyendo = porLeer(i);
          const ahora = leyendo || Boolean(i.abierto && piso.oculto(i.abierto.id));
          const x = ahora ? null : i.abierto;
          const g = iconoDePendiente(i.tipo);
          const n = i.fotos.length;
          const visto = x
            ? { pendienteId: x.id, estado: "abierto" as const }
            : i.hecho
              ? { pendienteId: i.hecho.id, estado: i.hecho.estado }
              : null;
          const noAplica = () => responder(i.tipo, false, visto);
          const paso = x ? pasoDe(x) : null;
          const menu: ElementoMenu[] = [
            ...(n
              ? [
                  {
                    etiqueta: "Agregar otra foto",
                    icono: "camara" as const,
                    alElegir: () => subir(i),
                  },
                  {
                    etiqueta: "No aplica",
                    icono: "menos" as const,
                    alElegir: noAplica,
                  },
                ]
              : []),
            ...(x && paso === "pedir" && alAsignar
              ? [
                  {
                    etiqueta: "Imprimir solicitud",
                    icono: "imprimir" as const,
                    alElegir: () => alResolver(x),
                  },
                ]
              : []),
            ...(x && paso === "recabar" && !pideFoto(x.datos)
              ? [
                  {
                    etiqueta: "Ya está, sin foto",
                    icono: "cheque" as const,
                    alElegir: () => alYaEstaSinFoto(x),
                  },
                ]
              : []),
            ...(x && alPrioritario && !x.prioritario
              ? [
                  {
                    etiqueta: "Marcar como prioritario",
                    icono: "bandera" as const,
                    alElegir: () => alPrioritario(x),
                  },
                ]
              : []),
            ...(i.hecho && !i.noAplica
              ? [
                  {
                    etiqueta: "Ver detalle",
                    icono: "documento" as const,
                    alElegir: () => alAbrir(i.hecho!.id),
                  },
                ]
              : []),
          ];
          return (
            <FilaLista
              key={i.tipo}
              id={x ? `pendiente-${x.id}` : undefined}
              chevron={false}
              inicio={
                <span className="flex items-center gap-3" data-imagen-operado={i.tipo}>
                  <Casilla i={i} ahora={ahora} />
                  <IconoRecuadro
                    icono={g.icono}
                    color={g.color}
                    className={i.noAplica ? "size-7! opacity-45" : "size-7!"}
                  />
                </span>
              }
              titulo={
                <span className={i.noAplica ? "text-texto-secundario" : undefined}>{titulo}</span>
              }
              detalle={
                leyendo && !piso.oculto(ultimos[i.tipo] ?? "") ? (
                  "Poniéndose al día…"
                ) : ahora ? (
                  "Hecho ahora"
                ) : (
                  <Detalle i={i} cargando={cargando}>
                    {x ? detalleAbierto(x) : null}
                  </Detalle>
                )
              }
              etiqueta={n ? `Ver foto: ${titulo}` : `Tomar foto: ${titulo}`}
              onClick={
                cargando || ahora || i.noAplica
                  ? undefined
                  : () => (n ? setVisor({ tipo: i.tipo, id: i.fotos[0].id }) : subir(i))
              }
              extremo={
                cargando || ahora ? undefined : (
                  <span className="flex items-center gap-0.5">
                    {i.noAplica ? (
                      <button
                        type="button"
                        aria-label={`Cambiar: ${titulo}`}
                        disabled={ocupado}
                        onClick={() => responder(i.tipo, true, visto)}
                        className={TEXTO}
                      >
                        Cambiar
                      </button>
                    ) : null}
                    {x && alAsignar ? (
                      <button
                        type="button"
                        aria-label={`Asignar: ${titulo}`}
                        title="Asignar"
                        onClick={() => alAsignar(x)}
                        className={BOTON}
                      >
                        <Icono nombre="persona" tamano={17} grosor={2.2} />
                      </button>
                    ) : x && paso === "pedir" ? (
                      <button
                        type="button"
                        aria-label={`Imprimir solicitud: ${titulo}`}
                        title="Imprimir solicitud"
                        onClick={() => alResolver(x)}
                        className={BOTON}
                      >
                        <Icono nombre="imprimir" tamano={17} grosor={2.2} />
                      </button>
                    ) : null}
                    {n && i.tipo === "rx_control" && alComparar ? (
                      <button
                        type="button"
                        data-comparar-control={visto?.pendienteId}
                        onClick={() => alComparar(visto!.pendienteId)}
                        className={TEXTO}
                      >
                        Comparar
                      </button>
                    ) : null}
                    {!n && !i.noAplica ? (
                      <button
                        type="button"
                        aria-label={`No aplica: ${titulo}`}
                        disabled={ocupado}
                        onClick={noAplica}
                        className={TEXTO}
                      >
                        No aplica
                      </button>
                    ) : null}
                    {menu.length ? (
                      <Menu
                        etiqueta={`Más: ${titulo}`}
                        opciones={menu}
                        claseDisparador={BOTON.replace("text-acento", "text-texto-secundario")}
                        disparador={<Icono nombre="mas-opciones" tamano={18} grosor={2.1} />}
                      />
                    ) : null}
                  </span>
                )
              }
            />
          );
        })}
      </SeccionPlegableFicha>
      <VisorAdjuntos
        adjuntos={enVisor}
        abierto={visor && enVisor.length ? visor.id : null}
        alCerrar={() => setVisor(null)}
        alCambiar={(id) => setVisor((v) => (v ? { ...v, id } : v))}
        esJefe={piso.esJefe}
        alAnular={(a) => {
          setVisor(null);
          alCambiar();
          piso.avisar({
            titulo: "Foto anulada",
            mensaje: textoAdjunto(a),
            icono: "deshacer",
            tono: "acento",
          });
        }}
      />
    </>
  );
}

/** Vacía si falta; con palomita si ya tiene foto o se dio por hecho; con raya si no aplica. */
function Casilla({ i, ahora }: { i: Imagen; ahora: boolean }) {
  const hecha = ahora || (!i.abierto && (i.hecho !== null || i.fotos.length > 0));
  return hecha ? (
    <span
      aria-hidden="true"
      className="inline-flex size-6 shrink-0 items-center justify-center rounded-[7px] bg-relleno-fuerte text-texto-secundario"
    >
      <Icono nombre={i.noAplica ? "menos" : "cheque"} tamano={14} grosor={2.8} />
    </span>
  ) : (
    <span
      aria-hidden="true"
      className="size-6 shrink-0 rounded-[7px] border-2 border-borde-control"
    />
  );
}

function Detalle({ i, cargando, children }: { i: Imagen; cargando: boolean; children: ReactNode }) {
  if (cargando) return "Leyendo…";
  if (i.noAplica) return "No aplica";
  const n = i.fotos.length;
  if (n) {
    const f = i.fotos[0];
    return `${n === 1 ? "1 foto" : `${n} fotos`} · ${fechaCorta(f.subido_en ?? f.creado_en)}`;
  }
  if (i.hecho)
    return estadoRenglon(i.hecho) === "consulta_externa"
      ? "Se resuelve en consulta externa"
      : "Hecho · sin foto";
  const s = i.abierto?.datos?.sin_estudio as { motivo?: unknown; texto?: unknown } | undefined;
  const motivo = MOTIVOS_SIN_ESTUDIO.find((m) => m.clave === s?.motivo)?.clave;
  return (
    <>
      <span className="block">
        {motivo
          ? `Ingresó sin estudio · ${textoMotivoSinEstudio(motivo, typeof s?.texto === "string" ? s.texto : null)}`
          : i.abierto?.descripcion || "Falta la foto"}
      </span>
      {children}
    </>
  );
}
