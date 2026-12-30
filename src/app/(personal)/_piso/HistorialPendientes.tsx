"use client";

/**
 * Historial de pendientes en la ficha (docs/decisiones/2026-11-30-historial-de-pendientes.md):
 *  - Protocolo prequirúrgico SIEMPRE a la vista (labs, "¿ya se tomaron?", TSH, ECG, tele, VPO,
 *    VPA): lo pendiente manda (casilla vacía, un toque resuelve, como siempre); lo hecho se ve
 *    apagado, con palomita, la fecha y quién.
 *  - Los demás pendientes salen de la lista al resolverse y se consultan en "Otros pendientes
 *    completados", agrupados por día (estancias de 30–50+ días: nada infinito en la pantalla
 *    principal).
 *  - Tocar un renglón hecho abre su detalle: fecha, quién, comentario, sus fotos y "Agregar foto"
 *    aunque ya haya pasado el día (el lugar fijo de la foto). "Deshacer" sigue con sus reglas
 *    (quien lo cerró, 10 min; lo decide la base, 0070).
 * Nada se borra: la base guarda lo cerrado (0040) y esto solo lo lee (app.historial_pendientes,
 * 0136). "Hoy en el piso" no cambia.
 *  - Antigüedad desde el NACIMIENTO (0141): "Nació" y "tardó" no vuelven a cero al deshacer.
 *  - Anulados (0141–0142): solo el jefe los recibe; se ven apagados, "Anulado · motivo · quién".
 *  - Resultado ahí mismo (t1, 0630): cada renglón hecho dice con qué se cerró (valores, valoración,
 *    nota, foto) en su propio renglón, o «Completado sin resultado capturado»; el detalle trae todo
 *    y «Otros pendientes completados» abre con «Desde el último pase» (ResultadoDePendiente.tsx).
 */
import { unstable_isUnrecognizedActionError } from "next/navigation";
import { useState, useTransition } from "react";
import { avisarVersionNueva, esClienteDesactualizado } from "@/lib/navegacion/version-nueva";
import {
  Aviso,
  Boton,
  FilaLista,
  Icono,
  IconoRecuadro,
  Lista,
  Modal,
  useZona,
} from "@/componentes/ui";
import {
  leerResultado,
  notaDelCierre,
  agruparPorDia,
  avisoDeDeshecho,
  cuantoTardo,
  estadoRenglon,
  fechaHoraExactas,
  nacimiento,
  fotoEsEstudio,
  resumenResultado,
  textoAdjunto,
  folioCorto,
  textoPendiente,
  type HistorialPendientes as Historial,
  type RenglonHistorial,
} from "@/lib/dominio/censo";
import { deshacerHechoAccion } from "./acciones";
import { usePiso } from "./contexto";
import { useParteDeFicha } from "./LecturaDeFicha";
import {
  cuadrosDeFotos,
  type EvolucionDeFotos,
  type RelojDelServicio,
} from "@/lib/dominio/evolucion-fotos";
import { agruparSeries, FilaSerie, GaleriaDeFotos, serieDeRenglon } from "./EvolucionDeFotos";
import { fotoAlCompletar } from "./FotoDePendiente";
import { HojaLabEspecial } from "./HojaLabEspecial";
import { useDetallesPersonal } from "./detalles-personal";
import { fechaCorta, iconoDePendiente } from "./piezas";
import { BloqueDesdeElPase, DetalleResultado, ResultadoEnRenglon } from "./ResultadoDePendiente";
import { BotonesDelVale } from "./ValeDelPiso";
import { guardarAccion } from "@/lib/navegacion/acciones";
import { SIN_RESPUESTA } from "@/lib/navegacion/leer-api";

export { SIN_RESPUESTA };

/**
 * El historial de la ficha; se vuelve a leer cuando cambian los pendientes abiertos, se guarda una foto
 * o alguien del servicio cambia algo de ESTE paciente (en vivo, l1).
 */
export function useHistorialPendientes(estanciaId: string, clave: string) {
  const piso = usePiso();
  const { valor, error, recargar } = useParteDeFicha(
    estanciaId,
    "historial",
    `${clave}|${piso.versionFotos}`,
  );
  return { historial: valor, error, recargar };
}

