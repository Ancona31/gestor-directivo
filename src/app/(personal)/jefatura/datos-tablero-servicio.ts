import { avisoDeSolicitudes, RUTA_BANDEJA } from "@/lib/acceso/registro";
import { leerCensoCrudo, leerHoyEnElPiso, leerPrioritariosDelJefe } from "@/lib/datos/censo";
import { leerHilos } from "@/lib/datos/censo/lectura";
import { huellaDeLoLeido, leerHuellaEnVivo } from "@/lib/datos/en-vivo";
import { leerGuardiaYVentana } from "@/lib/datos/guardias";
import { leerSinCierre, leerColaSuspendidas } from "@/lib/datos/quirofano/cierre";
import { leerEstadoColegiada } from "@/lib/datos/quirofano/colegiada";
import { leerFestivos } from "@/lib/datos/quirofano/festivos";
import { leerColaPiso, leerTableroServicio } from "@/lib/datos/quirofano/programacion";
import { leerPublicaciones } from "@/lib/datos/quirofano/publicacion";
import { leerColaExterna, leerVigenciasExterna } from "@/lib/datos/quirofano/solicitud-externa";
import {
  leerDiagnosticos,
  leerLetrasDeGuardia,
  leerPorLiberar,
  leerProcedimientos,
  leerSuspensionesRecientes,
} from "@/lib/datos/tablero-servicio";
import { decisionesDeCirugia, valoracionesDetenidas, rutaDecision } from "@/lib/dominio/censo";
import {
  DIAS_AVISO_FIN_ROTACION,
  DIAS_SUSPENDIDAS_VISIBLES,
  DIAS_TIRA,
  juntarEventos,
  minutoDe,
  type EventoCalendario,
} from "@/lib/dominio/calendario-servicio/evento";
import {
  avisosDeChoque,
  avisosDeMaterial,
  eventosDeAusencias,
  eventosDeCirugias,
  eventosDeColegiada,
  eventosDeFestivos,
  eventosDeFinRotacion,
  eventosDeGuardia,
  eventosDePlazos,
  eventosDeSalidas,
  eventosDeSuspensiones,
  type PersonaFuente,
} from "@/lib/dominio/calendario-servicio/fuentes";
import {
  decisionEntrega,
  decisionesAltasDetenidas,
  decisionesDeCirugiasPorEgreso,
  decisionesCompletas,
  decisionesDeAcceso,
  decisionesDeRelojes,
  decisionesDeSuspensiones,
  decisionesDeValoraciones,
  decisionesSinCierre,
  decisionPlazosVencidos,
  ordenarDecisiones,
  type ItemDecision,
} from "@/lib/dominio/calendario-servicio/decision";
import { decisionLiberar } from "@/lib/dominio/calendario-servicio/liberar";
import {
  ingresosDeLaGuardia,
  type IngresosDeLaGuardia,
} from "@/lib/dominio/calendario-servicio/ingresos";
import { cuadroDeLaGuardia } from "@/lib/dominio/corte-guardia";
import { fechaMerida, paredEnZona } from "@/lib/dominio/fechas";
import { totalDeCirugias } from "@/lib/dominio/hoy/secciones";
import { textoAusencia } from "@/lib/dominio/plantilla";
import type { LecturaPrioritarios } from "@/lib/dominio/prioritarios";
import { sumarDias } from "@/lib/dominio/quirofano/dia";
import { ESPERA_DIAS_HABILES_DE_FABRICA } from "@/lib/dominio/quirofano/dias-habiles";
import { armarTablero, type Tablero } from "@/lib/dominio/tablero";
import {
  jefeDeLaPeticion,
  leerAvisosAcceso,
  leerPlantilla,
  leerServicio,
  leerTurnosDeHoy,
  type AvisosAcceso,
} from "./datos";

