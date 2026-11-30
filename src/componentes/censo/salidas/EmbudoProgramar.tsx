"use client";

/**
 * "Programar cirugía" automático y condicionado (decisión del 30 nov, §3; 0152).
 *
 * - Listo y sin confirmar: pregunta "¿El protocolo está completo y el paciente es apto?". Sí
 *   guarda en ese toque y queda "Listo para programar" para el jefe (la fecha se asigna en el
 *   bloque de Quirófano, que aún no existe). No: qué hizo falta (varios, un toque cada uno; "Otro"
 *   con texto) y, opcional, quién lo pidió; resumen editable; cada faltante nace como pendiente
 *   propio y "Programar" queda condicionado (no muere: conserva su fecha de nacimiento).
 * - Condicionado o ya confirmado: el estado, lo que falta y el historial (cuántas veces y por
 *   qué), con "Agregar lo que hizo falta" y "Deshacer" del último condicionamiento en su plazo.
 */
import { useRouter } from "next/navigation";
import { useCallback, useState, useTransition } from "react";
import {
  Aviso,
  Boton,
  EstadoResumen,
  FilaLista,
  Lista,
  Pantalla,
  PendientesResumen,
} from "@/componentes/ui";
import { condicionProgramar, type ProgramarCirugia } from "@/lib/dominio/censo";
import {
  confirmarProgramarAccion,
  condicionarProgramarAccion,
  deshacerCondicionAccion,
} from "@/app/(personal)/censo/[estancia]/acciones-salidas";
import { EmbudoPasos, type ResultadoGuardado } from "./EmbudoPasos";
import { ConHecho, type PacienteSalida } from "./EmbudosSalida";
import {
  FALTANTES_PROGRAMAR,
  QUIEN_PIDIO,
  elegidos,
  pasosProgramar,
  planCondicion,
  type Respuestas,
} from "./flujo-salidas";

const fecha = (iso: string) =>
  new Date(iso).toLocaleString("es-MX", {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    timeZone: "America/Merida",
  });

const textoFaltante = (f: string, otro: string | null) =>
  f === "otro" ? (otro ?? "Otro") : (FALTANTES_PROGRAMAR.find((x) => x.valor === f)?.titulo ?? f);

export function EmbudoProgramar({
  p,
  programar,
}: {
  p: PacienteSalida;
  programar: ProgramarCirugia;
}) {
  const { condicion } = condicionProgramar(programar);
  const [agregar, setAgregar] = useState(false);
  const preguntar = condicion === "listo" && !programar.confirmado_en;
  return (
    <ConHecho
      estanciaId={p.estanciaId}
      render={(listo, salir) =>
        preguntar || agregar ? (
          <PreguntaProgramar
            p={p}
            programar={programar}
            soloFaltantes={!preguntar}
            alListo={listo}
            alSalir={agregar ? () => setAgregar(false) : salir}
          />
        ) : (
          <EstadoProgramar
            p={p}
            programar={programar}
            alAgregar={() => setAgregar(true)}
            alSalir={salir}
          />
        )
      }
    />
  );
}

type Listo = Parameters<Parameters<typeof ConHecho>[0]["render"]>[0];

