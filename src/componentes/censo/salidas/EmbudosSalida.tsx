"use client";

/**
 * Los embudos de salida reales (maqueta aprobada docs/maquetas/embudos-salida.html, v2) sobre
 * EmbudoPasos: salida del operado, egreso, alta demorada, actualizar hoy, marcar grave, cambio de
 * cama, traslado a otra unidad y a cargo de otro servicio. Cada uno guarda con las acciones de
 * `acciones-salidas.ts`, regresa a donde estaba y deja la barra «Sigue» con «Deshacer» cuando la
 * base lo permite (sin pantalla final «Listo»).
 */
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { CampoEmbudo, EstadoResumen, PendientesResumen, TarjetaNota } from "@/componentes/ui";
import {
  ETIQUETA_ESTADO,
  ETIQUETA_VALOR_ACTUALIZACION,
  tiempoEsperaDe,
  type EstadoEstancia,
  type ValorActualizacion,
} from "@/lib/dominio/censo";
import {
  actualizarHoyAccion,
  altaDemoradaAccion,
  anularActualizacionAccion,
  cambiarCamaAccion,
  cambiarEstadoAccion,
  cancelarTercerNivelAccion,
  deshacerEgresoAccion,
  egresarAccion,
  guardarSalidaAccion,
  liberarCamaFueraAccion,
  marcarGraveSalidaAccion,
  deshacerCambioServicioAccion,
  otroServicioAccion,
  regresaAccion,
  responderCirugiaAccion,
  tercerNivelAccion,
  volverAEstadoAccion,
  type RespuestaSalida,
} from "@/app/(personal)/censo/[estancia]/acciones-salidas";
import { CamasApartadas } from "./CamasApartadas";
import type { CamaApartada } from "./camas-apartadas";
import { EmbudoPasos, type ResultadoGuardado } from "./EmbudoPasos";
import { FotoFormato } from "./FotoFormato";
import type { ColorSistema } from "@/componentes/ui";
import { hayRutaPrevia, mostrarSigue, type HechoSigue } from "@/app/(personal)/_piso/barra-sigue";
import {
  OTRA,
  camaDeRegreso,
  camaElegida,
  liberaCama,
  pasosRegresa,
  pasosRequiereCirugia,
  destinoElegido,
  egresaDeVerdad,
  egresoPrecargado,
  egresoSinRevision,
  pasosActualizar,
  pasosAltaDemorada,
  pasosCama,
  pasosEgreso,
  pasosEstado,
  pasosGrave,
  pasosOtroServicio,
  pasosSalida,
  pasosTercerNivel,
  planEgreso,
  planEstado,
  planOtroServicio,
  planSalida,
  planTercerNivel,
  textoConfirmarEgreso,
  textoGuardarSalida,
  textoHoraEgreso,
  valor,
  type ContextoEgreso,
  type ContextoOtroServicio,
  type ContextoSalida,
  type Respuestas,
} from "./flujo-salidas";

/** Lo mínimo del paciente que ven todos los embudos (línea de lo ya resuelto). */
export interface PacienteSalida {
  estanciaId: string;
  nombre: string;
  cama: string | null;
  /** La cama es de otro servicio (0151). */
  camaAjena: boolean;
  /** Fuera de la unidad sin cama (0191): la cama que se liberó, o "" si no tenía. */
  fueraSinCama?: string | null;
  /** Esperando cama (0193): "URG · Pasillo 1" y desde cuándo. */
  espera?: { lugar: string; desde: string; aproximada?: boolean | null } | null;
  diagnostico: string;
  estado: EstadoEstancia;
  estadoMotivo: string | null;
  /** Espacio de borradores de quien captura (`salidas:<persona>`). */
  espacio: string;
}

/** Borrador del embudo: uno por persona, paciente y embudo (reabre tras un bloqueo). */
export function useBorradorSalida(p: PacienteSalida, clave: string, titulo: string) {
  return useMemo(
    () => ({
      espacio: p.espacio,
      id: `${clave}:${p.estanciaId}`,
      titulo: `Borrador · ${titulo}`,
      detalle: p.nombre,
    }),
    [p.espacio, p.estanciaId, p.nombre, clave, titulo],
  );
}

const nuevaClave = () => crypto.randomUUID();

/**
 * Regresa a donde estaba (la ficha en el censo o Hoy en el piso). Si el embudo se abrió por su
 * dirección (sin pantalla previa de la app), a la ficha en el censo: «atrás» saldría de la app.
 */
