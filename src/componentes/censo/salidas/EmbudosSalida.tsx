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
import { useReloj } from "@/componentes/RelojDelHospital";
import {
  CampoEmbudo,
  EstadoResumen,
  PendientesResumen,
  TarjetaNota,
  useVisto,
} from "@/componentes/ui";
import {
  camaDelChoque,
  camaVistaValida,
  camaQuePerdio,
  ETIQUETA_ESTADO,
  estadoGuardado,
  ETIQUETA_VALOR_ACTUALIZACION,
  tiempoEsperaDe,
  rutaPasaASuCargo,
  textoEgresoCambioServicio,
  textoCamaVista,
  type CamaVista,
  type EstadoVisto,
  type GraveVisto,
  type LoVistoDeCama,
  type LoVistoDeEstado,
  type LoVistoDeGrave,
  type LoVistoDeCirugiaYMaterial,
  type CirugiaYMaterialVistos,
  cambioLoVisto,
  escribirDatoDeCama,
  estadoVistoValido,
  graveVistoValido,
  cirugiaYMaterialVistosValidos,
  type EstadoVisible,
  escribirMotivo,
  motivoQueSeManda,
  motivoTrasAviso,
  motivoYaVisto,
  type MotivoEscrito,
  type MotivoPorCorregir,
  type ValorActualizacion,
} from "@/lib/dominio/censo";
import {
  actualizarHoyAccion,
  dejarEnAltaDemoradaAccion,
  anularActualizacionAccion,
  deshacerCamaAccion,
  ponerCamaAccion,
  usarCamaApartadaAccion,
  cancelarTercerNivelAccion,
  deshacerSinOperarseAccion,
  deshacerEseEgresoAccion,
  egresarAccion,
  registrarSalidaDelOperadoAccion,
  marcarGraveSalidaAccion,
  deshacerCambioServicioAccion,
  otroServicioAccion,
  regresaAccion,
  contestarCirugiaAccion,
  registrarTrasladoAccion,
  regresarEstadoAccion,
  type RespuestaSalida,
} from "@/app/(personal)/censo/[estancia]/acciones-salidas";
import { CamasApartadas, type FalloDeCama } from "./CamasApartadas";
import {
  deshacerEnCondicionesAccion,
  yaEnCondicionesAccion,
} from "@/app/(personal)/_piso/acciones-ciclo";
import { ESPERA_TRASLADO, YA_ESTABA_EGRESADO } from "@/lib/dominio/censo/salidas";
import type { SalidaOperado } from "@/lib/dominio/censo/tipos";
import type { CamaApartada } from "./camas-apartadas";
import {
  codigoDe,
  EmbudoPasos,
  useGuardarAparte,
  type ChoqueDelEmbudo,
  type ResultadoGuardado,
} from "./EmbudoPasos";
import type { PreguntaDeChoque } from "@/componentes/censo/TarjetaDeChoque";
import { clavesDeGuardado, vistoTrasChoque, type Choque } from "@/lib/dominio/guardado";
import { FotoFormato } from "./FotoFormato";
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
  egresoPorMotivo,
  egresoPrecargado,
  egresoSinRevision,
  pasosActualizar,
  VER_PENDIENTES,
  EN_CONDICIONES,
  pasosAltaDemorada,
  pasosCama,
  pasosEgreso,
  pasosGrave,
  pasoCargoOtroServicio,
  pasosOtroServicio,
  pasosSalida,
  pasosTercerNivel,
  planEgreso,
  notaPrioritarioAlEgreso,
  planOtroServicio,
  planSalida,
  planTercerNivel,
  textoConfirmarEgreso,
  textoGuardarSalida,
  textoHoraEgreso,
  textoRespuesta,
  valor,
  type MotivoSinCirugia,
  type ContextoEgreso,
  type ContextoOtroServicio,
  type ContextoSalida,
  type Respuestas,
} from "./flujo-salidas";
import { noSabemos } from "@/lib/navegacion/acciones";

/** Lo mínimo del paciente que ven todos los embudos (línea de lo ya resuelto). */
export interface PacienteSalida {
  estanciaId: string;
  nombre: string;
  cama: string | null;
  /** La cama es de otro servicio (0151). */
  camaAjena: boolean;
  /** Con quién tiene anotada la misma cama (1376): se corrige cambiando de cama a uno. */
  comparteCama?: string | null;
  /** Fuera de la unidad sin cama (0191): la cama que se liberó, o "" si no tenía. */
  fueraSinCama?: string | null;
  /** Espera cama (0193, 0410): «en urgencias (Pasillo 1)», «en recuperación» y desde cuándo. */
  espera?: { lugar: string; desde: string; aproximada?: boolean | null } | null;
  diagnostico: string;
  /** El que se ve (puede ser «Completar protocolo»). */
  estado: EstadoVisible;
  estadoMotivo: string | null;
  /** El motivo escrito, para corregirlo en «Actualizar hoy» (1431); null si no hay. */
  motivo?: MotivoPorCorregir | null;
  /** Los que guarda la base, no los que se ven: con ellos se compara al guardar (1419). */
  estadoVisto: EstadoVisto;
  graveVisto: GraveVisto;
  /** Espacio de borradores de quien captura (`salidas:<persona>`). */
  espacio: string;
  /**
   * Protocolo prequirúrgico abierto y sin operarse (0421): para irse pide antes por qué se va sin
   * operarse (la base lo exige igual).
   */
  protocoloPendiente?: boolean;
  /**
   * Una revaloración espera a que mejore (pendiente «en condiciones» abierto): «Actualizar hoy»
   * ofrece «Ya está en condiciones de revalorar». El texto dice qué pasa al elegirla.
   */
  esperaCondiciones?: string | null;
  /**
   * Pendientes vivos que no son del protocolo, en texto (Ángel, 4 dic): con alguno, «Ya puede
   * irse» avisa «Este paciente todavía tiene pendientes» y los muestra en lugar de guardarse.
   */
  pendientesVivos?: readonly string[];
}

/** Quién es y dónde está: lo que dice la línea de arriba del embudo. */
export type IdentidadSalida = Pick<
  PacienteSalida,
  "estanciaId" | "nombre" | "cama" | "camaAjena" | "fueraSinCama" | "espera" | "diagnostico"
