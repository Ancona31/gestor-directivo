"use client";

/**
 * Embudos de la valoración que no se suelta (entregas 3 y 4; flujo-valoracion.ts):
 *  - «No apto»: ¿Por qué? → ¿Qué sigue? → ¿Qué pidió? → el detalle → «Esto va a pasar».
 *  - «¿Qué contestó Neumología?» de una interconsulta del hilo.
 *  - «Agregar algo que pidieron».
 * Al guardar, de regreso a donde estaba con la barra «Sigue» y su «Deshacer» (10 min).
 */
import { useCallback, useMemo } from "react";
import { TarjetaNota } from "@/componentes/ui";
import {
  agregarPedidoAccion,
  contestarInterconsultaAccion,
  deshacerVueltaAccion,
  valoracionNoAptaAccion,
} from "@/app/(personal)/_piso/acciones-ciclo";
import { ConHecho, Resuelto, useBorradorSalida, type PacienteSalida } from "./EmbudosSalida";
import { EmbudoPasos, type ResultadoGuardado } from "./EmbudoPasos";
import {
  esCardiologia,
  loQueVaAPasar,
  pasosValoracion,
  pedidosDe,
  planContesto,
  planNoApto,
  type ContextoValoracion,
} from "./flujo-valoracion";
import { OTRA, type Respuestas } from "./flujo-salidas";

const TITULO: Record<ContextoValoracion["modo"], (c: ContextoValoracion) => string> = {
  no_apto: (c) => `${c.tipo.toUpperCase()} no apta`,
  contesto: (c) => `Contestó ${c.quien}`,
  agregar: (c) => `Lo que pidieron para la ${c.tipo.toUpperCase()}`,
};

export function EmbudoValoracion({
  p,
  pendienteId,
  contexto,
  motivoPrevio,
}: {
  p: PacienteSalida;
  pendienteId: string;
  contexto: ContextoValoracion;
  /** El motivo que ya se escribió en «¿Cómo salió?» (no se vuelve a preguntar). */
  motivoPrevio?: string | null;
}) {
  const borrador = useBorradorSalida(
    p,
    `valoracion-${contexto.modo}`,
    TITULO[contexto.modo](contexto),
  );
  const pasos = useCallback((a: Respuestas) => pasosValoracion(a, contexto), [contexto]);
  const inicial = useMemo<Respuestas>(
    () => (motivoPrevio?.trim() ? { motivo: OTRA, motivo_txt: motivoPrevio.trim() } : {}),
    [motivoPrevio],
  );
  const clave = useMemo(() => crypto.randomUUID(), []);
  const s = contexto.tipo.toUpperCase();
  return (
    <ConHecho
      estanciaId={p.estanciaId}
      render={(listo, salir) => (
        <EmbudoPasos
          borrador={borrador}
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
          alGuardar={async (a): Promise<ResultadoGuardado> => {
            if (contexto.modo === "agregar") {
              const r = await agregarPedidoAccion(pendienteId, pedidosDe(a));
              if (!r.ok) return { ok: false, codigo: "dato", error: r.error };
              listo({
                titulo: "Agregado",
                detalle: `${r.valor.hijos.length} para la ${s} · ${p.nombre}`,
                icono: "lista",
                color: "azul",
              });
              return { ok: true };
            }
            const r =
              contexto.modo === "no_apto"
                ? await valoracionNoAptaAccion(pendienteId, planNoApto(a), clave)
                : await contestarInterconsultaAccion(pendienteId, planContesto(a), clave);
            if (!r.ok) return { ok: false, codigo: "dato", error: r.error };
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
                      const d = await deshacerVueltaAccion(r.valor.vueltaId);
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