function useVolver(estanciaId: string) {
  const router = useRouter();
  return useCallback(() => {
    if (hayRutaPrevia() && window.history.length > 1) router.back();
    else router.replace(`/censo?paciente=${estanciaId}`);
  }, [router, estanciaId]);
}

/**
 * Con cacheComponents la ruta anterior se conserva oculta (Activity) con su estado: al volver a
 * abrir el mismo embudo debe empezar de cero. Al ocultarse se cambia la llave.
 */
export function Reiniciable({ children }: { children: ReactNode }) {
  const [n, setN] = useState(0);
  const montado = useRef(false);
  useLayoutEffect(() => {
    if (montado.current) setN((x) => x + 1);
    montado.current = true;
    return () => undefined;
  }, []);
  return <ReiniciableInterno key={n}>{children}</ReiniciableInterno>;
}
function ReiniciableInterno({ children }: { children: ReactNode }) {
  return <>{children}</>;
}

export function Resuelto({ p }: { p: PacienteSalida }) {
  return (
    <>
      <b className="font-semibold text-texto">{p.nombre}</b> ·{" "}
      {p.camaAjena
        ? p.cama
          ? `cama ${p.cama} (otro servicio)`
          : "sin cama (otro servicio)"
        : p.cama
          ? `cama ${p.cama}`
          : p.fueraSinCama != null
            ? p.fueraSinCama
              ? `fuera, sin cama (tenía la ${p.fueraSinCama})`
              : "fuera, sin cama"
            : p.espera
              ? `espera cama en ${p.espera.lugar}`
              : "en espera de cama"}{" "}
      · {p.diagnostico}
    </>
  );
}

export const aGuardado = (r: RespuestaSalida<unknown>): ResultadoGuardado =>
  r.ok ? { ok: true } : { ok: false, codigo: r.codigo, error: r.error };
export const errorDe = (r: RespuestaSalida<unknown>) => (r.ok ? null : r.error);

/** Lo que deja un embudo al terminar: va a la barra «Sigue» (sin pantalla «Listo»). */
export type DatosHecho = Omit<HechoSigue, "estanciaId">;

/** Raíz de toda página de salida (embudo, "no está en el censo", error). */
export function MarcoSalida({ children }: { estanciaId: string; children: ReactNode }) {
  return (
    <main data-ambiente="clinico" className="lienzo-ambiente flex min-h-dvh flex-col">
      <Reiniciable>{children}</Reiniciable>
    </main>
  );
}

/**
 * El embudo y, al guardar, de regreso a donde estaba con la barra «Sigue» (lo hecho, «Deshacer»
 * y lo siguiente de ese paciente). Sustituye la pantalla final «Hecho · Listo» (entrevista del
 * 2-dic, puntos 4 y 7): el último toque guarda.
 */
export function ConHecho({
  estanciaId,
  render,
}: {
  estanciaId: string;
  render: (listo: (h: DatosHecho) => void, salir: () => void) => ReactNode;
}) {
  const volver = useVolver(estanciaId);
  const listo = useCallback(
    (h: DatosHecho) => {
      mostrarSigue({ ...h, estanciaId });
      volver();
    },
    [estanciaId, volver],
  );
  return <>{render(listo, volver)}</>;
}