/**
 * Una lectura de la ficha que rechazó. Si es porque esta pantalla es de un despliegue anterior
 * (la acción ya no existe), pide el aviso «Hay una versión nueva» y la recarga, como cuando el
 * rechazo quedaba sin atrapar; si no, es la red. Devuelve el texto para la parte que falló.
 */
export function sinRespuesta(error: unknown): string {
  if (unstable_isUnrecognizedActionError(error) || esClienteDesactualizado(error))
    avisarVersionNueva();
  return SIN_RESPUESTA;
}

/**
 * Una parte de la ficha que no se pudo leer: lo dice en su lugar y deja reintentar sin tocar el
 * resto (lo que ya se ve sigue a la vista).
 */
export function ErrorDeLectura({
  que,
  error,
  alReintentar,
}: {
  que: string;
  error: string;
  alReintentar: () => void;
}) {
  return (
    <div
      role="status"
      data-error-lectura=""
      className="esquina-continua flex items-center gap-3 rounded-grupo bg-superficie px-4 py-3"
    >
      <Icono nombre="atencion" tamano={17} grosor={2.4} className="shrink-0 text-naranja-texto" />
      <p className="min-w-0 flex-1 text-pie text-texto-secundario">
        <span className="font-semibold text-texto">No se pudo leer {que}.</span> {error}
      </p>
      <Boton variante="tintado" tamano="compacto" icono="deshacer" onClick={alReintentar}>
        Reintentar
      </Boton>
    </div>
  );
}

const vivas = (r: RenglonHistorial) => r.fotos.filter((a) => !a.anulado_en);

/**
 * "Hecho 30 nov · 1 foto": en la ficha solo la fecha (a 390 px el nombre de quién lo hizo y cuánto
 * tardó la llevaban a tres líneas); el "quién" y las horas exactas están en el detalle.
 * `conDuracion`: en el historial de "Otros pendientes completados" (más ancho) agrega cuánto tardó.
 */
export function detalleHecho(r: RenglonHistorial, conDuracion = false): string {
  const e = estadoRenglon(r);
  const cuando = r.cerrado_en ? fechaCorta(r.cerrado_en) : "";
  if (e === "anulado" || (e === "no_aplica" && r.cierre_nota))
    // "Anulado · motivo · quién" y "No aplica · motivo · quién" (0143): siempre a la vista.
    return [
      `${e === "anulado" ? "Anulado" : "No aplica"} ${cuando}`.trim(),
      r.cierre_nota,
      r.cerrado_por?.nombre,
    ]
      .filter(Boolean)
      .join(" · ");
  const etiqueta =
    e === "no_aplica" ? "No aplica" : e === "consulta_externa" ? "En consulta externa" : "Hecho";
  const n = vivas(r).length;
  return [
    `${etiqueta} ${cuando}`.trim(),
    conDuracion && e === "hecho" && r.cerrado_en ? cuantoTardo(nacimiento(r), r.cerrado_en) : null,
    // Lo hecho dice su resultado (nota, valores, fotos) en su propio renglón (t1, ResultadoEnRenglon);
    // lo que no está hecho conserva aquí su nota y sus fotos.
    e !== "hecho" && n ? (n === 1 ? "1 foto" : `${n} fotos`) : null,
  ]
    .filter(Boolean)
    .join(" · ");
}

/** Casilla con palomita (hecho) o con raya (no aplica), apagada: lo hecho no compite. */
export function CasillaHecha({ noAplica = false }: { noAplica?: boolean }) {
  return (
    <span
      aria-hidden="true"
      className="inline-flex size-6 shrink-0 items-center justify-center rounded-[7px] bg-relleno-fuerte text-texto-secundario"
    >
      <Icono nombre={noAplica ? "menos" : "cheque"} tamano={14} grosor={2.8} />
    </span>
  );
}

