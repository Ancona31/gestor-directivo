"use client";

/**
 * "Programar cirugía" sin pregunta (entrega 2 de docs/propuestas/flujo-valoraciones-preoperatorias.md;
 * decisiones del 3 dic, punto 5; 0451).
 *
 * - Nadie confirma «¿completo y apto?»: la pantalla dice si está listo (con su evidencia, sus
 *   recomendaciones y el aviso de labs que vencen) o qué le falta («Completar protocolo»).
 * - «Algo lo detiene» es opcional, para quien programa: material lo deja en Listos con su
 *   leyenda; piel o infección y «Otro» lo sacan hasta resolverse su pendiente. Deshacer en 10 min.
 *   («Sin tiempo quirúrgico» ya no es motivo: no es algo del paciente; 0466.)
 * - La fecha la pone quien programa, en el bloque de Quirófano (aún no existe).
 */
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Aviso, Boton, EstadoResumen, FilaLista, Lista, Pantalla } from "@/componentes/ui";
import {
  avisoLabs,
  estadoProgramar,
  evidenciaProgramar,
  leyendaDetencion,
  recomendacionesDeFila,
  textoDetencion,
  type FilaCenso,
  type ProgramarCirugia,
} from "@/lib/dominio/censo";
import {
  detenerProgramarAccion,
  quitarDetencionAccion,
} from "@/app/(personal)/censo/[estancia]/acciones-salidas";
import { Recomendaciones } from "../Recomendaciones";
import { EmbudoPasos, type ResultadoGuardado } from "./EmbudoPasos";
import { ConHecho, type PacienteSalida } from "./EmbudosSalida";
import { pasosDetener, planDetencion } from "./flujo-salidas";

type Evidencia = Pick<FilaCenso, "valoraciones"> & Partial<Pick<FilaCenso, "vigencia_labs">>;

export function EmbudoProgramar({
  p,
  programar,
  fila,
  avisos = [],
}: {
  p: PacienteSalida;
  programar: ProgramarCirugia;
  fila: Evidencia;
  /** Lo anormal que avisa y no bloquea, con su número: «Plaquetas 132 mil, menor de 150 mil». */
  avisos?: readonly string[];
}) {
  const [detener, setDetener] = useState(false);
  return (
    <ConHecho
      estanciaId={p.estanciaId}
      render={(listo, salir) =>
        detener ? (
          <AlgoLoDetiene
            p={p}
            programar={programar}
            alListo={listo}
            alSalir={() => setDetener(false)}
          />
        ) : (
          <EstadoProgramar
            p={p}
            programar={programar}
            fila={fila}
            avisos={avisos}
            alDetener={() => setDetener(true)}
            alSalir={salir}
          />
        )
      }
    />
  );
}

type Listo = Parameters<Parameters<typeof ConHecho>[0]["render"]>[0];

function AlgoLoDetiene({
  p,
  programar,
  alListo,
  alSalir,
}: {
  p: PacienteSalida;
  programar: ProgramarCirugia;
  alListo: Listo;
  alSalir: () => void;
}) {
  const [clave] = useState(() => crypto.randomUUID());
  return (
    <EmbudoPasos
      borrador={{
        espacio: p.espacio,
        id: `detener:${p.estanciaId}`,
        titulo: "Borrador · Algo lo detiene",
        detalle: p.nombre,
      }}
      titulo={() => "Algo lo detiene"}
      resuelto={
        <>
          <b className="font-semibold text-texto">{p.nombre}</b> · {p.diagnostico}
        </>
      }
      iconoResuelto="pausa"
      pasos={pasosDetener}
      // Material y tiempo se guardan al tocarlos; piel y otro, al escribir qué (sin resumen).
      sinRevision={() => true}
      textoConfirmar={() => "Guardar"}
      alGuardar={async (a, o): Promise<ResultadoGuardado> => {
        const plan = planDetencion(a, o?.valor);
        const r = await detenerProgramarAccion(p.estanciaId, programar.pendiente_id, {
          ...plan,
          clave,
        });
        if (r.ok)
          alListo({
            titulo: r.valor.sigueEnListos ? "Sigue en Listos para programar" : "Sale de Listos",
            detalle: r.valor.sigueEnListos
              ? `${p.nombre} · ${textoDetencion({ motivo: plan.motivo, texto: plan.texto ?? null }).toLowerCase()}`
              : `${p.nombre} · vuelve solo cuando se resuelva`,
            icono: "pausa",
            color: r.valor.sigueEnListos ? "azul" : "naranja",
            deshacer: {
              hacer: async () => {
                const d = await quitarDetencionAccion(p.estanciaId, r.valor.detencionId);
                return d.ok ? null : d.error;
              },
            },
            textoDeshecho: "Sin cambios en Programar",
          });
        return r.ok ? { ok: true } : { ok: false, codigo: r.codigo, error: r.error };
      }}
      alSalir={alSalir}
    />
  );
}