// ── Salida del operado ─────────────────────────────────────────────────────────
export function EmbudoSalida({
  p,
  cirugiaId,
  contexto,
  procedimiento,
}: {
  p: PacienteSalida;
  cirugiaId: string | null;
  contexto: Omit<ContextoSalida, "ahora">;
  procedimiento: string;
}) {
  const borrador = useBorradorSalida(p, "salida", "Salida del operado");
  const ctx = useMemo(() => ({ ...contexto, ahora: new Date() }), [contexto]);
  const pasos = useCallback((a: Respuestas) => pasosSalida(a, ctx), [ctx]);
  return (
    <ConHecho
      estanciaId={p.estanciaId}
      render={(listo, salir) => (
        <EmbudoPasos
          borrador={borrador}
          titulo={() => "Salida del operado"}
          resuelto={<Resuelto p={p} />}
          pasos={pasos}
          arribaDeOpciones={
            <TarjetaNota icono="tijeras" color="morado" titulo={procedimiento}>
              <span className="text-pie text-texto-secundario">
                {contexto.sangradoMl !== null
                  ? `Sangró ${contexto.sangradoMl} ml`
                  : "Sangrado sin registrar"}
                {contexto.cirugiaMayor ? " · cirugía mayor" : ""}
              </span>
            </TarjetaNota>
          }
          textoConfirmar={textoGuardarSalida}
          abajoDelResumen={(a) => (
            <EstadoResumen
              color={a.salida === "en_evolucion" ? "amarillo" : "verde"}
              titulo={`Queda como: ${a.salida === "alta" ? "Listo para alta" : a.salida === "prealta" ? "Prealta" : "En evolución"}`}
              detalle={
                a.salida === "alta"
                  ? "Después se egresa desde su ficha."
                  : a.salida === "prealta"
                    ? `Pasa sola a «listo para alta» ${contexto.prealtaEstimada ?? "a las 24 h de la cirugía"}.`
                    : "Pide la actualización diaria hasta que alguien lo mueva."
              }
            />
          )}
          alGuardar={async (a) => {
            const r = await guardarSalidaAccion(p.estanciaId, cirugiaId, planSalida(a, ctx));
            if (r.ok)
              listo({
                titulo:
                  a.salida === "alta"
                    ? "Listo para alta"
                    : a.salida === "prealta"
                      ? "En prealta"
                      : "En evolución",
                detalle: `${p.nombre}${a.salida === "en_evolucion" && a.motivo ? ` · ${a.motivo.toLowerCase()}` : ""}`,
                // Lo que acaba de hacerse no se ofrece; marcada como alta, lo que sigue es egresar.
                excluir: ["marcar_salida"],
                sugerido:
                  a.salida === "alta"
                    ? { texto: "Sigue: Egresar", ruta: `/censo/${p.estanciaId}/egreso` }
                    : null,
              });
            return aGuardado(r);
          }}
          alSalir={salir}
        />
      )}
    />
  );
}

// ── Egreso ─────────────────────────────────────────────────────────────────────
export function EmbudoEgreso({ p, contexto }: { p: PacienteSalida; contexto: ContextoEgreso }) {
  const borrador = useBorradorSalida(p, "egreso", "Egreso");
  // Reloj del embudo: «Ahora» y «Hace 1 h» se cuentan desde que se abrió.
  const ctx = useMemo(() => ({ ...contexto, ahora: new Date() }), [contexto]);
  const inicial = useMemo(() => egresoPrecargado(contexto.estado), [contexto.estado]);
  const pasos = useCallback((a: Respuestas) => pasosEgreso(a, ctx, inicial), [ctx, inicial]);
  return (
    <ConHecho
      estanciaId={p.estanciaId}
      render={(listo, salir) => (
        <EmbudoPasos
          borrador={borrador}
          titulo={(a) => (a.tipo === "defuncion" ? "Egreso por defunción" : "Egreso")}
          resuelto={<Resuelto p={p} />}
          pasos={pasos}
          inicial={inicial}
          // Listo para alta (o alta demorada) que se va de alta: el último toque egresa y deja
          // «Deshacer» en la barra (la base lo deshace hasta el corte, 0215). Los demás egresos
          // (defunción, traslado, voluntaria, en evolución) conservan «Revisa y confirma».
          sinRevision={(a) => egresoSinRevision(contexto.estado, inicial, a)}
          textoConfirmar={textoConfirmarEgreso}
          sobrio={(a) => a.tipo === "defuncion"}
          debajoDelPrimero={
            contexto.estado !== "alta_demorada" ? (
              <Link
                href={`/censo/${p.estanciaId}/alta-demorada`}
                replace
                className="mx-auto min-h-11 px-3 py-3 text-subencabezado font-semibold text-acento"
              >
                ¿No puede irse aún?
              </Link>
            ) : null
          }
          abajoDelResumen={(a) => (
            <>
              {a.tipo === "alta_voluntaria" ? <FotoFormato estanciaId={p.estanciaId} /> : null}
              <p className="mx-1.5 mt-4 text-pie text-texto-secundario">
                {a.tipo === "defuncion"
                  ? "Sale del censo y cuenta como egreso por defunción."
                  : "Sale del censo y cuenta como egreso."}{" "}
                Se puede regresar hasta el corte de las 07:00; después, solo el jefe.
              </p>
            </>
          )}
          alGuardar={async (a) => {
            const plan = planEgreso(a, ctx);
            const r = await egresarAccion(p.estanciaId, plan);
            if (r.ok) {
              const defuncion = plan.tipo === "defuncion";
              if (!r.valor.egresado || !egresaDeVerdad(plan))
                listo({
                  titulo: "Alta demorada · sin ambulancia",
                  excluir: ["egresar"],
                  detalle: `${p.nombre} sigue en piso${plan.ambulancia === "no_solicitada" ? "; quedó «Solicitar ambulancia»" : ""}. Cuenta días-cama perdidos.`,
                  icono: "pausa",
                  color: "naranja",
                  deshacer:
                    contexto.estado !== "alta_demorada"
                      ? {
                          hacer: async () =>
                            errorDe(
                              await volverAEstadoAccion(
                                p.estanciaId,
                                contexto.estado,
                                p.estadoMotivo,
                              ),
                            ),
                        }
                      : null,
                  textoDeshecho: `Sigue en ${ETIQUETA_ESTADO[contexto.estado].toLowerCase()}`,
                });
              else
                listo({
                  titulo: defuncion
                    ? "Defunción registrada"
                    : `Egresado · ${textoConfirmarEgreso(a).replace("Egresar · ", "")}`,
                  detalle: [
                    p.nombre,
                    // La cama que se libera es justo lo que el piso necesita saber.
                    p.cama && !p.camaAjena ? `cama ${p.cama} libre` : null,
                    plan.destino ? `a ${plan.destino}` : null,
                    // La hora real, si se registró después (queda marcado en la base).
                    r.valor.registradoDespues && r.valor.egresoEn
                      ? `${defuncion ? "a las" : "egresó"} ${textoHoraEgreso(r.valor.egresoEn, ctx.ahora)} · registrado después`
                      : null,
                  ]
                    .filter(Boolean)
                    .join(" · "),
                  icono: defuncion ? "documento" : "puerta",
                  color: defuncion ? "gris" : "verde",
                  excluir: ["egresar"],
                  deshacer: {
                    hacer: async () => errorDe(await deshacerEgresoAccion(p.estanciaId)),
                  },
                  textoDeshecho: "Sigue en el censo",
                });
            }
            return aGuardado(r);
          }}
          alSalir={salir}
        />
      )}
    />
  );
}

