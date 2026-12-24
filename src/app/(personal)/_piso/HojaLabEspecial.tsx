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
import { Aviso, Boton, Icono, Modal } from "@/componentes/ui";
import { RecorteDocumento } from "@/componentes/fotos/RecorteDocumento";
import { modoDeRecorte } from "@/lib/dominio/censo";
import { useFotoComoPdf } from "@/componentes/fotos/useFotoComoPdf";
import { siFallaLaAccion, TEXTO_SIN_RESPUESTA } from "@/lib/navegacion/acciones";
import { agregarResultadoAccion, cerrarPendienteAccion } from "./acciones-ciclo";
import type { Resultado } from "./acciones";
import { GrupoAjustes, RenglonAccion, RenglonCampo } from "./AjustesDelPendiente";
import { lineaDelTiempo, type PendienteDeHoja, type QuitarDesdeHoja } from "./CicloPendiente";
import { abrirCamara, abrirGaleria } from "./FotoDePendiente";

/** Lo que se dice si la acción ni siquiera llegó (sin red). */
const SIN_RED = TEXTO_SIN_RESPUESTA;

export function HojaLabEspecial({
  abierta,
  alCerrar,
  alCerrado,
  alReimprimir,
  alYaHecho,
  quitar,
  agregar = false,
}: {
  abierta: PendienteDeHoja | null;
  alCerrar: () => void;
  /** Ya se cerró (o, con `agregar`, ya se agregó): el texto para el aviso. */
  alCerrado: (p: PendienteDeHoja, mensaje: string) => void;
  alReimprimir?: (p: PendienteDeHoja) => void;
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
  // La foto: la tomada (en recorte) y si ya quedó guardada y ligada al pendiente.
  const [tomada, setTomada] = useState<File | null>(null);
  const [conFoto, setConFoto] = useState(false);
  const subida = useFotoComoPdf(abierta?.estanciaId ?? "");
  // Un doble toque en «Guardar resultado» no agrega dos veces (la base guarda la clave).
  const [clave, setClave] = useState(() => crypto.randomUUID());
  const [de, setDe] = useState<string | null>(null);
  if ((abierta?.pendienteId ?? null) !== de) {
    setDe(abierta?.pendienteId ?? null);
    setTexto("");
    setError(null);
    setTomada(null);
    setConFoto(false);
    setClave(crypto.randomUUID());
  }
  const subiendo = subida.fase === "preparando" || subida.fase === "subiendo";
  const resultado = texto.trim();
  const listo = resultado.length > 0 || conFoto;

  async function guardarFoto(recortada: Blob | readonly Blob[]) {
    if (!abierta) return;
    setTomada(null);
    setError(null);
    const ok = await subida.guardar(recortada, {
      titulo: `Reporte: ${abierta.descripcion ?? abierta.texto}`.slice(0, 80),
      pendienteId: abierta.pendienteId,
    });
    if (ok) setConFoto(true);
    else setError(subida.error?.texto ?? "No se guardó la foto. Vuelve a intentarlo.");
  }

  function guardar() {
    if (!abierta || !listo || subiendo) return;
    iniciar(async () => {
      const r: Resultado<unknown> = agregar
        ? // Ya cerrado: solo la foto ya quedó ligada; el texto se agrega con quién y cuándo.
          resultado
          ? await agregarResultadoAccion(abierta.pendienteId, resultado, clave).catch(
              siFallaLaAccion((): Resultado => ({ ok: false, error: SIN_RED })),
            )
          : { ok: true, valor: undefined }
        : await cerrarPendienteAccion(abierta.pendienteId, resultado || undefined).catch(
            siFallaLaAccion((): Resultado => ({ ok: false, error: SIN_RED })),
          );
      if (!r.ok) {
        if (!r.yaHecho || !alYaHecho) return setError(r.error);
        subida.reiniciar();
        return alYaHecho(r);
      }
      subida.reiniciar();
      alCerrado(abierta, resultado || "Con foto del reporte");
    });
  }

  const s = abierta?.solicitud ?? null;
  return (
    <>
      <Modal
        abierto={abierta !== null && tomada === null}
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
            <RenglonAccion
              etiqueta="Foto del reporte"
              valor={
                subiendo ? (
                  "Guardando…"
                ) : conFoto ? (
                  <span className="flex items-center gap-1 font-semibold text-verde-texto">
                    <Icono nombre="cheque" tamano={16} grosor={2.4} />
                    Guardada
                  </span>
                ) : (
                  <span className="flex items-center gap-1.5 text-acento">
                    Tomarla
                    <Icono nombre="camara" tamano={17} grosor={2.2} />
                  </span>
                )
              }
              onClick={() => abrirCamara(setTomada)}
              deshabilitado={subiendo || guardando}
              data-foto-reporte=""
              data-foto-guardada={conFoto ? "" : undefined}
            />
            {/* De la galería (p9): una pasa por el recorte; varias hojas del reporte, en un PDF. */}
            <RenglonAccion
              etiqueta="Elegir de la galería"
              valor={
                <span className="flex items-center gap-1.5 text-acento">
                  Fotos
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
              data-galeria-reporte=""
            />
          </GrupoAjustes>
          <p
            className="px-1 text-pie text-texto-secundario"
            data-falta-resultado={listo ? undefined : ""}
          >
            Escribe lo que dice el reporte o tómale foto: con uno basta.
            {agregar ? " Queda con tu nombre y la hora; el cierre no se cambia." : null}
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
          titulo="Recortar · reporte"
          modoInicial={modoDeRecorte("lab_especial")}
          ladoSalida={1600}
          alUsar={(b) => void guardarFoto(b)}
          alCancelar={() => setTomada(null)}
        />
      ) : null}
    </>
  );
}
