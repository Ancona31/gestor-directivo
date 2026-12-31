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
import { useEffect, useRef, useState } from "react";
import { Aviso, Boton, Modal } from "@/componentes/ui";
import {
  cambioLoVisto,
  ETIQUETA_RESULTADO_VALORACION,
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
  residenteCorto,
  tiempoDe,
  type AsignacionPendiente,
  type HojaRegresada,
  type SolicitudPendiente,
  type TipoPendiente,
} from "@/lib/dominio/censo";
import { useLoContestado } from "@/componentes/censo/salidas/lo-contestado";
import { CAMBIO_AL_ELEGIR } from "@/componentes/censo/salidas/vigente";
import { PAQUETES } from "@/lib/dominio/formatos";
import {
  asignarPendienteAccion,
  capturarValoracionAccion,
  cerrarPendienteAccion,
  residentesParaAsignarAccion,
} from "./acciones-ciclo";
import { enOrden, useGuardarEnOrden } from "./cierres-en-orden";
import { marcarPrioritarioAccion } from "./acciones-prioritarios";
import { RecorteDeFoto, RenglonesDeFoto, useFotoDelPendiente } from "./FotoDelPendiente";
import { esFraseACompletar, fraseDeLaNota, FRASES_OTRO, textoDeFrase } from "./frases-del-cierre";
import { NoSalioLaHoja, type AlNoSalio } from "./formatos/HojaRecienImpresa";
import { RenglonPara } from "./PedirPendiente";
import type { ResidenteParaPedir } from "./residentes-para-asignar";
import type { Resultado } from "./acciones";
import {
  GrupoAjustes,
  ListaDeOpciones,
  RenglonArea,
  RenglonCampo,
  RenglonInterruptor,
  RenglonSegmentos,
  TituloDeGrupo,
  useRenglonAbierto,
} from "./AjustesDelPendiente";
import { fallaDeAccion, guardarAccion } from "@/lib/navegacion/acciones";
import { soloLeer } from "@/lib/navegacion/fila";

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
  hojaRegresada?: HojaRegresada | null;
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
export function BotonQuitar({
  quitar,
  p,
}: {
  quitar?: QuitarDesdeHoja;
  p: PendienteDeHoja | null;
}) {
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
  hojaRegresada?: HojaRegresada | null;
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
  alNoSalio,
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
  alNoSalio: AlNoSalio;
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
  const [guardando, iniciar] = useGuardarEnOrden();
  const [de, setDe] = useState<string | null>(null);
  if ((abierta?.pendienteId ?? null) !== de) {
    setDe(abierta?.pendienteId ?? null);
    setNota("");
    setPaquetes(null);
    setResultado(null);
    setError(null);
  }
  // VPO/VPA: lo que ya contestaron se enseña y va con el guardado, para no tapar lo que no se vio (1502).
  const tipoValoracion: "vpa" | "vpo" = abierta?.tipo === "vpa" ? "vpa" : "vpo";
  const { contestada, revisar, releer } = useLoContestado(
    abierta && cierreDe(abierta.tipo) === "valoracion"
      ? { ...abierta, tipo: tipoValoracion }
      : null,
  );
  const [revisando, setRevisando] = useState(false);
  // «Con foto» (1315): la última etapa la pide; en lo demás, la foto sigue en el clip.
  const pideFoto = Boolean(abierta?.exigeFoto);
  const foto = useFotoDelPendiente(pideFoto ? abierta : null);
  const cierre = abierta ? cierreDe(abierta.tipo) : "ya_esta";
  // «Ya llegó el material» (t3): el botón dice qué se confirma y queda como nota del cierre.
  const confirmar = abierta ? (CICLO_DE_SOLICITUD[abierta.tipo]?.confirmar ?? null) : null;
  const conRecomendaciones = resultado === "apto_con_recomendaciones";
  const listo =
    (!pideFoto || foto.conFoto) &&
    !foto.subiendo &&
    (cierre !== "valoracion" ||
      (resultado !== null && (!conRecomendaciones || nota.trim().length > 0)));

  async function guardarValoracion(
    p: PendienteDeHoja,
    r: "apto" | "apto_con_recomendaciones" | "no_apto",
  ) {
    if (revisando) return;
    setError(null);
    setRevisando(true);
    const visto = await revisar().finally(() => setRevisando(false));
    if ("error" in visto) return setError(visto.error);
    const tipo: "vpa" | "vpo" = p.tipo === "vpa" ? "vpa" : "vpo";
    guardarAccion(
      iniciar,
      {
        nombre: "Guardar la valoración",
        sobre: `pendiente:${p.pendienteId}`,
        accion: enOrden(capturarValoracionAccion, { de: 4, cierra: false }),
        args: (clave) => [
          p.estanciaId,
          tipo,
          r,
          r === "apto" ? undefined : nota,
          p.pendienteId,
          clave,
          { [tipo]: visto.visto },
        ],
        repetible: true,
      },
      (g) => {
        if (!g.ok && cambioLoVisto(g.choque)) {
          releer();
          return setError(CAMBIO_AL_ELEGIR);
        }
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
    if (cierre === "valoracion") return void guardarValoracion(abierta, resultado!);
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
        accion: enOrden(cerrarPendienteAccion),
        args: () => [abierta.pendienteId, texto || undefined],
        repetible: true,
      },
      (r) => {
        if (!r.ok) return r.yaHecho && alYaHecho ? alYaHecho(r) : setError(r.error);
        alCerrado(abierta, texto || "Ya está", r.valor.cambio);
      },
    );
  }

  const s = abierta?.solicitud ?? null;
  return (
    <>
      <Modal
        abierto={abierta !== null && !foto.recortando}
        alCerrar={() => {
          if (!foto.subiendo && !revisando) alCerrar();
        }}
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
                cargando={guardando || revisando}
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
              <Boton variante="gris" onClick={alCerrar} disabled={revisando}>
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
          {contestada ? (
            <Aviso>
              {`Última ${tipoValoracion.toUpperCase()}: ${[ETIQUETA_RESULTADO_VALORACION[contestada.resultado], contestada.nota].filter(Boolean).join(" · ")}`}
            </Aviso>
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
                    if (abierta && !guardando) void guardarValoracion(abierta, "apto");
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
          {pideFoto ? (
            <>
              <GrupoAjustes>
                <RenglonesDeFoto
                  foto={foto}
                  etiqueta="Foto"
                  deshabilitado={guardando}
                  datosFoto={{ "data-foto-cierre": "" }}
                />
              </GrupoAjustes>
              <p className="px-1 text-pie text-texto-secundario">
                Se pidió con foto: no queda hecho sin ella.
              </p>
            </>
          ) : null}
          {(error ?? foto.error) ? (
            <Aviso tono="error" anunciar="urgente">
              {error ?? foto.error}
            </Aviso>
          ) : null}
          {abierta ? (
            <NoSalioLaHoja
              solicitud={s}
              texto={abierta.texto}
              alElegir={(reabrir) => alNoSalio(abierta, reabrir)}
              deshabilitado={guardando || foto.subiendo}
            />
          ) : null}
        </div>
      </Modal>
      <RecorteDeFoto foto={foto} abierta={abierta} titulo="evidencia" />
    </>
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
  /** `cambio`: false si ya estaba hecho y no hay nada propio que deshacer. */
  alCerrado: (p: PendienteDeHoja, mensaje: string, cambio: boolean) => void;
  alYaHecho?: AlYaHecho;
  /** «No aplica» o «Anular» (0640), si quien mira puede. */
  quitar?: QuitarDesdeHoja;
}) {
  const [nota, setNota] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [guardando, iniciar] = useGuardarEnOrden();
  const foto = useFotoDelPendiente(abierta);
  const campoNota = useRef<HTMLInputElement>(null);
  const [de, setDe] = useState<string | null>(null);
  if ((abierta?.pendienteId ?? null) !== de) {
    setDe(abierta?.pendienteId ?? null);
    setNota("");
    setError(null);
  }
  const { conFoto, subiendo } = foto;
  // Sin nota también se cierra; una frase a medias («No fue posible: …») se completa primero.
  // La vuelta de una serie que pide foto (0599), solo con la foto guardada.
  const faltaFoto = Boolean(abierta?.exigeFoto) && !conFoto;
  const listo = !nota.trim().endsWith(":") && !faltaFoto;

  function guardar() {
    if (!abierta || !listo) return;
    guardarAccion(
      iniciar,
      {
        nombre: "Cerrar el pendiente",
        sobre: `pendiente:${abierta.pendienteId}`,
        accion: enOrden(cerrarPendienteAccion),
        args: () => [abierta.pendienteId, nota.trim() || undefined],
        repetible: true,
      },
      (r) => {
        if (!r.ok) {
          if (!r.yaHecho || !alYaHecho) return setError(r.error);
          foto.reiniciar();
          return alYaHecho(r);
        }
        foto.reiniciar();
        alCerrado(
          abierta,
          nota.trim() || (conFoto ? "Con foto como evidencia" : "Hecho"),
          r.valor.cambio,
        );
      },
    );
  }

  return (
    <>
      <Modal
        abierto={abierta !== null && !foto.recortando}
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
            <RenglonesDeFoto
              foto={foto}
              etiqueta={abierta?.exigeFoto ? "Foto" : "Foto como evidencia"}
              sinFoto={abierta?.exigeFoto ? "Tomarla" : "Sin foto"}
              deshabilitado={guardando}
              datosFoto={{ "data-foto-evidencia": "" }}
              datosGaleria={{ "data-galeria-evidencia": "" }}
            />
          </GrupoAjustes>
          <p
            className="px-1 text-pie text-texto-secundario"
            data-pide-foto={faltaFoto ? "" : undefined}
          >
            {abierta?.exigeFoto
              ? "Se pidió con foto: no queda hecho sin ella."
              : "Si quieres, deja una nota corta o una foto: la verá quien lo pidió."}
          </p>
          {(error ?? foto.error) ? (
            <Aviso tono="error" anunciar="urgente">
              {error ?? foto.error}
            </Aviso>
          ) : null}
        </div>
      </Modal>
      <RecorteDeFoto foto={foto} abierta={abierta} titulo="evidencia" />
    </>
  );
}

// ── Asignar (jefe y médico de base) ─────────────────────────────────────────────
export function HojaAsignar({
  abierta,
  esJefe,
  guardaAlElegir = false,
  alCerrar,
  alAsignado,
  alPrioritario,
  alCompletar,
  alYaHecho,
  quitar,
}: {
  abierta: PendienteDeHoja | null;
  esJefe: boolean;
  /**
   * Desde la tarjeta de Pendientes (maqueta del 26 dic): elegir a quién ya lo asigna, sin otro botón. Con
   * «Prioritario» encendido se elige y se guarda al final, como siempre.
   */
  guardaAlElegir?: boolean;
  /** «No aplica» o «Anular» (0640), si quien mira puede: a la vista, no escondido en «⋯». */
  quitar?: QuitarDesdeHoja;
  alCerrar: () => void;
  alYaHecho?: AlYaHecho;
  /** `cambio`: false si ya lo tenía esa persona. */
  alAsignado: (p: PendienteDeHoja, para: ResidenteParaPedir | null, cambio: boolean) => void;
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
  const [guardando, iniciar] = useGuardarEnOrden();
  const abierto = abierta !== null;
  // Se conserva mientras la hoja sale: sus botones no cambian de golpe.
  const [alElegirGuarda, setAlElegirGuarda] = useState(guardaAlElegir);
  if (abierto && alElegirGuarda !== guardaAlElegir) setAlElegirGuarda(guardaAlElegir);
  const actual = abierta?.asignacion?.a.id ?? null;
  // La hoja existe para elegir a quién: «Para» empieza abierto y elegir sigue siendo de un toque.
  const renglones = useRenglonAbierto(abierto, "para");
  const puedeMarcar = Boolean(esJefe && abierta && !abierta.prioritario && alPrioritario);

  useEffect(() => {
    if (!abierto) return;
    let vigente = true;
    void soloLeer(residentesParaAsignarAccion)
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

  const directo = alElegirGuarda && !(prioritario && puedeMarcar);

  function guardar(para: string | null) {
    if (!abierta) return;
    const elegido = residentes.find((r) => r.id === para) ?? null;
    if (prioritario && puedeMarcar) {
      // Lo mismo que hacía «Marcar como prioritario» (MarcarPrioritario.tsx), sin la segunda hoja.
      return guardarAccion(
        iniciar,
        {
          nombre: "Marcar como prioritario",
          sobre: `pendiente:${abierta.pendienteId}`,
          accion: enOrden(marcarPrioritarioAccion, { cierra: false }),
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
        accion: enOrden(asignarPendienteAccion, { cierra: false }),
        args: (clave) => [abierta.pendienteId, para, clave],
        repetible: true,
      },
      (r) => {
        if (!r.ok) return r.yaHecho && alYaHecho ? alYaHecho(r) : setError(r.error);
        alAsignado(abierta, elegido, r.valor.cambio);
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
          {directo ? null : (
            <Boton
              onClick={() => guardar(para)}
              cargando={guardando}
              textoCargando="Guardando…"
              disabled={!(prioritario && puedeMarcar) && para === actual}
              data-asignar=""
              data-marca-prioritario={prioritario && puedeMarcar ? "" : undefined}
            >
              {prioritario && puedeMarcar ? "Marcar prioritario" : "Asignar"}
            </Boton>
          )}
          {/* «Cerrar» (0640): antes «Cancelar», que parecía quitar el pendiente y solo cerraba. */}
          <Boton variante="gris" onClick={alCerrar}>
            Cerrar
          </Boton>
          {abierta && alCompletar && !alElegirGuarda ? (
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
              alElegir={(x) => {
                setPara(x);
                if (directo && x !== actual) guardar(x);
              }}
              guardaAlElegir={directo}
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