// ── Alta demorada (un toque) ───────────────────────────────────────────────────
export function EmbudoAltaDemorada({ p }: { p: PacienteSalida }) {
  const borrador = useBorradorSalida(p, "alta-demorada", "Alta demorada");
  return (
    <ConHecho
      estanciaId={p.estanciaId}
      render={(listo, salir) => (
        <EmbudoPasos
          borrador={borrador}
          titulo={() => "Alta demorada"}
          resuelto={<Resuelto p={p} />}
          pasos={pasosAltaDemorada}
          unaPregunta
          alGuardar={async (a) => {
            const causa = valor(a, "causa") ?? "";
            const r = await altaDemoradaAccion(p.estanciaId, causa);
            if (r.ok)
              listo({
                titulo: "Alta demorada",
                detalle: `${p.nombre} · ${causa.toLowerCase()}`,
                icono: "pausa",
                color: "naranja",
                deshacer:
                  p.estado !== "alta_demorada"
                    ? {
                        hacer: async () =>
                          errorDe(
                            await volverAEstadoAccion(p.estanciaId, p.estado, p.estadoMotivo),
                          ),
                      }
                    : null,
                textoDeshecho: `Sigue en ${ETIQUETA_ESTADO[p.estado].toLowerCase()}`,
              });
            return aGuardado(r);
          }}
          alSalir={salir}
        />
      )}
    />
  );
}

// ── Cambiar estado a mano (un toque; motivo donde la base lo pide) ─────────────
const COLOR_ESTADO: Partial<Record<EstadoEstancia, ColorSistema>> = {
  en_evolucion: "naranja",
  alta_demorada: "naranja",
  prealta: "turquesa",
  listo_para_alta: "verde",
};

