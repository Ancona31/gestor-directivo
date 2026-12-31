"use client";

/**
 * "Estudios y labs" por batería (docs/decisiones/2026-11-30-prueba-jefe-otro-servicio-labs-programar.md,
 * §2): cada toma es un grupo con su fecha, su antigüedad y sus valores; el valor vigente de cada
 * laboratorio es el más reciente (la regla de siempre, la que usa el semáforo) y lo que ya fue
 * reemplazado se dice en gris. La hoja de laboratorio (foto opcional, recortada y en PDF) va junto
 * a su batería: ver, descargar y compartir como cualquier documento.
 *
 * "Capturar laboratorios" abre la batería: fecha arriba (la elige la persona), los habituales
 * abajo, "Agregar otro", foto opcional de la hoja y un solo "Guardar" (una operación atómica e
 * idempotente). Si falla, lo capturado se conserva y el mensaje lleva referencia.
 */
import { useState, type ReactNode } from "react";
import { fechaEnZona } from "@/lib/dominio/fechas";
import { horaEnZona } from "@/lib/dominio/pendientes-de-hoy";
import { useCuidarDia, useReloj, useUltimo, type Reloj } from "@/componentes/RelojDelHospital";
import { Aviso, Boton, Esqueleto, FilaLista, Icono, Lista, Modal } from "@/componentes/ui";
import { VisorAdjuntos } from "@/componentes/censo/VisorAdjuntos";
import { CapturaBateria } from "@/componentes/censo/bateria/CapturaBateria";
import { FotoHoja } from "@/componentes/censo/bateria/FotoHoja";
import { RecorteDocumento } from "@/componentes/fotos/RecorteDocumento";
import { modoDeRecorte } from "@/lib/dominio/censo";
import { useFotoComoPdf } from "@/componentes/fotos/useFotoComoPdf";
import type { PacienteDelCenso } from "@/lib/datos/censo";
import {
  RENGLONES_AMPLIADOS,
  RENGLONES_FIJOS,
  avisoCapturaLabs,
  bateriaEnBlanco,
  bateriaTieneValores,
  cierraConFoto,
  entradaDeBateria,
  estudiosOrdenados,
  leerPieza,
  nombreDelEstudio,
  opcionalesDelPedido,
  otrosConValor,
  pasarASusRenglones,
  problemaBateria,
  renglonesDeLaFicha,
  renglonesHabituales,
  textoAntiguedadToma,
  textoDia,
  vigenciaDeToma,
  type AvisoCapturaLabs,
  type BateriaLeida,
  type BorradorBateria,
  type EstudiosDelPendiente,
  type FijoBateria,
  type LabPersonalizado,
  type PiezaPedida,
  type SugerenciaLaboratorio,
  type TipoPendiente,
} from "@/lib/dominio/censo";
import { capturarBateriaAccion } from "./acciones-adjuntos";
import { deshacerBateriaAccion } from "./acciones";
import { enOrden, los, TIPOS } from "./cierres-en-orden";
import { usePiso } from "./contexto";
import { abrirCamara, abrirGaleria } from "./FotoDePendiente";
import { ErrorDeLectura } from "./HistorialPendientes";
import { useParteDeFicha } from "./LecturaDeFicha";
import { EditarLab } from "./LabsPersonalizados";
import { AnotadosComoTexto } from "./TextosDeLaboratorio";
import {
  estadoValor,
  formatoValor,
  limitesGlucosaDe,
  nivelValor,
  textoEstado,
  textoRango,
  unidadDe,
  type ClaveParametro,
} from "@/lib/dominio/historico-labs";

const TITULO_HOJA = "Hoja de laboratorio";

const formato = (k: FijoBateria, v: number) => {
  const R = RENGLONES_FIJOS[k];
  const x = k === "plaquetas" ? v / R.factor : v;
  return x.toLocaleString("es-MX", {
    maximumFractionDigits: R.decimales,
    minimumFractionDigits: 0,
  });
};

