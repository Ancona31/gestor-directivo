"use client";

/**
 * Hojas del ciclo de un pendiente (docs/decisiones/2026-12-03-pendientes-con-formato.md; 0401):
 *
 *  - `HojaCierre`: el segundo tiempo («recabar») se cierra cuando el resultado está: «Ya se
 *    transfundió» (paquetes, opcional), la valoración o «Ya está» con una nota opcional.
 *    «Reimprimir» sigue a la mano. La valoración (entrega 1 de
 *    docs/propuestas/flujo-valoraciones-preoperatorias.md): «Apto» guarda en ese toque con
 *    «Deshacer»; «Apto con recomendaciones» pide el texto escrito a mano (nunca un catálogo);
 *    «No apto» con motivo opcional.
 *  - `HojaOtro`: un pendiente de texto libre se cierra diciendo CÓMO se cumplió (decisión 2): una
 *    frase de un toque o escrita, y/o una foto como evidencia. Al menos una.
 *  - `HojaAsignar`: lo del jefe y del médico de base (decisiones 3 y 5): asignar a un residente (o
 *    «a quien lo tome»); el jefe además marca prioritario y, como acción secundaria, lo completa.
 *
 * Todas se abren desde `piso.resolver` (contexto.tsx), así que valen igual en la ficha, Resumen de
 * piso y las listas. Un solo botón relleno por hoja.
 */
import { useEffect, useRef, useState, useTransition } from "react";
import { Aviso, Boton, Icono, Modal } from "@/componentes/ui";
import { RecorteDocumento } from "@/componentes/fotos/RecorteDocumento";
import { useFotoComoPdf } from "@/componentes/fotos/useFotoComoPdf";
import {
  esperaQueLlegue,
  faltaDelPrimerTiempo,
  CICLO_DE_SOLICITUD,
  cierreDe,
  desdeDelTiempo,
  detalleSolicitud,
  enEsperaDelHilo,
  lineaDelHilo,
  type NodoHilo,
  haceCuanto,
  modoDeRecorte,
  residenteCorto,
  tiempoDe,
  type AsignacionPendiente,
  type SolicitudPendiente,
  type TipoPendiente,
} from "@/lib/dominio/censo";
import { PAQUETES } from "@/lib/dominio/formatos";
import {
  asignarPendienteAccion,
  capturarValoracionAccion,
  cerrarPendienteAccion,
  residentesParaAsignarAccion,
} from "./acciones-ciclo";
import { fotosGuardadasAccion } from "./acciones-adjuntos";
import { marcarPrioritarioAccion } from "./acciones-prioritarios";
import { abrirCamara, abrirGaleria } from "./FotoDePendiente";
import { esFraseACompletar, fraseDeLaNota, FRASES_OTRO, textoDeFrase } from "./frases-del-cierre";
import { RenglonPara } from "./PedirPendiente";
import type { ResidenteParaPedir } from "./residentes-para-asignar";
import type { Resultado } from "./acciones";
import {
  GrupoAjustes,
  ListaDeOpciones,
  RenglonAccion,
  RenglonArea,
  RenglonCampo,
  RenglonInterruptor,
  RenglonSegmentos,
  TituloDeGrupo,
  useRenglonAbierto,
} from "./AjustesDelPendiente";
import { fallaDeAccion, guardarAccion } from "@/lib/navegacion/acciones";

/**
 * Otra persona ya lo cerró o ya lo avanzó (0591): la hoja se cierra y el piso lo avisa con quién y
 * cuándo, en vez de dejar un error rojo dentro de la hoja.
 */
type AlYaHecho = (r: Extract<Resultado, { ok: false }>) => void;