export function EmbudoEstado({ p }: { p: PacienteSalida }) {
  const borrador = useBorradorSalida(p, "estado", "Cambiar estado");
  const pasos = useCallback((a: Respuestas) => pasosEstado(a, p.estado), [p.estado]);
  return (
    <ConHecho
      estanciaId={p.estanciaId}
      render={(listo, salir) => (
        <EmbudoPasos
          borrador={borrador}
          titulo={() => "Cambiar estado"}
          resuelto={<Resuelto p={p} />}
          pasos={pasos}
          unaPregunta
          alGuardar={async (a) => {
            const plan = planEstado(a);
            const r = await cambiarEstadoAccion(p.estanciaId, plan.estado, plan.motivo);
            if (r.ok) {
              const quedo = r.valor.estado;
              listo({
                titulo: ETIQUETA_ESTADO[quedo],
                detalle: `${p.nombre}${plan.motivo ? ` · ${plan.motivo.toLowerCase()}` : ""} · antes: ${ETIQUETA_ESTADO[p.estado].toLowerCase()}`,
                icono: quedo === "alta_demorada" ? "pausa" : "cheque",
                color: COLOR_ESTADO[quedo] ?? "azul",
                deshacer:
                  quedo !== p.estado
                    ? {
                        hacer: async () =>
                          errorDe(
                            await volverAEstadoAccion(p.estanciaId, p.estado, p.estadoMotivo),
                          ),
                      }
                    : null,
                textoDeshecho: `Sigue en ${ETIQUETA_ESTADO[p.estado].toLowerCase()}`,
              });
            }
            return aGuardado(r);
          }}
          alSalir={salir}
        />
      )}
    />
  );
}

// ── Actualizar hoy (un toque + nota opcional) ──────────────────────────────────
export function EmbudoActualizar({
  p,
  aCargoDeOtro,
}: {
  p: PacienteSalida;
  aCargoDeOtro: string | null;
}) {
  const borrador = useBorradorSalida(p, "actualizar", "Actualizar hoy");
  const router = useRouter();
  const [nota, setNota] = useState("");
  const clave = useRef(nuevaClave());
  const pasos = useCallback(
    () => pasosActualizar(aCargoDeOtro, p.estadoMotivo),
    [aCargoDeOtro, p.estadoMotivo],
  );
  return (
    <ConHecho
      estanciaId={p.estanciaId}
      render={(listo, salir) => (
        <EmbudoPasos
          borrador={borrador}
          titulo={() => "Actualizar hoy"}
          resuelto={<Resuelto p={p} />}
          pasos={pasos}
          unaPregunta
          arribaDeOpciones={
            <CampoEmbudo
              etiqueta="Nota (opcional)"
              etiquetaVisible
              valor={nota}
              alCambiar={setNota}
              placeholder="p. ej. afebril, tolera la vía oral"
              nombreCampo="nota-actualizacion"
              style={{ fontSize: 17 }}
            />
          }
          alGuardar={async (a, o) => {
            const v = (o?.valor ?? a.u) as ValorActualizacion;
            if (v === "regresa_ortopedia") {
              // Regresar pide la cama: su propio embudo (la nota escrita aquí no se pierde
              // porque no se ha guardado nada; se vuelve a escribir si hace falta).
              router.replace(`/censo/${p.estanciaId}/regresa`);
              return { ok: true };
            }
            const r = await actualizarHoyAccion(p.estanciaId, v, nota, clave.current);
            if (r.ok)
              listo({
                titulo: `Actualizado · ${ETIQUETA_VALOR_ACTUALIZACION[v]}`,
                detalle: [p.nombre, nota.trim()].filter(Boolean).join(" · "),
                excluir: ["actualizar_hoy"],
                // «Ya puede irse» se deshace regresando el estado (como antes); lo demás, anulando
                // la actualización en la base (0340: queda anulada con quién y cuándo).
                deshacer:
                  v === "puede_irse"
                    ? r.valor.estado === "listo_para_alta"
                      ? {
                          hacer: async () =>
                            errorDe(
                              await volverAEstadoAccion(p.estanciaId, p.estado, p.estadoMotivo),
                            ),
                        }
                      : null
                    : {
                        hacer: async () =>
                          errorDe(
                            await anularActualizacionAccion(p.estanciaId, r.valor.actualizacionId),
                          ),
                      },
                textoDeshecho:
                  v === "puede_irse" ? "Sigue en evolución" : "Se deshizo: falta la de hoy",
              });
            return aGuardado(r);
          }}
          alSalir={salir}
        />
      )}
    />
  );
}

