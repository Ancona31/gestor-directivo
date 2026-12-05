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
import { Aviso, Boton, Campo, clases, Icono, Modal } from "@/componentes/ui";
import { RecorteDocumento } from "@/componentes/fotos/RecorteDocumento";
import { useFotoComoPdf } from "@/componentes/fotos/useFotoComoPdf";
import {
  CICLO_DE_SOLICITUD,
  cierreDe,
  desdeDelTiempo,
  detalleSolicitud,
  haceCuanto,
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
import { abrirCamara } from "./FotoDePendiente";
import { ParaResidente } from "./PedirPendiente";
import type { ResidenteParaPedir } from "./residentes-para-asignar";
import type { Resultado } from "./acciones";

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

/** «Solicitud impresa · folio 000012 · R2 Tun · desde hace 3 h». */
export function lineaDelTiempo(p: {
  tipo: TipoPendiente;
  solicitud?: SolicitudPendiente | null;
  nacio_en?: string;
  creado_en: string;
}): string | null {
  const t = tiempoDe(p);
  if (t === "pedir") return "Falta pedir";
  if (t !== "recabar") return null;
  const desde = haceCuanto(desdeDelTiempo(p));
  return p.solicitud ? `${detalleSolicitud(p.solicitud)} · pedida ${desde}` : `Pedido ${desde}`;
}

const FRASES_OTRO = ["Hecho, sin novedad", "Se habló con el familiar", "No fue posible: "];

// ── Cierre del segundo tiempo ───────────────────────────────────────────────────
export function HojaCierre({
  abierta,
  alCerrar,
  alCerrado,
  alReimprimir,
  alNoApto,
  alYaHecho,
}: {
  abierta: PendienteDeHoja | null;
  alCerrar: () => void;
  alYaHecho?: AlYaHecho;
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
    iniciar(async () => {
      const tipo = p.tipo === "vpa" ? "vpa" : "vpo";
      const g = await capturarValoracionAccion(
        p.estanciaId,
        tipo,
        r,
        r === "apto" ? undefined : nota,
        p.pendienteId,
      );
      if (!g.ok) return g.yaHecho && alYaHecho ? alYaHecho(g) : setError(g.error);
      alCerrado(
        p,
        `${tipo.toUpperCase()}: ${r === "apto" ? "apto" : r === "no_apto" ? "no apto" : "apto con recomendaciones"}`,
        { valoracionId: g.valor.valoracionId },
        r === "no_apto"
          ? `La ${tipo.toUpperCase()} sigue pendiente: hay que revalorar cuando esté en condiciones`
          : undefined,
      );
    });
  }

  function guardar() {
    if (!abierta || !listo) return;
    if (cierre === "valoracion") return guardarValoracion(abierta, resultado!);
    iniciar(async () => {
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
      const r = await cerrarPendienteAccion(abierta.pendienteId, texto || undefined);
      if (!r.ok) return r.yaHecho && alYaHecho ? alYaHecho(r) : setError(r.error);
      alCerrado(abierta, texto || "Ya está", true);
    });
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
            <Boton onClick={guardar} cargando={guardando} disabled={!listo} data-cerrar-ciclo="">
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
              Cancelar
            </Boton>
          )}
        </>
      }
    >
      <div className="flex flex-col gap-3 pb-1" data-hoja-cierre={cierre}>
        {cierre === "transfusion" ? (
          <Grupo titulo="¿Cuántos paquetes? (opcional)">
            {PAQUETES.map((n) => (
              <Chip
                key={n}
                activo={paquetes === n}
                onClick={() => setPaquetes(paquetes === n ? null : n)}
              >
                {n}
              </Chip>
            ))}
          </Grupo>
        ) : null}
        {cierre === "valoracion" ? (
          <Grupo
            titulo={`¿Cómo salió la valoración ${abierta?.tipo === "vpa" ? "preanestésica" : "preoperatoria"}?`}
          >
            {/* «Apto» guarda en ese toque: el aviso trae «Deshacer». */}
            <Chip
              activo={resultado === "apto"}
              onClick={() => {
                setResultado("apto");
                if (abierta && !guardando) guardarValoracion(abierta, "apto");
              }}
            >
              Apto
            </Chip>
            <Chip
              activo={conRecomendaciones}
              onClick={() => setResultado("apto_con_recomendaciones")}
            >
              Apto con recomendaciones
            </Chip>
            <Chip
              activo={resultado === "no_apto"}
              onClick={() => {
                if (alNoApto && abierta) return alNoApto(abierta);
                setResultado("no_apto");
              }}
            >
              No apto
            </Chip>
          </Grupo>
        ) : null}
        {cierre === "valoracion" && conRecomendaciones ? (
          <Campo
            variante="area"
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
          <Campo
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
}: {
  abierta: PendienteDeHoja | null;
  alCerrar: () => void;
  alCerrado: (p: PendienteDeHoja, mensaje: string) => void;
  alYaHecho?: AlYaHecho;
}) {
  const [nota, setNota] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [guardando, iniciar] = useTransition();
  // Foto: la tomada (en recorte) y si ya quedó guardada y ligada al pendiente.
  const [tomada, setTomada] = useState<File | null>(null);
  const [conFoto, setConFoto] = useState(false);
  const subida = useFotoComoPdf(abierta?.estanciaId ?? "");
  const [de, setDe] = useState<string | null>(null);
  if ((abierta?.pendienteId ?? null) !== de) {
    setDe(abierta?.pendienteId ?? null);
    setNota("");
    setError(null);
    setTomada(null);
    setConFoto(false);
  }
  const subiendo = subida.fase === "preparando" || subida.fase === "subiendo";
  // Sin nota también se cierra; una frase a medias («No fue posible: …») se completa primero.
  // La vuelta de una serie que pide foto (0599), solo con la foto guardada.
  const faltaFoto = Boolean(abierta?.exigeFoto) && !conFoto;
  const listo = !nota.trim().endsWith(":") && !faltaFoto;

  async function guardarFoto(recortada: Blob) {
    if (!abierta) return;
    setTomada(null);
    setError(null);
    const ok = await subida.guardar(recortada, {
      titulo: `Evidencia: ${abierta.texto}`.slice(0, 80),
      pendienteId: abierta.pendienteId,
    });
    if (ok) setConFoto(true);
    else setError(subida.error?.texto ?? "No se guardó la foto. Vuelve a intentarlo.");
  }

  function guardar() {
    if (!abierta || !listo) return;
    iniciar(async () => {
      const r = await cerrarPendienteAccion(abierta.pendienteId, nota.trim() || undefined);
      if (!r.ok) {
        if (!r.yaHecho || !alYaHecho) return setError(r.error);
        subida.reiniciar();
        return alYaHecho(r);
      }
      subida.reiniciar();
      alCerrado(abierta, nota.trim() || (conFoto ? "Con foto como evidencia" : "Hecho"));
    });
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
              disabled={!listo || subiendo}
              data-cerrar-otro=""
            >
              Hecho
            </Boton>
            <Boton variante="gris" onClick={alCerrar} disabled={subiendo}>
              Cancelar
            </Boton>
          </>
        }
      >
        <div className="flex flex-col gap-3 pb-1" data-hoja-otro="">
          <div className="flex flex-wrap gap-2" role="group" aria-label="Frases de un toque">
            {FRASES_OTRO.map((f) => (
              <Chip
                key={f}
                activo={nota === f}
                onClick={() => {
                  setNota(f);
                  if (f.endsWith(": "))
                    window.setTimeout(
                      () =>
                        document.querySelector<HTMLInputElement>("[data-hoja-otro] input")?.focus(),
                      0,
                    );
                }}
              >
                {f.replace(/: $/, ": …")}
              </Chip>
            ))}
          </div>
          <Campo
            etiqueta="Nota del resultado (opcional)"
            placeholder="Ej. Ya se habló con la familiar"
            value={nota}
            onChange={(e) => setNota(e.target.value)}
            maxLength={300}
            enterKeyHint="done"
          />
          <button
            type="button"
            disabled={subiendo || guardando}
            onClick={() => abrirCamara(setTomada)}
            data-foto-evidencia=""
            className={clases(
              "boton-resorte inline-flex min-h-11 items-center gap-2 self-start rounded-full px-3.5 text-subencabezado font-semibold disabled:opacity-50",
              conFoto ? "bg-verde-suave text-verde-texto" : "bg-relleno text-acento",
            )}
          >
            <Icono nombre={conFoto ? "cheque" : "camara"} tamano={17} grosor={2.2} />
            {subiendo
              ? "Guardando la foto…"
              : conFoto
                ? "Foto guardada"
                : abierta?.exigeFoto
                  ? "Tomar la foto de hoy"
                  : "Agregar foto como evidencia"}
          </button>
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
  alMarcarPrioritario,
  alCompletar,
  alYaHecho,
}: {
  abierta: PendienteDeHoja | null;
  esJefe: boolean;
  alCerrar: () => void;
  alYaHecho?: AlYaHecho;
  alAsignado: (p: PendienteDeHoja, para: ResidenteParaPedir | null) => void;
  /** Solo el jefe: «Marcar prioritario» (si no lo es ya). */
  alMarcarPrioritario?: (p: PendienteDeHoja) => void;
  /** Solo el jefe, secundaria: completarlo él (es administrador, aunque no es lo suyo). */
  alCompletar?: (p: PendienteDeHoja) => void;
}) {
  const [residentes, setResidentes] = useState<ResidenteParaPedir[]>([]);
  const [para, setPara] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [guardando, iniciar] = useTransition();
  const clave = useRef("");
  const abierto = abierta !== null;
  const actual = abierta?.asignacion?.a.id ?? null;

  useEffect(() => {
    if (!abierto) return;
    clave.current = crypto.randomUUID();
    let vigente = true;
    void residentesParaAsignarAccion()
      .catch(() => null)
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
    setError(null);
  }

  function guardar() {
    if (!abierta) return;
    const elegido = residentes.find((r) => r.id === para) ?? null;
    iniciar(async () => {
      const r = await asignarPendienteAccion(abierta.pendienteId, para, clave.current);
      if (!r.ok) return r.yaHecho && alYaHecho ? alYaHecho(r) : setError(r.error);
      alAsignado(abierta, elegido);
    });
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
          <Boton onClick={guardar} cargando={guardando} disabled={para === actual} data-asignar="">
            Asignar
          </Boton>
          {esJefe && abierta && !abierta.prioritario && alMarcarPrioritario ? (
            <Boton
              variante="tintado"
              icono="bandera"
              onClick={() => alMarcarPrioritario(abierta)}
              data-hoja-marcar-prioritario=""
            >
              Marcar prioritario
            </Boton>
          ) : null}
          {esJefe && abierta && alCompletar ? (
            <Boton variante="plano" onClick={() => alCompletar(abierta)} data-completar-yo="">
              Completarlo yo
            </Boton>
          ) : (
            <Boton variante="gris" onClick={alCerrar}>
              Cancelar
            </Boton>
          )}
        </>
      }
    >
      <div className="flex flex-col gap-3 pb-1" data-hoja-asignar="">
        <ParaResidente
          residentes={residentes}
          para={para}
          alElegir={setPara}
          deshabilitado={guardando}
          textoNadie="A quien lo tome"
        />
        {!esJefe ? (
          <p className="px-1 text-pie text-texto-secundario">
            Los médicos de base agregan y asignan; lo completa el residente.
          </p>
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

// ── Piezas ─────────────────────────────────────────────────────────────────────
function Grupo({ titulo, children }: { titulo: string; children: React.ReactNode }) {
  return (
    <fieldset className="flex min-w-0 flex-col gap-2">
      <legend className="mb-2 px-1 text-pie text-texto-secundario">{titulo}</legend>
      <div className="flex flex-wrap gap-2">{children}</div>
    </fieldset>
  );
}

function Chip({
  activo,
  onClick,
  children,
}: {
  activo: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={activo}
      onClick={onClick}
      className={clases(
        "boton-resorte inline-flex h-10 min-w-11 items-center justify-center rounded-full px-3.5 text-subencabezado",
        activo ? "bg-acento-solido font-semibold text-sobre-acento" : "bg-superficie text-texto",
      )}
    >
      {children}
    </button>
  );
}