/** El pendiente sobre el que se abre una hoja del ciclo. */
export interface PendienteDeHoja {
  pendienteId: string;
  estanciaId: string;
  tipo: TipoPendiente;
  /** Como se lee ahora (según su tiempo). */
  texto: string;
  descripcion?: string | null;
  solicitud?: SolicitudPendiente | null;
  nacioEn?: string;
  creadoEn?: string;
  paciente?: string;
  asignacion?: AsignacionPendiente | null;
  prioritario?: boolean;
  /** Vuelta de una serie que pide foto (0599): «Hecho» espera la foto. */
  exigeFoto?: boolean;
}

/**
 * «No aplica» o «Anular» a la vista desde la hoja del pendiente (0640): la hoja se cierra y se abre
 * la de quitar (AnularPendiente). Sin esto, el único botón gris («Cancelar») parecía quitarlo y
 * solo cerraba la hoja; ahora ese botón dice «Cerrar».
 */
export interface QuitarDesdeHoja {
  etiqueta: string;
  alElegir: (p: PendienteDeHoja) => void;
}

/** El renglón discreto para quitar el pendiente, bajo los botones de la hoja. */
function BotonQuitar({ quitar, p }: { quitar?: QuitarDesdeHoja; p: PendienteDeHoja | null }) {
  if (!quitar || !p) return null;
  return (
    <Boton variante="plano" onClick={() => quitar.alElegir(p)} data-quitar-desde-hoja="">
      {quitar.etiqueta}
    </Boton>
  );
}

/** «Solicitud impresa · folio 000012 · R2 Tun · desde hace 3 h». */
export function lineaDelTiempo(p: {
  tipo: TipoPendiente;
  solicitud?: SolicitudPendiente | null;
  nacio_en?: string;
  creado_en: string;
  hilo?: NodoHilo | null;
}): string | null {
  // En espera de su hilo no «falta pedir»: dice qué se espera y quién lo tiene, como la ficha.
  if (enEsperaDelHilo(p.hilo)) return lineaDelHilo(p.hilo);
  const t = tiempoDe(p);
  if (t === "pedir") return faltaDelPrimerTiempo(p);
  if (t !== "recabar") return null;
  const desde = haceCuanto(desdeDelTiempo(p));
  return p.solicitud
    ? `${detalleSolicitud(p.solicitud, p.tipo)}${esperaQueLlegue(p) ? " ·" : " · pedida"} ${desde}`
    : `Pedido ${desde}`;
}

const RESULTADOS_VALORACION = [
  { valor: "apto", titulo: "Apto" },
  { valor: "apto_con_recomendaciones", titulo: "Apto con recomendaciones" },
  { valor: "no_apto", titulo: "No apto" },
] as const;