const CONTEXTO: Record<string, string> = {
  prequirurgico: "Prequirúrgicos",
  posquirurgico: "Posquirúrgicos",
  control: "De control",
};

/** Encabezado de una toma: "Hoy · 07:30" / "28 nov". */
export function tituloToma(
  b: Pick<BateriaLeida, "tomado_en" | "con_hora">,
  { ahora, zona }: Pick<Reloj, "ahora" | "zona">,
) {
  const dia = textoDia(fechaEnZona(new Date(b.tomado_en), zona), ahora(), zona);
  return b.con_hora ? `${dia} · ${horaEnZona(b.tomado_en, zona)}` : dia;
}

export function LabsPorBateria({
  p,
  alAbrirHistorico,
}: {
  p: PacienteDelCenso;
  /** «Histórico de laboratorios · N tomas» (0710): gráfica y tabla de todo el internamiento. */
  alAbrirHistorico?: () => void;
}) {
  const piso = usePiso();
  // En vivo (l1): se vuelven a leer cuando alguien del servicio cambia algo de ESTE paciente.
  const {
    valor: datos,
    error,
    recargar,
  } = useParteDeFicha(p.estancia_id, "laboratorios", `${piso.versionFotos}`);
  const reloj = useReloj();
  const [capturar, setCapturar] = useState(false);
  const [corrigiendo, setCorrigiendo] = useState<LabPersonalizado | null>(null);
  const [visor, setVisor] = useState<{ bateria: string; id: string } | null>(null);
  const [hojaPara, setHojaPara] = useState<{ bateriaId: string; foto: File } | null>(null);

  const baterias = datos?.baterias ?? [];
  const enVisor = visor ? baterias.find((b) => b.id === visor.bateria) : null;
  const fotosVivas = (b: BateriaLeida) => b.fotos.filter((f) => !f.anulado_en);

  return (
    <div className="flex flex-col gap-4" data-baterias>
      {alAbrirHistorico && baterias.length > 0 ? (
        <Lista>
          <FilaLista
            icono="grafica"
            colorIcono="azul"
            titulo="Histórico de laboratorios"
            valor={`${baterias.length} ${baterias.length === 1 ? "toma" : "tomas"}`}
            onClick={alAbrirHistorico}
            etiqueta={`Histórico de laboratorios, ${baterias.length} ${baterias.length === 1 ? "toma" : "tomas"}`}
          />
        </Lista>
      ) : null}
      <Boton
        variante="tintado"
        ancho="completo"
        onClick={() => setCapturar(true)}
        aria-label="Capturar laboratorios"
      >
        <Icono nombre="matraz" tamano={17} grosor={2.1} />
        Capturar laboratorios
      </Boton>

      {error ? (
        <ErrorDeLectura que="los laboratorios" error={error} alReintentar={recargar} />
      ) : !datos ? (
        <Esqueleto forma="linea" lineas={3} etiqueta="Cargando laboratorios" />
      ) : baterias.length === 0 ? (
        <p className="px-4 text-pie text-texto-secundario">Sin laboratorios capturados.</p>
      ) : (
        baterias.map((b, i) => {
          const fijos = (Object.keys(RENGLONES_FIJOS) as FijoBateria[]).filter((k) => b.fijos[k]);
          const fotos = fotosVivas(b);
          return (
            <Lista
              key={b.id ?? `legado-${b.tomado_en}-${i}`}
              titulo={
                <span data-toma={b.id ?? "legado"} className="normal-case tracking-normal">
                  {tituloToma(b, reloj)}
                </span>
              }
              accion={
                <span className="pr-1 text-pie text-texto-secundario" suppressHydrationWarning>
                  {textoAntiguedadToma(b.tomado_en, reloj.ahora(), reloj.zona)}
                  {(() => {
                    // Vigencia (0155): solo la toma con el valor vigente de un requerido.
                    const v = vigenciaDeToma(
                      p.vigencia_labs,
                      Object.values(b.fijos).flatMap((x) => (x?.vigente ? [x.laboratorio_id] : [])),
                    );
                    return v ? (
                      <>
                        {" · "}
                        <span
                          data-vigencia-toma={b.id ?? "legado"}
                          data-atencion={v.atencion ? "" : undefined}
                          className={v.atencion ? "font-semibold text-naranja-texto" : undefined}
                        >
                          {v.texto.charAt(0).toLowerCase() + v.texto.slice(1)}
                        </span>
                      </>
                    ) : null;
                  })()}
                </span>
              }
              pie={[
                b.contexto ? CONTEXTO[b.contexto] : null,
                b.capturado_por?.nombre ? `capturó ${b.capturado_por.nombre}` : null,
                b.legado ? "capturados antes de las tomas" : null,
              ]
                .filter(Boolean)
                .join(" · ")}
            >
              {fijos.map((k) => {
                const v = b.fijos[k]!;
                return (
                  <FilaLista
                    key={k}
                    titulo={RENGLONES_FIJOS[k].nombre}
                    detalle={v.vigente ? undefined : "Hay uno más reciente"}
                    valor={
                      <span
                        className={
                          v.vigente
                            ? "font-semibold text-texto tabular-nums"
                            : "text-texto-terciario tabular-nums"
                        }
                      >
                        {formato(k, Number(v.valor))}
                        <span className="ml-1 font-normal text-texto-secundario">
                          {k === "pcr" ? (v.unidad ?? "") : RENGLONES_FIJOS[k].unidad}
                        </span>
                      </span>
                    }
                  />
                );
              })}
              {b.otros.map((o) => (
                <FilaLista
                  key={o.id}
                  titulo={o.nombre}
                  detalle={
                    [o.vigente ? null : "Hay uno más reciente", o.corregido_en ? "corregido" : null]
                      .filter(Boolean)
                      .join(" · ") || undefined
                  }
                  valor={
                    <span
                      className={
                        o.vigente ? "font-semibold text-texto select-text" : "text-texto-terciario"
                      }
                    >
                      {o.valor}
                      {o.unidad ? (
                        <span className="ml-1 font-normal text-texto-secundario">{o.unidad}</span>
                      ) : null}
                    </span>
                  }
                  onClick={() => setCorrigiendo(o)}
                  etiqueta={`${o.nombre}: ${o.valor}${o.unidad ? ` ${o.unidad}` : ""}. Corregir o anular`}
                />
              ))}
              {fotos.map((f) => (
                <FilaLista
                  key={f.id}
                  icono="documento"
                  colorIcono="naranja"
                  titulo={TITULO_HOJA}
                  detalle={`${Math.max(1, Math.round(f.bytes / 1024))} KB · PDF`}
                  onClick={() => b.id && setVisor({ bateria: b.id, id: f.id })}
                  etiqueta={`Ver la hoja de laboratorio de ${tituloToma(b, reloj)}`}
                />
              ))}
              {b.id && fotos.length === 0 ? (
                <>
                  <FilaLista
                    accion
                    titulo="Agregar foto de la hoja"
                    onClick={() =>
                      abrirCamara((foto) => setHojaPara({ bateriaId: b.id as string, foto }))
                    }
                  />
                  <FilaLista
                    accion
                    titulo="Elegir la hoja de la galería"
                    onClick={() =>
                      abrirGaleria((f) => setHojaPara({ bateriaId: b.id as string, foto: f[0] }))
                    }
                  />
                </>
              ) : null}
            </Lista>
          );
        })
      )}

      <AnotadosComoTexto
        estanciaId={p.estancia_id}
        textos={datos?.textos ?? []}
        ingresoEn={p.ingreso_en}
        paciente={p.paciente.nombre}
        alCambiar={recargar}
      />

      <CapturarLabs
        abierto={capturar}
        p={p}
        sugerencias={datos?.sugerencias ?? []}
        alCerrar={() => setCapturar(false)}
        alGuardar={recargar}
      />
      <EditarLab
        abierto={corrigiendo !== null}
        lab={corrigiendo}
        p={p}
        sugerencias={datos?.sugerencias ?? []}
        alCerrar={() => setCorrigiendo(null)}
        alGuardar={recargar}
      />
      {hojaPara ? (
        <HojaDeBateria
          key={`${hojaPara.bateriaId}:${hojaPara.foto.size}:${hojaPara.foto.lastModified}`}
          estanciaId={p.estancia_id}
          bateriaId={hojaPara.bateriaId}
          foto={hojaPara.foto}
          alTerminar={(ok) => {
            setHojaPara(null);
            if (ok) {
              recargar();
              piso.avisar({ titulo: "Hoja guardada", icono: "documento", tono: "verde" });
            }
          }}
        />
      ) : null}
      <VisorAdjuntos
        adjuntos={enVisor ? fotosVivas(enVisor) : []}
        abierto={enVisor ? visor!.id : null}
        alCerrar={() => setVisor(null)}
        alCambiar={(id) => setVisor((v) => (v ? { ...v, id } : v))}
        esJefe={piso.esJefe}
        alAnular={() => {
          setVisor(null);
          recargar();
          piso.avisar({ titulo: "Hoja anulada", icono: "deshacer", tono: "acento" });
        }}
      />
    </div>
  );
}