>;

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

export function Resuelto({ p }: { p: IdentidadSalida }) {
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
              ? `espera cama ${p.espera.lugar}`
              : "espera cama"}{" "}
      · {p.diagnostico}
    </>
  );
}

export const aGuardado = (r: RespuestaSalida<unknown>): ResultadoGuardado =>
  r.ok
    ? { ok: true }
    : {
        ok: false,
        codigo: r.codigo,
        error: r.error,
        cambio: cambioLoVisto(r.choque),
        yaSalio: r.error.startsWith(YA_ESTABA_EGRESADO),
      };
export const choqueDe = (r: RespuestaSalida<unknown>): Choque | null =>
  r.ok ? null : (r.choque ?? null);
/** Lo mismo, con lo que se pregunta si otra persona cambió antes lo mismo (1419). */
export const conChoque = (
  r: RespuestaSalida<unknown>,
  preguntar: (choque: Choque) => ChoqueDelEmbudo,
): ResultadoGuardado =>
  r.ok
    ? { ok: true }
    : {
        ok: false,
        codigo: r.codigo,
        error: r.error,
        ...(r.choque ? { choque: preguntar(r.choque) } : {}),
      };
export const errorDe = (r: RespuestaSalida<unknown>) => (r.ok ? null : r.error);

/** «Deshacer» que protege (1419): null si se deshizo; el error; o lo que alguien puso después, para su tarjeta. */
export const alDeshacer = (
  r: RespuestaSalida<unknown>,
  paciente: string,
  tuyo: string,
): string | null | PreguntaDeChoque =>
  r.ok
    ? null
    : r.choque
      ? { choque: r.choque, paciente, tuyo, deshacer: true, elegir: null }
      : r.error;

/**
 * Un dato como se veía al abrir el embudo (1419); va también en el borrador. `alDia()`: tras un rechazo que no se elige en la
 * tarjeta, la hoja sigue a la pantalla, para volver a elegir con lo que hay.
 */
export function useVistoDelEmbudo<T extends object>(
  estanciaId: string,
  ahora: T,
  valido: (x: unknown) => T | null,
) {
  const router = useRouter();
  const [sigue, setSigue] = useState(false);
  const { visto, clave, soltarClave, guardado } = useVisto<T>(
    sigue ? `${estanciaId}:${JSON.stringify(ahora)}` : estanciaId,
    ahora,
  );
  return {
    visto,
    clave,
    enBorrador: {
      valor: visto,
      ahora,
      alDia: () => void guardado(ahora),
      retomar: (x: unknown) => {
        const v = valido(x);
        if (v) guardado(v);
      },
    },
    /** Lo que se elige en la tarjeta es otro guardado, aunque se mande lo mismo (1367). */
    soltarClave,
    alDia: () => {
      soltarClave();
      setSigue(true);
      router.refresh();
    },
  };
}

export const useCamaVista = (p: PacienteSalida) =>
  useVistoDelEmbudo<{ cama: CamaVista }>(
    p.estanciaId,
    { cama: { cama: p.cama, ajena: p.camaAjena } },
    camaVistaValida,
  );

const useEstadoVisto = (p: PacienteSalida) =>
  useVistoDelEmbudo<{ estado: EstadoVisto }>(
    p.estanciaId,
    { estado: p.estadoVisto },
    estadoVistoValido,
  );

/** Otra persona ya le cambió el estado: se deja o se pone el que se eligió. */
function preguntarEstado(
  p: PacienteSalida,
  choque: Choque,
  visto: LoVistoDeEstado,
  tuyo: string,
  textoPoner: string,
  poner: (nuevo: LoVistoDeEstado) => Promise<ResultadoGuardado>,
  dejar?: { texto: string; hacer: () => Promise<ResultadoGuardado> },
): ChoqueDelEmbudo {
  const comun = { choque, paciente: p.nombre, tuyo };
  if (choque.tipo === "egresado") return { ...comun, elegir: null };
  return {
    ...comun,
    elegir: {
      titulo: "Ya cambió su estado",
      alAbrir: `Al abrir decía ${escribirDatoDeCama("estado", visto.estado)}`,
      textoDejar: dejar?.texto ?? "Dejarlo como está",
      dejar: dejar?.hacer,
      textoPoner,
      poner: () => poner(vistoTrasChoque(visto, choque)),
    },
  };
}

/** Otra persona ya contestó si requiere cirugía o material, o le cambió el estado (1474). */
export function preguntarProtocolo(
  paciente: string,
  choque: Choque,
  visto: LoVistoDeCirugiaYMaterial,
  tuyo: string,
  textoPoner: string,
  poner: (nuevo: LoVistoDeCirugiaYMaterial) => Promise<ResultadoGuardado>,
): ChoqueDelEmbudo {
  const comun = { choque, paciente, tuyo };
  if (choque.tipo === "egresado") return { ...comun, elegir: null };
  const datos = choque.datos.map((x) => x.dato);
  return {
    ...comun,
    elegir: {
      titulo: datos.includes("cirugia")
        ? "Ya contestaron si requiere cirugía"
        : datos.includes("material")
          ? "Ya contestaron si requiere material"
          : "Ya cambió su estado",
      alAbrir: `Al abrir decía ${datos
        .map((x) => escribirDatoDeCama(x, visto[x as keyof CirugiaYMaterialVistos]))
        .join(" · ")}`,
      textoDejar: "Dejarlo como está",
      textoPoner,
      poner: () => poner(vistoTrasChoque(visto, choque)),
    },
  };
}

/** «Deshacer» un cambio de estado: solo si sigue como lo dejó quien lo puso. */
async function regresarEstado(
  p: PacienteSalida,
  dejo: EstadoVisto,
): Promise<string | null | PreguntaDeChoque> {
  return alDeshacer(
    await regresarEstadoAccion(p.estanciaId, {
      a: { estado: estadoGuardado(p.estado), motivo: p.estadoMotivo },
      dejo,
    }).catch(noSabemos),
    p.nombre,
    escribirDatoDeCama("estado", dejo),
  );
}