/** El clip de «Agregar evidencia», igual en lo abierto y en lo hecho. */
export function BotonEvidencia({ texto, alTocar }: { texto: string; alTocar: () => void }) {
  return (
    <button
      type="button"
      data-evidencia-ficha=""
      aria-label={`Agregar evidencia: ${texto}`}
      title="Agregar evidencia"
      onClick={alTocar}
      className="boton-resorte relative inline-flex size-9 shrink-0 items-center justify-center rounded-full text-texto-secundario after:absolute after:-inset-1 after:content-[''] active:bg-relleno"
    >
      <Icono nombre="clip" tamano={17} grosor={2.2} />
    </button>
  );
}

/** Renglón hecho (o no aplica): apagado; tocar abre su detalle. */
export function FilaHecha({
  r,
  alAbrir,
  optimista = false,
  conDuracion = false,
  conMiniatura = false,
  alAgregarEvidencia,
}: {
  r: RenglonHistorial;
  alAbrir: () => void;
  /** El clip, fijo: foto o nota a lo ya hecho (Ángel, 25 dic). */
  alAgregarEvidencia?: () => void;
  /** Recién palomeado aquí: el servidor aún no responde. */
  optimista?: boolean;
  /** Muestra cuánto tardó (historial de "Otros"). */
  conDuracion?: boolean;
  /** Miniatura de la foto (solo en las listas de completados que se abren a propósito). */
  conMiniatura?: boolean;
}) {
  const g = iconoDePendiente(r.tipo);
  const texto = textoPendiente(r);
  return (
    <FilaLista
      etiqueta={`Ver: ${texto}`}
      onClick={alAbrir}
      extremo={
        alAgregarEvidencia && !optimista && estadoRenglon(r) === "hecho" ? (
          <BotonEvidencia texto={texto} alTocar={alAgregarEvidencia} />
        ) : undefined
      }
      inicio={
        <span
          className="flex items-center gap-3"
          data-renglon-hecho={r.tipo}
          data-vencido={r.vencido ? "" : undefined}
        >
          {r.vencido ? (
            // Ya no cuenta como cumplido: casilla vacía, como lo que falta.
            <span
              aria-hidden="true"
              className="size-6 shrink-0 rounded-[7px] border-2 border-borde-control"
            />
          ) : (
            <CasillaHecha noAplica={["no_aplica", "anulado"].includes(estadoRenglon(r))} />
          )}
          <IconoRecuadro
            icono={g.icono}
            color={g.color}
            className={r.vencido ? "size-7!" : "size-7! opacity-45"}
          />
        </span>
      }
      titulo={<span className={r.vencido ? "text-texto" : "text-texto-secundario"}>{texto}</span>}
      detalle={
        optimista ? (
          "Hecho ahora"
        ) : r.vencido ? (
          <span className="text-naranja-texto">Los laboratorios vencieron · tomarlos de nuevo</span>
        ) : (
          <>
            <span className="block">{detalleHecho(r, conDuracion)}</span>
            <ResultadoEnRenglon r={r} conMiniatura={conMiniatura} />
          </>
        )
      }
    />
  );
}

/**
 * Detalle de un pendiente hecho: fecha, quién, comentario, fotos y "Agregar foto". El laboratorio
 * especial ya cerrado ofrece «Agregar resultado» (g1, 0671): texto y/o foto del reporte, con quién y
 * cuándo, sin reescribir el cierre.
 */