// ── Marcar grave (con motivo) ──────────────────────────────────────────────────
export function EmbudoGrave({
  p,
  motivoActual,
}: {
  p: PacienteSalida;
  motivoActual: string | null;
}) {
  const borrador = useBorradorSalida(p, "grave", "Marcar grave");
  const pasos = useCallback(
    (a: Respuestas) =>
      pasosGrave(a).map((x, i) =>
        i === 0 && motivoActual
          ? { ...x, ayuda: `Ahora: ${motivoActual}. Elige el motivo nuevo.` }
          : x,
      ),
    [motivoActual],
  );
  return (
    <ConHecho
      estanciaId={p.estanciaId}
      render={(listo, salir) => (
        <EmbudoPasos
          borrador={borrador}
          titulo={() => (motivoActual ? "Motivo de gravedad" : "Marcar grave")}
          resuelto={<Resuelto p={p} />}
          iconoResuelto="atencion"
          pasos={pasos}
          unaPregunta
          alGuardar={async (a) => {
            const m = valor(a, "gm") ?? "";
            const r = await marcarGraveSalidaAccion(p.estanciaId, true, m);
            if (r.ok)
              listo({
                titulo: "Marcado grave",
                detalle: `${p.nombre} · ${m}`,
                icono: "atencion",
                color: "rojo",
                deshacer: motivoActual
                  ? null
                  : {
                      hacer: async () =>
                        errorDe(await marcarGraveSalidaAccion(p.estanciaId, false)),
                    },
                textoDeshecho: "Ya no está grave",
              });
            return aGuardado(r);
          }}
          alSalir={salir}
        />
      )}
    />
  );
}

// ── Cambio de cama ─────────────────────────────────────────────────────────────
export function EmbudoCama({
  p,
  libres,
  apartadas = [],
}: {
  p: PacienteSalida;
  libres: string[];
  /** Camas apartadas por una salida de la unidad: "Liberar y usar" (0191). */
  apartadas?: readonly CamaApartada[];
}) {
  const borrador = useBorradorSalida(p, "cama", "Cambio de cama");
  const ahora = p.camaAjena ? (p.cama ?? "sin cama") : (p.cama ?? "en espera");
  const pasos = useCallback(
    (a: Respuestas) => pasosCama(a, p.camaAjena ? [] : libres, ahora, p.camaAjena),
    [libres, ahora, p.camaAjena],
  );
  return (
    <ConHecho
      estanciaId={p.estanciaId}
      render={(listo, salir) => (
        <EmbudoPasos
          borrador={borrador}
          titulo={() => "Cambio de cama"}
          resuelto={<Resuelto p={p} />}
          iconoResuelto="cama"
          pasos={pasos}
          unaPregunta
          debajoDelPrimero={
            p.camaAjena ? null : (
              <CamasApartadas
                apartadas={apartadas}
                alUsar={async (c) => {
                  // Primero se libera (queda registrado quién), luego se usa: la cama única la valida.
                  const l = await liberarCamaFueraAccion(c.estanciaId, nuevaClave());
                  if (!l.ok) return l.error;
                  const r = await cambiarCamaAccion(p.estanciaId, c.cama);
                  if (!r.ok) return r.error;
                  listo({
                    titulo: `Cama ${c.cama}`,
                    detalle: `${p.nombre} · antes ${p.cama ?? "en espera"} · era de ${c.nombre}, que sigue fuera, sin cama`,
                    icono: "cama",
                    color: "azul",
                    deshacer: {
                      hacer: async () => errorDe(await cambiarCamaAccion(p.estanciaId, p.cama)),
                    },
                    textoDeshecho: p.cama
                      ? `Sigue en la cama ${p.cama}`
                      : "Sigue en espera de cama",
                  });
                  return null;
                }}
              />
            )
          }
          alGuardar={async (a, o) => {
            const cama =
              o?.valor === "__espera" ? null : o && o.valor !== OTRA ? o.valor : camaElegida(a);
            const r = await cambiarCamaAccion(p.estanciaId, cama);
            if (r.ok)
              listo({
                titulo: r.valor.cama
                  ? `Cama ${r.valor.cama}`
                  : p.camaAjena
                    ? "Sin cama · pendiente de anotarla"
                    : "En espera de cama",
                detalle:
                  p.espera && r.valor.cama
                    ? `${p.nombre} · esperó ${tiempoEsperaDe(p.espera)} en ${p.espera.lugar}`
                    : `${p.nombre} · antes ${p.cama ?? "en espera"}`,
                icono: "cama",
                color: "azul",
                deshacer: {
                  hacer: async () => errorDe(await cambiarCamaAccion(p.estanciaId, p.cama)),
                },
                textoDeshecho: p.cama ? `Sigue en la cama ${p.cama}` : "Sigue en espera de cama",
              });
            return aGuardado(r);
          }}
          alSalir={salir}
        />
      )}
    />
  );
}

