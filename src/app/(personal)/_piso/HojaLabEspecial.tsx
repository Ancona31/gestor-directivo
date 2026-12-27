"use client";

/**
 * Cierre del laboratorio especial (u1, 0650; Ángel, 6 dic: «Sí, laboratorio especial debe pedir
 * resultado»). En su segundo tiempo («Recabar resultado») ya no basta «Ya está»: se escribe lo que
 * dice el reporte (los especiales no tienen forma fija: «Ferritina 480 ng/mL») y/o se toma foto del
 * reporte. Con uno basta; sin ninguno el botón no se activa y la base tampoco lo cierra.
 *
 * El texto queda como nota de cierre de SU pendiente (por id) y la foto en adjuntos.pendiente_id:
 * lo que t1 (0630) ya muestra en el completado, el detalle, «Desde el último pase», el pase de
 * visita y «Pendientes de hoy». «No aplica» y anular siguen su propio camino, con motivo.
 *
 * Lista de ajustes, como las demás hojas del piso: un grupo con el resultado y la foto, un solo
 * botón relleno.
 *
 * `agregar` (g1, 0671; decisión del jefe, 6 dic, noche): la misma hoja abre desde el detalle de un
 * laboratorio especial YA cerrado (sin resultado, al egreso, o al que le llegó tarde). El texto se
 * añade con quién y cuándo (app.fn_agregar_resultado_pendiente) y la foto se liga igual; el cierre
 * original no se reescribe.
 */
import { useState, useTransition } from "react";
import { Aviso, Boton, Modal } from "@/componentes/ui";
import { siFallaLaAccion, TEXTO_SIN_RESPUESTA } from "@/lib/navegacion/acciones";
import { agregarResultadoAccion, cerrarPendienteAccion } from "./acciones-ciclo";
import type { Resultado } from "./acciones";
import { GrupoAjustes, RenglonCampo } from "./AjustesDelPendiente";
import { lineaDelTiempo, type PendienteDeHoja, type QuitarDesdeHoja } from "./CicloPendiente";
import { NoSalioLaHoja, type AlNoSalio } from "./formatos/HojaRecienImpresa";
import { RecorteDeFoto, RenglonesDeFoto, useFotoDelPendiente } from "./FotoDelPendiente";

/** Lo que se dice si la acción ni siquiera llegó (sin red). */
const SIN_RED = TEXTO_SIN_RESPUESTA;

