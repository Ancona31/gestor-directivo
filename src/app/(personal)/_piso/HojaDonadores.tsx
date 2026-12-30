"use client";

/**
 * «¿Cuántos paquetes llegaron?» (pedido 127 e, 1596): los donadores se completan diciendo cuántos, con su
 * comentario, que empieza vacío. Círculo, número y Guardar. Con 0 el pendiente sigue abierto; con 1 o más
 * se completa. Si ya se había contestado 0, se ve qué se dijo; si otra persona contestó mientras esta hoja
 * estaba abierta, no se pisa: la base lo dice.
 */
import { useState, useTransition } from "react";
import { Aviso, Boton, clases, Modal } from "@/componentes/ui";
import {
  cuantosDe,
  haceCuanto,
  MAX_LLEGARON,
  opcionesDeLlegada,
  type CuentaDonadores,
} from "@/lib/dominio/censo";
import { guardarAccion } from "@/lib/navegacion/acciones";
import type { Resultado } from "./acciones";
import { registrarDonadoresAccion } from "./acciones-ciclo";
import { GrupoAjustes, RenglonCampo } from "./AjustesDelPendiente";
import { BotonQuitar, type PendienteDeHoja, type QuitarDesdeHoja } from "./CicloPendiente";
import { RecorteDeFoto, RenglonesDeFoto, useFotoDelPendiente } from "./FotoDelPendiente";

/** Lo que se pidió en ese pendiente y lo que ya se había contestado. */
export interface DonadoresDelPendiente {
  /** null: no se dijo cuántos. */
  pedidos: number | null;
  cuentas: readonly CuentaDonadores[];
}

export interface DonadoresGuardados {
  registroId: string;
  cerrado: boolean;
  /** false: ya estaba guardado, no hay nada propio que deshacer. */
  cambio: boolean;
  /** «1 de 2», «0 de 2», «1». */
  cuantos: string;
  comentario: string;
}