// ── Cierre del segundo tiempo ───────────────────────────────────────────────────
export function HojaCierre({
  abierta,
  alCerrar,
  alCerrado,
  alReimprimir,
  alNoApto,
  alYaHecho,
  quitar,
}: {
  abierta: PendienteDeHoja | null;
  alCerrar: () => void;
  alYaHecho?: AlYaHecho;
  /** «No aplica» o «Anular» (0640), si quien mira puede. */
  quitar?: QuitarDesdeHoja;
  /**
   * Ya se cerró: el texto para el aviso y cómo se deshace: el pendiente (`true`), la valoración
   * capturada (su id; 10 min, en la base) o nada.
   */
  alCerrado: (
    p: PendienteDeHoja,
    mensaje: string,
    deshacer: boolean | { valoracionId: string },
    /**
     * Se guardó pero el pendiente sigue abierto (VPO/VPA «no apto»: hay que revalorar, Ángel 3
     * dic): qué sigue. La tarjeta no se quita y el aviso no va en verde (0593).
     */
    sigue?: string,
  ) => void;
  alReimprimir: (p: PendienteDeHoja) => void;
  /**
   * «No apto» de una VPO/VPA viva (entrega 3): en vez del motivo suelto, el embudo (¿por qué?,
   * ¿qué sigue?, ¿qué pidió?). Sin ella, «No apto» se guarda aquí con su motivo, como antes.
   */
  alNoApto?: (p: PendienteDeHoja) => void;
}) {
  const [nota, setNota] = useState("");
  const [paquetes, setPaquetes] = useState<number | null>(null);
  const [resultado, setResultado] = useState<
    "apto" | "apto_con_recomendaciones" | "no_apto" | null
  >(null);
  const [error, setError] = useState<string | null>(null);
  const [guardando, iniciar] = useTransition();
  const [de, setDe] = useState<string | null>(null);
  if ((abierta?.pendienteId ?? null) !== de) {
    setDe(abierta?.pendienteId ?? null);
    setNota("");
    setPaquetes(null);
    setResultado(null);
    setError(null);
  }
  const cierre = abierta ? cierreDe(abierta.tipo) : "ya_esta";
  // «Ya llegó el material» (t3): el botón dice qué se confirma y queda como nota del cierre.
  const confirmar = abierta ? (CICLO_DE_SOLICITUD[abierta.tipo]?.confirmar ?? null) : null;
  const conRecomendaciones = resultado === "apto_con_recomendaciones";
  const listo =
    cierre !== "valoracion" ||
    (resultado !== null && (!conRecomendaciones || nota.trim().length > 0));

  function guardarValoracion(
    p: PendienteDeHoja,
    r: "apto" | "apto_con_recomendaciones" | "no_apto",
  ) {
    const tipo: "vpa" | "vpo" = p.tipo === "vpa" ? "vpa" : "vpo";
    guardarAccion(
      iniciar,
      {
        nombre: "Guardar la valoración",
        sobre: `pendiente:${p.pendienteId}`,
        accion: capturarValoracionAccion,
        args: (clave) => [
          p.estanciaId,
          tipo,
          r,
          r === "apto" ? undefined : nota,
          p.pendienteId,
          clave,
        ],
        repetible: true,
      },
      (g) => {
        if (!g.ok) return g.yaHecho && alYaHecho ? alYaHecho(g) : setError(g.error);
        alCerrado(
          p,
          `${tipo.toUpperCase()}: ${r === "apto" ? "apto" : r === "no_apto" ? "no apto" : "apto con recomendaciones"}`,
          { valoracionId: g.valor.valoracionId },
          r === "no_apto"
            ? `La ${tipo.toUpperCase()} sigue pendiente: hay que revalorar cuando esté en condiciones`
            : undefined,
        );
      },
    );
  }

  function guardar() {
    if (!abierta || !listo) return;
    if (cierre === "valoracion") return guardarValoracion(abierta, resultado!);
    const texto =
      cierre === "transfusion"
        ? [
            "Ya se transfundió",
            paquetes ? `${paquetes} ${paquetes === 1 ? "paquete" : "paquetes"}` : null,
            nota.trim() || null,
          ]
            .filter(Boolean)
            .join(" · ")
        : [confirmar, nota.trim() || null].filter(Boolean).join(" · ");
    guardarAccion(
      iniciar,
      {
        nombre: "Cerrar el pendiente",
        sobre: `pendiente:${abierta.pendienteId}`,
        accion: cerrarPendienteAccion,
        args: () => [abierta.pendienteId, texto || undefined],
        repetible: true,
      },
      (r) => {
        if (!r.ok) return r.yaHecho && alYaHecho ? alYaHecho(r) : setError(r.error);
        alCerrado(abierta, texto || "Ya está", true);
      },
    );
  }

  const s = abierta?.solicitud ?? null;
  return (
    <Modal
      abierto={abierta !== null}
      alCerrar={alCerrar}
      titulo={abierta?.texto ?? ""}
      descripcion={
        abierta
          ? [
              abierta.paciente,
              lineaDelTiempo({
                tipo: abierta.tipo,
                solicitud: s,
                nacio_en: abierta.nacioEn,
                creado_en: abierta.creadoEn ?? new Date().toISOString(),
              }),
            ]
              .filter(Boolean)
              .join(" · ")
          : undefined
      }
      tamano="chico"
      cerrarConVelo={!nota}
      acciones={
        <>
          {cierre !== "valoracion" || resultado !== null ? (
            <Boton
              onClick={guardar}
              cargando={guardando}
              textoCargando="Guardando…"
              disabled={!listo}
              data-cerrar-ciclo=""
            >
              {cierre === "transfusion"
                ? "Ya se transfundió"
                : cierre === "valoracion"
                  ? "Guardar valoración"
                  : (confirmar ?? "Ya está")}
            </Boton>
          ) : null}
          {s?.modo === "impresa" && s.formatoEmitidoId && abierta ? (
            <Boton variante="gris" icono="imprimir" onClick={() => alReimprimir(abierta)}>
              Reimprimir solicitud
            </Boton>
          ) : (
            <Boton variante="gris" onClick={alCerrar}>
              Cerrar
            </Boton>
          )}
          <BotonQuitar quitar={quitar} p={abierta} />
        </>
      }
    >
      <div className="flex flex-col gap-3 pb-1" data-hoja-cierre={cierre}>
        {cierre === "valoracion" ? (
          <TituloDeGrupo>
            {`¿Cómo salió la valoración ${abierta?.tipo === "vpa" ? "preanestésica" : "preoperatoria"}?`}
          </TituloDeGrupo>
        ) : null}
        {/* Un grupo (m3): lo que se elige y, debajo, su campo. */}
        <GrupoAjustes>
          {cierre === "transfusion" ? (
            <RenglonSegmentos
              etiqueta="¿Cuántos paquetes? (opcional)"
              opciones={PAQUETES.map((n) => ({ valor: String(n), titulo: n }))}
              elegida={paquetes === null ? null : String(paquetes)}
              alElegir={(v) => setPaquetes(v === null ? null : Number(v))}
              deshabilitado={guardando}
            />
          ) : null}
          {cierre === "valoracion" ? (
            <ListaDeOpciones
              etiqueta="Resultado de la valoración"
              aRas
              modo="boton"
              opciones={RESULTADOS_VALORACION}
              elegida={resultado}
              alElegir={(v) => {
                // «Apto» guarda en ese toque: el aviso trae «Deshacer».
                if (v === "apto") {
                  setResultado("apto");
                  if (abierta && !guardando) guardarValoracion(abierta, "apto");
                } else if (v === "no_apto") {
                  if (alNoApto && abierta) return alNoApto(abierta);
                  setResultado("no_apto");
                } else setResultado("apto_con_recomendaciones");
              }}
            />
          ) : null}
          {cierre === "valoracion" && conRecomendaciones ? (
            <RenglonArea
              etiqueta="¿Qué recomendaciones dejó?"
              ayuda={`Escríbelas como vienen en la nota. Se verán al programar y en la entrega. ${nota.length}/500`}
              obligatorio
              autoFocus
              rows={4}
              data-recomendaciones-texto=""
              placeholder="Ej. Tomar antihipertensivo la mañana de la cirugía"
              value={nota}
              onChange={(e) => setNota(e.target.value)}
              maxLength={500}
            />
          ) : cierre !== "valoracion" || resultado === "no_apto" ? (
            <RenglonCampo
              etiqueta={cierre === "valoracion" ? "Motivo (opcional)" : "Nota (opcional)"}
              placeholder={
                cierre === "transfusion"
                  ? "Ej. Sin reacciones"
                  : cierre === "valoracion"
                    ? "Ej. Descompensado, revalorar en 48 h"
                    : "Ej. Resultado en el expediente"
              }
              value={nota}
              onChange={(e) => setNota(e.target.value)}
              maxLength={cierre === "valoracion" ? 500 : 200}
              enterKeyHint="done"
            />
          ) : null}
        </GrupoAjustes>
        {error ? (
          <Aviso tono="error" anunciar="urgente">
            {error}
          </Aviso>
        ) : null}
      </div>
    </Modal>
  );
}