/** Foto de la hoja para una batería ya guardada: recorte → PDF → documento ligado. */
function HojaDeBateria({
  estanciaId,
  bateriaId,
  foto: tomada,
  alTerminar,
}: {
  estanciaId: string;
  bateriaId: string;
  foto: File;
  alTerminar: (ok: boolean) => void;
}) {
  const subida = useFotoComoPdf(estanciaId);
  const [foto, setFoto] = useState<File | null>(tomada);
  const [problema, setProblema] = useState(false);
  const ocupado = subida.fase === "preparando" || subida.fase === "subiendo";
  async function guardar(recortada?: Blob) {
    const ok = await subida.guardar(
      recortada,
      recortada ? { titulo: TITULO_HOJA, bateriaId } : undefined,
    );
    if (ok) alTerminar(true);
    else setProblema(true);
  }
  return (
    <>
      <RecorteDocumento
        foto={foto}
        titulo="Recortar · Hoja de laboratorio"
        modoInicial={modoDeRecorte("hoja_laboratorio")}
        ladoSalida={1600}
        alUsar={(b) => {
          setFoto(null);
          void guardar(b);
        }}
        alCancelar={() => alTerminar(false)}
      />
      <ErrorHoja
        abierto={problema}
        ocupado={ocupado}
        error={subida.error}
        alReintentar={() => void guardar()}
        alDescartar={() => alTerminar(false)}
      />
    </>
  );
}

