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
import { useEffect, useState } from "react";
import { Aviso, Boton, Esqueleto, FilaLista, Icono, Lista, Modal } from "@/componentes/ui";
import { VisorAdjuntos } from "@/componentes/censo/VisorAdjuntos";
import { CapturaBateria } from "@/componentes/censo/bateria/CapturaBateria";
import { RecorteDocumento } from "@/componentes/fotos/RecorteDocumento";
import { useFotoComoPdf } from "@/componentes/fotos/useFotoComoPdf";
import type { PacienteDelCenso } from "@/lib/datos/censo";
import {
  RENGLONES_FIJOS,
  bateriaEnBlanco,
  entradaDeBateria,
  fechaMerida,
  horaMerida,
  problemaBateria,
  renglonesHabituales,
  textoAntiguedadToma,
  textoDia,
  type BateriaLeida,
  type BorradorBateria,
  type FijoBateria,
  type LabPersonalizado,
  type SugerenciaLaboratorio,
} from "@/lib/dominio/censo";
import { capturarBateriaAccion, leerBateriasAccion } from "./acciones-adjuntos";
import { usePiso } from "./contexto";
import { abrirCamara } from "./FotoDePendiente";
import { EditarLab } from "./LabsPersonalizados";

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
export function tituloToma(b: Pick<BateriaLeida, "tomado_en" | "con_hora">, ahora = new Date()) {
  const dia = textoDia(fechaMerida(new Date(b.tomado_en)), ahora);
  return b.con_hora ? `${dia} · ${horaMerida(new Date(b.tomado_en))}` : dia;
}

export function LabsPorBateria({ p }: { p: PacienteDelCenso }) {
  const piso = usePiso();
  const [datos, setDatos] = useState<{
    baterias: BateriaLeida[];
    sugerencias: SugerenciaLaboratorio[];
  } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [vuelta, setVuelta] = useState(0);
  const [capturar, setCapturar] = useState(false);
  const [corrigiendo, setCorrigiendo] = useState<LabPersonalizado | null>(null);
  const [visor, setVisor] = useState<{ bateria: string; id: string } | null>(null);
  const [hojaPara, setHojaPara] = useState<{ bateriaId: string; foto: File } | null>(null);

  useEffect(() => {
    let vigente = true;
    void leerBateriasAccion(p.estancia_id).then((r) => {
      if (!vigente) return;
      if (r.ok) {
        setDatos(r.valor);
        setError(null);
      } else setError(r.error);
    });
    return () => {
      vigente = false;
    };
  }, [p.estancia_id, vuelta, piso.versionFotos]);
  const recargar = () => setVuelta((v) => v + 1);

  const baterias = datos?.baterias ?? [];
  const enVisor = visor ? baterias.find((b) => b.id === visor.bateria) : null;
  const fotosVivas = (b: BateriaLeida) => b.fotos.filter((f) => !f.anulado_en);

  return (
    <div className="flex flex-col gap-4" data-baterias>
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
        <p className="px-4 text-pie text-texto-secundario" role="status">
          No se pudieron leer los laboratorios. {error}
        </p>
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
                  {tituloToma(b)}
                </span>
              }
              accion={
                <span className="pr-1 text-pie text-texto-secundario">
                  {textoAntiguedadToma(b.tomado_en)}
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
                          {RENGLONES_FIJOS[k].unidad}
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
                  etiqueta={`Ver la hoja de laboratorio de ${tituloToma(b)}`}
                />
              ))}
              {b.id && fotos.length === 0 ? (
                <FilaLista
                  accion
                  titulo="Agregar foto de la hoja"
                  onClick={() =>
                    abrirCamara((foto) => setHojaPara({ bateriaId: b.id as string, foto }))
                  }
                />
              ) : null}
            </Lista>
          );
        })
      )}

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

/**
 * La batería en la ficha: los cinco habituales siempre (decisión del 30-nov), "Agregar otro" y la
 * foto opcional de la hoja. Un solo "Guardar". Lo capturado (y la clave) se conserva si falla.
 */