/**
 * Tablero del servicio, acomodo «Híbrido» (maqueta aprobada por el jefe, 17 dic): cuatro cifras,
 * el Calendario del servicio (hoy por hora y los próximos 14 días; todo es un «evento»), «Pide tu
 * decisión» y Mis prioritarios, Piso, Administrativo e Indicadores (en construcción).
 *
 * Todo con la sesión del jefe: la RLS y las funciones de la base deciden el servicio (nunca viene
 * del cliente). Cada lectura falla sola: lo que no se pudo leer no sale (o dice «No se pudo
 * leer»), lo demás se ve. Aquí solo se junta: las reglas viven en `lib/dominio/calendario-servicio`.
 */
export interface DatosTableroServicio {
  huellaEnVivo: string | null;
  servicio: string;
  generadoEn: string;
  hoy: string;
  /** Minuto del día de ahora en la zona de la unidad (la línea «Ahora»). */
  ahoraMin: number;
  cifras: {
    decision: { total: number; vencidas: number };
    /**
     * Las de la guardia en curso: el mismo conjunto de «Cómo va la guardia» y de la entrega
     * (app.cirugias_de_la_guardia, 1312). Las suspendidas, aparte: no entran en el total. null si no
     * se pudo leer.
     */
    cirugiasHoy: {
      total: number;
      realizadas: number;
      porOperar: number;
      suspendidas: number;
    } | null;
    porProgramar: { piso: number; externa: number; suspendidas: number } | null;
    /**
     * Ingresos de la guardia previa (la que se entregó en el último cambio de guardia) y de la
     * actual (desde ese cambio). null si no se pudo leer.
     */
    ingresos: IngresosDeLaGuardia | null;
  };
  calendario: {
    eventos: EventoCalendario[];
    /** Salas propias del servicio, en orden (carriles fijos de hoy). */
    salas: string[];
    /** Fecha → guardia de ese día. */
    guardias: Record<string, string | null>;
    /** «liberada · 8 cirugías». */
    resumenHoy: string;
  };
  decisiones: ItemDecision[];
  /** La guardia pasada sin entregar (el panel del renglón «entrega»). */
  entrega: {
    nota: "sin_entregar" | "manual";
    guardia: string | null;
    tarde: boolean;
    puedoDarPorEntregada: boolean;
    pedida: string | null;
  } | null;
  /** Los avisos de acceso y altas recientes (paneles de sus renglones). */
  accesos: AvisosAcceso | null;
  prioritarios: LecturaPrioritarios | null;
  piso: {
    tablero: Tablero | null;
    graves: { cama: string | null }[] | null;
    salen: { altas: number; prealtas: number; detenidas: number } | null;
    /** El reloj más pasado de la cola de Piso (cadera esperando cirugía). */
    reloj: {
      nombre: string;
      horas: number;
      cama: string | null;
      paciente: string;
      rojo: boolean;
      estanciaId: string;
    } | null;
    detenidas: { n: number; masAntiguaDesde: string | null } | null;
  };
  administrativo: {
    guardia: {
      nombre: string;
      cubren: number;
      total: number;
      faltan: { nombre: string; grado: string | null; motivo: string | null }[];
    } | null;
    sinRol: boolean;
    ausentesHoy: { n: number; detalle: string } | null;
    turnos: { total: number; atendidos: number } | null;
    accesosPorAutorizar: number | null;
    terminanRotacion: number | null;
  };
  fallas: { guardia: boolean; censo: boolean; hoy: boolean; accesos: boolean };
}