function ErrorHoja({
  abierto,
  ocupado,
  error,
  alReintentar,
  alDescartar,
}: {
  abierto: boolean;
  ocupado: boolean;
  error: { texto: string; reintentable: boolean } | null;
  alReintentar: () => void;
  alDescartar: () => void;
}) {
  return (
    <Modal
      abierto={abierto}
      alCerrar={() => {
        if (!ocupado) alDescartar();
      }}
      titulo="No se guardó la foto de la hoja"
      descripcion="Los laboratorios ya quedaron guardados; solo falta la foto."
      tamano="chico"
      cerrarConVelo={false}
      acciones={
        <>
          {error?.reintentable !== false ? (
            <Boton onClick={alReintentar} cargando={ocupado} textoCargando="Guardando…">
              Reintentar
            </Boton>
          ) : null}
          <Boton variante="gris" onClick={alDescartar} disabled={ocupado}>
            Descartar la foto
          </Boton>
        </>
      }
    >
      <Aviso tono={error?.reintentable === false ? "error" : "atencion"} anunciar="urgente">
        {error?.texto ?? "No se pudo guardar la foto."}
      </Aviso>
    </Modal>
  );
}

/** «Hb pre»: se parece a un estudio con renglón, pero lo dice la persona. */
function PreguntaDeEstudio({
  pieza,
  claves,
  elegida,
  alElegir,
}: {
  pieza: string;
  claves: readonly FijoBateria[];
  elegida: FijoBateria | "otro" | null;
  alElegir: (r: FijoBateria | "otro") => void;
}) {
  return (
    <fieldset data-pregunta-estudio={pieza} className="flex flex-col gap-2">
      <legend className="px-1 pb-2 text-pie font-semibold text-texto-secundario">
        ¿Qué resultado es «{pieza}»?
      </legend>
      <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label={`Qué es ${pieza}`}>
        {[...claves, "otro" as const].map((k) => (
          <button
            key={k}
            type="button"
            role="radio"
            aria-checked={elegida === k}
            onClick={() => alElegir(k)}
            className={`boton-resorte esquina-continua min-h-11 rounded-[12px] px-3.5 text-subencabezado font-semibold transition-[background-color,color] duration-150 ${
              elegida === k
                ? "bg-acento-solido text-sobre-acento"
                : "bg-relleno text-texto hover:bg-relleno-fuerte"
            }`}
          >
            {k === "otro" ? "Otro estudio" : RENGLONES_FIJOS[k].nombre}
          </button>
        ))}
      </div>
    </fieldset>
  );
}