function PreguntaProgramar({
  p,
  programar,
  soloFaltantes,
  alListo,
  alSalir,
}: {
  p: PacienteSalida;
  programar: ProgramarCirugia;
  soloFaltantes: boolean;
  alListo: Listo;
  alSalir: () => void;
}) {
  const pasos = useCallback((a: Respuestas) => pasosProgramar(a, soloFaltantes), [soloFaltantes]);
  return (
    <EmbudoPasos
      borrador={{
        espacio: p.espacio,
        id: `programar:${p.estanciaId}`,
        titulo: "Borrador · Programar cirugía",
        detalle: p.nombre,
      }}
      titulo={() => "Programar cirugía"}
      resuelto={
        <>
          <b className="font-semibold text-texto">{p.nombre}</b> · {p.diagnostico}
        </>
      }
      iconoResuelto="calendario"
      pasos={pasos}
      textoConfirmar={() => "Condicionar · no se pierde"}
      abajoDelResumen={(a) => (
        <>
          <EstadoResumen
            color="amarillo"
            titulo="«Programar» queda condicionado"
            detalle="Conserva su fecha de nacimiento y vuelve solo a «listo» cuando se resuelva todo."
          />
          <PendientesResumen
            pendientes={elegidos(a.falta).map((f) => ({
              texto: textoFaltante(f, a.falta_txt?.trim() || null),
            }))}
          />
        </>
      )}
      alGuardar={async (a, o): Promise<ResultadoGuardado> => {
        if (!soloFaltantes && (o?.valor ?? a.apto) === "si") {
          const r = await confirmarProgramarAccion(p.estanciaId, programar.pendiente_id);
          if (r.ok)
            alListo({
              titulo: "Listo para programar",
              detalle: `${p.nombre} · completo y apto. La fecha la asigna el jefe en Quirófano (próximamente).`,
              icono: "calendario",
              color: "verde",
            });
          return r.ok ? { ok: true } : { ok: false, codigo: r.codigo, error: r.error };
        }
        const plan = planCondicion(a);
        const r = await condicionarProgramarAccion(p.estanciaId, programar.pendiente_id, plan);
        if (r.ok)
          alListo({
            titulo: "Programar: condicionado",
            detalle: `${p.nombre} · falta ${plan.faltantes
              .map((f) => textoFaltante(f, plan.otro ?? null).toLowerCase())
              .join(", ")}`,
            icono: "pausa",
            color: "naranja",
            deshacer: {
              hacer: async () => {
                const d = await deshacerCondicionAccion(p.estanciaId, r.valor.eventoId);
                return d.ok ? null : d.error;
              },
            },
            textoDeshecho: "Sigue listo para programar",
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
  alAgregar,
  alSalir,
}: {
  p: PacienteSalida;
  programar: ProgramarCirugia;
  alAgregar: () => void;
  alSalir: () => void;
}) {
  const router = useRouter();
  const { condicion, falta } = condicionProgramar(programar);
  const [error, setError] = useState<string | null>(null);
  const [ocupado, iniciar] = useTransition();
  const historial = [...programar.historial].reverse();
  const veces = programar.veces_condicionado;
  function deshacer(id: string) {
    iniciar(async () => {
      const r = await deshacerCondicionAccion(p.estanciaId, id);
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
      <div className="flex flex-col gap-5 pb-8">
        {condicion === "condicionado" ? (
          <EstadoResumen
            color="amarillo"
            titulo="Condicionado"
            detalle={`Vuelve solo a «listo» cuando se resuelva lo que falta. Pendiente desde el ${fecha(programar.desde)}.`}
          />
        ) : (
          <EstadoResumen
            color="verde"
            titulo="Listo para programar"
            detalle={`Completo y apto${programar.confirmado_por ? ` · lo confirmó ${programar.confirmado_por}` : ""}${programar.confirmado_en ? ` el ${fecha(programar.confirmado_en)}` : ""}. La fecha la asigna el jefe en el bloque de Quirófano (próximamente).`}
          />
        )}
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
        <Lista
          titulo={`Historial · condicionado ${veces} ${veces === 1 ? "vez" : "veces"}`}
          aria-label="Historial de Programar"
        >
          {historial.map((h) => (
            <FilaLista
              key={h.id}
              icono={
                h.tipo === "condicionado"
                  ? "pausa"
                  : h.tipo === "confirmado"
                    ? "cheque"
                    : h.tipo === "listo"
                      ? "calendario"
                      : "reloj"
              }
              colorIcono={h.tipo === "condicionado" ? (h.deshecho ? "gris" : "naranja") : "verde"}
              titulo={
                <span className={h.deshecho ? "text-texto-secundario line-through" : undefined}>
                  {h.tipo === "condicionado"
                    ? h.origen === "manual"
                      ? `Condicionado: ${h.faltantes.map((f) => textoFaltante(f, h.otro_texto)).join(", ")}`
                      : `Condicionado solo: ${h.motivos.join(", ") || "dejó de cumplir"}`
                    : h.tipo === "confirmado"
                      ? "Completo y apto"
                      : h.tipo === "listo"
                        ? "Volvió a listo"
                        : h.tipo === "nace"
                          ? "Nació: protocolo completo"
                          : "Cerrado"}
                </span>
              }
              detalle={[
                fecha(h.creado_en),
                h.pidio
                  ? `pidió ${h.pidio === "otro" ? (h.pidio_otro ?? "otro") : QUIEN_PIDIO.find((q) => q.valor === h.pidio)?.titulo}`
                  : null,
                h.por,
                h.deshecho ? "deshecho" : null,
              ]
                .filter(Boolean)
                .join(" · ")}
              accesorio={
                h.puede_deshacer ? (
                  <Boton
                    variante="tintado"
                    tamano="compacto"
                    cargando={ocupado}
                    onClick={() => deshacer(h.id)}
                  >
                    Deshacer
                  </Boton>
                ) : undefined
              }
            />
          ))}
        </Lista>
        {error ? (
          <Aviso tono="error" titulo="No se deshizo" anunciar="urgente">
            {error}
          </Aviso>
        ) : null}
        <Boton variante="tintado" ancho="completo" onClick={alAgregar}>
          {condicion === "condicionado"
            ? "Agregar algo más que hace falta"
            : "Ya no está listo: ¿qué hizo falta?"}
        </Boton>
      </div>
    </Pantalla>
  );
}