// ── «Pendiente simple» (otro): un solo paso; la nota del resultado es opcional (u2, 0565) ──
export function HojaOtro({
  abierta,
  alCerrar,
  alCerrado,
  alYaHecho,
  quitar,
}: {
  abierta: PendienteDeHoja | null;
  alCerrar: () => void;
  alCerrado: (p: PendienteDeHoja, mensaje: string) => void;
  alYaHecho?: AlYaHecho;
  /** «No aplica» o «Anular» (0640), si quien mira puede. */
  quitar?: QuitarDesdeHoja;
}) {
  const [nota, setNota] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [guardando, iniciar] = useTransition();
  // Foto: la tomada (en recorte) y si ya quedó guardada y ligada al pendiente.
  const [tomada, setTomada] = useState<File | null>(null);
  // Las que ya tiene guardadas (de antes o de otro aparato); null mientras se leen.
  const [guardadas, setGuardadas] = useState<number | null>(0);
  const subida = useFotoComoPdf(abierta?.estanciaId ?? "");
  const campoNota = useRef<HTMLInputElement>(null);
  const [de, setDe] = useState<string | null>(null);
  if ((abierta?.pendienteId ?? null) !== de) {
    setDe(abierta?.pendienteId ?? null);
    setNota("");
    setError(null);
    setTomada(null);
    setGuardadas(null);
  }
  const pendienteId = abierta?.pendienteId ?? null;
  useEffect(() => {
    if (!pendienteId) return;
    let vigente = true;
    void fotosGuardadasAccion(pendienteId)
      .catch(fallaDeAccion)
      .then((r) => {
        // Si no se pudo leer, como si no hubiera: se puede tomar otra, y al cerrar manda la base.
        if (vigente) setGuardadas((n) => (n ?? 0) + (r?.ok ? r.valor : 0));
      });
    return () => {
      vigente = false;
    };
  }, [pendienteId]);
  const conFoto = (guardadas ?? 0) > 0;
  const subiendo = subida.fase === "preparando" || subida.fase === "subiendo";
  // Sin nota también se cierra; una frase a medias («No fue posible: …») se completa primero.
  // La vuelta de una serie que pide foto (0599), solo con la foto guardada.
  const faltaFoto = Boolean(abierta?.exigeFoto) && !conFoto;
  const listo = !nota.trim().endsWith(":") && !faltaFoto;

  async function guardarFoto(recortada: Blob | readonly Blob[]) {
    if (!abierta) return;
    setTomada(null);
    setError(null);
    const ok = await subida.guardar(recortada, {
      titulo: `Evidencia: ${abierta.texto}`.slice(0, 80),
      pendienteId: abierta.pendienteId,
    });
    if (ok) setGuardadas((n) => (n ?? 0) + 1);
    else setError(subida.error?.texto ?? "No se guardó la foto. Vuelve a intentarlo.");
  }

  function guardar() {
    if (!abierta || !listo) return;
    guardarAccion(
      iniciar,
      {
        nombre: "Cerrar el pendiente",
        sobre: `pendiente:${abierta.pendienteId}`,
        accion: cerrarPendienteAccion,
        args: () => [abierta.pendienteId, nota.trim() || undefined],
        repetible: true,
      },
      (r) => {
        if (!r.ok) {
          if (!r.yaHecho || !alYaHecho) return setError(r.error);
          subida.reiniciar();
          return alYaHecho(r);
        }
        subida.reiniciar();
        alCerrado(abierta, nota.trim() || (conFoto ? "Con foto como evidencia" : "Hecho"));
      },
    );
  }

  return (
    <>
      <Modal
        abierto={abierta !== null && tomada === null}
        alCerrar={() => {
          if (!subiendo) alCerrar();
        }}
        titulo="¿Quedó hecho?"
        descripcion={
          abierta ? [abierta.texto, abierta.paciente].filter(Boolean).join(" · ") : undefined
        }
        tamano="chico"
        cerrarConVelo={!nota && !conFoto}
        acciones={
          <>
            <Boton
              onClick={guardar}
              cargando={guardando}
              textoCargando="Guardando…"
              disabled={!listo || subiendo}
              data-cerrar-otro=""
            >
              Hecho
            </Boton>
            <Boton variante="gris" onClick={alCerrar} disabled={subiendo}>
              Cerrar
            </Boton>
            {subiendo ? null : <BotonQuitar quitar={quitar} p={abierta} />}
          </>
        }
      >
        <div className="flex flex-col gap-3 pb-1" data-hoja-otro="">
          {/* Las frases de un toque, como lista con palomita (m3). */}
          <GrupoAjustes>
            <ListaDeOpciones
              etiqueta="Frases de un toque"
              aRas
              modo="boton"
              opciones={FRASES_OTRO.map((f) => ({ valor: f, titulo: textoDeFrase(f) }))}
              elegida={fraseDeLaNota(nota)}
              alElegir={(f) => {
                // Una frase a completar que ya está no se pisa: se sigue escribiendo el porqué.
                if (!esFraseACompletar(f) || !nota.startsWith(f)) setNota(f);
                if (esFraseACompletar(f)) window.setTimeout(() => campoNota.current?.focus(), 0);
              }}
            />
          </GrupoAjustes>
          {/* La nota y la foto en un grupo; la foto es un renglón que dice su estado. */}
          <GrupoAjustes>
            <RenglonCampo
              ref={campoNota}
              etiqueta="Nota del resultado (opcional)"
              placeholder="Ej. Ya se habló con la familiar"
              value={nota}
              onChange={(e) => setNota(e.target.value)}
              maxLength={300}
              enterKeyHint="done"
            />
            <RenglonAccion
              etiqueta={abierta?.exigeFoto ? "Foto de hoy" : "Foto como evidencia"}
              valor={
                subiendo ? (
                  "Guardando…"
                ) : guardadas === null ? (
                  "Leyendo…"
                ) : conFoto ? (
                  <span className="flex items-center gap-1 font-semibold text-verde-texto">
                    <Icono nombre="cheque" tamano={16} grosor={2.4} />
                    {guardadas > 1 ? `${guardadas} guardadas` : "Guardada"}
                  </span>
                ) : (
                  <span className="flex items-center gap-1.5 text-acento">
                    {abierta?.exigeFoto ? "Tomarla" : "Sin foto"}
                    <Icono nombre="camara" tamano={17} grosor={2.2} />
                  </span>
                )
              }
              onClick={() => abrirCamara(setTomada)}
              deshabilitado={subiendo || guardando}
              data-foto-evidencia=""
              data-foto-guardada={conFoto ? "" : undefined}
            />
            {/* De la galería (p9): una pasa por el recorte; varias van juntas en un PDF. */}
            <RenglonAccion
              etiqueta="Elegir de la galería"
              valor={
                <span className="flex items-center gap-1.5 text-acento">
                  {conFoto ? "Agregar más" : "Fotos"}
                  <Icono nombre="cuadricula" tamano={17} grosor={2.2} />
                </span>
              }
              onClick={() =>
                abrirGaleria(
                  (fotos) => (fotos.length > 1 ? void guardarFoto(fotos) : setTomada(fotos[0])),
                  true,
                )
              }
              deshabilitado={subiendo || guardando}
              data-galeria-evidencia=""
            />
          </GrupoAjustes>
          <p
            className="px-1 text-pie text-texto-secundario"
            data-pide-foto={faltaFoto ? "" : undefined}
          >
            {abierta?.exigeFoto
              ? "Se repite y pide foto en cada vuelta: queda en orden en la ficha."
              : "Si quieres, deja una nota corta o una foto: la verá quien lo pidió."}
          </p>
          {error ? (
            <Aviso tono="error" anunciar="urgente">
              {error}
            </Aviso>
          ) : null}
        </div>
      </Modal>
      {tomada ? (
        <RecorteDocumento
          foto={tomada}
          titulo="Recortar · evidencia"
          // Por su tipo: la herida de una curación, en el marco recto; un papel, en la hoja.
          modoInicial={abierta ? modoDeRecorte(abierta.tipo) : undefined}
          ladoSalida={1600}
          alUsar={(b) => void guardarFoto(b)}
          alCancelar={() => setTomada(null)}
        />
      ) : null}
    </>
  );
}