export function DetallePendiente({
  r,
  alCerrar,
  estanciaId,
  paciente,
  alCambiar,
  alVerEstudios,
  reloj = null,
  alAgregarEvidencia,
}: {
  r: RenglonHistorial | null;
  alCerrar: () => void;
  estanciaId: string;
  paciente: string;
  /** Tras deshacer o anular: volver a leer. */
  alCambiar: () => void;
  /** Lleva a «Estudios y labs» de la ficha (la tendencia de los laboratorios, fotos y estudios). */
  alVerEstudios?: () => void;
  /** Día de guardia y zona del servicio (de la evolución de fotos), para «hoy», «ayer» y la hora. */
  reloj?: RelojDelServicio | null;
  /**
   * «Agregar evidencia» (p16, historial del pase): foto o nota a cualquier pendiente cerrado. Sin
   * él, como siempre: solo la foto de los que tienen lugar fijo.
   */
  alAgregarEvidencia?: (r: RenglonHistorial) => void;
}) {
  const zona = useZona();
  const diaYHora = (en: string) => fechaHoraExactas(en, zona);
  const piso = usePiso();
  const detalles = useDetallesPersonal();
  const [error, setError] = useState<string | null>(null);
  const [ocupado, iniciar] = useTransition();
  const texto = r ? textoPendiente(r) : "";
  const fotos = r ? vivas(r) : [];
  // También la curación (u1, 0650): su foto es opcional y se agrega aquí si no se tomó al cerrarla.
  const conFoto = r ? fotoAlCompletar(r.tipo) : false;
  const e = r ? estadoRenglon(r) : "hecho";
  // Laboratorio especial cerrado (hecho, al egreso o en consulta externa): se le agrega el resultado.
  const agregaResultado =
    r?.tipo === "lab_especial" &&
    !r.se_deshizo &&
    r.estado === "resuelto" &&
    e !== "anulado" &&
    piso.completa;
  const [agregando, setAgregando] = useState(false);
  const nota = r ? notaDelCierre(r.cierre_nota, r.resultado) : null;
  const guardado = r ? leerResultado(r.resultado)?.material : null;
  const impresionDelVale = r?.se_deshizo ? null : guardado?.impresion;
  const deshecho = r?.se_deshizo ?? r?.deshecho;

  function deshacer() {
    if (!r) return;
    setError(null);
    guardarAccion(
      iniciar,
      {
        nombre: "Deshacer lo hecho",
        sobre: `pendiente:${r.id}`,
        accion: deshacerHechoAccion,
        // Con el pendiente: cada uno lleva su propia clave.
        args: (clave) => [r.id, clave],
        repetible: true,
      },
      (d) => {
        if (!d.ok) {
          // La base decide (quien lo cerró, 10 min): el motivo se muestra aquí, sin cerrar.
          setError(d.error);
          return;
        }
        piso.seReabrio(r.id, d.valor.pendienteId);
        piso.avisar({
          ...avisoDeDeshecho(d.valor.fotoSeQueda, texto),
          icono: "deshacer",
          tono: "acento",
        });
        alCambiar();
        alCerrar();
      },
    );
  }

  return (
    <>
      <Modal
        abierto={r !== null}
        alCerrar={alCerrar}
        titulo={texto}
        descripcion={paciente}
        tamano="chico"
        acciones={
          // Lo que se deshizo no se vuelve a deshacer ni recibe nada: sigue en su pendiente.
          r && !r.se_deshizo ? (
            <>
              {agregaResultado ? (
                <Boton
                  variante={resumenResultado(r).clase === "sin_resultado" ? "relleno" : "gris"}
                  icono="matraz"
                  onClick={() => setAgregando(true)}
                  data-agregar-resultado=""
                >
                  Agregar resultado
                </Boton>
              ) : null}
              {conFoto && r.tipo !== "labs_tomados" && e !== "anulado" ? (
                <Boton
                  variante={fotos.length ? "gris" : "relleno"}
                  icono="camara"
                  onClick={() =>
                    piso.tomarFoto({
                      pendienteId: r.id,
                      estanciaId,
                      tipo: r.tipo as Parameters<typeof piso.tomarFoto>[0]["tipo"],
                      paciente,
                    })
                  }
                >
                  {fotos.length ? "Agregar otra foto" : "Agregar foto"}
                </Boton>
              ) : null}
              {alAgregarEvidencia &&
              !(conFoto && r.tipo !== "labs_tomados") &&
              e !== "anulado" &&
              e !== "no_aplica" ? (
                <Boton
                  variante="gris"
                  icono="clip"
                  onClick={() => alAgregarEvidencia(r)}
                  data-evidencia-detalle=""
                >
                  Agregar evidencia
                </Boton>
              ) : null}
              {/* Elegir el material no se deshace: se cambia (Ángel, 23 dic). «Ya llegó», sí. */}
              {e === "hecho" && guardado ? (
                <Boton
                  variante="gris"
                  icono="lapiz"
                  onClick={() => {
                    alCerrar();
                    piso.elegirMaterial({ estanciaId, paciente });
                  }}
                  data-cambiar-material=""
                >
                  Cambiar material
                </Boton>
              ) : null}
              {e === "hecho" &&
              (r.tipo !== "material_osteosintesis" || leerResultado(r.resultado)?.llegada) ? (
                <Boton variante="plano" onClick={deshacer} cargando={ocupado}>
                  Deshacer
                </Boton>
              ) : null}
            </>
          ) : undefined
        }
      >
        {r ? (
          <div className="flex flex-col gap-3 pb-1">
            <Lista>
              <FilaLista
                titulo={
                  r.se_deshizo
                    ? e === "no_aplica"
                      ? "Se marcó «No aplica» y se deshizo"
                      : "Se hizo y se deshizo"
                    : e === "anulado"
                      ? "Anulado"
                      : e === "no_aplica"
                        ? "No aplica"
                        : e === "consulta_externa"
                          ? "Se resuelve en consulta externa"
                          : "Hecho"
                }
                detalle={
                  r.cerrado_en
                    ? `${diaYHora(r.cerrado_en)}${e === "hecho" && !r.se_deshizo ? ` · ${cuantoTardo(nacimiento(r), r.cerrado_en)}` : ""}`
                    : undefined
                }
              />
              <FilaLista titulo="Nació" valor={diaYHora(nacimiento(r))} />
              {r.creado_por?.nombre ? (
                <FilaLista
                  titulo="Lo pidió"
                  valor={r.creado_por.nombre}
                  detalle={detalles[r.creado_por.id]}
                />
              ) : null}
              {r.cerrado_por?.nombre ? (
                <FilaLista
                  titulo={e === "anulado" ? "Lo anuló" : e === "hecho" ? "Lo hizo" : "Quién"}
                  valor={r.cerrado_por.nombre}
                  detalle={detalles[r.cerrado_por.id]}
                />
              ) : null}
              {deshecho ? (
                <FilaLista
                  titulo="Se deshizo"
                  valor={deshecho.por?.nombre ?? undefined}
                  detalle={diaYHora(deshecho.en)}
                />
              ) : null}
              {(r.regresadas ?? []).map((x) => (
                <FilaLista
                  key={x.en}
                  titulo={`No se imprimió${x.folio ? ` · ${folioCorto(x.folio)}` : ""}`}
                  valor={x.por?.nombre ?? undefined}
                  detalle={diaYHora(x.en)}
                />
              ))}
              {r.se_deshizo ? (
                <FilaLista
                  titulo={
                    <span className="text-texto-secundario">
                      Lo que se había anotado o capturado ya no vale. El pendiente siguió abierto.
                    </span>
                  }
                />
              ) : null}
              {nota ? (
                <FilaLista
                  titulo={e === "anulado" ? "Motivo" : "Comentario"}
                  detalle={<span className="select-text">{nota}</span>}
                />
              ) : null}
            </Lista>
            {/* Sus fotos (f1): en grande, en orden si son varias, el visor que se desliza y
                «Comparar dos»; el mismo de la evolución de una serie. */}
            {fotos.length ? (
              <GaleriaDeFotos
                key={r.id}
                cuadros={cuadrosDeFotos(fotos, reloj ?? {}, r.cierre_nota)}
                nombre={texto}
                conFotoGrande
                conDetalle={false}
                alAnular={() => alCambiar()}
                debajo={(abrir) => (
                  <Lista titulo="Fotos">
                    {fotos.map((a) => (
                      <FilaLista
                        key={a.id}
                        icono={
                          a.tipo === "estudio" || (conFoto && fotoEsEstudio(r.tipo as never))
                            ? "radiografia"
                            : "documento"
                        }
                        colorIcono="gris"
                        titulo={textoAdjunto(a)}
                        detalle={`${fechaCorta(a.subido_en ?? a.creado_en)}${a.creado_por?.nombre ? ` · ${a.creado_por.nombre}` : ""}`}
                        onClick={() => abrir(a.id)}
                        etiqueta={`Ver foto: ${textoAdjunto(a)}`}
                      />
                    ))}
                  </Lista>
                )}
              />
            ) : null}
            {/* Lo que se registró al cerrar (t1): valores, valoración, hoja. */}
            {r.se_deshizo ? null : <DetalleResultado r={r} alVerEstudios={alVerEstudios} />}
            {impresionDelVale ? (
              <BotonesDelVale
                impresion={impresionDelVale}
                texto={texto}
                alElegir={(reabrir) => {
                  alCerrar();
                  piso.valeNoSalio({
                    estanciaId,
                    paciente: paciente ?? "",
                    impresion: impresionDelVale,
                    reabrir,
                  });
                }}
              />
            ) : null}
            {!fotos.length && conFoto && e !== "anulado" && !r.se_deshizo ? (
              <Lista>
                <FilaLista
                  titulo={<span className="text-texto-secundario">Sin foto</span>}
                  detalle="Se puede agregar aunque ya haya pasado el día."
                />
              </Lista>
            ) : null}
            {error ? (
              <Aviso tono="atencion" anunciar="urgente">
                {error}
              </Aviso>
            ) : null}
          </div>
        ) : null}
      </Modal>
      {agregaResultado ? (
        <HojaLabEspecial
          agregar
          abierta={
            agregando && r
              ? {
                  pendienteId: r.id,
                  estanciaId,
                  tipo: r.tipo,
                  texto,
                  descripcion: r.descripcion,
                  paciente,
                }
              : null
          }
          alCerrar={() => setAgregando(false)}
          alCerrado={(_, mensaje) => {
            setAgregando(false);
            piso.avisar({
              titulo: "Resultado agregado",
              mensaje: `${mensaje} · ${texto}`,
              icono: "cheque",
              tono: "verde",
              enPagina: true,
            });
            alCambiar();
            alCerrar();
          }}
        />
      ) : null}
    </>
  );
}

