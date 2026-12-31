"use client";

/**
 * Embudos de la valoración que no se suelta (entregas 3 a 7; flujo-valoracion.ts):
 *  - «No apto»: ¿Por qué? (y el dato que lo completa) → ¿Qué sigue? → ¿Qué pidió? → el detalle →
 *    «Esto va a pasar».
 *  - «¿Qué contestó Neumología?» de una interconsulta del hilo.
 *  - «Agregar algo que pidieron» y «Todavía no está en condiciones» (¿Qué falta?).
 *  - «¿Qué se decide con este paciente?» (no es candidato; solo la jefatura).
 *  - «No se pudo: … ¿Qué hacemos?».
 * Al guardar, de regreso a donde estaba con la barra «Sigue» y su «Deshacer» (10 min).
 */
import { enOrden, los, TIPOS } from "@/app/(personal)/_piso/cierres-en-orden";
import { useCallback, useMemo } from "react";
import { TarjetaNota } from "@/componentes/ui";
import {
  agregarPedidoAccion,
  contestarInterconsultaAccion,
  decidirNoCandidatoAccion,
  decidirNoSePudoAccion,
  deshacerDecisionAccion,
  deshacerVueltaAccion,
  todaviaNoEnCondicionesAccion,
  valoracionNoAptaAccion,
} from "@/app/(personal)/_piso/acciones-ciclo";
import { ConHecho, Resuelto, useBorradorSalida, type PacienteSalida } from "./EmbudosSalida";
import { codigoDe, EmbudoPasos, type ResultadoGuardado } from "./EmbudoPasos";
import {
  esCardiologia,
  loQueVaAPasar,
  pasosValoracion,
  pedidosDe,
  planContesto,
  planDecidir,
  planNoApto,
  type ContextoValoracion,
} from "./flujo-valoracion";
import { OTRA, type Respuestas } from "./flujo-salidas";
import { cambioLoVisto } from "@/lib/dominio/censo";
import type { Choque } from "@/lib/dominio/guardado";
import { noSabemos } from "@/lib/navegacion/acciones";

const TITULO: Record<ContextoValoracion["modo"], (c: ContextoValoracion) => string> = {
  no_apto: (c) => `${c.tipo.toUpperCase()} no apta`,
  contesto: (c) => `Contestó ${c.quien}`,
  agregar: (c) => `Lo que pidieron para la ${c.tipo.toUpperCase()}`,
  todavia_no: (c) => `${c.tipo.toUpperCase()} · todavía no`,
  decidir: () => "Decisiones de cirugía",
  no_se_pudo: (c) => `${c.tipo.toUpperCase()} · no se pudo`,
};

const noGuardo = (r: { error: string; choque?: Choque }): ResultadoGuardado => ({
  ok: false,
  codigo: codigoDe(r),
  error: r.error,
  cambio: cambioLoVisto(r.choque),
});