// ── Traslado a otra unidad ───────────────────────────────────────────────────────
export function EmbudoTercerNivel({
  p,
  unidades,
}: {
  p: PacienteSalida;
  /** Lista de unidades de destino que teclea el jefe (más "Otra"). */
  unidades: readonly string[];
}) {
  const borrador = useBorradorSalida(p, "tercer-nivel", "Traslado a otra unidad");
  const ahora = useMemo(() => new Date(), []);
  const pasos = useCallback(
    (a: Respuestas) => pasosTercerNivel(a, ahora, "", undefined, unidades),
    [ahora, unidades],
  );
  return (
    <ConHecho
      estanciaId={p.estanciaId}
      render={(listo, salir) => (
        <EmbudoPasos
          borrador={borrador}
          titulo={() => "Traslado a otra unidad"}
          resuelto={<Resuelto p={p} />}
          iconoResuelto="ambulancia"
          pasos={pasos}
          textoConfirmar={() => "Registrar traslado"}
          abajoDelResumen={(a) => (
            <>
              <EstadoResumen
                color="amarillo"
                titulo="Queda en evolución · traslado a otra unidad"
                detalle="Con su indicador en el censo y en la entrega de guardia."
              />
              {!a.tfo || a.tfo === "__despues" ? (
                <PendientesResumen pendientes={[{ texto: "Capturar folio del traslado" }]} />
              ) : null}
            </>
          )}
          alGuardar={async (a) => {
            const r = await tercerNivelAccion(
              p.estanciaId,
              planTercerNivel(a),
              p.estado !== "en_evolucion",
            );
            if (r.ok)
              listo({
                titulo: "Traslado a otra unidad",
                detalle: [
                  p.nombre,
                  destinoElegido(a),
                  `${
                    pasosTercerNivel(a, ahora)
                      .find((x) => x.id === "tf")
                      ?.formato?.(a.tf ?? "", a) ?? ""
                  } ${valor(a, "th") ?? ""}`.trim(),
                ]
                  .filter(Boolean)
                  .join(" · "),
                icono: "ambulancia",
                color: "naranja",
                deshacer: {
                  etiqueta: "Cancelar el traslado",
                  hacer: async () => {
                    const e = errorDe(await cancelarTercerNivelAccion(p.estanciaId));
                    if (e || p.estado === "en_evolucion") return e;
                    return errorDe(
                      await volverAEstadoAccion(p.estanciaId, p.estado, p.estadoMotivo),
                    );
                  },
                },
                textoDeshecho: "Traslado cancelado",
              });
            return aGuardado(r);
          }}
          alSalir={salir}
        />
      )}
    />
  );
}

// ── Pasa a otro servicio / manejo conjunto ─────────────────────────────────────
export function EmbudoOtroServicio({
  p,
  servicios,
}: {
  p: PacienteSalida;
  /** Catálogo de interconsultas del servicio (vacío: los de fábrica). */
  servicios: readonly string[];
}) {
  const borrador = useBorradorSalida(p, "otro-servicio", "Pasa a otro servicio");
  const ctx = useMemo<ContextoOtroServicio>(
    () => ({ servicios, camaActual: p.cama, camaAjena: p.camaAjena }),
    [servicios, p.cama, p.camaAjena],
  );
  const pasos = useCallback((a: Respuestas) => pasosOtroServicio(a, "", undefined, ctx), [ctx]);
  return (
    <ConHecho
      estanciaId={p.estanciaId}
      render={(listo, salir) => (
        <EmbudoPasos
          borrador={borrador}
          titulo={() => "Pasa a otro servicio"}
          resuelto={<Resuelto p={p} />}
          iconoResuelto="edificio"
          pasos={pasos}
          textoConfirmar={(a) => `Pasar a ${valor(a, "os") ?? "otro servicio"}`}
          abajoDelResumen={(a) => {
            const libre = liberaCama(a, ctx);
            return (
              <>
                <EstadoResumen
                  color="amarillo"
                  titulo={`Queda a cargo de ${valor(a, "os") ?? "otro servicio"} · en evolución`}
                  detalle="Cada día pedirá «Actualizar hoy»: qué pasó y qué dijo el otro servicio."
                />
                {libre ? (
                  <EstadoResumen
                    color="verde"
                    titulo={`La cama ${libre} de Ortopedia queda libre`}
                    detalle="Deja de contar en la ocupación; puede ingresar otro paciente."
                  />
                ) : null}
              </>
            );
          }}
          alGuardar={async (a) => {
            const plan = planOtroServicio(a);
            const r = await otroServicioAccion(p.estanciaId, plan);
            if (r.ok)
              listo({
                titulo: `Pasa a ${valor(a, "os")}`,
                detalle: [
                  p.nombre,
                  (valor(a, "om") ?? "").toLowerCase(),
                  plan.conserva
                    ? p.cama
                      ? `sigue en ${p.cama}`
                      : null
                    : plan.cama
                      ? `cama ${plan.cama}`
                      : "sin cama anotada",
                  r.valor.camaLiberada ? `la ${r.valor.camaLiberada} queda libre` : null,
                ]
                  .filter(Boolean)
                  .join(" · "),
                icono: "edificio",
                color: "morado",
                deshacer: {
                  hacer: async () =>
                    errorDe(await deshacerCambioServicioAccion(p.estanciaId, r.valor.cambioId)),
                },
                textoDeshecho: p.cama ? `Sigue en la cama ${p.cama}` : "Sigue como estaba",
              });
            return aGuardado(r);
          }}
          alSalir={salir}
        />
      )}
    />
  );
}