const plural = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`;

export async function leerTableroDelServicio(): Promise<DatosTableroServicio> {
  const { cliente } = await jefeDeLaPeticion();
  // En vivo (q2): la huella ANTES que las lecturas (un cambio en medio, a lo más, pide otra).
  const huellaEnVivo = await leerHuellaEnVivo(cliente);
  // «Hoy» lo da la base (tablero_servicio); para pedir el rango se estima con un día de holgura.
  const estimado = fechaMerida(new Date());
  const desde = sumarDias(estimado, -1);
  const hasta = sumarDias(estimado, DIAS_TIRA + 1);
  const estadoColegiada = leerEstadoColegiada(cliente).catch(() => null);
  const [
    { servicio },
    tablero,
    hoyPiso,
    censo,
    prioritarios,
    hilos,
    accesos,
    guardia,
    plantilla,
    turnos,
    publicaciones,
    colaPiso,
    colaExterna,
    suspendidas,
    sinCierre,
    vigencias,
    colegiada,
    letras,
    porLiberar,
  ] = await Promise.all([
    leerServicio(),
    leerTableroServicio(cliente, desde, hasta).catch(() => null),
    leerHoyEnElPiso(cliente).catch(() => null),
    leerCensoCrudo(cliente).catch(() => null),
    leerPrioritariosDelJefe(cliente).catch(() => null),
    leerHilos(cliente),
    leerAvisosAcceso().catch(() => null),
    leerGuardiaYVentana(cliente, undefined, true)
      .then((g) => ({ ok: true as const, g: g.guardia, e: g.estado ?? null }))
      .catch(() => ({ ok: false as const, g: null, e: null })),
    leerPlantilla().catch(() => null),
    leerTurnosDeHoy().catch(() => null),
    leerPublicaciones(cliente, desde, hasta).catch(() => null),
    leerColaPiso(cliente).catch(() => null),
    leerColaExterna(cliente).catch(() => null),
    leerColaSuspendidas(cliente).catch(() => null),
    leerSinCierre(cliente).catch(() => []),
    leerVigenciasExterna(cliente).catch(() => null),
    estadoColegiada,
    // Desde dos días antes: la letra de la guardia previa (de madrugada, la de antier).
    leerLetrasDeGuardia(cliente, sumarDias(estimado, -2), sumarDias(estimado, DIAS_TIRA + 1)),
    // Solo quien modera la colegiada libera: a los demás ni se les pregunta a la base.
    estadoColegiada.then((c) => (c?.moderador ? leerPorLiberar(cliente) : null)),
  ]);

  const zona = tablero?.zona || vigencias?.zona || colegiada?.zona || "";
  const ahora = new Date();
  const generadoEn = ahora.toISOString();
  const pared = (iso: string) => paredEnZona(new Date(iso), zona);
  const hoy = tablero?.hoy || vigencias?.hoy || colegiada?.hoy || estimado;
  const ahoraMin = minutoDe(paredEnZona(ahora, zona)) ?? 0;
  const salasPorId = new Map((tablero?.salas ?? []).map((s) => [s.id, s.nombre]));
  const leidas = tablero?.cirugias ?? [];
  const publicados = new Set(Object.keys(publicaciones?.dias ?? {}));

  // Ingresos de la guardia previa y de la actual (app.hoy_en_el_piso trae las dos listas).
  const listaIngresos = hoyPiso
    ? [...(hoyPiso.guardia_anterior?.ingresos.lista ?? []), ...hoyPiso.ingresos.lista]
    : [];

  // Suspendidas y canceladas recientes: las de hoy y ayer (con un día de holgura por la zona). El
  // procedimiento realizado de las cerradas (el que dice su cierre) y el diagnóstico de los ingresos.
  const [suspensiones, procedimientos, diagnosticos] = await Promise.all([
    leerSuspensionesRecientes(
      cliente,
      new Date(Date.parse(`${sumarDias(hoy, -DIAS_SUSPENDIDAS_VISIBLES)}T00:00:00Z`)).toISOString(),
      zona,
      salasPorId,
    ).catch(() => []),
    leerProcedimientos(
      cliente,
      leidas.filter((c) => c.estado === "realizada").map((c) => c.cirugia_id),
    ).catch(() => new Map<string, { planeado: string; realizado: string }>()),
    leerDiagnosticos(
      cliente,
      listaIngresos.map((i) => i.estancia_id),
    ).catch(() => new Map()),
  ]);
  // Qué cirugía es: la de Quirófano (texto, catálogo o CIE-9-MC); la realizada, la de su cierre.
  const cirugias = leidas.map((c) => {
    const realizado = c.estado === "realizada" ? procedimientos.get(c.cirugia_id)?.realizado : "";
    return realizado ? { ...c, procedimiento: realizado } : c;
  });

  // Festivos para los plazos de la consulta externa (desde la solicitud más antigua).
  const umbral = vigencias?.espera ?? ESPERA_DIAS_HABILES_DE_FABRICA;
  const masAntigua = (colaExterna ?? []).map((s) => s.enviada_el).sort()[0];
  const festivosPlazo = masAntigua
    ? await leerFestivos(cliente, masAntigua, sumarDias(hoy, DIAS_TIRA + 1)).catch(
        () => tablero?.festivos ?? {},
      )
    : {};

  // La guardia y la entrega que se debe (0581, 0592).
  const entregaAhora = guardia.g?.entrega ?? guardia.e;
  const cuadro = cuadroDeLaGuardia(entregaAhora, generadoEn);
  const sinEntregar =
    cuadro.muestra === "pasada"
      ? { guardia: cuadro.guardia, tarde: cuadro.tarde, roja: cuadro.nota === "sin_entregar" }
      : null;
  const g = guardia.g?.actual;
  const guardiaHoy = g?.guardia
    ? {
        nombre: g.guardia.nombre,
        cubren: g.cubren.map((c) => ({ nombre: c.nombre, grado: c.grado })),
        faltan: g.faltan.map((f) => ({ nombre: f.nombre, grado: f.grado, motivo: f.motivo })),
      }
    : null;

  const personas: PersonaFuente[] = (plantilla?.personas ?? [])
    .filter((p) => p.activo)
    .map((p) => ({
      id: p.id,
      nombre: p.nombre,
      tipo: p.tipo,
      grado: p.grado,
      rotante: p.rotante,
      finRotacion: p.finRotacion,
      ausencias: p.ausencias,
    }));

  const eventos = juntarEventos(
    eventosDeGuardia({ hoy, guardia: guardiaHoy, sinEntregar }),
    eventosDeCirugias({ cirugias, hoy, publicados }),
    eventosDeSuspensiones(suspensiones, hoy),
    // «Urgencias de la guardia» ya no se pinta aquí (Ángel, 18 dic): se ven en la entrega de
    // guardia y en Quirófano.
    eventosDeSalidas(hoyPiso?.salidas ?? null, hoy),
    eventosDeAusencias({ personas, hoy, cirugias }),
    eventosDeFinRotacion({ personas, hoy }),
    eventosDeColegiada({
      juntas: colegiada?.juntas ?? [],
      hoy,
      pausada: Boolean(colegiada?.pausa),
    }),
    eventosDeFestivos({ festivos: tablero?.festivos ?? {}, hoy }),
    eventosDePlazos({
      cola: (colaExterna ?? []).map((s) => ({
        id: s.id,
        paciente: s.paciente,
        procedimiento: s.procedimiento,
        enviada_el: s.enviada_el,
      })),
      umbral,
      festivos: new Set(Object.keys(festivosPlazo)),
      hoy,
    }),
    avisosDeMaterial({ cirugias, hoy }),
    avisosDeChoque({ cirugias, ausencias: tablero?.ausencias ?? [], hoy }),
    // La Agenda del servicio (sesiones, clases, juntas de jefes), cuando exista, entra aquí.
  );

  const deHoy = cirugias.filter((c) => c.fecha === hoy);
  const resumenHoy = !tablero
    ? ""
    : deHoy.length
      ? `${publicados.has(hoy) ? "liberada" : "sin liberar"} · ${plural(deHoy.length, "cirugía", "cirugías")}`
      : "sin cirugías";

  // «Pide tu decisión».
  const hilosPacientes = censo
    ? censo.pacientes.map((p) => ({
        estancia_id: p.estancia_id,
        cama: p.cama,
        paciente: { nombre: p.paciente.nombre },
        pendientes: p.pendientes.map((x) => ({ id: x.id, hilo: hilos.nodos.get(x.id) ?? null })),
      }))
    : null;
  const valoraciones = hilosPacientes ? decisionesDeCirugia(hilosPacientes) : [];
  const solicitudes = accesos ? avisoDeSolicitudes(accesos.solicitudes, ahora) : null;
  const masVieja = <T extends { creado: string }>(xs: readonly T[]) =>
    xs.map((x) => x.creado).sort()[0] ?? null;
  const decisiones = ordenarDecisiones([
    ...(sinEntregar
      ? [
          decisionEntrega({
            guardia: sinEntregar.guardia,
            roja: sinEntregar.roja,
            tarde: sinEntregar.tarde,
            pedida: Boolean(prioritarios?.entregaPedida),
          }),
        ]
      : []),
    ...decisionesSinCierre(
      sinCierre.map((c) => ({
        cirugia_id: c.cirugia_id,
        procedimiento: c.procedimiento,
        paciente: c.paciente,
        sala: c.sala,
        inicio: pared(c.inicio),
        tope: pared(c.tope),
      })),
      hoy,
      paredEnZona(ahora, zona),
    ),
    ...decisionesDeRelojes(
      (colaPiso ?? []).map((p) => ({
        estancia_id: p.estancia_id,
        paciente: p.paciente,
        cama: p.cama,
        reloj: p.reloj,
      })),
      generadoEn,
    ),
    ...decisionLiberar(porLiberar, cirugias),
    ...decisionesDeSuspensiones(suspensiones, hoy),
    ...decisionPlazosVencidos(colaExterna ?? [], umbral),
    ...decisionesDeValoraciones(
      valoraciones.map((d) => ({
        pendienteId: d.pendienteId,
        cama: d.cama,
        nombre: d.nombre,
        texto: d.texto,
        desde: d.desde,
        href: rutaDecision(d),
      })),
      hoy,
      pared,
    ),
    ...decisionesAltasDetenidas(hoyPiso?.salidas.altas_detenidas ?? []),
    ...decisionesCompletas(
      (accesos?.completas ?? []).flatMap((a) =>
        a.accion?.tipo === "revisar" ? [{ ...a, href: a.accion.href }] : [],
      ),
      hoy,
      pared,
    ),
    ...(accesos
      ? decisionesDeAcceso({
          solicitudes: solicitudes
            ? {
                ...solicitudes,
                desde: accesos.solicitudes.map((s) => s.creadaEn).sort()[0] ?? null,
                href: RUTA_BANDEJA,
              }
            : null,
          avisos: accesos.avisos.length + accesos.pinesSinAviso.length,
          detalleAvisos:
            [
              accesos.pinesBloqueados
                ? plural(accesos.pinesBloqueados, "PIN bloqueado", "PIN bloqueados")
                : null,
              accesos.dispositivosNuevos
                ? plural(accesos.dispositivosNuevos, "dispositivo nuevo", "dispositivos nuevos")
                : null,
            ]
              .filter(Boolean)
              .join(" · ") || "por revisar",
          desdeAvisos: masVieja(accesos.avisos),
          altas: accesos.otros.length,
          detalleAltas: "por enterar",
          desdeAltas: masVieja(accesos.otros),
          hoy,
          zona: pared,
        })
      : []),
    ...decisionesDeCirugiasPorEgreso(accesos?.cirugias ?? [], hoy, pared),
  ]);

  // Piso.
  const t = hoyPiso && censo ? armarTablero(hoyPiso, censo, [], new Map()) : null;
  const relojes = (colaPiso ?? [])
    .filter((p) => p.reloj && p.reloj.horas >= p.reloj.horas_amarillo)
    .sort((a, b) => b.reloj!.horas - a.reloj!.horas);
  const peor = relojes[0];

  // Administrativo.
  const fin = sumarDias(hoy, DIAS_AVISO_FIN_ROTACION);
  const ausentes = plantilla
    ? plantilla.personas.filter((p) => p.activo && p.tipo !== "residente" && p.ausenteHoy)
    : null;
  const motivos = ausentes
    ? [...new Set(ausentes.map((p) => textoAusencia(p.ausenteHoy!.tipo).toLowerCase()))]
    : [];

  return {
    huellaEnVivo: huellaDeLoLeido(cliente, huellaEnVivo),
    servicio,
    generadoEn,
    hoy,
    ahoraMin,
    cifras: {
      decision: {
        total: decisiones.length,
        vencidas: decisiones.filter((d) => d.tono === "vencido").length,
      },
      cirugiasHoy: hoyPiso
        ? {
            total: totalDeCirugias(hoyPiso.cirugias_hoy),
            realizadas: hoyPiso.cirugias_hoy.realizadas,
            porOperar: hoyPiso.cirugias_hoy.por_operar,
            suspendidas: hoyPiso.cirugias_hoy.suspendidas,
          }
        : null,
      porProgramar:
        colaPiso || colaExterna || suspendidas
          ? {
              piso: colaPiso?.length ?? 0,
              externa: colaExterna?.length ?? 0,
              suspendidas: suspendidas?.length ?? 0,
            }
          : null,
      ingresos: hoyPiso
        ? ingresosDeLaGuardia({
            ingresos: listaIngresos.map((i) => ({
              estancia_id: i.estancia_id,
              nombre: i.nombre,
              cama: i.cama,
              ingreso_en: i.ingreso_en,
              egresado: i.egresado,
              diagnostico: diagnosticos.get(i.estancia_id) ?? null,
            })),
            ahora,
            zona,
            guardias: letras,
          })
        : null,
    },
    calendario: {
      eventos,
      salas: (tablero?.salas ?? []).map((s) => s.nombre),
      guardias: letras,
      resumenHoy,
    },
    decisiones,
    entrega:
      cuadro.muestra === "pasada"
        ? {
            nota: cuadro.nota,
            guardia: cuadro.guardia,
            tarde: cuadro.tarde,
            puedoDarPorEntregada: Boolean(entregaAhora?.puedo_dar_por_entregada),
            pedida: prioritarios?.entregaPedida?.nota ?? null,
          }
        : null,
    accesos,
    prioritarios,
    piso: {
      tablero: t,
      graves: hoyPiso ? hoyPiso.graves.map((x) => ({ cama: x.cama })) : null,
      salen: hoyPiso
        ? {
            altas: hoyPiso.salidas.por_egresar.length,
            prealtas: hoyPiso.salidas.prealtas.length,
            detenidas: hoyPiso.salidas.altas_detenidas.length,
          }
        : null,
      reloj: peor?.reloj
        ? {
            nombre: peor.reloj.nombre,
            horas: peor.reloj.horas,
            cama: peor.cama,
            paciente: peor.paciente,
            rojo: peor.reloj.horas >= peor.reloj.horas_rojo,
            estanciaId: peor.estancia_id,
          }
        : null,
      detenidas: hilosPacientes ? valoracionesDetenidas(hilosPacientes) : null,
    },
    administrativo: {
      guardia: guardiaHoy
        ? {
            nombre: guardiaHoy.nombre,
            cubren: guardiaHoy.cubren.length,
            total: guardiaHoy.cubren.length + guardiaHoy.faltan.length,
            faltan: guardiaHoy.faltan,
          }
        : null,
      sinRol: guardia.ok && !guardiaHoy,
      ausentesHoy: ausentes
        ? {
            n: ausentes.length,
            detalle: ausentes.length ? motivos.join(" y ") : "nadie de base",
          }
        : null,
      turnos: turnos
        ? { total: turnos.length, atendidos: turnos.filter((x) => x.cerrado).length }
        : null,
      accesosPorAutorizar: accesos ? accesos.solicitudes.length : null,
      terminanRotacion: plantilla
        ? plantilla.personas.filter(
            (p) => p.activo && p.finRotacion && p.finRotacion >= hoy && p.finRotacion <= fin,
          ).length
        : null,
    },
    fallas: {
      guardia: !guardia.ok,
      censo: !censo,
      hoy: !hoyPiso,
      accesos: !accesos,
    },
  };
}