const enBlanco = (piezas: readonly PiezaPedida[]): BorradorBateria => ({
  ...bateriaEnBlanco(),
  otros: piezas.flatMap((x) =>
    x.clase === "renglones"
      ? x.renglones.map((r, i) => ({
          id: `${x.pieza}:${i}`,
          nombre: r.nombre,
          valor: "",
          unidad: r.unidad,
          de: x.pieza,
          ...(x.todos ? { sinSaltar: true } : {}),
        }))
      : [],
  ),
});

/**
 * La batería en la ficha: los cinco habituales siempre (decisión del 30-nov), "Agregar otro" y la
 * foto opcional de la hoja. Un solo "Guardar". Lo capturado (y la clave) se conserva si falla.
 */
export function CapturarLabs({
  abierto,
  p,
  pendiente,
  sugerencias,
  alCerrar,
  alGuardar,
  noSalio,
  pedido,
  alSoloFoto,
}: {
  abierto: boolean;
  /** «¿No salió la hoja?» (`NoSalioLaHoja`), si su solicitud se puede regresar. */
  noSalio?: ReactNode;
  /** Solo el internamiento y su ingreso (la toma no puede ser anterior a dos años). */
  p: Pick<PacienteDelCenso, "estancia_id" | "ingreso_en"> & { paciente: { nombre: string } };
  /**
   * El pendiente que se recaba («Capturar resultados», 0593): la base cierra ESE con lo suyo y,
   * si sigue abierto, la pantalla dice qué le falta. Con la Hb posquirúrgica la toma es
   * posquirúrgica.
   */
  pendiente?: { id: string; tipo: TipoPendiente; texto: string } | null;
  sugerencias: readonly SugerenciaLaboratorio[];
  alCerrar: () => void;
  /** `cerrado`: el pendiente que se recababa quedó cerrado (la tarjeta se puede quitar). */
  alGuardar: (cerrado: boolean) => void;
  /**
   * «Laboratorio» (0962; pedido 98): solo lo que le falta. Lo que tiene renglón, en su renglón; lo demás
   * (proBNP), con su nombre y su unidad ya puestos; lo dudoso se pregunta.
   */
  pedido?: EstudiosDelPendiente & { descripcion?: string | null };
  /** «Solo tengo la foto»: la hoja que lo cierra con la foto y dice que no cuenta para los avisos. */
  alSoloFoto?: () => void;
}) {
  const piso = usePiso();
  const { conDeshacer } = piso;
  const [piezas] = useState(() => (pedido?.rarosFaltan ?? []).map(leerPieza));
  /** Lo dudoso, contestado: es la Hb, o es otro estudio. */
  const [respuestas, setRespuestas] = useState<Record<string, FijoBateria | "otro">>({});
  const abierta = piezas.find((x) => x.clase === "abierta")?.pieza;
  const contestados = Object.values(respuestas).filter((r) => r !== "otro");
  const [b, setB] = useState<BorradorBateria>(() => enBlanco(piezas));
  const pedidos = pedido
    ? estudiosOrdenados([...pedido.faltan, ...contestados, ...Object.keys(b.asignados ?? {})])
    : [];
  const renglones = pedido && !abierta ? pedidos : renglonesHabituales(true);
  const ampliados = !pedido
    ? RENGLONES_AMPLIADOS
    : abierta
      ? [...RENGLONES_AMPLIADOS]
      : pedidos.length
        ? opcionalesDelPedido(pedido.descripcion).filter((k) => !pedidos.includes(k))
        : [];
  const cfg = piso.configLabs;
  const reloj = useReloj();
  const { cuidar, confirmando } = useCuidarDia();
  function contestar(pieza: string, r: FijoBateria | "otro") {
    const antes = respuestas[pieza];
    if (antes === r) return;
    setError(null);
    setRespuestas((x) => ({ ...x, [pieza]: r }));
    setB((x) => {
      const valores = { ...x.valores };
      if (antes && antes !== "otro" && !pedido?.faltan.includes(antes)) delete valores[antes];
      const otros = x.otros.filter((o) => o.de !== pieza);
      if (r === "otro")
        otros.push({
          id: pieza,
          nombre: nombreDelEstudio(pieza),
          valor: "",
          unidad: "",
          de: pieza,
          confirmado: nombreDelEstudio(pieza),
        });
      return { ...x, valores, otros };
    });
  }
  const [clave, setClave] = useState(() => crypto.randomUUID());
  const [error, setError] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  // Foto: la tomada (en recorte) y la recortada que espera al guardado.
  const [tomada, setTomada] = useState<File | null>(null);
  const [hoja, setHoja] = useState<Blob | null>(null);
  const subida = useFotoComoPdf(p.estancia_id);
  // Batería ya guardada cuya foto falló: no se vuelve a guardar, solo la foto.
  const [guardada, setGuardada] = useState<string | null>(null);

  const [abiertoAntes, setAbiertoAntes] = useState(abierto);
  if (abierto !== abiertoAntes) {
    setAbiertoAntes(abierto);
    if (abierto && guardada === null && !b.fecha && Object.keys(b.valores).length === 0) {
      setClave(crypto.randomUUID());
      setError(null);
    }
  }
  function limpiar() {
    setB(enBlanco(piezas));
    setRespuestas({});
    setClave(crypto.randomUUID());
    setHoja(null);
    setGuardada(null);
    setError(null);
    subida.reiniciar();
  }

  async function subirHoja(bateriaId: string, reintento = false): Promise<boolean> {
    // La hoja va junto a valores (0157): sin valores no hay batería ni hoja.
    if (!hoja || !bateriaTieneValores(b)) return true;
    const ok = await subida.guardar(
      reintento ? undefined : hoja,
      reintento ? undefined : { titulo: TITULO_HOJA, bateriaId },
    );
    return ok;
  }

  function resumenGuardado() {
    const n =
      Object.values(b.valores).filter((v) => v && v.trim()).length + otrosConValor(b).length;
    return `${n} ${n === 1 ? "valor guardado" : "valores guardados"}${hoja ? " y la hoja" : ""}${b.fecha ? ` · ${textoDia(b.fecha, reloj.ahora(), reloj.zona)}` : ""}`;
  }
  // Nunca «guardados» en verde con el pendiente abierto: dice qué falta (0593).
  function terminar(
    aviso: AvisoCapturaLabs = avisoCapturaLabs({
      resumen: resumenGuardado(),
      pendiente: null,
      labsAbiertos: [],
    }),
    bateriaId = guardada,
  ) {
    piso.avisar({
      accion: bateriaId
        ? conDeshacer({
            nombre: "Deshacer la captura",
            accion: deshacerBateriaAccion,
            args: () => [bateriaId],
            mensaje: "Los números que capturaste ya no cuentan",
            pendienteId: pendiente?.id,
          })
        : undefined,
      titulo: aviso.titulo,
      mensaje: aviso.mensaje,
      icono: "matraz",
      tono: aviso.tono,
      enPagina: true,
    });
    limpiar();
    alGuardar(aviso.cerrado);
    alCerrar();
  }

  async function enviar() {
    if (guardada) {
      setOcupado(true);
      const ok = await subirHoja(guardada, true);
      setOcupado(false);
      if (ok) terminar();
      return;
    }
    const sinContestar = piezas.find((x) => x.clase === "duda" && !respuestas[x.pieza]);
    if (sinContestar && b.fecha && !bateriaTieneValores(b)) {
      setError(`Elige qué resultado es «${sinContestar.pieza}»`);
      return;
    }
    // «Hb 8.5» escrito como texto: a su renglón, donde sí avisa; la persona lo ve antes de guardar.
    const pasado = pasarASusRenglones(b);
    if (pasado) {
      setB(pasado.borrador);
      setError(pasado.aviso);
      return;
    }
    const problema = problemaBateria(
      b,
      new Date(p.ingreso_en),
      reloj.ahora(),
      pedido ? [...renglones, ...ampliados] : renglonesDeLaFicha(),
      reloj.zona,
    );
    if (problema) {
      setError(problema);
      return;
    }
    setOcupado(true);
    try {
      const r = await enOrden(capturarBateriaAccion, {
        de: (estanciaId) => [
          los(TIPOS.laboratorios)(estanciaId),
          ...(pendiente ? [pendiente.id] : []),
        ],
        cierra: false,
      })(
        p.estancia_id,
        entradaDeBateria(b, {
          ahora: reloj.ahora(),
          zona: reloj.zona,
          contexto: pendiente?.tipo === "hb_posquirurgica" ? "posquirurgico" : undefined,
          ...(pedido
            ? {
                abierta,
                pedidos: pedido.faltan,
                de: Object.fromEntries([
                  ...Object.entries(respuestas).flatMap(([pieza, k]) =>
                    k === "otro" ? [] : [[k, pieza]],
                  ),
                  ...Object.entries(b.asignados ?? {}).filter(([, pieza]) => pieza),
                ]),
              }
            : {}),
        }),
        clave,
        pendiente?.id,
      );
      if (!r.ok) {
        if (r.sesionVencida) piso.revisar(r);
        setError(r.error);
        return;
      }
      const aviso = avisoCapturaLabs({
        resumen: resumenGuardado(),
        pendiente: r.valor.pendiente,
        labsAbiertos: r.valor.labsAbiertos,
      });
      if (hoja) {
        const ok = await subirHoja(r.valor.bateriaId);
        if (!ok) {
          setGuardada(r.valor.bateriaId);
          alGuardar(aviso.cerrado);
          return;
        }
      }
      terminar(aviso, r.valor.bateriaId);
    } catch {
      setError(
        `No hubo respuesta del servidor. Lo capturado sigue aquí; intenta de nuevo. (ref.: laboratorios · ${clave.slice(0, 8)})`,
      );
    } finally {
      setOcupado(false);
    }
  }

  // Con el día que se haya elegido mientras se confirmaba la hora.
  const enviarLoDeAhora = useUltimo(() => void enviar());

  function guardar() {
    if (ocupado) return;
    setError(null);
    // La foto que faltaba no lleva día.
    if (guardada) void enviar();
    else cuidar(enviarLoDeAhora, setError);
  }
  const subiendo = subida.fase === "preparando" || subida.fase === "subiendo";
  return (
    <>
      <Modal
        abierto={abierto}
        alCerrar={() => {
          if (!ocupado && !confirmando) alCerrar();
        }}
        titulo="Capturar laboratorios"
        descripcion={
          pendiente
            ? `${p.paciente.nombre} · ${pendiente.texto}`
            : `${p.paciente.nombre} · una toma`
        }
        tamano="mediano"
        cerrarConVelo={
          !b.fecha &&
          Object.values(b.valores).every((v) => !v) &&
          b.otros.every((o) => o.de && !o.valor)
        }
        acciones={
          <>
            <Boton
              onClick={guardar}
              cargando={ocupado || subiendo || confirmando}
              textoCargando="Guardando…"
            >
              {guardada ? "Reintentar la foto" : "Guardar"}
            </Boton>
            <Boton
              variante="gris"
              disabled={ocupado || confirmando}
              onClick={() => {
                if (guardada) limpiar();
                alCerrar();
              }}
            >
              {guardada ? "Cerrar sin la foto" : "Cerrar"}
            </Boton>
          </>
        }
      >
        {guardada ? (
          <Aviso tono="atencion" anunciar="urgente">
            Los laboratorios ya quedaron guardados. La foto de la hoja no:{" "}
            {subida.error?.texto ?? "intenta de nuevo."}
          </Aviso>
        ) : (
          <CapturaBateria
            valor={b}
            alCambiar={(c) => {
              setError(null);
              setB(c);
            }}
            renglones={renglones}
            ampliados={ampliados}
            masRenglones
            unidades={{ pcr: unidadDe("pcr", cfg) }}
            juzgar={(k, v) => {
              // La glucosa en tres bandas (0711): rojo o amarillo, con sus límites.
              if (k === "glucosa") {
                const nivel = nivelValor("glucosa", v, cfg);
                if (nivel === "normal") return null;
                return {
                  fuera: nivel === "rojo",
                  alerta: nivel === "alerta",
                  texto: `${textoEstado("glucosa", v, cfg)} · normal ${textoRango("glucosa", cfg)}, alerta hasta ${formatoValor("glucosa", limitesGlucosaDe(cfg).noOperable, cfg)}`,
                };
              }
              // Los opcionales: fuera del rango del servicio, en rojo y con su rango.
              if (!(RENGLONES_AMPLIADOS as readonly string[]).includes(k)) return null;
              const c = k as ClaveParametro;
              return estadoValor(c, v, cfg) === 0
                ? null
                : {
                    fuera: true,
                    texto: `${textoEstado(c, v, cfg)} · normal ${textoRango(c, cfg)}`,
                  };
            }}
            sugerencias={sugerencias}
            ingresoEn={p.ingreso_en}
            alTerminar={guardar}
            error={error}
            preguntas={piezas.map((x) =>
              x.clase === "duda" ? (
                <PreguntaDeEstudio
                  key={x.pieza}
                  pieza={x.pieza}
                  claves={x.claves}
                  elegida={respuestas[x.pieza] ?? null}
                  alElegir={(r) => contestar(x.pieza, r)}
                />
              ) : null,
            )}
            pie={
              <>
                <FotoHoja
                  hoja={hoja}
                  hayValores={bateriaTieneValores(b)}
                  alTomar={() => abrirCamara(setTomada)}
                  alGaleria={() => abrirGaleria((f) => setTomada(f[0]))}
                  alQuitar={() => setHoja(null)}
                />
                {alSoloFoto && pedido && cierraConFoto(pedido) && !hoja ? (
                  <button
                    type="button"
                    data-solo-foto=""
                    onClick={alSoloFoto}
                    className="boton-resorte min-h-11 self-start rounded-full px-2 text-subencabezado font-medium text-acento"
                  >
                    Solo tengo la foto
                  </button>
                ) : null}
              </>
            }
          />
        )}
        {noSalio && !guardada && !ocupado ? <div className="pt-3 pb-1">{noSalio}</div> : null}
      </Modal>
      <RecorteDocumento
        foto={tomada}
        titulo="Recortar · Hoja de laboratorio"
        modoInicial={modoDeRecorte("hoja_laboratorio")}
        ladoSalida={1600}
        alUsar={(r) => {
          setTomada(null);
          setHoja(r);
        }}
        alCancelar={() => setTomada(null)}
      />
    </>
  );
}