// ── Asignar (jefe y médico de base) ─────────────────────────────────────────────
export function HojaAsignar({
  abierta,
  esJefe,
  alCerrar,
  alAsignado,
  alPrioritario,
  alCompletar,
  alYaHecho,
  quitar,
}: {
  abierta: PendienteDeHoja | null;
  esJefe: boolean;
  /** «No aplica» o «Anular» (0640), si quien mira puede: a la vista, no escondido en «⋯». */
  quitar?: QuitarDesdeHoja;
  alCerrar: () => void;
  alYaHecho?: AlYaHecho;
  alAsignado: (p: PendienteDeHoja, para: ResidenteParaPedir | null) => void;
  /**
   * Solo el jefe, si no es prioritario ya: el interruptor «Prioritario» (m3; antes un botón que
   * abría «Marcar como prioritario»). Encendido, el botón dice «Marcar prioritario» y aparece la
   * nota; al guardar se marca para quien diga «Para». Aquí llega el aviso.
   */
  alPrioritario?: (p: PendienteDeHoja, para: ResidenteParaPedir | null, activos: number) => void;
  /**
   * Secundaria: completarlo quien asigna (el jefe o el médico de base; 1000: «Todo lo pueden
   * hacer»).
   */
  alCompletar?: (p: PendienteDeHoja) => void;
}) {
  const [residentes, setResidentes] = useState<ResidenteParaPedir[]>([]);
  const [para, setPara] = useState<string | null>(null);
  const [prioritario, setPrioritario] = useState(false);
  const [nota, setNota] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [guardando, iniciar] = useTransition();
  const abierto = abierta !== null;
  const actual = abierta?.asignacion?.a.id ?? null;
  // La hoja existe para elegir a quién: «Para» empieza abierto y elegir sigue siendo de un toque.
  const renglones = useRenglonAbierto(abierto, "para");
  const puedeMarcar = Boolean(esJefe && abierta && !abierta.prioritario && alPrioritario);

  useEffect(() => {
    if (!abierto) return;
    let vigente = true;
    void residentesParaAsignarAccion()
      .catch(fallaDeAccion)
      .then((r) => {
        if (!vigente) return;
        setResidentes(r && r.ok ? r.valor : []);
      });
    return () => {
      vigente = false;
    };
  }, [abierto]);
  const [de, setDe] = useState<string | null>(null);
  if ((abierta?.pendienteId ?? null) !== de) {
    setDe(abierta?.pendienteId ?? null);
    setPara(actual);
    setPrioritario(false);
    setNota("");
    setError(null);
  }

  function guardar() {
    if (!abierta) return;
    const elegido = residentes.find((r) => r.id === para) ?? null;
    if (prioritario && puedeMarcar) {
      // Lo mismo que hacía «Marcar como prioritario» (MarcarPrioritario.tsx), sin la segunda hoja.
      return guardarAccion(
        iniciar,
        {
          nombre: "Marcar como prioritario",
          sobre: `pendiente:${abierta.pendienteId}`,
          accion: marcarPrioritarioAccion,
          args: (clave) => [
            abierta.pendienteId,
            {
              nota: nota.trim() || null,
              para,
              clave,
            },
          ],
          repetible: true,
        },
        (r) => {
          if (!r.ok) return r.yaHecho && alYaHecho ? alYaHecho(r) : setError(r.error);
          alPrioritario?.(abierta, elegido, r.valor.activos);
        },
      );
    }
    guardarAccion(
      iniciar,
      {
        nombre: "Asignar el pendiente",
        sobre: `pendiente:${abierta.pendienteId}`,
        accion: asignarPendienteAccion,
        args: (clave) => [abierta.pendienteId, para, clave],
        repetible: true,
      },
      (r) => {
        if (!r.ok) return r.yaHecho && alYaHecho ? alYaHecho(r) : setError(r.error);
        alAsignado(abierta, elegido);
      },
    );
  }

  const quien = abierta?.asignacion ? `Lo tiene ${residenteCorto(abierta.asignacion.a)}` : null;
  return (
    <Modal
      abierto={abierto}
      alCerrar={alCerrar}
      titulo={abierta?.texto ?? ""}
      descripcion={
        abierta
          ? [
              abierta.paciente,
              quien ?? "Sin asignar",
              lineaDelTiempo({
                tipo: abierta.tipo,
                solicitud: abierta.solicitud,
                nacio_en: abierta.nacioEn,
                creado_en: abierta.creadoEn ?? new Date().toISOString(),
              }),
            ]
              .filter(Boolean)
              .join(" · ")
          : undefined
      }
      tamano="chico"
      acciones={
        <>
          {/* Uno relleno: «Asignar», o «Marcar prioritario» con el interruptor encendido. */}
          <Boton
            onClick={guardar}
            cargando={guardando}
            textoCargando="Guardando…"
            disabled={!(prioritario && puedeMarcar) && para === actual}
            data-asignar=""
            data-marca-prioritario={prioritario && puedeMarcar ? "" : undefined}
          >
            {prioritario && puedeMarcar ? "Marcar prioritario" : "Asignar"}
          </Boton>
          {/* «Cerrar» (0640): antes «Cancelar», que parecía quitar el pendiente y solo cerraba. */}
          <Boton variante="gris" onClick={alCerrar}>
            Cerrar
          </Boton>
          {abierta && alCompletar ? (
            <Boton variante="plano" onClick={() => alCompletar(abierta)} data-completar-yo="">
              Completarlo yo
            </Boton>
          ) : null}
          <BotonQuitar quitar={quitar} p={abierta} />
        </>
      }
    >
      <div className="flex flex-col gap-3 pb-1" data-hoja-asignar="">
        {residentes.length > 0 || puedeMarcar ? (
          <GrupoAjustes>
            <RenglonPara
              residentes={residentes}
              para={para}
              alElegir={setPara}
              renglones={renglones}
              deshabilitado={guardando}
              textoNadie="A quien lo tome"
            />
            {puedeMarcar ? (
              <RenglonInterruptor
                etiqueta="Prioritario"
                tono="rojo"
                descripcion={
                  prioritario
                    ? "A la brevedad: se avisa a todos y se realerta cada hora"
                    : undefined
                }
                checked={prioritario}
                disabled={guardando}
                onChange={(e) => {
                  setPrioritario(e.currentTarget.checked);
                  renglones.cerrar();
                }}
                data-hoja-marcar-prioritario=""
              />
            ) : null}
            {prioritario && puedeMarcar ? (
              <RenglonCampo
                etiqueta="Nota (opcional)"
                placeholder="Ej. antes del pase"
                value={nota}
                onChange={(e) => setNota(e.target.value)}
                maxLength={140}
                enterKeyHint="done"
              />
            ) : null}
          </GrupoAjustes>
        ) : null}
        {error ? (
          <Aviso tono="error" anunciar="urgente">
            {error}
          </Aviso>
        ) : null}
      </div>
    </Modal>
  );
}