/**
 * Candado de alta (0421) · «Alta voluntaria» o «Traslado» como motivo de irse sin operarse: sigue al embudo de egreso con ese
 * tipo ya elegido. El protocolo se cierra al egresar, en el mismo guardado; si no egresa, no cambia nada (1376).
 */
function alEgresoSinOperarse(
  p: PacienteSalida,
  motivo: "alta_voluntaria" | "traslado",
  ir: (ruta: string) => void,
): ResultadoGuardado {
  ir(`/censo/${p.estanciaId}/egreso?tipo=${motivo}`);
  return { ok: true };
}

/** Tras deshacer un cambio de servicio o un egreso: si su cama ya es de otro, queda en espera y se dice (1376). */
const textoSinSuCama = (perdida: string) =>
  `Sigue en el censo, sin cama: la ${perdida} ya la ocupa otro paciente`;

/**
 * «Deshacer» de una acción que antes cerró el protocolo por «se va sin operarse» (0421): primero
 * deshace la acción (regresa su estado) y luego reabre el protocolo.
 */
async function deshacerConSinCirugia(
  p: PacienteSalida,
  sinCirugia: MotivoSinCirugia | null,
  deshacerAccion: () => Promise<string | null | PreguntaDeChoque>,
): Promise<string | null | PreguntaDeChoque> {
  const e = await deshacerAccion();
  if (e || !sinCirugia) return e;
  return errorDe(await deshacerSinOperarseAccion(p.estanciaId).catch(noSabemos));
}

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
const TEXTO_SALIDA: Record<SalidaOperado, string> = {
  alta: "Alta",
  prealta: "Prealta",
  en_evolucion: "En evolución",
};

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
  const reloj = useReloj();
  const v = useVistoDelEmbudo<{ grave: GraveVisto }>(
    p.estanciaId,
    { grave: p.graveVisto },
    graveVistoValido,
  );
  const ctx = useMemo(
    () => ({ ...contexto, ahora: reloj.ahora(), zona: reloj.zona }),
    [contexto, reloj],
  );
  const pasos = useCallback((a: Respuestas) => pasosSalida(a, ctx), [ctx]);
  return (
    <ConHecho
      estanciaId={p.estanciaId}
      render={(listo, salir) => (
        <EmbudoPasos
          borrador={borrador}
          visto={v.enBorrador}
          revisa={["estado"]}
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
          alGuardar={async (a, _, loVisto) => {
            const guardar = async (
              ops: ReturnType<typeof planSalida>,
              visto: LoVistoDeGrave,
            ): Promise<ResultadoGuardado> => {
              const r = await registrarSalidaDelOperadoAccion(p.estanciaId, cirugiaId, ops, {
                visto,
                loVisto,
                clave: v.clave(ops),
              }).catch(noSabemos);
              // Otra persona le cambió el estado: no se guardó nada; se ve lo de ahora y se vuelve a tocar (1473).
              const sinVer = aGuardado(r);
              if (!sinVer.ok && sinVer.cambio) return sinVer;
              if (!r.ok)
                return conChoque(r, (choque) => {
                  const grave = ops.find((o) => o.tipo === "grave");
                  const salida = ops.find((o) => o.tipo === "salida");
                  const comun = {
                    choque,
                    paciente: p.nombre,
                    tuyo: grave
                      ? `Grave: ${grave.motivo}`
                      : [TEXTO_SALIDA[a.salida as SalidaOperado], salida?.motivo]
                          .filter(Boolean)
                          .join(": "),
                  };
                  if (choque.tipo === "egresado") return { ...comun, elegir: null };
                  return {
                    ...comun,
                    elegir: {
                      titulo: "Ya cambiaron si está grave",
                      alAbrir: `Al abrir decía ${escribirDatoDeCama("grave", visto.grave)}`,
                      textoDejar: "Dejar lo que ya dice",
                      dejar: () =>
                        guardar(
                          ops.filter((o) => o !== grave),
                          visto,
                        ),
                      textoPoner: `Poner «${grave?.motivo ?? "Grave"}»`,
                      poner: () => guardar(ops, vistoTrasChoque(visto, choque)),
                    },
                  };
                });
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
              return { ok: true };
            };
            return guardar(planSalida(a, ctx), v.visto);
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
  const router = useRouter();
  // La misma al reintentar: si otra persona ya lo regresó, no lo vuelve a sacar (1376).
  const clave = useRef(nuevaClave());
  const conPrioritario = contexto.pendientes.some((x) => x.prioritario);
  // Reloj del embudo: «Ahora» y «Hace 1 h» se cuentan desde que se abrió.
  const reloj = useReloj();
  const ctx = useMemo(
    () => ({ ...contexto, ahora: reloj.ahora(), zona: reloj.zona }),
    [contexto, reloj],
  );
  const inicial = useMemo(
    () => egresoPrecargado(contexto.estado, contexto.tipoInicial, contexto.servicioInicial),
    [contexto.estado, contexto.tipoInicial, contexto.servicioInicial],
  );
  const pasos = useCallback((a: Respuestas) => pasosEgreso(a, ctx, inicial), [ctx, inicial]);
  return (
    <ConHecho
      estanciaId={p.estanciaId}
      render={(listo, salir) => (
        <EmbudoPasos
          borrador={borrador}
          titulo={(a) =>
            a.tipo === "defuncion"
              ? "Egreso por defunción"
              : a.tipo === "cambio_servicio"
                ? "Pasa a otro servicio"
                : "Egreso"
          }
          resuelto={<Resuelto p={p} />}
          pasos={pasos}
          inicial={inicial}
          // Listo para alta (o alta demorada) que se va de alta: el último toque egresa y deja
          // «Deshacer» en la barra (la base lo deshace hasta el corte, 0215). Los demás egresos
          // (defunción, traslado, voluntaria, en evolución) conservan «Revisa y confirma».
          sinRevision={(a) => egresoSinRevision(contexto.estado, inicial, a)}
          // Uno por uno: la base no egresa con uno sin decidir, y dice cuál es. «Ya no aplican» se lleva todos: aquí se miran.
          loMiraLaBase={(a) => (a.pend === "uno_por_uno" ? ["pendientes"] : [])}
          textoConfirmar={textoConfirmarEgreso}
          sobrio={(a) => a.tipo === "defuncion"}
          debajoDelPrimero={
            contexto.estado !== "alta_demorada" && contexto.tipoInicial !== "cambio_servicio" ? (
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
                  : a.tipo === "cambio_servicio"
                    ? "Sale del censo de Ortopedia y cuenta como egreso por cambio de servicio; sigue en el hospital a cargo de ellos."
                    : "Sale del censo y cuenta como egreso."}
                {conPrioritario && notaPrioritarioAlEgreso(a.tipo)
                  ? ` Lo que el jefe marcó como prioritario se cierra como «${notaPrioritarioAlEgreso(a.tipo)}» y él lo ve.`
                  : null}{" "}
                Se puede regresar hasta el corte de las 07:00; después, solo el jefe.
              </p>
            </>
          )}
          alGuardar={async (a, _, loVisto) => {
            const plan = planEgreso(a, ctx);
            const r = await egresarAccion(p.estanciaId, plan, clave.current, loVisto).catch(
              noSabemos,
            );
            if (r.ok) {
              let perdida: string | null = null;
              const defuncion = plan.tipo === "defuncion";
              const cambio = plan.tipo === "cambio_servicio";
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
                          hacer: () =>
                            deshacerConSinCirugia(p, plan.sinCirugia ?? null, () =>
                              regresarEstado(p, {
                                estado: "alta_demorada",
                                motivo: "Sin ambulancia",
                              }),
                            ),
                        }
                      : null,
                  textoDeshecho: `Sigue en ${ETIQUETA_ESTADO[contexto.estado].toLowerCase()}`,
                });
              else
                listo({
                  titulo: defuncion
                    ? "Defunción registrada"
                    : cambio
                      ? `Egresado · ${textoEgresoCambioServicio(plan.destino ?? null, plan.cama)}`
                      : `Egresado · ${textoConfirmarEgreso(a).replace("Egresar · ", "")}`,
                  detalle: [
                    p.nombre,
                    // La cama que se libera es justo lo que el piso necesita saber (si se queda en
                    // ella con el otro servicio, deja de ser de Ortopedia igual).
                    p.cama && !p.camaAjena ? `cama ${p.cama} libre` : null,
                    plan.destino && !cambio ? `a ${plan.destino}` : null,
                    // La hora real, si se registró después (queda marcado en la base).
                    r.valor.registradoDespues && r.valor.egresoEn
                      ? `${defuncion ? "a las" : "egresó"} ${textoHoraEgreso(r.valor.egresoEn, reloj.ahora(), reloj.zona)} · registrado después`
                      : null,
                  ]
                    .filter(Boolean)
                    .join(" · "),
                  icono: defuncion ? "documento" : cambio ? "edificio" : "puerta",
                  color: defuncion ? "gris" : cambio ? "morado" : "verde",
                  excluir: ["egresar"],
                  deshacer: {
                    hacer: async () => {
                      const d = await deshacerEseEgresoAccion(p.estanciaId, {
                        egreso: r.valor.egreso,
                        desde: "aviso",
                      }).catch(noSabemos);
                      if (d.ok) perdida = camaQuePerdio(p, d.valor.cama);
                      return errorDe(d);
                    },
                  },
                  textoDeshecho: () => (perdida ? textoSinSuCama(perdida) : "Sigue en el censo"),
                });
            } else if (r.codigo === "regla" && !r.error.startsWith(YA_ESTABA_EGRESADO)) {
              // La base no lo dejó salir (0593): un prioritario del jefe, o un pendiente que esta
              // pantalla no conocía. Se vuelve a leer para mostrarlos; el mensaje dice cuáles.
              router.refresh();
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
  const router = useRouter();
  const v = useEstadoVisto(p);
  const pasos = useCallback(
    (a: Respuestas) => pasosAltaDemorada(a, p.protocoloPendiente),
    [p.protocoloPendiente],
  );
  return (
    <ConHecho
      estanciaId={p.estanciaId}
      render={(listo, salir) => (
        <EmbudoPasos
          borrador={borrador}
          visto={v.enBorrador}
          titulo={() => "Alta demorada"}
          resuelto={<Resuelto p={p} />}
          pasos={pasos}
          unaPregunta
          alGuardar={async (a) => {
            const irse = egresoPorMotivo(a.sin_cirugia);
            if (irse) return alEgresoSinOperarse(p, irse, router.replace);
            const sinCirugia = (a.sin_cirugia as MotivoSinCirugia | undefined) ?? null;
            const causa = (valor(a, "causa") ?? "").trim();
            const dejar = async (visto: LoVistoDeEstado): Promise<ResultadoGuardado> => {
              const r = await dejarEnAltaDemoradaAccion(p.estanciaId, {
                causa,
                sinCirugia,
                visto,
              }).catch(noSabemos);
              if (!r.ok)
                return conChoque(r, (c) =>
                  preguntarEstado(
                    p,
                    c,
                    visto,
                    `Alta demorada · ${causa}`,
                    "Poner Alta demorada",
                    dejar,
                  ),
                );
              listo({
                titulo: "Alta demorada",
                detalle: `${p.nombre} · ${causa.toLowerCase()}`,
                icono: "pausa",
                color: "naranja",
                deshacer:
                  p.estado !== "alta_demorada"
                    ? {
                        hacer: () =>
                          deshacerConSinCirugia(p, sinCirugia, () =>
                            regresarEstado(p, { estado: "alta_demorada", motivo: causa }),
                          ),
                      }
                    : null,
                textoDeshecho: `Sigue en ${ETIQUETA_ESTADO[p.estado].toLowerCase()}`,
              });
              return { ok: true };
            };
            return dejar(v.visto);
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
  // El motivo que se está corrigiendo, con el que se veía al empezar: si otra persona lo cambia
  // mientras tanto, la base avisa. Null: nadie ha tocado el renglón.
  const [motivo, setMotivo] = useState<MotivoEscrito | null>(null);
  const renglonMotivo = p.motivo ?? motivo?.renglon ?? null;
  const corregido = motivoQueSeManda(motivo, p.motivo);
  // Una sola clave mientras no haya aviso, aunque se cambie lo escrito: si lo primero quedó, la base lo dice.
  const [claves] = useState(() => clavesDeGuardado());
  const clave = () => claves.clave("actualizar");
  // La base ya dijo cómo está ahora: lo que se toque después es otro guardado, con eso como lo visto.
  // Sin respuesta no se sabe si quedó: se repite el mismo, con su clave y lo que se vio.
  const trasAviso = (choque: Choque | undefined) => {
    if (!choque) return;
    claves.soltar(choque);
    router.refresh();
    setMotivo((m) => motivoTrasAviso(m, choque));
  };
  // Con su renglón a la vista, la ayuda no lo repite.
  const motivoEnAyuda = renglonMotivo ? null : p.estadoMotivo;
  const pasos = useCallback(
    (a: Respuestas) =>
      pasosActualizar(
        aCargoDeOtro,
        motivoEnAyuda,
        a,
        p.protocoloPendiente,
        p.estado,
        p.esperaCondiciones ?? null,
        p.pendientesVivos ?? [],
      ),
    [
      aCargoDeOtro,
      motivoEnAyuda,
      p.protocoloPendiente,
      p.estado,
      p.esperaCondiciones,
      p.pendientesVivos,
    ],
  );
  return (
    <ConHecho
      estanciaId={p.estanciaId}
      render={(listo, salir) => (
        <EmbudoPasos
          borrador={borrador}
          revisa={["estado", "pendientes", "hoy"]}
          claveDelEnvio={clave}
          alVerElCambio={(v) => setMotivo((m) => motivoYaVisto(m, p.motivo, v.estado.motivo))}
          titulo={() => "Actualizar hoy"}
          resuelto={<Resuelto p={p} />}
          pasos={pasos}
          unaPregunta
          arribaDeOpciones={
            <>
              {renglonMotivo ? (
                <CampoEmbudo
                  etiqueta={["Motivo", renglonMotivo.quien].filter(Boolean).join(" · ")}
                  etiquetaVisible
                  valor={motivo?.texto ?? renglonMotivo.texto}
                  alCambiar={(texto) => setMotivo((m) => escribirMotivo(m, texto, renglonMotivo))}
                  crece
                  maxLength={renglonMotivo.tope}
                  nombreCampo="motivo-estado"
                  style={{ fontSize: 17 }}
                />
              ) : null}
              <CampoEmbudo
                etiqueta="Nota (opcional)"
                etiquetaVisible
                valor={nota}
                alCambiar={setNota}
                placeholder="p. ej. afebril, tolera la vía oral"
                nombreCampo="nota-actualizacion"
                style={{ fontSize: 17 }}
              />
            </>
          }
          alGuardar={async (a, o, loVisto) => {
            // El valor es la respuesta de «¿Cómo sigue?» (con el candado, la opción inmediata
            // puede ser la de «¿Por qué se va sin operarse?»).
            if (o?.valor === VER_PENDIENTES) {
              // No guarda nada: a su ficha, a cerrar o cancelar lo que sigue vivo.
              router.replace(`/censo?paciente=${p.estanciaId}`);
              return { ok: true };
            }
            if ((a.u ?? o?.valor) === EN_CONDICIONES) {
              // Entrega 6: la pelota vuelve a nosotros; la actualización del día queda «Mejoró».
              const r = await yaEnCondicionesAccion(
                p.estanciaId,
                nota,
                clave(),
                corregido,
                loVisto,
              ).catch(noSabemos);
              if (!r.ok) trasAviso("choque" in r ? r.choque : undefined);
              if (r.ok)
                listo({
                  titulo: "Ya está en condiciones",
                  detalle: [p.nombre, "falta mandar la revaloración"].join(" · "),
                  excluir: ["actualizar_hoy"],
                  deshacer: {
                    hacer: async () => {
                      const d = await deshacerEnCondicionesAccion(r.valor.actualizacionId).catch(
                        noSabemos,
                      );
                      return d.ok ? null : d.error;
                    },
                  },
                  textoDeshecho: "Sigue esperando a que mejore",
                });
              return r.ok
                ? { ok: true }
                : {
                    ok: false,
                    codigo: codigoDe(r),
                    error: r.error,
                    cambio: "choque" in r && cambioLoVisto(r.choque),
                  };
            }
            const v = (a.u ?? o?.valor) as ValorActualizacion;
            const irse = v === "puede_irse" ? egresoPorMotivo(a.sin_cirugia) : null;
            if (irse) return alEgresoSinOperarse(p, irse, router.replace);
            const sinCirugia =
              v === "puede_irse" ? ((a.sin_cirugia as MotivoSinCirugia | undefined) ?? null) : null;
            if (v === "regresa_ortopedia") {
              // Regresar pide la cama: su propio embudo (la nota escrita aquí no se pierde
              // porque no se ha guardado nada; se vuelve a escribir si hace falta).
              router.replace(`/censo/${p.estanciaId}/regresa`);
              return { ok: true };
            }
            const r = await actualizarHoyAccion(
              p.estanciaId,
              v,
              nota,
              clave(),
              sinCirugia,
              corregido,
              loVisto,
            ).catch(noSabemos);
            if (!r.ok) trasAviso("choque" in r ? r.choque : undefined);
            if (r.ok)
              listo({
                titulo: `Actualizado · ${ETIQUETA_VALOR_ACTUALIZACION[v]}`,
                detalle: [p.nombre, nota.trim()].filter(Boolean).join(" · "),
                excluir: ["actualizar_hoy"],
                // Deshacer anula la actualización en la base (0340: queda anulada con quién y
                // cuándo); si cambió el estado («Ya puede irse», «Empeoró»), la base lo devuelve
                // (0422). Si cerró el protocolo, después se reabre.
                deshacer: {
                  hacer: () =>
                    deshacerConSinCirugia(p, sinCirugia, async () =>
                      errorDe(
                        await anularActualizacionAccion(
                          p.estanciaId,
                          r.valor.actualizacionId,
                        ).catch(noSabemos),
                      ),
                    ),
                },
                textoDeshecho:
                  r.valor.estado === estadoGuardado(p.estado)
                    ? "Se deshizo: falta la de hoy"
                    : p.estado === "en_evolucion"
                      ? "Sigue en evolución"
                      : `Sigue en ${ETIQUETA_ESTADO[p.estado].toLowerCase()}`,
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
  version,
}: {
  p: PacienteSalida;
  motivoActual: string | null;
  /** La del paciente que se ve: si otra persona lo cambió, no se pisa (1297). */
  version: number;
}) {
  const router = useRouter();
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
          revisa={["grave"]}
          titulo={() => (motivoActual ? "Motivo de gravedad" : "Marcar grave")}
          resuelto={<Resuelto p={p} />}
          iconoResuelto="atencion"
          pasos={pasos}
          unaPregunta
          alGuardar={async (a) => {
            const m = valor(a, "gm") ?? "";
            const r = await marcarGraveSalidaAccion(p.estanciaId, true, m, version).catch(
              noSabemos,
            );
            // Otra persona lo cambió: el aviso dice cómo está y la hoja se pone al día.
            if (!r.ok && r.codigo === "regla") router.refresh();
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
                        errorDe(
                          await marcarGraveSalidaAccion(
                            p.estanciaId,
                            false,
                            undefined,
                            r.valor.version,
                          ).catch(noSabemos),
                        ),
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

/** «Liberar y usar» desde el embudo: si la cama del paciente cambió, pregunta en la misma tarjeta. */
function ApartadasDelEmbudo({
  apartadas,
  libres,
  usar,
  usarLibre,
}: {
  apartadas: readonly CamaApartada[];
  libres: readonly string[];
  usar: (c: CamaApartada) => Promise<ResultadoGuardado>;
  usarLibre: (cama: string) => Promise<ResultadoGuardado>;
}) {
  const guardarAparte = useGuardarAparte();
  /** Lo que no se pudo; nada si se guardó o si ya se pregunta en la tarjeta. */
  const fallo = async (f: () => Promise<ResultadoGuardado>): Promise<FalloDeCama | null> => {
    const r = await guardarAparte(f);
    return r.ok || r.choque
      ? null
      : {
          titulo: r.codigo === "red" ? "No llegó la respuesta" : "No se cambió ninguna cama",
          texto: r.error,
        };
  };
  return (
    <CamasApartadas
      apartadas={apartadas}
      libres={libres}
      alUsar={(c) => fallo(() => usar(c))}
      alUsarLibre={(cama) => fallo(() => usarLibre(cama))}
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
  const router = useRouter();
  const v = useCamaVista(p);
  // «Ahora» es la que tiene ahora; al guardar se compara con la que se vio (`v.visto`).
  const { ajena } = v.visto.cama;
  // Lo elegido para una cama de aquí no se retoma si ya está en otro servicio, ni al revés.
  const borrador = useBorradorSalida(
    p,
    p.camaAjena ? "cama-otro-servicio" : "cama",
    "Cambio de cama",
  );
  const ahora = [
    p.cama ?? (p.camaAjena ? "sin cama" : "espera cama"),
    p.comparteCama ? `la comparte con ${p.comparteCama}` : null,
  ]
    .filter(Boolean)
    .join(" · ");
  const pasos = useCallback(
    (a: Respuestas) => pasosCama(a, ajena ? [] : libres, ahora, ajena),
    [libres, ahora, ajena],
  );
  const decir = (cama: string | null, visto: LoVistoDeCama = v.visto) =>
    cama ?? (visto.cama.ajena ? "Sin cama" : "Espera cama");

  /** Otra persona ya le cambió la cama: qué hay, y elegir. Ya en otro servicio, no se le pone una de aquí. */
  function preguntar(
    choque: Choque,
    tuyo: string | null,
    visto: LoVistoDeCama,
    poner: (visto: LoVistoDeCama) => Promise<ResultadoGuardado>,
  ): ChoqueDelEmbudo {
    const hay = camaDelChoque(choque);
    const comun = { choque, paciente: p.nombre, tuyo: decir(tuyo) };
    if (!hay) return { ...comun, elegir: null };
    const enOtro = hay.ajena && !ajena;
    return {
      ...comun,
      elegir: {
        titulo: enOtro
          ? `Ya está con ${hay.servicio ?? "otro servicio"}`
          : "Ya lo cambiaron de cama",
        alAbrir: `Al abrir decía ${textoCamaVista(visto.cama)}`,
        textoDejar: hay.cama
          ? `Dejar la ${hay.cama}`
          : enOtro
            ? "Dejarlo así"
            : "Dejarlo en espera",
        textoPoner: enOtro
          ? "Regresarlo a Ortopedia"
          : tuyo
            ? `Poner la ${tuyo}`
            : ajena
              ? "Poner sin cama"
              : "Poner en espera",
        poner: async () => {
          if (!enOtro) return poner(vistoTrasChoque(visto, choque));
          router.replace(`/censo/${p.estanciaId}/regresa`);
          return { ok: true };
        },
      },
    };
  }

  return (
    <ConHecho
      estanciaId={p.estanciaId}
      render={(listo, salir) => {
        /** Regresa a la cama que ese guardado reemplazó, que dice la base; puede no ser la que se veía. */
        const conDeshacer = (clave: string, puesta: string, demas = "") => {
          const suya = nuevaClave();
          let volvio: string | null = null;
          return {
            deshacer: {
              hacer: async () => {
                const r = await deshacerCamaAccion(p.estanciaId, clave, suya).catch(noSabemos);
                if (r.ok) volvio = r.valor.cama;
                return alDeshacer(r, p.nombre, puesta);
              },
            },
            textoDeshecho: () =>
              (volvio
                ? `Sigue en la cama ${volvio}`
                : ajena
                  ? "Sigue sin cama"
                  : "Sigue esperando cama") + demas,
          };
        };

        async function cambiar(
          cama: string | null,
          visto: LoVistoDeCama,
        ): Promise<ResultadoGuardado> {
          const clave = v.clave({ cama, visto });
          const r = await ponerCamaAccion(p.estanciaId, { cama, visto, clave }).catch(noSabemos);
          if (!r.ok) {
            // Ya está en otro servicio, o ya regresó: el aviso dice dónde y la hoja se pone al día.
            if (!choqueDe(r) && r.codigo === "regla") v.alDia();
            return conChoque(r, (c) =>
              preguntar(c, cama, visto, (nuevo) => {
                v.soltarClave(c);
                return cambiar(cama, nuevo);
              }),
            );
          }
          const de = visto.cama.cama;
          listo({
            titulo: r.valor.cama
              ? `Cama ${r.valor.cama}`
              : visto.cama.ajena
                ? "Sin cama · pendiente de anotarla"
                : "Espera cama",
            detalle: !r.valor.cambio
              ? `${p.nombre} · ya estaba así`
              : p.espera && r.valor.cama
                ? `${p.nombre} · esperó ${tiempoEsperaDe(p.espera)} ${p.espera.lugar}`
                : `${p.nombre} · antes ${de ?? "esperaba cama"}`,
            icono: "cama",
            color: "azul",
            ...(r.valor.cambio ? conDeshacer(clave, decir(r.valor.cama, visto)) : {}),
          });
          return { ok: true };
        }

        async function usar(c: CamaApartada, visto: LoVistoDeCama): Promise<ResultadoGuardado> {
          const clave = v.clave({ usar: c.cama, de: c.estanciaId, visto });
          const r = await usarCamaApartadaAccion(p.estanciaId, {
            de: c.estanciaId,
            cama: c.cama,
            visto,
            clave,
          }).catch(noSabemos);
          if (!r.ok) {
            if (!choqueDe(r)) router.refresh();
            return conChoque(r, (x) =>
              preguntar(x, c.cama, visto, (nuevo) => {
                v.soltarClave(x);
                return usar(c, nuevo);
              }),
            );
          }
          const de = visto.cama.cama;
          listo({
            titulo: `Cama ${c.cama}`,
            detalle: `${p.nombre} · antes ${de ?? "esperaba cama"} · era de ${c.nombre}, que sigue fuera, sin cama`,
            icono: "cama",
            color: "azul",
            ...conDeshacer(clave, c.cama, `; la ${c.cama} vuelve a ser de ${c.nombre}`),
          });
          return { ok: true };
        }

        return (
          <EmbudoPasos
            borrador={borrador}
            visto={v.enBorrador}
            titulo={() => "Cambio de cama"}
            resuelto={<Resuelto p={p} />}
            iconoResuelto="cama"
            pasos={pasos}
            unaPregunta
            debajoDelPrimero={
              ajena ? null : (
                <ApartadasDelEmbudo
                  apartadas={apartadas}
                  libres={libres}
                  usar={(c) => usar(c, v.visto)}
                  usarLibre={(cama) => cambiar(cama, v.visto)}
                />
              )
            }
            alGuardar={(a, o) =>
              cambiar(
                o?.valor === "__espera" ? null : o && o.valor !== OTRA ? o.valor : camaElegida(a),
                v.visto,
              )
            }
            alSalir={salir}
          />
        );
      }}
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
  const reloj = useReloj();
  const v = useEstadoVisto(p);
  const ahora = useMemo(() => reloj.ahora(), [reloj]);
  const pasos = useCallback(
    (a: Respuestas) => pasosTercerNivel(a, ahora, "", undefined, unidades, reloj.zona),
    [ahora, unidades, reloj.zona],
  );
  return (
    <ConHecho
      estanciaId={p.estanciaId}
      render={(listo, salir) => (
        <EmbudoPasos
          borrador={borrador}
          visto={v.enBorrador}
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
            const registrar = async (
              /** Con qué estado pasa a «en evolución»; null: el estado no se toca. */
              visto: LoVistoDeEstado | null,
            ): Promise<ResultadoGuardado> => {
              const r = await registrarTrasladoAccion(
                p.estanciaId,
                planTercerNivel(a, "", reloj.zona),
                visto,
              ).catch(noSabemos);
              if (!r.ok)
                return conChoque(r, (c) =>
                  visto
                    ? preguntarEstado(
                        p,
                        c,
                        visto,
                        `Traslado · En evolución · ${ESPERA_TRASLADO}`,
                        "Registrar y pasar a evolución",
                        registrar,
                        { texto: "Registrar sin tocar su estado", hacer: () => registrar(null) },
                      )
                    : {
                        choque: c,
                        paciente: p.nombre,
                        tuyo: "Traslado a otra unidad",
                        elegir: null,
                      },
                );
              listo({
                titulo: "Traslado a otra unidad",
                detalle: [
                  p.nombre,
                  destinoElegido(a),
                  [
                    ...pasos(a)
                      .filter((x) => x.id === "tf")
                      .map((x) => textoRespuesta(x, a)),
                    valor(a, "th"),
                  ].join(" "),
                ]
                  .filter(Boolean)
                  .join(" · "),
                icono: "ambulancia",
                color: "naranja",
                deshacer: {
                  etiqueta: "Cancelar el traslado",
                  hacer: async () => {
                    // El estado primero: si otra persona ya lo cambió, no se cancela a medias.
                    const e = visto
                      ? await regresarEstado(p, {
                          estado: "en_evolucion",
                          motivo: ESPERA_TRASLADO,
                        })
                      : null;
                    return (
                      e ?? errorDe(await cancelarTercerNivelAccion(p.estanciaId).catch(noSabemos))
                    );
                  },
                },
                textoDeshecho: "Traslado cancelado",
              });
              return { ok: true };
            };
            return registrar(p.estado !== "en_evolucion" ? v.visto : null);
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
  conjunto,
}: {
  p: PacienteSalida;
  /** Catálogo de interconsultas del servicio (vacío: los de fábrica). */
  servicios: readonly string[];
  /** Ya está en manejo conjunto con este servicio (0556). */
  conjunto?: string | null;
}) {
  const router = useRouter();
  const borrador = useBorradorSalida(p, "otro-servicio", "Otro servicio");
  const ctx = useMemo<ContextoOtroServicio>(
    () => ({ servicios, camaActual: p.cama, camaAjena: p.camaAjena }),
    [servicios, p.cama, p.camaAjena],
  );
  // «¿Manejo conjunto o pasa a su cargo?» primero (Ángel, 4 dic); el manejo conjunto sigue igual.
  const pasos = useCallback(
    (a: Respuestas) => [
      pasoCargoOtroServicio(conjunto),
      ...(a.cargo === "conjunto" ? pasosOtroServicio(a, "", "cargo", ctx) : []),
    ],
    [ctx, conjunto],
  );
  return (
    <ConHecho
      estanciaId={p.estanciaId}
      render={(listo, salir) => (
        <EmbudoPasos
          borrador={borrador}
          titulo={(a) => (a.cargo === "conjunto" ? "Manejo conjunto" : "Otro servicio")}
          resuelto={<Resuelto p={p} />}
          iconoResuelto="edificio"
          pasos={pasos}
          // Distinto del renglón «Manejo conjunto con · X» del resumen (no comparten nombre).
          textoConfirmar={() => "Guardar manejo conjunto"}
          abajoDelResumen={(a) => {
            const libre = liberaCama(a, ctx);
            return (
              <>
                <EstadoResumen
                  color="amarillo"
                  titulo={`Manejo conjunto · ${valor(a, "os") ?? "otro servicio"}`}
                  detalle="Sigue en el censo con la marca; no impide «Dar de alta». Cada día pedirá «Actualizar hoy»."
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
          alGuardar={async (a, inmediata, loVisto) => {
            // «Pasa a su cargo»: el egreso por cambio de servicio, con el tipo ya elegido.
            if (inmediata?.valor === "pasa") {
              router.replace(rutaPasaASuCargo(p.estanciaId, conjunto));
              return { ok: true };
            }
            const plan = planOtroServicio(a);
            const r = await otroServicioAccion(p.estanciaId, plan, loVisto).catch(noSabemos);
            let perdida: string | null = null;
            if (r.ok)
              listo({
                titulo: `Manejo conjunto · ${valor(a, "os")}`,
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
                  hacer: async () => {
                    const d = await deshacerCambioServicioAccion(
                      p.estanciaId,
                      r.valor.cambioId,
                    ).catch(noSabemos);
                    if (d.ok) perdida = d.valor.camaPerdida;
                    return errorDe(d);
                  },
                },
                textoDeshecho: () =>
                  perdida
                    ? textoSinSuCama(perdida)
                    : p.cama
                      ? `Sigue en la cama ${p.cama}`
                      : "Sigue como estaba",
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
            const r = await regresaAccion(p.estanciaId, destino, clave.current).catch(noSabemos);
            let perdida: string | null = null;
            if (r.ok)
              listo({
                titulo: "Regresa a Ortopedia",
                detalle: [
                  p.nombre,
                  destino.misma
                    ? `se queda en la ${p.cama}`
                    : r.valor.cama
                      ? `cama ${r.valor.cama}`
                      : "espera cama",
                ].join(" · "),
                icono: "cama",
                color: "azul",
                deshacer: {
                  hacer: async () => {
                    const d = await deshacerCambioServicioAccion(
                      p.estanciaId,
                      r.valor.cambioId,
                    ).catch(noSabemos);
                    if (d.ok) perdida = d.valor.camaPerdida;
                    return errorDe(d);
                  },
                },
                textoDeshecho: () =>
                  perdida
                    ? textoSinSuCama(perdida)
                    : servicio
                      ? `Sigue con ${servicio}`
                      : "Sigue en otro servicio",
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
export function EmbudoRequiereCirugia({
  p,
  materialContestado,
  visto,
}: {
  p: PacienteSalida;
  /** «¿Requiere material?» ya contestado en la estancia (0968): no se vuelve a preguntar. */
  materialContestado: boolean | null;
  visto: CirugiaYMaterialVistos;
}) {
  const v = useVistoDelEmbudo(p.estanciaId, visto, cirugiaYMaterialVistosValidos);
  const borrador = useBorradorSalida(p, "requiere-cirugia", "¿Va a requerir cirugía?");
  const pasos = useCallback(
    (a: Respuestas) => pasosRequiereCirugia(a, materialContestado),
    [materialContestado],
  );
  return (
    <ConHecho
      estanciaId={p.estanciaId}
      render={(listo, salir) => {
        async function contestar(
          si: boolean,
          material: boolean | undefined,
          visto: LoVistoDeCirugiaYMaterial,
        ): Promise<ResultadoGuardado> {
          const r = await contestarCirugiaAccion(p.estanciaId, {
            requiere: si,
            requiereMaterial: material,
            visto,
            clave: v.clave({ si, material, visto }),
          }).catch(noSabemos);
          if (!r.ok) {
            if (!choqueDe(r) && r.codigo === "regla") v.alDia();
            const tuyo = [
              escribirDatoDeCama("cirugia", si),
              material === undefined ? "" : escribirDatoDeCama("material", material),
            ];
            return conChoque(r, (c) =>
              preguntarProtocolo(
                p.nombre,
                c,
                visto,
                tuyo.filter(Boolean).join(" · "),
                si ? "Poner que sí" : "Poner que no",
                (nuevo) => {
                  v.soltarClave(c);
                  return contestar(si, material, nuevo);
                },
              ),
            );
          }
          listo({
            titulo: si ? "Entra al protocolo prequirúrgico" : "Seguimiento diario",
            detalle: si
              ? `${p.nombre} · laboratorios, ECG, radiografías y valoraciones quedan pendientes`
              : `${p.nombre} · sin protocolo; pedirá la actualización diaria`,
            icono: si ? "tijeras" : "actividad",
            color: si ? "azul" : "gris",
          });
          return { ok: true };
        }
        return (
          <EmbudoPasos
            borrador={borrador}
            visto={v.enBorrador}
            titulo={() => "¿Va a requerir cirugía?"}
            resuelto={<Resuelto p={p} />}
            iconoResuelto="tijeras"
            pasos={pasos}
            unaPregunta
            alGuardar={(a, o) => {
              const si = (o?.valor ?? a.r) === "si";
              return contestar(si, si && a.material ? a.material === "si" : undefined, v.visto);
            }}
            alSalir={salir}
          />
        );
      }}
    />
  );
}