export function EmbudoValoracion({
  p,
  pendienteId,
  contexto,
  decisionId,
  motivoPrevio,
}: {
  p: PacienteSalida;
  pendienteId: string;
  contexto: ContextoValoracion;
  /** Lo que se decide aquí; después puede seguir otra decisión de la misma valoración. */
  decisionId: string | null;
  /** El motivo que ya se escribió en «¿Cómo salió?» (no se vuelve a preguntar). */
  motivoPrevio?: string | null;
}) {
  const borrador = useBorradorSalida(
    p,
    `valoracion-${contexto.modo}-${pendienteId}`,
    TITULO[contexto.modo](contexto),
  );
  const pasos = useCallback((a: Respuestas) => pasosValoracion(a, contexto), [contexto]);
  const inicial = useMemo<Respuestas>(
    () => (motivoPrevio?.trim() ? { motivo: OTRA, motivo_txt: motivoPrevio.trim() } : {}),
    [motivoPrevio],
  );
  const sobre = useMemo(
    () => ({
      id: `${pendienteId}:${decisionId ?? ""}`,
      texto: contexto.noSePudo?.que ?? TITULO[contexto.modo](contexto),
    }),
    [pendienteId, decisionId, contexto],
  );
  // Una por pregunta: con la misma, la base contestaría lo de la anterior.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const clave = useMemo(() => crypto.randomUUID(), [sobre.id]);
  const s = contexto.tipo.toUpperCase();
  return (
    <ConHecho
      estanciaId={p.estanciaId}
      render={(listo, salir) => (
        <EmbudoPasos
          borrador={borrador}
          revisa={["valoracion", "pendientes", "decisiones"]}
          sobre={sobre}
          titulo={() => TITULO[contexto.modo](contexto)}
          resuelto={<Resuelto p={p} />}
          iconoResuelto="estetoscopio"
          pasos={pasos}
          inicial={inicial}
          textoConfirmar={() => "Guardar"}
          arribaDelResumen={(a) => (
            <div data-esto-va-a-pasar="">
              <TarjetaNota icono="lista" color="azul" titulo="Esto va a pasar">
                <ul className="mt-1 flex list-disc flex-col gap-1 pl-4 text-texto-secundario">
                  {loQueVaAPasar(a, contexto).map((t) => (
                    <li key={t}>{t}</li>
                  ))}
                </ul>
                <p className="mt-2 text-pie text-texto-secundario">
                  Tienes 10 minutos para deshacer.
                </p>
              </TarjetaNota>
            </div>
          )}
          alGuardar={async (a, _, loVisto): Promise<ResultadoGuardado> => {
            if (contexto.modo === "agregar" || contexto.modo === "todavia_no") {
              const r =
                contexto.modo === "agregar"
                  ? await enOrden(agregarPedidoAccion, { cierra: false })(
                      pendienteId,
                      pedidosDe(a),
                      loVisto,
                    ).catch(noSabemos)
                  : await enOrden(todaviaNoEnCondicionesAccion, { cierra: false })(
                      pendienteId,
                      pedidosDe(a),
                    ).catch(noSabemos);
              if (!r.ok) return noGuardo(r);
              listo({
                titulo: contexto.modo === "agregar" ? "Agregado" : `${s} en espera`,
                detalle: `${r.valor.hijos.length} para la ${s} · ${p.nombre}`,
                icono: contexto.modo === "agregar" ? "lista" : "pausa",
                color: "azul",
              });
              return { ok: true };
            }
            if (contexto.modo === "decidir" || contexto.modo === "no_se_pudo") {
              const plan = contexto.modo === "decidir" ? planDecidir(a, contexto) : null;
              const r = plan
                ? await enOrden(decidirNoCandidatoAccion, {
                    de: (id, x) =>
                      x.decision === "se_va_sin_operarse"
                        ? [id, los(TIPOS.sinOperarse)(p.estanciaId)]
                        : id,
                    cierra: false,
                  })(pendienteId, plan, clave, decisionId).catch(noSabemos)
                : await enOrden(decidirNoSePudoAccion, { cierra: false })(
                    pendienteId,
                    a.nsp ?? "",
                    clave,
                    decisionId,
                  ).catch(noSabemos);
              if (!r.ok) return noGuardo(r);
              const titulo = plan
                ? plan.decision === "se_va_sin_operarse"
                  ? "Se va sin operarse"
                  : plan.decision === "otra_opinion"
                    ? `Otra opinión · ${plan.pasaA ?? ""}`
                    : "Se opera aceptando el riesgo"
                : a.nsp === "otra_forma"
                  ? "Se pide de otra forma"
                  : a.nsp === "revalorar_asi"
                    ? "Se pide la revaloración así"
                    : "Lo decide el jefe";
              listo({
                titulo,
                detalle: [
                  plan?.decision === "se_opera_con_riesgo" ? "Entra como urgencia" : null,
                  p.nombre,
                ]
                  .filter(Boolean)
                  .join(" · "),
                icono: plan?.decision === "se_opera_con_riesgo" ? "bisturi" : "estetoscopio",
                color: plan?.decision === "se_opera_con_riesgo" ? "rojo" : "azul",
                deshacer:
                  r.valor.decisionId && (plan || a.nsp !== "jefe")
                    ? {
                        hacer: async () => {
                          const d = await deshacerDecisionAccion(r.valor.decisionId).catch(
                            noSabemos,
                          );
                          return d.ok ? null : d.error;
                        },
                      }
                    : null,
                textoDeshecho: `Se deshizo · la pregunta sigue abierta · ${p.nombre}`,
              });
              return { ok: true };
            }
            const r =
              contexto.modo === "no_apto"
                ? await enOrden(valoracionNoAptaAccion, { cierra: false })(
                    pendienteId,
                    planNoApto(a),
                    clave,
                    loVisto,
                  ).catch(noSabemos)
                : await enOrden(contestarInterconsultaAccion, { cierra: false })(
                    pendienteId,
                    planContesto(a),
                    clave,
                  ).catch(noSabemos);
            if (!r.ok) return noGuardo(r);
            const plan = contexto.modo === "no_apto" ? planNoApto(a) : null;
            listo({
              titulo:
                contexto.modo === "contesto"
                  ? `Contestó ${contexto.quien}`
                  : plan?.siguiente === "no_candidato"
                    ? "No es candidato · a la jefatura"
                    : plan?.pasaA && esCardiologia(plan.pasaA)
                      ? `La ${s} pasa a Cardiología`
                      : `${s} no apta · sigue viva`,
              detalle: [
                r.valor.hijos.length
                  ? `${r.valor.hijos.length} ${r.valor.hijos.length === 1 ? "pendiente nuevo" : "pendientes nuevos"}`
                  : null,
                p.nombre,
              ]
                .filter(Boolean)
                .join(" · "),
              icono: "estetoscopio",
              color: contexto.modo === "contesto" ? "verde" : "naranja",
              deshacer: r.valor.vueltaId
                ? {
                    hacer: async () => {
                      const d = await deshacerVueltaAccion(r.valor.vueltaId).catch(noSabemos);
                      return d.ok ? null : d.error;
                    },
                  }
                : null,
              textoDeshecho: `Se deshizo · lo ya pedido sigue abierto · ${p.nombre}`,
            });
            return { ok: true };
          }}
          alSalir={salir}
        />
      )}
    />
  );
}