/**
 * "Otros pendientes completados": el historial de los demás, agrupado por día. La misma hoja
 * muestra al jefe los "Anulados" (apagados, con motivo y quién).
 */
export function OtrosCompletados({
  abierto,
  alCerrar,
  otros,
  alElegir,
  alAgregarEvidencia,
  paciente,
  titulo = "Otros pendientes completados",
  historial = null,
  evolucion = null,
  alVerSerie,
}: {
  abierto: boolean;
  alCerrar: () => void;
  otros: RenglonHistorial[];
  alElegir: (r: RenglonHistorial) => void;
  /** El clip de cada renglón hecho. */
  alAgregarEvidencia?: (r: RenglonHistorial) => void;
  paciente: string;
  titulo?: string;
  /** Con él, arriba: «Desde el último pase» (t1), con el protocolo y los demás. */
  historial?: Historial | null;
  /** Las series con foto (f1): cada una en UN renglón que abre su evolución. */
  evolucion?: EvolucionDeFotos | null;
  alVerSerie?: (serieId: string) => void;
}) {
  const agrupar = (rs: RenglonHistorial[]) => (alVerSerie ? agruparSeries(rs, evolucion) : rs);
  const juntos = agrupar(otros);
  const grupos = agruparPorDia(juntos);
  const renglon = (r: RenglonHistorial, alAbrir: () => void) => {
    const s = alVerSerie && evolucion ? serieDeRenglon(evolucion, r.id) : null;
    return s && evolucion && alVerSerie ? (
      <FilaSerie
        key={`serie-${s.id}`}
        serie={s}
        reloj={evolucion}
        tipo={r.tipo}
        alAbrir={() => alVerSerie(s.id)}
      />
    ) : (
      <FilaHecha
        key={r.id}
        r={r}
        alAbrir={alAbrir}
        conDuracion
        conMiniatura
        alAgregarEvidencia={alAgregarEvidencia ? () => alAgregarEvidencia(r) : undefined}
      />
    );
  };
  return (
    <Modal
      abierto={abierto}
      alCerrar={alCerrar}
      titulo={titulo}
      descripcion={`${paciente} · ${juntos.length} en este internamiento`}
    >
      <div className="flex flex-col gap-4 pb-2">
        {historial ? (
          <BloqueDesdeElPase
            historial={historial}
            alElegir={alElegir}
            renglon={renglon}
            agrupar={agrupar}
          />
        ) : null}
        {grupos.map((g) => (
          <Lista key={g.dia} titulo={fechaCorta(g.dia)}>
            {g.renglones.map((r) => renglon(r, () => alElegir(r)))}
          </Lista>
        ))}
      </div>
    </Modal>
  );
}