function CapturarLabs({
  abierto,
  p,
  sugerencias,
  alCerrar,
  alGuardar,
}: {
  abierto: boolean;
  p: PacienteDelCenso;
  sugerencias: readonly SugerenciaLaboratorio[];
  alCerrar: () => void;
  alGuardar: () => void;
}) {
  const piso = usePiso();
  const renglones = renglonesHabituales(true);
  const [b, setB] = useState<BorradorBateria>(bateriaEnBlanco);
  const [clave, setClave] = useState(() => crypto.randomUUID());
  const [error, setError] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  // Foto: la tomada (en recorte) y la recortada que espera al guardado.
  const [tomada, setTomada] = useState<File | null>(null);
  const [hoja, setHoja] = useState<Blob | null>(null);
  const [vista, setVista] = useState<string | null>(null);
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
  useEffect(() => {
    if (!hoja) return;
    const url = URL.createObjectURL(hoja);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- URL del blob, solo en el navegador
    setVista(url);
    return () => URL.revokeObjectURL(url);
  }, [hoja]);

  function limpiar() {
    setB(bateriaEnBlanco());
    setClave(crypto.randomUUID());
    setHoja(null);
    setVista(null);
    setGuardada(null);
    setError(null);
    subida.reiniciar();
  }

  async function subirHoja(bateriaId: string, reintento = false): Promise<boolean> {
    if (!hoja) return true;
    const ok = await subida.guardar(
      reintento ? undefined : hoja,
      reintento ? undefined : { titulo: TITULO_HOJA, bateriaId },
    );
    return ok;
  }

  async function guardar() {
    if (ocupado) return;
    setError(null);
    if (guardada) {
      setOcupado(true);
      const ok = await subirHoja(guardada, true);
      setOcupado(false);
      if (ok) terminar();
      return;
    }
    const problema = problemaBateria(b, new Date(p.ingreso_en), new Date(), renglones);
    if (problema) {
      setError(problema);
      return;
    }
    setOcupado(true);
    try {
      const r = await capturarBateriaAccion(p.estancia_id, entradaDeBateria(b), clave);
      if (!r.ok) {
        if (r.sesionVencida) piso.revisar(r);
        setError(r.error);
        return;
      }
      if (hoja) {
        const ok = await subirHoja(r.valor.bateriaId);
        if (!ok) {
          setGuardada(r.valor.bateriaId);
          alGuardar();
          return;
        }
      }
      terminar();
    } catch {
      setError(
        `No hubo respuesta del servidor. Lo capturado sigue aquí; intenta de nuevo. (ref.: laboratorios · ${clave.slice(0, 8)})`,
      );
    } finally {
      setOcupado(false);
    }
  }
  function terminar() {
    const n =
      Object.values(b.valores).filter((v) => v && v.trim()).length +
      b.otros.filter((o) => o.nombre.trim()).length;
    piso.avisar({
      titulo: "Laboratorios guardados",
      mensaje: `${n} ${n === 1 ? "valor" : "valores"}${hoja ? " y la hoja" : ""} · ${b.fecha ? textoDia(b.fecha) : ""}`,
      icono: "matraz",
      tono: "verde",
    });
    limpiar();
    alGuardar();
    alCerrar();
  }

  const subiendo = subida.fase === "preparando" || subida.fase === "subiendo";
  return (
    <>
      <Modal
        abierto={abierto}
        alCerrar={() => {
          if (!ocupado) alCerrar();
        }}
        titulo="Capturar laboratorios"
        descripcion={`${p.paciente.nombre} · una toma`}
        tamano="mediano"
        cerrarConVelo={
          !b.fecha && Object.values(b.valores).every((v) => !v) && b.otros.length === 0
        }
        acciones={
          <>
            <Boton
              onClick={() => void guardar()}
              cargando={ocupado || subiendo}
              textoCargando="Guardando…"
            >
              {guardada ? "Reintentar la foto" : "Guardar"}
            </Boton>
            <Boton
              variante="gris"
              disabled={ocupado}
              onClick={() => {
                if (guardada) limpiar();
                alCerrar();
              }}
            >
              {guardada ? "Cerrar sin la foto" : "Cancelar"}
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
            sugerencias={sugerencias}
            ingresoEn={p.ingreso_en}
            alTerminar={() => void guardar()}
            error={error}
            pie={
              <div className="flex min-h-11 items-center gap-3 rounded-[14px] bg-superficie px-3 py-2 esquina-continua">
                {vista ? (
                  // eslint-disable-next-line @next/next/no-img-element -- vista previa local (blob:)
                  <img
                    src={vista}
                    alt="Hoja de laboratorio recortada"
                    className="h-12 w-9 rounded-[4px] object-cover"
                  />
                ) : (
                  <Icono nombre="camara" tamano={18} className="text-texto-secundario" />
                )}
                <span className="min-w-0 flex-1 text-subencabezado text-texto">
                  {hoja ? "Foto de la hoja lista" : "Foto de la hoja"}
                  <span className="block text-leyenda text-texto-secundario">
                    {hoja
                      ? "Se guarda como PDF junto a esta toma"
                      : "Opcional · se guarda como PDF"}
                  </span>
                </span>
                {hoja ? (
                  <button
                    type="button"
                    onClick={() => setHoja(null)}
                    className="boton-resorte min-h-9 px-2 text-subencabezado text-acento"
                  >
                    Quitar
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => abrirCamara(setTomada)}
                    className="boton-resorte min-h-9 px-2 text-subencabezado font-medium text-acento"
                  >
                    Tomar foto
                  </button>
                )}
              </div>
            }
          />
        )}
      </Modal>
      <RecorteDocumento
        foto={tomada}
        titulo="Recortar · Hoja de laboratorio"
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