// ── Regresa a Ortopedia (con cama) ─────────────────────────────────────────────
export function EmbudoRegresa({
  p,
  libres,
  servicio,
}: {
  p: PacienteSalida;
  libres: string[];
  /** Servicio que lo tenía (para la ayuda). */
  servicio: string | null;
}) {
  const borrador = useBorradorSalida(p, "regresa", "Regresa a Ortopedia");
  const clave = useRef(nuevaClave());
  const pasos = useCallback(
    (a: Respuestas) => pasosRegresa(a, libres, { cama: p.cama, camaAjena: p.camaAjena, servicio }),
    [libres, p.cama, p.camaAjena, servicio],
  );
  return (
    <ConHecho
      estanciaId={p.estanciaId}
      render={(listo, salir) => (
        <EmbudoPasos
          borrador={borrador}
          titulo={() => "Regresa a Ortopedia"}
          resuelto={<Resuelto p={p} />}
          iconoResuelto="cama"
          pasos={pasos}
          unaPregunta
          alGuardar={async (a, o) => {
            const destino = camaDeRegreso(a, o);
            const r = await regresaAccion(p.estanciaId, destino, clave.current);
            if (r.ok)
              listo({
                titulo: "Regresa a Ortopedia",
                detalle: [
                  p.nombre,
                  destino.misma
                    ? `se queda en la ${p.cama}`
                    : r.valor.cama
                      ? `cama ${r.valor.cama}`
                      : "en espera de cama",
                ].join(" · "),
                icono: "cama",
                color: "azul",
                deshacer: {
                  hacer: async () =>
                    errorDe(await deshacerCambioServicioAccion(p.estanciaId, r.valor.cambioId)),
                },
                textoDeshecho: servicio ? `Sigue con ${servicio}` : "Sigue en otro servicio",
              });
            return aGuardado(r);
          }}
          alSalir={salir}
        />
      )}
    />
  );
}

// ── ¿Va a requerir cirugía? (pregunta pendiente) ───────────────────────────────
export function EmbudoRequiereCirugia({ p }: { p: PacienteSalida }) {
  const borrador = useBorradorSalida(p, "requiere-cirugia", "¿Va a requerir cirugía?");
  const pasos = useCallback(() => pasosRequiereCirugia(), []);
  return (
    <ConHecho
      estanciaId={p.estanciaId}
      render={(listo, salir) => (
        <EmbudoPasos
          borrador={borrador}
          titulo={() => "¿Va a requerir cirugía?"}
          resuelto={<Resuelto p={p} />}
          iconoResuelto="tijeras"
          pasos={pasos}
          unaPregunta
          alGuardar={async (a, o) => {
            const si = (o?.valor ?? a.r) === "si";
            const r = await responderCirugiaAccion(p.estanciaId, si);
            if (r.ok)
              listo({
                titulo: si ? "Entra al protocolo prequirúrgico" : "Seguimiento diario",
                detalle: si
                  ? `${p.nombre} · laboratorios, ECG, radiografías y valoraciones quedan pendientes`
                  : `${p.nombre} · sin protocolo; pedirá la actualización diaria`,
                icono: si ? "tijeras" : "actividad",
                color: si ? "azul" : "gris",
              });
            return aGuardado(r);
          }}
          alSalir={salir}
        />
      )}
    />
  );
}