export function HojaDonadores({
  abierta,
  de,
  alCerrar,
  alGuardado,
  alYaHecho,
  alReimprimir,
  quitar,
}: {
  abierta: PendienteDeHoja | null;
  /** Como estaba al abrirla: es lo que se compara al guardar. */
  de: DonadoresDelPendiente | null;
  alCerrar: () => void;
  alGuardado: (p: PendienteDeHoja, r: DonadoresGuardados) => void;
  /** Otra persona contestó antes: la hoja se cierra y se avisa con quién y cuándo. */
  alYaHecho: (r: Extract<Resultado, { ok: false }>) => void;
  alReimprimir: (p: PendienteDeHoja) => void;
  quitar?: QuitarDesdeHoja;
}) {
  const [elegido, setElegido] = useState<number | "mas" | null>(null);
  const [escrito, setEscrito] = useState("");
  const [comentario, setComentario] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [guardando, iniciar] = useTransition();
  const [antes, setAntes] = useState<string | null>(null);
  if ((abierta?.pendienteId ?? null) !== antes) {
    setAntes(abierta?.pendienteId ?? null);
    setElegido(null);
    setEscrito("");
    setComentario("");
    setError(null);
  }
  const foto = useFotoDelPendiente(abierta?.exigeFoto ? abierta : null);
  const pedidos = de?.pedidos ?? null;
  const ultima = de?.cuentas.at(-1) ?? null;
  const n = elegido === "mas" ? (escrito ? Number(escrito) : null) : elegido;
  const cabe = n !== null && n <= MAX_LLEGARON;
  // La foto se pide para completarlo: con 0 sigue abierto y no hace falta.
  const faltaFoto = Boolean(abierta?.exigeFoto) && n !== 0 && !foto.conFoto;
  const listo = cabe && !faltaFoto && !foto.subiendo;

  function guardar() {
    if (!abierta || !listo || guardando) return;
    const p = abierta;
    const texto = comentario.trim();
    setError(null);
    guardarAccion(
      iniciar,
      {
        nombre: "Guardar cuántos llegaron",
        sobre: `pendiente:${p.pendienteId}`,
        accion: registrarDonadoresAccion,
        args: (clave) => [
          p.pendienteId,
          { llegaron: n, comentario: texto, visto: ultima?.id ?? null },
          clave,
        ],
        repetible: true,
      },
      (r) => {
        if (!r.ok) return r.yaHecho ? alYaHecho(r) : setError(r.error);
        alGuardado(p, { ...r.valor, cuantos: cuantosDe(n, pedidos), comentario: texto });
      },
    );
  }

  const numero = (valor: number | "mas", titulo: string) => (
    <button
      key={valor}
      type="button"
      role="radio"
      aria-checked={elegido === valor}
      disabled={guardando}
      data-llegaron={valor}
      onClick={() => setElegido(valor)}
      className={clases(
        "boton-resorte esquina-continua flex min-h-14 items-center justify-center rounded-2xl text-titulo-3 font-semibold tabular-nums disabled:opacity-50",
        "focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-foco",
        elegido === valor ? "bg-acento-solido text-sobre-acento" : "bg-superficie text-texto",
      )}
    >
      {titulo}
    </button>
  );

  return (
    <>
      <Modal
        abierto={abierta !== null && !foto.recortando}
        alCerrar={() => {
          if (!foto.subiendo && !guardando) alCerrar();
        }}
        titulo="¿Cuántos paquetes llegaron?"
        descripcion={
          abierta
            ? [pedidos ? `Se pidieron ${pedidos}` : null, abierta.paciente]
                .filter(Boolean)
                .join(" · ")
            : undefined
        }
        tamano="chico"
        cerrarConVelo={!comentario && !escrito}
        acciones={
          <>
            <Boton
              onClick={guardar}
              cargando={guardando}
              textoCargando="Guardando…"
              disabled={!listo}
              data-guardar-donadores=""
            >
              {cabe ? `Guardar ${cuantosDe(n, pedidos)}` : "Guardar"}
            </Boton>
            <Boton variante="gris" onClick={alCerrar} disabled={guardando || foto.subiendo}>
              Cancelar
            </Boton>
            {abierta?.solicitud?.modo === "impresa" && abierta.solicitud.formatoEmitidoId ? (
              <Boton variante="plano" icono="imprimir" onClick={() => alReimprimir(abierta)}>
                Reimprimir solicitud
              </Boton>
            ) : null}
            <BotonQuitar quitar={quitar} p={abierta} />
          </>
        }
      >
        <div className="flex flex-col gap-3 pb-1" data-hoja-donadores="">
          {ultima ? (
            <p className="px-1 text-pie wrap-anywhere text-texto-secundario" data-ultima-cuenta="">
              {[
                `Ya se anotó que llegaron ${cuantosDe(ultima.llegaron, pedidos)}`,
                ultima.comentario,
                ultima.por?.nombre,
                haceCuanto(ultima.en),
              ]
                .filter(Boolean)
                .join(" · ")}
            </p>
          ) : null}
          <div
            role="radiogroup"
            aria-label="¿Cuántos paquetes llegaron?"
            className="grid grid-cols-4 gap-2"
          >
            {opcionesDeLlegada(pedidos).map((x) => numero(x, String(x)))}
            {numero("mas", "Más")}
          </div>
          <GrupoAjustes>
            {elegido === "mas" ? (
              <RenglonCampo
                etiqueta={`¿Cuántos? (hasta ${MAX_LLEGARON})`}
                inputMode="numeric"
                placeholder="Ej. 6"
                value={escrito}
                onChange={(e) => setEscrito(e.target.value.replace(/\D/g, ""))}
                maxLength={2}
                autoFocus
                enterKeyHint="done"
                disabled={guardando}
                data-llegaron-escritos=""
              />
            ) : null}
            <RenglonCampo
              etiqueta="Comentario (opcional)"
              placeholder="Escribe aquí si hace falta"
              value={comentario}
              onChange={(e) => setComentario(e.target.value)}
              maxLength={300}
              autoComplete="off"
              enterKeyHint="done"
              disabled={guardando}
              data-comentario-donadores=""
            />
          </GrupoAjustes>
          {n === 0 ? (
            <p className="px-1 text-pie text-texto-secundario">Con 0 sigue pendiente.</p>
          ) : null}
          {abierta?.exigeFoto && n !== 0 ? (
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
        </div>
      </Modal>
      <RecorteDeFoto foto={foto} abierta={abierta} titulo="evidencia" />
    </>
  );
}