function EstadoProgramar({
  p,
  programar,
  fila,
  avisos,
  alDetener,
  alSalir,
}: {
  p: PacienteSalida;
  programar: ProgramarCirugia;
  fila: Evidencia;
  avisos: readonly string[];
  alDetener: () => void;
  alSalir: () => void;
}) {
  const router = useRouter();
  const { condicion, falta } = estadoProgramar(programar);
  const [error, setError] = useState<string | null>(null);
  const [ocupado, iniciar] = useTransition();
  const [ahora] = useState(() => new Date().toISOString());
  const recomendaciones = recomendacionesDeFila(fila);
  const labs = avisoLabs(fila.vigencia_labs);
  function quitar(id: string) {
    iniciar(async () => {
      const r = await quitarDetencionAccion(p.estanciaId, id);
      if (!r.ok) setError(r.error);
      else {
        setError(null);
        router.refresh();
      }
    });
  }
  return (
    <Pantalla
      titulo="Programar cirugía"
      subtitulo={`${p.nombre} · ${p.diagnostico}`}
      izquierda={
        <Boton variante="vidrio" tamano="compacto" onClick={alSalir}>
          Cerrar
        </Boton>
      }
    >
      <div className="flex flex-col gap-5 pb-8" data-estado-programar={condicion}>
        {condicion === "le_falta" ? (
          <EstadoResumen
            color="amarillo"
            titulo="Completar protocolo"
            detalle="Vuelve solo a «Listo para programar» cuando se resuelva lo que falta."
          />
        ) : (
          <EstadoResumen
            color="verde"
            titulo={recomendaciones.length ? "Listo · con recomendaciones" : "Listo para programar"}
            detalle={evidenciaProgramar(fila)}
          />
        )}
        {labs ? (
          <Aviso tono="atencion" titulo={labs}>
            Si vencen antes de operarse, sale solo de Listos y renace «Pedir laboratorios».
          </Aviso>
        ) : null}
        {avisos.length ? (
          // Lo anormal avisa, no bloquea (Ángel, 6 dic): «ya será decisión del servicio».
          <Aviso tono="atencion" titulo="Con avisos · decide el servicio">
            <span data-avisos-protocolo="">{avisos.join(" · ")}</span>
          </Aviso>
        ) : null}
        <Recomendaciones recomendaciones={recomendaciones} />
        {falta.length ? (
          <Lista titulo="Lo que falta">
            {falta.map((t) => (
              <FilaLista
                key={t}
                icono="pausa"
                colorIcono="naranja"
                titulo={t.charAt(0).toUpperCase() + t.slice(1)}
              />
            ))}
          </Lista>
        ) : null}
        {programar.detenciones.length ? (
          <Lista titulo="Lo detiene" aria-label="Lo que lo detiene">
            {programar.detenciones.map((d) => (
              <FilaLista
                key={d.id}
                icono={d.bloquea ? "pausa" : "reloj"}
                colorIcono={d.bloquea ? "naranja" : "azul"}
                titulo={textoDetencion(d)}
                detalle={[
                  leyendaDetencion(d, ahora),
                  d.bloquea ? "fuera de Listos" : "sigue en Listos",
                  d.por,
                ]
                  .filter(Boolean)
                  .join(" · ")}
                accesorio={
                  d.puede_deshacer ? (
                    <Boton
                      variante="tintado"
                      tamano="compacto"
                      cargando={ocupado}
                      onClick={() => quitar(d.id)}
                    >
                      Deshacer
                    </Boton>
                  ) : undefined
                }
              />
            ))}
          </Lista>
        ) : null}
        {error ? (
          <Aviso tono="error" titulo="No se quitó" anunciar="urgente">
            {error}
          </Aviso>
        ) : null}
        {condicion === "listo" ? (
          <>
            <Boton variante="tintado" ancho="completo" onClick={alDetener}>
              Algo lo detiene
            </Boton>
            <p className="text-center text-pie text-texto-secundario">
              La fecha la pone quien programa. Sin preguntas.
            </p>
          </>
        ) : null}
      </div>
    </Pantalla>
  );
}