export function HojaLabEspecial({
  abierta,
  alCerrar,
  alCerrado,
  alReimprimir,
  alNoSalio,
  alYaHecho,
  quitar,
  agregar = false,
}: {
  abierta: PendienteDeHoja | null;
  alCerrar: () => void;
  /** Ya se cerró (o, con `agregar`, ya se agregó): el texto para el aviso. */
  alCerrado: (p: PendienteDeHoja, mensaje: string, cambio: boolean) => void;
  alReimprimir?: (p: PendienteDeHoja) => void;
  alNoSalio?: AlNoSalio;
  /** Otra persona ya lo cerró (0591): la hoja se cierra y el piso lo avisa. */
  alYaHecho?: (r: Extract<Resultado, { ok: false }>) => void;
  /** «No aplica» o «Anular», con su motivo, por su propio camino (0640). */
  quitar?: QuitarDesdeHoja;
  /** Ya está cerrado: se le agrega el resultado (g1, 0671), sin reescribir el cierre. */
  agregar?: boolean;
}) {
  const [texto, setTexto] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [guardando, iniciar] = useTransition();
  const foto = useFotoDelPendiente(
    abierta,
    (p) => `Reporte: ${p.descripcion ?? p.texto}`,
    // Agregar algo a lo ya cerrado: la foto de antes no es el resultado nuevo.
    !agregar,
  );
  const { conFoto, subiendo } = foto;
  // Un doble toque en «Guardar resultado» no agrega dos veces (la base guarda la clave).
  const [clave, setClave] = useState(() => crypto.randomUUID());
  const [de, setDe] = useState<string | null>(null);
  if ((abierta?.pendienteId ?? null) !== de) {
    setDe(abierta?.pendienteId ?? null);
    setTexto("");
    setError(null);
    setClave(crypto.randomUUID());
  }
  const resultado = texto.trim();
  // «Con foto» (1315): el texto solo no basta. Sus números ya capturados (0962) cuentan como resultado.
  const listo = abierta?.exigeFoto && !agregar ? conFoto : resultado.length > 0 || conFoto;

  function guardar() {
    if (!abierta || !listo || subiendo) return;
    iniciar(async () => {
      const r: Resultado<{ cambio?: boolean; repetido?: boolean } | undefined> = agregar
        ? // Ya cerrado: solo la foto ya quedó ligada; el texto se agrega con quién y cuándo.
          resultado
          ? await agregarResultadoAccion(abierta.pendienteId, resultado, clave).catch(
              siFallaLaAccion((): Resultado<{ repetido: boolean }> => ({
                ok: false,
                error: SIN_RED,
              })),
            )
          : { ok: true, valor: undefined }
        : await cerrarPendienteAccion(abierta.pendienteId, resultado || undefined).catch(
            siFallaLaAccion((): Resultado<{ cambio: boolean }> => ({ ok: false, error: SIN_RED })),
          );
      if (!r.ok) {
        if (!r.yaHecho || !alYaHecho) return setError(r.error);
        foto.reiniciar();
        return alYaHecho(r);
      }
      foto.reiniciar();
      alCerrado(abierta, resultado || "Con foto del reporte", r.valor?.cambio !== false);
    });
  }

  const s = abierta?.solicitud ?? null;
  return (
    <>
      <Modal
        abierto={abierta !== null && !foto.recortando}
        alCerrar={() => {
          if (!subiendo) alCerrar();
        }}
        titulo={agregar ? "Agregar resultado" : (abierta?.texto ?? "")}
        descripcion={
          abierta && agregar
            ? [abierta.texto, abierta.paciente].filter(Boolean).join(" · ")
            : abierta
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
        cerrarConVelo={!texto && !conFoto}
        acciones={
          <>
            <Boton
              onClick={guardar}
              cargando={guardando}
              textoCargando="Guardando…"
              disabled={!listo || subiendo}
              data-cerrar-especial=""
            >
              Guardar resultado
            </Boton>
            {!agregar && alReimprimir && s?.modo === "impresa" && s.formatoEmitidoId && abierta ? (
              <Boton
                variante="gris"
                icono="imprimir"
                onClick={() => alReimprimir(abierta)}
                disabled={subiendo}
              >
                Reimprimir solicitud
              </Boton>
            ) : (
              <Boton variante="gris" onClick={alCerrar} disabled={subiendo}>
                Cerrar
              </Boton>
            )}
            {!agregar && quitar && abierta && !subiendo ? (
              <Boton
                variante="plano"
                onClick={() => quitar.alElegir(abierta)}
                data-quitar-desde-hoja=""
              >
                {quitar.etiqueta}
              </Boton>
            ) : null}
          </>
        }
      >
        <div className="flex flex-col gap-3 pb-1" data-hoja-especial={agregar ? "agregar" : ""}>
          <GrupoAjustes>
            <RenglonCampo
              etiqueta="Resultado"
              placeholder="Ej. Ferritina 480 ng/mL"
              value={texto}
              onChange={(e) => setTexto(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  guardar();
                }
              }}
              maxLength={300}
              enterKeyHint="done"
              autoComplete="off"
              data-resultado-especial=""
            />
            <RenglonesDeFoto
              foto={foto}
              etiqueta="Foto del reporte"
              deshabilitado={guardando}
              datosFoto={{ "data-foto-reporte": "" }}
              datosGaleria={{ "data-galeria-reporte": "" }}
            />
          </GrupoAjustes>
          <p
            className="px-1 text-pie text-texto-secundario"
            data-falta-resultado={listo ? undefined : ""}
          >
            {abierta?.exigeFoto && !agregar
              ? "Se pidió con foto: tómale foto al reporte. Lo que escribas es opcional."
              : "Escribe lo que dice el reporte o tómale foto: con uno basta."}
            {agregar ? " Queda con tu nombre y la hora; el cierre no se cambia." : null}
          </p>
          {(error ?? foto.error) ? (
            <Aviso tono="error" anunciar="urgente">
              {error ?? foto.error}
            </Aviso>
          ) : null}
          {abierta && alNoSalio && !agregar ? (
            <NoSalioLaHoja
              solicitud={s}
              texto={abierta.texto}
              alElegir={(reabrir) => alNoSalio(abierta, reabrir)}
              deshabilitado={guardando || subiendo}
            />
          ) : null}
        </div>
      </Modal>
      <RecorteDeFoto foto={foto} abierta={abierta} titulo="reporte" />
    </>
  );
}
