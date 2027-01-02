"use client";

import { enOrden, useGuardarEnOrden } from "../_piso/cierres-en-orden";
import { useRouter } from "next/navigation";
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { Boton, clases, EnlaceTransicion, Hoja, Icono, type NombreIcono } from "@/componentes/ui";
import { TextoCama } from "@/componentes/censo/TextoCama";
import type { CensoDelDia } from "@/lib/datos/censo";
import type { LoDelModo } from "@/lib/datos/piso";
import {
  abreMaterial,
  esperaQueLlegue,
  cierreDe,
  EMBUDO_DE_PENDIENTE,
  enEsperaDelHilo,
  esPendienteDeDiagnostico,
  PREGUNTA_DE_PENDIENTE,
} from "@/lib/dominio/censo";
import {
  deQuienes,
  MOTIVO_TEXTO,
  razonesDe,
  type CompaneroAhora,
  type EstadoModo,
  type MotivoNoSePudoModo,
  type PantallaModo,
  type Relevo,
  type Tanda,
  type Tarea,
} from "@/lib/dominio/pendientera";
import {
  dondeEsta,
  elQueSeMuestra,
  haceCuanto,
  textoDe,
  type LecturaPrioritarios,
  type Prioritario,
} from "@/lib/dominio/prioritarios";
import { RUTA_CIERRE, RUTA_RESUMEN_PISO } from "@/lib/navegacion/bloques";
import { ProveedorPiso, usePiso } from "../_piso/contexto";
import { hora } from "../_piso/formato";
import {
  BotonesPrioritario,
  FranjaPrioritarios,
  useAccionesPrioritario,
  useCambioDePrioritarios,
} from "../_piso/Prioritarios";
import { FranjaAsignados } from "../_piso/Asignados";
import {
  BajoElDedo,
  SinToquesDePaso,
  useCambios,
  useRecorrida,
  type Cambios,
} from "../_piso/recien-movido";
import {
  GrupoAjustes,
  RejillaDeCasillas,
  RenglonAccion,
  RenglonCampo,
  TituloDeGrupo,
} from "../_piso/AjustesDelPendiente";
import type { Objetivo, QuienMira } from "@/lib/dominio/pendientera/elegido";
import {
  actosPropios,
  loDelIntento,
  loQueConsta,
  type Consta,
  type EstaPantalla,
  type Intento,
} from "@/lib/dominio/pendientera/propio";
import { actoDe, parteDelJefe, YO, type Partes } from "@/lib/dominio/pendientera/esperados";
import { noSePudo, useNoSePudoEnHoja } from "../_piso/en-camino";
import { useLoEsperado } from "../_piso/esperados";
import { usePorPaciente } from "../_piso/por-paciente";
import { useElegido } from "./usar-elegido";
import { esDeImagen, umbralEsperaCama } from "@/lib/dominio/censo";
import { masTardeAccion, noSePudoComunAccion, tomarTandaAccion } from "./acciones";
import { useDispositivo, usePantallaModo } from "./usar-modo";
import {
  enviarAccion,
  fallaDeAccionCallada,
  guardarAccion,
  siFallaLaAccion,
  TEXTO_SIN_RESPUESTA,
} from "@/lib/navegacion/acciones";
import { leerAparte } from "@/lib/navegacion/fila";

/**
 * Modo pendientes (Pieza 2; maqueta «modo» de docs/maquetas/pase-de-visita-y-modo-pendientes.html).
 * Solo residentes. Teléfono: pantalla completa, una tarea a la vez, con su acción ahí mismo (la
 * misma del piso: `piso.resolver` imprime la solicitud, captura resultados o abre el embudo).
 * Escritorio: la mesa de trabajo (lo mío en curso, lo que sigue, el equipo) con atajos.
 *
 * Lo del compañero llega por sondeo (cada 8 s pregunta la versión; si cambió, datos frescos): se ve
 * con unos 10 s de retraso, sin websockets. Un prioritario del jefe interrumpe en el acto (la
 * versión del modo incluye la de los prioritarios). Salir no castiga: la tanda sigue tuya mientras
 * avances (45 min sin avance la sueltan), y al volver retoma donde ibas.
 */

const SONDEO_MS = 8_000;

interface PropsModo extends LoDelModo {
  censo: CensoDelDia;
  nombre: string;
}

const leer = (estancias: string[]) => leerAparte("modoPorPaciente", { estancias });

/**
 * Cada visita es una pantalla nueva: Next conserva la ruta oculta con su estado al navegar; la
 * llave `bfcacheId` cambia en cada navegación (como el embudo de ingreso).
 */
export function ModoPendientes({
  resto,
  nombre,
  ...pagina
}: Omit<PropsModo, keyof LoDelModo> & { resto: LoDelModo }) {
  const { bfcacheId } = useRouter();
  const alDia = usePorPaciente(pagina.censo, resto, leer);
  const censo = alDia.censo ?? pagina.censo;
  return <ModoDeEstaVisita key={bfcacheId} censo={censo} nombre={nombre} {...alDia.resto} />;
}

function ModoDeEstaVisita(props: PropsModo) {
  return (
    <ProveedorPiso
      configLabs={props.censo.configLabs}
      rol="residente"
      pacientes={props.censo.pacientes}
      versionCenso={props.censo.generadoEn}
      versionDatos={props.estado?.generadoEn ?? props.censo.generadoEn}
      cuotaAdjuntos={{
        archivos: props.censo.config.adjuntos_max_por_estancia,
        mb: props.censo.config.adjuntos_mb_por_estancia,
      }}
      umbralAntiguedad={props.censo.config.alerta_pendiente_horas}
      umbralFuera={props.censo.config.fuera_alerta_horas}
      umbralEspera={umbralEsperaCama(props.censo.config)}
    >
      <Modo {...props} />
    </ProveedorPiso>
  );
}

// ── Acción de cada tarea ─────────────────────────────────────────────────────────
interface AccionTarea {
  texto: string;
  icono: NombreIcono;
  /** Paso que no es pendiente: su embudo. */
  href?: string;
  /** Se palomea: «Deshacer» unos segundos y pasa al siguiente. */
  palomita?: boolean;
}

function accionDe(t: Tarea): AccionTarea {
  const e = t.paciente.estanciaId;
  if (!t.pendiente) {
    const accion = t.id.split(":")[2];
    if (accion === "egresar")
      return { texto: "Egresar", icono: "puerta", href: `/censo/${e}/egreso` };
    if (accion === "marcar_salida")
      return { texto: "Marcar salida", icono: "bisturi", href: `/censo/${e}/salida` };
    return { texto: "Actualizar", icono: "lapiz", href: `/censo/${e}/actualizar` };
  }
  const p = t.pendiente;
  // Lo que se cumple en su pantalla no se palomea (p1): el cierre de la cirugía, en Quirófano;
  // el código CIE-10 y el complemento, corrigiendo el diagnóstico en la ficha.
  if (p.cirugiaPorCerrar)
    return {
      texto: "Abrir",
      icono: "chevron-derecha",
      href: `${RUTA_CIERRE}/${p.cirugiaPorCerrar}`,
    };
  if (esPendienteDeDiagnostico(p.tipo))
    return { texto: "Corregir", icono: "lapiz", href: `/censo?paciente=${e}&pendiente=${p.id}` };
  if (abreMaterial(p)) return { texto: "Elegir material", icono: "clip" };
  // En espera de su hilo: no se imprime ni se palomea; se ve qué falta.
  if (enEsperaDelHilo(p.hilo)) return { texto: "Ver", icono: "chevron-derecha" };
  if (p.tiempo === "pedir") return { texto: "Imprimir solicitud", icono: "imprimir" };
  if (esperaQueLlegue(p)) return { texto: "Ya llegó", icono: "cheque" };
  if (p.tiempo === "recabar")
    return cierreDe(p.tipo) === "laboratorios"
      ? { texto: "Capturar resultados", icono: "matraz" }
      : p.tipo === "lab_especial" // u1 (0650): pide su resultado
        ? { texto: "Capturar resultado", icono: "matraz" }
        : cierreDe(p.tipo) === "valoracion" // 0670 y 0672: ni la VPA ni la VPO se cierran con «Ya está»
          ? { texto: "Capturar valoración", icono: "cheque" }
          : cierreDe(p.tipo) === "transfusion"
            ? { texto: "Hecho: transfundido", icono: "gota" }
            : esDeImagen(p.tipo) // abre su hoja de fotos (Ángel, 26 dic)
              ? { texto: "Tomar foto", icono: "camara" }
              : cierreDe(p.tipo) === "donadores" // pregunta cuántos (pedido 127 e)
                ? { texto: "Decir cuántos llegaron", icono: "gota" }
                : { texto: "Ya está", icono: "cheque" };
  if (EMBUDO_DE_PENDIENTE[p.tipo]) return { texto: "Abrir", icono: "chevron-derecha" };
  if (PREGUNTA_DE_PENDIENTE[p.tipo]) return { texto: "Contestar", icono: "pregunta" };
  return { texto: "Hecho", icono: "cheque", palomita: true };
}

const conCama = (t: Pick<Tarea, "paciente">) =>
  t.paciente.cama
    ? `la ${t.paciente.cama}`
    : t.paciente.enEspera
      ? (t.paciente.lugarEspera ?? "urgencias")
      : t.paciente.nombre;

const camaCorta = (t: Pick<Tarea, "paciente">) =>
  t.paciente.cama ?? (t.paciente.enEspera ? "URG" : "—");

/** Lo leído, por partes (`pendientera/esperados.ts`): lo que cambia aquí sin que lo toque quien mira, frena. */
function loQueSeLeyo(
  censo: CensoDelDia,
  estado: EstadoModo | null,
  { activos, entregaPedida }: LecturaPrioritarios,
): Partes {
  const quien = (id: string) => (id === estado?.yo ? YO : id);
  const aplazados = new Map<string, string[]>();
  for (const a of estado?.aplazamientos ?? [])
    aplazados.set(a.pendienteId, [
      ...(aplazados.get(a.pendienteId) ?? []),
      `${quien(a.persona.id)} ${a.en}`,
    ]);
  return Object.fromEntries([
    ["entrega", entregaPedida?.pedidaEn ?? ""],
    ...censo.pacientes.flatMap((p) => [
      [`e:${p.estancia_id}`, `${p.cama} ${p.estadoEfectivo}`],
      ...p.pendientes.flatMap((x) => [
        [
          `p:${x.id}`,
          [p.estancia_id, p.cama, x.tipo, x.descripcion, x.asignacion?.a.id, x.hilo?.fase].join(
            " ",
          ),
        ],
        ...(x.solicitud ? [[`s:${x.id}`, x.solicitud.desde]] : []),
      ]),
    ]),
    ...(estado?.tomas ?? [])
      .filter((t) => t.vigente)
      .map((t) => [`t:${t.pendienteId}`, quien(t.persona.id)]),
    ...[...aplazados].map(([id, x]) => [`a:${id}`, x.join()]),
    ...activos.map((p) => [`j:${p.pendienteId}`, parteDelJefe(p)]),
  ]);
}

// ── Pantalla ───────────────────────────────────────────────────────────────────
function Modo({ censo, estado, prioritarios, nombre, version }: PropsModo) {
  const router = useRouter();
  const piso = usePiso();
  const { lugarAviso } = piso;
  const [dispositivo, setDispositivo] = useDispositivo();
  const pantalla = usePantallaModo(censo, estado, piso.oculto, dispositivo);
  const [ocupado, iniciar] = useGuardarEnOrden();
  const [verTodos, setVerTodos] = useState(false);
  const [noAhora, setNoAhora] = useState<{ tareas: Tarea[]; titulo: string } | null>(null);
  /** Pasos (egresar…) que dije «No ahora» en esta visita: no se guardan (no son pendientes). */
  const [saltados, setSaltados] = useState<ReadonlySet<string>>(() => new Set());
  // Lo que se tocó en esta pantalla (`propio.ts`): con el mismo enlace puede haber otra abierta.
  const { lista: esperados } = useLoEsperado(piso.esperados);
  /** Las tandas que se empezaron aquí, y el paciente en que se vio que abrían. */
  const [tandas, setTandas] = useState<ReadonlyMap<string, string>>(() => new Map());
  const [intentos, setIntentos] = useState<ReadonlyMap<string, Intento>>(() => new Map());
  const [guardados, setGuardados] = useState<readonly string[]>([]);
  const ahora = estado?.generadoEn ?? censo.generadoEn;

  // Sondeo: latido (dice desde dónde trabajo) y versión; si cambió algo, datos frescos.
  const vista = useRef(version);
  // Lo que ya llegó, por el en vivo o por otra lectura, no se vuelve a pedir en el sondeo.
  useEffect(() => {
    if (version !== null) vista.current = version;
  }, [version]);
  useEffect(() => {
    let vivo = true;
    async function latir() {
      if (document.visibilityState !== "visible") return;
      const v = await leerAparte("latidoDelModo", { dispositivo }).catch(fallaDeAccionCallada);
      if (!vivo || v === null) return;
      if (vista.current !== null && v !== vista.current) {
        vista.current = v;
        router.refresh();
      } else vista.current = v;
    }
    void latir();
    const t = window.setInterval(latir, SONDEO_MS);
    const alVolver = () => {
      if (document.visibilityState === "visible") void latir();
    };
    document.addEventListener("visibilitychange", alVolver);
    return () => {
      vivo = false;
      window.clearInterval(t);
      document.removeEventListener("visibilitychange", alVolver);
    };
  }, [router, dispositivo]);

  // Prioritario del jefe: interrumpe en el acto (solo «Voy yo»/«Hecho» y «No se pudo»).
  const visibles = {
    ...prioritarios,
    activos: prioritarios.activos.filter((p) => !piso.oculto(p.pendienteId)),
  };
  const prioritario = elQueSeMuestra(visibles);
  const interrumpe = prioritario?.escalon ? prioritario : null;
  const cola = (pantalla?.cola ?? []).filter((t) => !t.tareas.every((x) => saltados.has(x.id)));
  const propuesta = cola[0] ?? null;
  const enCurso = pantalla?.enCurso?.actual ? pantalla.enCurso : null;

  // Lo que hizo quien mira en esta pantalla (`propio.ts`): dice si lo que se fue de la vista se fue por él.
  const mias = (estado?.tomas ?? []).filter((t) => t.persona.id === estado?.yo);
  const consta = (id: string): Consta[] => {
    const p = prioritarios.activos.find((x) => x.pendienteId === id);
    const [tengo, no] = [p?.loTengo ? p.loTiene?.desde : null, p?.noSePudo];
    return [
      ...loQueConsta(id, estado),
      ...(tengo ? [{ en: tengo, acto: `tomado:${tengo}` }] : []),
      ...(no && no.por?.id === estado?.yo ? [{ en: no.en, acto: `no_se_pudo:${no.en}` }] : []),
    ];
  };
  const vecesGuardado = (id: string) => guardados.filter((x) => x === id).length + piso.pedidos(id);
  const aqui: EstaPantalla = {
    oculto: piso.oculto,
    saltados,
    tandas,
    intentos,
    guardados: vecesGuardado,
    seEspera: (id) => esperados.some((e) => actoDe(e, id)),
  };
  // Cada toque se queda con lo que consta de él la primera vez que se ve: lo que siga es de otro aparato.
  const recien = [...intentos].flatMap(([id, i]): [string, Intento][] => {
    const suyos = i.suyos ? [] : loDelIntento(id, aqui, consta(id));
    return suyos.length ? [[id, { ...i, suyos }]] : [];
  });
  if (recien.length) setIntentos(new Map([...intentos, ...recien]));
  const intentar = (ids: string[]) =>
    setIntentos(
      new Map([
        ...intentos,
        ...ids.map((id): [string, Intento] => [
          id,
          { previos: consta(id).map((c) => c.acto), guardados: vecesGuardado(id) },
        ]),
      ]),
    );
  const seGuardo = (ids: string[]) => setGuardados((x) => [...x, ...ids]);
  const quien: QuienMira = {
    actosDe: (id) => actosPropios(id, estado, aqui, consta(id)),
    ultimaToma: mias.reduce((m, t) => (t.tomadaEn > m ? t.tomadaEn : m), ""),
  };
  const objetivo = (clave: string, xs: { id: string; estanciaId: string }[]): Objetivo => {
    const toma = mias.find((t) => t.vigente && t.pendienteId === clave);
    return {
      clave,
      pacientes: xs.map((x) => x.estanciaId),
      actos: Object.fromEntries(xs.map((x) => [x.id, quien.actosDe(x.id)])),
      tomadoEn: toma?.tomadaEn ?? null,
      abria: toma && tandas.get(toma.tanda),
    };
  };
  const deTareas = (clave: string, ts: Tarea[]) =>
    objetivo(
      clave,
      ts.map((t) => ({ id: t.id, estanciaId: t.paciente.estanciaId })),
    );
  const deTanda = (t: Tanda) => deTareas(claveDe(t), t.tareas);
  const dePaso = (t: Tarea) => ({ ...deTareas(t.id, [t]), boton: accionDe(t).texto });
  // Teléfono e iPad: una cosa a la vez. La computadora escoge en su lista (`Mesa`).
  const unaVez = useElegido(
    interrumpe
      ? [
          {
            ...objetivo(interrumpe.p.pendienteId, [
              { id: interrumpe.p.pendienteId, estanciaId: interrumpe.p.estanciaId },
            ]),
            // «Voy yo» cambia su botón por «Hecho».
            tomadoEn: interrumpe.p.loTengo ? (interrumpe.p.loTiene?.desde ?? null) : null,
            boton: interrumpe.boton ?? undefined,
          },
        ]
      : enCurso?.actual
        ? [dePaso(enCurso.actual)]
        : propuesta
          ? [deTanda(propuesta)]
          : [],
    quien,
    pantalla ? dispositivo : null,
  );
  const accionesPrioritario = useAccionesPrioritario(
    (estanciaId, pendienteId) =>
      router.push(`/censo?paciente=${estanciaId}${pendienteId ? `&pendiente=${pendienteId}` : ""}`),
    false,
    unaVez.listo,
    { alTocar: (p) => intentar([p.pendienteId]), alGuardar: (p) => seGuardo([p.pendienteId]) },
  );
  const abiertos = (enCurso?.pasos ?? []).filter(
    (p) => (p.estado === "actual" || p.estado === "pendiente") && p.tarea,
  );
  const enLaMesa = useElegido(
    [
      ...abiertos.map((p) => dePaso(p.tarea!)),
      ...(!enCurso && propuesta ? [deTanda(propuesta)] : []),
    ],
    quien,
    pantalla ? `mesa:${dispositivo}` : null,
  );
  const cambios = useCambios(
    loQueSeLeyo(censo, estado, prioritarios),
    [
      dispositivo,
      ...saltados,
      ...intentos.keys(),
      ...censo.pacientes.flatMap((p) => p.pendientes.map((x) => x.id).filter(piso.oculto)),
    ].join(),
    ocupado || accionesPrioritario.ocupado,
  );
  // Las tandas cambian de contenido en su lugar; lo que se mueve de lugar lo cuida `BajoElDedo`.
  const recorrida = useRecorrida(
    cola.map((t) => [t.clave, ...t.tareas.map((x) => x.id)].join()).join(";"),
    cambios,
  );
  // Al irse de la franja lo que hizo, la mesa sube: su segundo toque tampoco cae en ella.
  const franja = useCambioDePrioritarios(visibles.activos, cambios);

  if (!pantalla) {
    return (
      <Marco nombre={nombre} dispositivo={dispositivo}>
        <p role="alert" className="px-4 py-10 text-center text-cuerpo text-texto-secundario">
          No se pudo leer el modo pendientes. Revisa la conexión y vuelve a intentarlo.
        </p>
      </Marco>
    );
  }

  /**
   * Lo único que toma, hace o aplaza en esta pantalla. Cada acción recibe `visto`: la clave de lo que la
   * persona tenía delante. Si eso ya no es lo que recibe el toque, no hace nada (y contesta `false`), así
   * que ningún botón puede actuar sobre otro paciente por olvidar preguntarlo.
   */
  const actosCon = (puede: (visto: string) => boolean): Actos => ({
    empezar: (visto, t) => puede(visto) && (tomar(t), true),
    hacer: (visto, t) => puede(visto) && (completar(t), true),
    pedirNoAhora: (visto, ts, titulo) => puede(visto) && (abrirNoAhora(ts, titulo), true),
  });

  function tomar(t: Tanda) {
    const ids = t.tareas.flatMap((x) => (x.pendiente ? [x.pendiente.id] : []));
    const primero = t.tareas[0].paciente.estanciaId;
    if (!ids.length) {
      const a = accionDe(t.tareas[0]);
      if (a.href) router.push(a.href);
      return;
    }
    const llevaba = mias.filter((x) => x.vigente).map((x) => x.pendienteId);
    let espera: ReturnType<typeof piso.esperados.esperar> | undefined;
    guardarAccion(
      iniciar,
      {
        nombre: "Empezar",
        accion: (pendientes: string[], tanda: string) => {
          setTandas((x) => new Map(x).set(tanda, primero));
          espera = piso.esperados.esperar({ acto: "empezar", ids, llevaba });
          // Suelta lo que llevaba: del prioritario del jefe, solo quien lo tiene dice que no se pudo.
          const suelta = prioritarios.activos.flatMap((x) =>
            llevaba.includes(x.pendienteId) ? [x.pendienteId] : [],
          );
          return enOrden(tomarTandaAccion, { de: () => suelta, cierra: false })(pendientes, tanda);
        },
        args: (clave) => [ids, clave],
        repetible: true,
      },
      (r) => {
        if (!piso.revisar(r)) return espera?.fallo();
        espera?.guardado();
        if (r.valor.deOtros.length) {
          const quien = [...new Set(r.valor.deOtros.map((x) => x.nombre))].join(", ");
          piso.avisar({
            titulo: r.valor.tomados.length ? `Parte ya la lleva ${quien}` : `Ya la tomó ${quien}`,
            mensaje: r.valor.tomados.length ? "Lo demás es tuyo." : "Te proponemos otra cosa.",
            icono: "persona",
            tono: "acento",
          });
        }
      },
      () => espera?.fallo(),
    );
  }

  function completar(t: Tarea) {
    const a = accionDe(t);
    if (a.href) {
      router.push(a.href);
      return;
    }
    const p = t.pendiente!;
    intentar([p.id]);
    piso.resolver(
      p.id,
      p.texto,
      { estanciaId: t.paciente.estanciaId, tipo: p.tipo, paciente: t.paciente.nombre },
      { yaLlego: true },
    );
  }

  function abrirNoAhora(tareas: Tarea[], titulo: string) {
    const pendientes = tareas.filter((x) => x.pendiente);
    if (!pendientes.length) {
      setSaltados(new Set([...saltados, ...tareas.map((x) => x.id)]));
      return;
    }
    intentar(pendientes.map((x) => x.id));
    setNoAhora({ tareas: pendientes, titulo });
  }

  const actual = enCurso?.actual ?? null;
  const tanda = enCurso;

  const comun = {
    cambios,
    alTocarPrioritario: (p: Prioritario) => intentar([p.pendienteId]),
    pantalla,
    ahora,
    ocupado,
    abrirTodos: () => setVerTodos(true),
  };
  // En una lista, solo si no se acaba de recorrer; lo elegido, solo si sigue siendo eso.
  const enLista = (visto: string) =>
    !recorrida.ajeno() &&
    !recorrida.propio() &&
    !franja.propio() &&
    cola.some((t) => visto === `renglon:${t.clave}`);
  const actosDeLista = actosCon(enLista);

  const deUnaVez = {
    ...comun,
    ...actosCon((visto) => visto === unaVez.elegido.clave && unaVez.listo()),
    alSeguir: unaVez.elegido.suelto ? () => unaVez.seguirCon(0) : undefined,
  };

  return (
    <Marco
      nombre={nombre}
      dispositivo={dispositivo}
      pantalla={pantalla}
      alCambiar={setDispositivo}
      ahora={ahora}
    >
      {/* Teléfono y tableta: una cosa a la vez. */}
      <div className="flex min-h-[calc(100dvh-0.5rem)] flex-col lg:hidden" data-modo-telefono="">
        <NavTelefono pantalla={pantalla} enCurso={tanda} />
        {tanda?.actual ? (
          <div className="h-1 bg-relleno" aria-hidden="true">
            <div
              className="h-full bg-acento-solido transition-[width] duration-(--duracion-media)"
              style={{ width: `${Math.round((tanda.hechas / Math.max(1, tanda.total)) * 100)}%` }}
            />
          </div>
        ) : null}
        <main className="flex flex-1 flex-col px-4 pt-5 pb-4" id="modo">
          {/* Lo asignado (0595): el título a la vista; la lista, a un toque (una cosa a la vez). */}
          <SinToquesDePaso datos={censo}>
            <FranjaAsignados
              plegada
              className="mb-4"
              alAbrir={(e, p) => router.push(`/censo?paciente=${e}&pendiente=${p}`)}
            />
          </SinToquesDePaso>
          {interrumpe ? (
            <PantallaPrioritario
              alSeguir={deUnaVez.alSeguir}
              key={interrumpe.p.pendienteId}
              sel={interrumpe}
              ahora={ahora}
              enPausa={tanda}
              acciones={accionesPrioritario}
            />
          ) : actual ? (
            <PantallaTarea
              key={actual.id}
              t={actual}
              siguiente={tanda?.siguiente ?? null}
              {...deUnaVez}
            />
          ) : propuesta ? (
            <PantallaPropuesta
              key={propuesta.clave}
              t={propuesta}
              despues={cola.slice(1, 3)}
              {...deUnaVez}
            />
          ) : (
            <PantallaAlCorriente {...comun} />
          )}
          {/* El aviso («Resuelto · Deshacer») sale aquí: pegado abajo como la barra de acciones
              (`Pie`) y justo encima de ella (su alto lo da `Pie`), sin tapar «Salir» ni los
              botones. Fuera de cada pantalla: no se desmonta al pasar a la siguiente tarea. */}
          <div className="sticky bottom-0 z-50 h-0">
            <div
              ref={lugarAviso}
              className="absolute -inset-x-4 bottom-[var(--alto-pie,0px)] h-0"
            />
          </div>
        </main>
      </div>

      {/* Escritorio: la mesa de trabajo. */}
      <div className="hidden lg:block" data-modo-escritorio="">
        <Mesa
          key={dispositivo}
          {...comun}
          {...actosCon((visto) =>
            visto === enLaMesa.elegido.clave
              ? !franja.propio() && enLaMesa.listo()
              : enLista(visto),
          )}
          // La tecla no apunta a un lugar: solo cuenta que siga elegido.
          conTecla={actosCon((visto) => visto === enLaMesa.elegido.clave && enLaMesa.listo())}
          eleccion={enLaMesa}
          abiertos={abiertos}
          cola={cola}
          enCurso={tanda}
          prioritarios={visibles}
          alAbrirFicha={(e, p) => router.push(`/censo?paciente=${e}${p ? `&pendiente=${p}` : ""}`)}
        />
      </div>

      <HojaNoAhora
        abierta={noAhora}
        alCerrar={() => setNoAhora(null)}
        alGuardar={seGuardo}
        siguiente={tanda?.siguiente ?? null}
      />
      <HojaTodos
        abierta={verTodos}
        alCerrar={() => setVerTodos(false)}
        pantalla={pantalla}
        cola={cola}
        ahora={ahora}
        cambios={cambios}
        alEmpezar={(visto, t) => {
          if (actosDeLista.empezar(visto, t)) setVerTodos(false);
        }}
      />
    </Marco>
  );
}

/** `visto`: la clave de lo que la persona tenía delante. `false` si no se hizo. */
interface Actos {
  empezar: (visto: string, t: Tanda) => boolean;
  hacer: (visto: string, t: Tarea) => boolean;
  pedirNoAhora: (visto: string, ts: Tarea[], titulo: string) => boolean;
}

interface Comun {
  cambios: Cambios;
  alTocarPrioritario: (p: Prioritario) => void;
  pantalla: PantallaModo;
  ahora: string;
  ocupado: boolean;
  abrirTodos: () => void;
  /** Lo que se ve cambió solo: en vez de sus acciones, un botón para escogerlo. */
  alSeguir?: () => void;
}

// ── Marco: encabezado del escritorio ────────────────────────────────────────────
function Marco({
  nombre,
  dispositivo,
  pantalla,
  alCambiar,
  ahora,
  children,
}: {
  nombre: string;
  dispositivo: "telefono" | "computadora";
  pantalla?: PantallaModo;
  alCambiar?: (d: "telefono" | "computadora") => void;
  ahora?: string;
  children: ReactNode;
}) {
  return (
    <div className="flex flex-col">
      <header className="hidden flex-wrap items-center gap-x-3 gap-y-2 px-6 pt-6 pb-3 lg:flex">
        {/* El título en su renglón; el estado del piso y los controles, en el de abajo. */}
        <div data-encabezado-pantalla="" className="flex min-w-0 basis-full flex-col">
          <h1 className="text-titulo-2 font-bold tracking-[-0.02em] text-texto">Modo pendientes</h1>
          <span className="text-subencabezado text-texto-secundario">
            {nombre} · {dispositivo === "computadora" ? "en computadora" : "de recorrido"}
          </span>
        </div>
        <div className="ml-auto flex items-center gap-3">
          {pantalla ? (
            <span className="text-pie text-texto-secundario tabular-nums" data-piso-modo="">
              Piso: {pantalla.piso.abiertos} abiertos · {pantalla.piso.tomados} tomados
              {ahora ? ` · ${hora(ahora)}` : ""}
            </span>
          ) : null}
          {alCambiar ? (
            <div
              role="radiogroup"
              aria-label="Desde dónde trabajas"
              className="inline-flex rounded-full bg-relleno p-0.5"
            >
              {(
                [
                  ["telefono", "Recorrido"],
                  ["computadora", "Escritorio"],
                ] as const
              ).map(([d, t]) => (
                <button
                  key={d}
                  type="button"
                  role="radio"
                  aria-checked={dispositivo === d}
                  onClick={() => alCambiar(d)}
                  className={clases(
                    "h-8 rounded-full px-3.5 text-pie font-semibold transition-colors duration-(--duracion-rapida)",
                    dispositivo === d
                      ? "bg-superficie text-texto shadow-sm"
                      : "text-texto-secundario",
                  )}
                >
                  {t}
                </button>
              ))}
            </div>
          ) : null}
        </div>
      </header>
      {children}
    </div>
  );
}

function NavTelefono({
  pantalla,
  enCurso,
}: {
  pantalla: PantallaModo;
  enCurso: PantallaModo["enCurso"];
}) {
  return (
    <nav className="flex items-center justify-between gap-3 px-4 pt-[calc(var(--zona-superior)+0.75rem)] pb-2">
      <EnlaceTransicion
        href={RUTA_RESUMEN_PISO}
        transicion="volver"
        className="boton-resorte -ml-2 inline-flex h-11 items-center gap-1 rounded-full px-2 text-cuerpo font-semibold text-acento"
        data-salir-modo=""
      >
        <Icono nombre="cruz" tamano={16} grosor={2.6} />
        Salir
      </EnlaceTransicion>
      <span className="text-subencabezado text-texto-secundario tabular-nums" data-cuenta-modo="">
        {enCurso?.actual ? (
          <>
            {enCurso.titulo} ·{" "}
            <b className="text-texto">
              {Math.min(enCurso.total, enCurso.hechas + 1)} de {enCurso.total}
            </b>
          </>
        ) : (
          <>
            <b className="text-texto">{pantalla.hechosHoy}</b> hechos hoy
            {pantalla.quedan ? (
              <>
                {" "}
                · quedan <b className="text-texto">{pantalla.quedan}</b>
              </>
            ) : null}
          </>
        )}
      </span>
    </nav>
  );
}

const KICKER = "text-pie font-bold tracking-[0.04em] text-texto-secundario uppercase";
const TITULO = "text-titulo-2 font-bold tracking-[-0.02em] text-texto text-pretty";

function Porque({ razones, numeradas = true }: { razones: string[]; numeradas?: boolean }) {
  if (!razones.length) return null;
  return (
    <ol className="flex list-none flex-col gap-2 pl-0" data-porque="">
      {razones.map((r, i) => (
        <li key={r} className="flex items-start gap-2.5 text-subencabezado text-texto">
          <span
            aria-hidden="true"
            className="mt-px inline-flex size-5 shrink-0 items-center justify-center rounded-full bg-acento-suave text-[0.6875rem] font-bold text-acento"
          >
            {numeradas ? i + 1 : "›"}
          </span>
          <span className="text-pretty">{r}</span>
        </li>
      ))}
    </ol>
  );
}

function Pie({ children, nota }: { children: ReactNode; nota?: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  // Su alto, a la columna del teléfono: el lugar del aviso queda justo encima.
  useLayoutEffect(() => {
    const el = ref.current;
    const columna = el?.closest<HTMLElement>("[data-modo-telefono]");
    if (!el || !columna) return;
    const medir = () => columna.style.setProperty("--alto-pie", `${el.offsetHeight}px`);
    medir();
    const observador = new ResizeObserver(medir);
    observador.observe(el);
    return () => observador.disconnect();
  }, []);
  return (
    <div
      ref={ref}
      className="sticky bottom-0 mt-auto flex flex-col gap-2 bg-gradient-to-t from-fondo via-fondo/95 to-transparent pt-4 pb-[max(env(safe-area-inset-bottom),0.75rem)]"
    >
      {children}
      {nota ? <span className="text-center text-pie text-texto-secundario">{nota}</span> : null}
    </div>
  );
}

/** Cambió sin que la persona lo tocara: sus acciones esperan a que lo escoja (`pendientera/elegido`). */
function SeguirCon({
  que,
  alSeguir,
  compacto = false,
}: {
  que: string;
  alSeguir: () => void;
  compacto?: boolean;
}) {
  return (
    <>
      <p
        role="status"
        className={clases("text-subencabezado text-texto-secundario", !compacto && "text-center")}
      >
        Cambió mientras lo veías.
      </p>
      <Boton
        {...(compacto ? { tamano: "compacto" } : { ancho: "completo", tamano: "grande" })}
        variante="tintado"
        onClick={alSeguir}
        data-seguir-con=""
      >
        Seguir con {que}
      </Boton>
    </>
  );
}

/** La clave de una propuesta como cosa elegida. */
const claveDe = (t: Tanda) => `tanda:${t.clave}`;

/** «la 302», o «esto» si son varios pacientes. */
const conQuien = (ts: readonly Tarea[]) =>
  new Set(ts.map((t) => t.paciente.estanciaId)).size === 1 ? conCama(ts[0]) : "esto";

function lineaCompanero(c: CompaneroAhora, ahora: string): string | null {
  if (!c.titulo) return null;
  const lugar = c.dispositivo === "computadora" ? "en computadora" : "de recorrido";
  return `${c.persona.nombre}, ${lugar}: ${c.titulo.charAt(0).toLowerCase()}${c.titulo.slice(1)}, ${c.hechas} de ${c.total} · ${haceCuanto(c.desde, ahora)}`;
}

// ── 1. La propuesta ─────────────────────────────────────────────────────────────
function PantallaPropuesta({
  t,
  despues,
  pantalla,
  ahora,
  ocupado,
  empezar,
  pedirNoAhora,
  abrirTodos,
  alSeguir,
}: Comun & Actos & { t: Tanda; despues: Tanda[] }) {
  const companero = pantalla.equipo.map((c) => lineaCompanero(c, ahora)).find(Boolean);
  return (
    <section
      className="flex flex-1 flex-col gap-4 animate-paso-adelante"
      data-propuesta={t.clave}
      aria-labelledby="titulo-propuesta"
    >
      <span className={KICKER}>Sigue</span>
      <h2 id="titulo-propuesta" className={TITULO}>
        {t.titulo}
      </h2>
      <p className="-mt-2 text-cuerpo text-texto-secundario">
        {t.donde}
        {t.tareas.length > 1 ? ". En ese orden." : "."}
      </p>
      <Porque razones={t.razones} />
      {despues.length ? (
        <p className="text-subencabezado text-texto-secundario">
          Después:{" "}
          {despues.map((d, i) => (
            <span key={d.clave}>
              {i ? " · " : ""}
              <b className="font-semibold text-texto">{d.titulo}</b>
            </span>
          ))}
        </p>
      ) : null}
      {companero ? <p className="text-subencabezado text-texto-secundario">{companero}</p> : null}
      <Pie nota={<BotonTodos alAbrir={abrirTodos} />}>
        {alSeguir ? (
          <SeguirCon que={conQuien(t.tareas)} alSeguir={alSeguir} />
        ) : (
          <>
            <Boton
              ancho="completo"
              tamano="grande"
              onClick={() => empezar(claveDe(t), t)}
              cargando={ocupado}
              data-empezar=""
            >
              Empezar
            </Boton>
            <Boton
              ancho="completo"
              variante="gris"
              onClick={() => pedirNoAhora(claveDe(t), t.tareas, t.titulo)}
              data-no-ahora=""
            >
              No ahora
            </Boton>
          </>
        )}
      </Pie>
    </section>
  );
}

function BotonTodos({ alAbrir }: { alAbrir: () => void }) {
  return (
    <button
      type="button"
      onClick={alAbrir}
      className="h-9 font-semibold text-acento"
      data-ver-todos=""
    >
      Ver todos los pendientes del piso
    </button>
  );
}

// ── 2. Un pendiente a la vez ────────────────────────────────────────────────────
function PantallaTarea({
  t,
  siguiente,
  ahora,
  ocupado,
  hacer,
  pedirNoAhora,
  abrirTodos,
  alSeguir,
}: Comun & Actos & { t: Tarea; siguiente: Tarea | null }) {
  const a = accionDe(t);
  const p = t.pendiente;
  const lineas = [
    p?.descripcion ?? null,
    p?.solicitud
      ? `Solicitud ${p.solicitud.impresa ? "impresa" : "entregada"} ${hora(p.solicitud.desde)}${p.solicitud.por ? ` por ${p.solicitud.por.nombre}` : ""}.`
      : null,
    ...razonesDe([t]).slice(0, 1),
  ].filter((x): x is string => Boolean(x));
  return (
    <section
      className="flex flex-1 flex-col gap-4 animate-paso-adelante"
      data-tarea={t.id}
      aria-labelledby="titulo-tarea"
    >
      <span className={KICKER}>Ahora</span>
      <h2 id="titulo-tarea" className={TITULO}>
        {t.titulo} · {conCama(t)}
      </h2>
      <FilaPaciente t={t} />
      <Porque razones={lineas} numeradas={false} />
      {siguiente ? (
        <p className="text-subencabezado text-texto-secundario">
          Sigue:{" "}
          <b className="font-semibold text-texto">
            {camaCorta(siguiente)} · {siguiente.paciente.nombre}
          </b>
        </p>
      ) : null}
      <Pie
        nota={
          <span className="flex flex-col items-center">
            {a.palomita ? (
              <span>Al tocar «Hecho» pasa solo al siguiente. Queda «Deshacer» unos segundos.</span>
            ) : null}
            <BotonTodos alAbrir={abrirTodos} />
          </span>
        }
      >
        {alSeguir ? (
          <SeguirCon que={conCama(t)} alSeguir={alSeguir} />
        ) : (
          <>
            <Boton
              ancho="completo"
              tamano="grande"
              icono={a.icono}
              onClick={() => hacer(t.id, t)}
              disabled={ocupado}
              data-hacer=""
            >
              {a.texto}
            </Boton>
            <Boton
              ancho="completo"
              variante="gris"
              onClick={() => pedirNoAhora(t.id, [t], conCama(t))}
              data-no-ahora=""
            >
              No ahora
            </Boton>
          </>
        )}
      </Pie>
      <span className="sr-only" aria-live="polite">
        {t.titulo} · {conCama(t)} · {hora(ahora)}
      </span>
    </section>
  );
}

function FilaPaciente({ t }: { t: Tarea }) {
  return (
    <div className="esquina-continua flex items-center gap-3 rounded-grupo bg-superficie px-3.5 py-3">
      <span
        className={clases(
          "inline-flex h-9 max-w-[6.5rem] min-w-11 shrink-0 items-center justify-center rounded-[10px] px-2 font-bold tabular-nums",
          t.paciente.grave ? "bg-rojo text-sobre-rojo" : "bg-relleno text-texto",
        )}
      >
        <TextoCama
          cama={camaCorta(t)}
          tamanos={{ normal: "text-subencabezado", media: "text-[13px]", chica: "text-[11px]" }}
        />
      </span>
      <div className="flex min-w-0 flex-col">
        <b className="truncate text-cuerpo font-semibold text-texto">{t.paciente.nombre}</b>
        {t.paciente.detalle ? (
          <small className="truncate text-pie text-texto-secundario">{t.paciente.detalle}</small>
        ) : null}
      </div>
    </div>
  );
}

// ── 5. El prioritario del jefe ──────────────────────────────────────────────────
function PantallaPrioritario({
  sel,
  ahora,
  enPausa,
  acciones,
  alSeguir,
}: {
  alSeguir?: () => void;
  sel: NonNullable<ReturnType<typeof elQueSeMuestra>>;
  ahora: string;
  enPausa: PantallaModo["enCurso"];
  acciones: ReturnType<typeof useAccionesPrioritario>;
}) {
  const { p, boton } = sel;
  const para = p.loTengo ? "lo tienes tú" : p.paraMi ? "para ti" : "a quien lo tome";
  return (
    <section
      className="flex flex-1 flex-col gap-4 animate-paso-adelante"
      data-modo-prioritario={p.pendienteId}
      aria-labelledby="titulo-prioritario"
    >
      <div className="esquina-continua flex flex-col gap-1 rounded-grupo bg-rojo px-4 py-3.5 text-sobre-rojo">
        <span className="text-pie font-semibold opacity-90">
          El jefe marcó esto como prioritario · {haceCuanto(p.marcadaEn, ahora)}
        </span>
        <b id="titulo-prioritario" className="text-titulo-3 font-bold text-pretty">
          {textoDe(p)}
        </b>
        <small className="text-subencabezado opacity-90">
          {dondeEsta(p)} · {para}
        </small>
      </div>
      <p className="flex items-start gap-2.5 text-subencabezado text-texto">
        <Icono
          nombre="atencion"
          tamano={18}
          grosor={2.4}
          className="mt-px shrink-0 text-rojo-texto"
        />
        Va antes que todo lo demás. No se puede dejar para más tarde.
      </p>
      {enPausa?.actual ? (
        <p className="text-subencabezado text-texto-secundario" data-en-pausa="">
          En pausa:{" "}
          <b className="font-semibold text-texto">
            {enPausa.titulo} · {Math.min(enPausa.total, enPausa.hechas + 1)} de {enPausa.total}
          </b>
          . Vuelve sola al terminar.
        </p>
      ) : null}
      <Pie>
        {alSeguir ? (
          <SeguirCon que={dondeEsta(p)} alSeguir={alSeguir} />
        ) : (
          <div className="flex justify-center [&_[data-botones-prioritario]]:w-full [&_[data-botones-prioritario]]:flex-col [&_[data-botones-prioritario]>button]:w-full">
            <BotonesPrioritario p={p} boton={boton} relleno acciones={acciones} />
          </div>
        )}
      </Pie>
      {acciones.hoja}
    </section>
  );
}

// ── 6. Al corriente ─────────────────────────────────────────────────────────────
function PantallaAlCorriente({ pantalla, abrirTodos }: Comun) {
  const a = pantalla.alCorriente;
  const motivos: [number, string][] = [];
  if (a.esperanRespuesta)
    motivos.push([a.esperanRespuesta, "esperan resultado o respuesta de otro servicio."]);
  for (const l of a.lleva)
    motivos.push([
      l.n,
      l.porLugar
        ? `${l.n === 1 ? "es" : "son"} de ${pantalla.deOtroLugar.find((x) => x.quien?.id === l.persona.id)?.tanda.lugar === "escritorio" ? "computadora" : "recorrido"}; ${l.n === 1 ? "lo lleva" : "los lleva"} ${l.persona.nombre}.`
        : `${l.n === 1 ? "lo lleva" : "los lleva"} ${l.persona.nombre}.`,
    ]);
  if (a.noSePudo.length)
    motivos.push([
      a.noSePudo.length,
      `no se pudo hoy: ${a.noSePudo.map((x) => `${x.cama ?? x.nombre}, ${x.motivo.toLowerCase()}`).join("; ")}.`,
    ]);
  if (a.masTarde)
    motivos.push([
      a.masTarde,
      a.masTarde === 1 ? "lo dejaste para más tarde." : "los dejaste para más tarde.",
    ]);
  return (
    <section
      className="flex flex-1 flex-col items-center gap-4 pt-6 text-center animate-aparecer"
      data-al-corriente=""
    >
      <span
        aria-hidden="true"
        className="inline-flex size-16 items-center justify-center rounded-full bg-verde text-sobre-acento"
      >
        <Icono nombre="cheque" tamano={30} grosor={2.8} />
      </span>
      <h2 className={TITULO}>Por ahora, nada más para ti</h2>
      <p className="-mt-2 text-cuerpo text-texto-secundario">
        Argus te avisa aquí mismo cuando haya algo que hacer.
      </p>
      {motivos.length ? (
        <ul className="flex w-full list-none flex-col gap-2 pl-0 text-left">
          {motivos.map(([n, t]) => (
            <li key={t} className="flex items-start gap-2.5 text-subencabezado text-texto">
              <span className="inline-flex size-6 shrink-0 items-center justify-center rounded-full bg-relleno text-pie font-bold tabular-nums">
                {n}
              </span>
              <span className="text-pretty">{t}</span>
            </li>
          ))}
        </ul>
      ) : null}
      <Pie>
        <Boton ancho="completo" variante="gris" onClick={abrirTodos} data-ver-todos="">
          Ver todos los pendientes del piso
        </Boton>
        <EnlaceTransicion
          href={RUTA_RESUMEN_PISO}
          transicion="volver"
          className="boton-resorte inline-flex min-h-toque w-full items-center justify-center rounded-full bg-acento-solido px-5 text-cuerpo font-semibold text-sobre-acento"
        >
          Volver a Resumen de piso
        </EnlaceTransicion>
      </Pie>
    </section>
  );
}

// ── «No ahora» ─────────────────────────────────────────────────────────────────
const MOTIVOS = Object.entries(MOTIVO_TEXTO) as [MotivoNoSePudoModo, string][];

function HojaNoAhora({
  abierta,
  alCerrar,
  alGuardar,
  siguiente,
}: {
  abierta: { tareas: Tarea[]; titulo: string } | null;
  alCerrar: () => void;
  alGuardar: (ids: string[]) => void;
  siguiente: Tarea | null;
}) {
  const piso = usePiso();
  const [motivo, setMotivo] = useState<MotivoNoSePudoModo | null>(null);
  const [nota, setNota] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [de, setDe] = useState<string | null>(null);
  const clave = abierta?.tareas.map((t) => t.id).join(",") ?? null;
  if (clave !== de) {
    setDe(clave);
    setMotivo(null);
    setNota("");
    setError(null);
  }
  const pendientes = abierta?.tareas.flatMap((t) => (t.pendiente ? [t.pendiente.id] : [])) ?? [];
  // La hoja se puede cerrar antes de que conteste la base, y abrirse la de otro pendiente.
  const deLaHoja = pendientes.length ? `comun:${pendientes.join()}` : null;
  useNoSePudoEnHoja(deLaHoja);

  function seAnoto(clase: "mas_tarde" | "no_se_pudo", cierra = true) {
    alGuardar(pendientes);
    if (cierra) alCerrar();
    piso.avisar({
      titulo: clase === "mas_tarde" ? "Vuelve a salir en una hora" : "Anotado con tu nombre",
      mensaje: abierta?.titulo,
      icono: clase === "mas_tarde" ? "reloj" : "cheque",
      tono: "acento",
    });
  }

  async function masTarde() {
    if (!abierta || enviando) return;
    setEnviando(true);
    setError(null);
    const espera = piso.esperados.esperar({ acto: "mas_tarde", ids: pendientes });
    const r = await enviarAccion(
      {
        nombre: "No ahora",
        accion: enOrden(masTardeAccion, { de: (a) => a.pendientes, cierra: false }),
        args: (clave) => [{ pendientes, clave }],
        repetible: true,
      },
      () => void masTarde(),
    );
    setEnviando(false);
    if (r?.ok) espera.guardado();
    else espera.fallo();
    if (!r) return;
    if (!r.ok) {
      if (r.sesionVencida) piso.revisar(r);
      return setError(r.error);
    }
    seAnoto("mas_tarde");
  }

  async function seNoSePudo() {
    if (!abierta || !deLaHoja || enviando) return;
    const escrita = nota.trim() || null;
    if (!motivo || (motivo === "otro" && !escrita)) return;
    setEnviando(true);
    setError(null);
    const espera = piso.esperados.esperar({ acto: "mas_tarde", ids: pendientes });
    const r = await noSePudo.decir({
      id: deLaHoja,
      pendientes,
      cuales: abierta.tareas.flatMap(({ paciente, pendiente }) =>
        pendiente
          ? [{ id: pendiente.id, estanciaId: paciente.estanciaId, tipo: pendiente.tipo }]
          : [],
      ),
      de: deQuienes(abierta.tareas),
      motivo: motivo === "otro" && escrita ? escrita : MOTIVO_TEXTO[motivo],
      mandar: async ({ pendientes, clave }) => {
        const x = await noSePudoComunAccion({
          pendientes: [...pendientes],
          motivo,
          nota: escrita,
          clave,
        }).catch(siFallaLaAccion(() => null));
        if (x && !x.ok && x.sesionVencida) piso.revisar({ ...x, ok: false });
        return x;
      },
    });
    setEnviando(false);
    if (r === "guardado") espera.guardado();
    else espera.fallo();
    if (r === "otra-persona") return;
    const enSuHoja = noSePudo.hojaAbierta(deLaHoja);
    if (r === "guardado") return seAnoto("no_se_pudo", enSuHoja);
    if (!enSuHoja) return;
    // Ya lo cerró otra persona: aquí no hay nada que corregir, y lo dice el aviso.
    if (r.abiertos.length) setError(r.razon ?? TEXTO_SIN_RESPUESTA);
    else alCerrar();
  }
  const seguir =
    siguiente && !abierta?.tareas.some((t) => t.id === siguiente.id)
      ? `Seguir con ${conCama(siguiente)}`
      : "Seguir";
  return (
    <Hoja
      abierto={abierta !== null}
      alCerrar={alCerrar}
      titulo={abierta ? `¿Qué pasó con ${abierta.titulo}?` : ""}
      tamano="chico"
      acciones={
        <Boton
          ancho="completo"
          onClick={seNoSePudo}
          disabled={!motivo || (motivo === "otro" && !nota.trim())}
          cargando={enviando}
          data-seguir=""
        >
          {seguir}
        </Boton>
      }
    >
      <div className="flex flex-col gap-3 pb-2" data-hoja-no-ahora="">
        {/* «Más tarde» es un renglón de un toque; los motivos, una rejilla de casillas iguales (m3). */}
        <GrupoAjustes>
          <RenglonAccion
            etiqueta={<span className="font-semibold">Más tarde</span>}
            valor="vuelve a salir en una hora"
            onClick={masTarde}
            deshabilitado={enviando}
            data-mas-tarde=""
          />
        </GrupoAjustes>
        <TituloDeGrupo>No se pudo, porque…</TituloDeGrupo>
        <GrupoAjustes>
          <RejillaDeCasillas
            etiqueta="Por qué no se pudo"
            opciones={MOTIVOS.map(([m, t]) => ({ valor: m, titulo: t }))}
            elegida={motivo}
            alElegir={(m) => setMotivo(m as MotivoNoSePudoModo)}
          />
          {motivo === "otro" ? (
            <RenglonCampo
              etiqueta="¿Qué pasó?"
              value={nota}
              maxLength={140}
              onChange={(e) => setNota(e.target.value)}
              placeholder="Ej. lo están bañando"
            />
          ) : null}
        </GrupoAjustes>
        <span className="px-4 text-pie text-texto-secundario">
          Se anota con tu nombre. Ninguna de las dos cambia la antigüedad del pendiente.
        </span>
        {error ? (
          <span role="alert" className="px-4 text-subencabezado text-rojo-texto">
            {error}
          </span>
        ) : null}
      </div>
    </Hoja>
  );
}

// ── «Ver todos» ────────────────────────────────────────────────────────────────
function HojaTodos({
  abierta,
  alCerrar,
  pantalla,
  cola,
  ahora,
  cambios,
  alEmpezar,
}: {
  abierta: boolean;
  alCerrar: () => void;
  pantalla: PantallaModo;
  cola: Tanda[];
  ahora: string;
  cambios: Cambios;
  alEmpezar: (visto: string, t: Tanda) => void;
}) {
  return (
    <Hoja
      abierto={abierta}
      alCerrar={alCerrar}
      titulo="Todos los pendientes del piso"
      tamano="mediano"
    >
      <BajoElDedo cambios={cambios} className="contents">
        <div className="flex flex-col gap-5 pb-4" data-hoja-todos="">
          {pantalla.enCurso?.actual ? (
            <Grupo titulo={`Lo tuyo, en curso · ${pantalla.enCurso.titulo}`}>
              {pantalla.enCurso.pasos.map((p) => (
                <RenglonPaso key={p.pendienteId} paso={p} />
              ))}
            </Grupo>
          ) : null}
          <Grupo titulo="Lo que sigue, en orden">
            {cola.length ? (
              cola.map((t) => (
                <li key={t.clave} className="flex items-center gap-3 py-2.5" data-tanda={t.clave}>
                  <div className="flex min-w-0 flex-1 flex-col">
                    <b className="text-subencabezado font-semibold text-texto">{t.titulo}</b>
                    <small className="text-pie text-texto-secundario">
                      {t.donde}
                      {t.razones[0] ? ` · ${t.razones[0]}` : ""}
                    </small>
                  </div>
                  <Boton
                    variante="gris"
                    tamano="compacto"
                    onClick={() => alEmpezar(`renglon:${t.clave}`, t)}
                  >
                    Empezar
                  </Boton>
                </li>
              ))
            ) : (
              <li className="py-2 text-subencabezado text-texto-secundario">Nada más por ahora.</li>
            )}
          </Grupo>
          {pantalla.deOtroLugar.length ? (
            <Grupo titulo="Lo lleva quien está en otro lugar">
              {pantalla.deOtroLugar.map(({ tanda, quien }) => (
                <li key={tanda.clave} className="py-2 text-subencabezado text-texto-secundario">
                  {tanda.titulo} · {quien?.nombre ?? "nadie todavía"}
                </li>
              ))}
            </Grupo>
          ) : null}
          {pantalla.equipo.length ? (
            <Grupo titulo="El equipo, ahora">
              {pantalla.equipo.map((c) => (
                <li key={c.persona.id} className="py-2 text-subencabezado text-texto-secundario">
                  {lineaCompanero(c, ahora) ?? `${c.persona.nombre} · con el modo abierto`}
                </li>
              ))}
            </Grupo>
          ) : null}
        </div>
      </BajoElDedo>
    </Hoja>
  );
}

function Grupo({ titulo, children }: { titulo: string; children: ReactNode }) {
  return (
    <section className="flex flex-col">
      <h3 className="pb-1 text-pie font-bold tracking-[0.04em] text-texto-secundario uppercase">
        {titulo}
      </h3>
      <ul className="flex list-none flex-col pl-0 [&>li+li]:shadow-[inset_0_0.5px_0_var(--color-separador)]">
        {children}
      </ul>
    </section>
  );
}

function RenglonPaso({
  paso,
  elegido = false,
  alElegir,
}: {
  paso: NonNullable<PantallaModo["enCurso"]>["pasos"][number];
  elegido?: boolean;
  alElegir?: () => void;
}) {
  const t = paso.tarea;
  const hecho = paso.estado === "hecha" || paso.estado === "saltada";
  return (
    <li
      data-paso={paso.pendienteId}
      data-estado={paso.estado}
      aria-current={elegido || undefined}
      onClick={alElegir}
      className={clases(
        "flex items-center gap-3 rounded-[10px] px-2 py-2",
        elegido && "bg-seleccion",
        alElegir && !hecho && "cursor-pointer",
      )}
    >
      <span
        aria-hidden="true"
        className={clases(
          "inline-flex size-5 shrink-0 items-center justify-center rounded-full border-2",
          paso.estado === "hecha"
            ? "border-verde bg-verde text-sobre-acento"
            : paso.estado === "saltada"
              ? "border-separador bg-relleno"
              : "border-separador",
        )}
      >
        {paso.estado === "hecha" ? <Icono nombre="cheque" tamano={11} grosor={3} /> : null}
      </span>
      <span
        className={clases(
          "inline-flex h-6 max-w-[5.5rem] min-w-9 items-center justify-center rounded-md px-1.5 font-bold tabular-nums",
          t?.paciente.grave ? "bg-rojo text-sobre-rojo" : "bg-relleno text-texto",
        )}
      >
        <TextoCama
          cama={t ? camaCorta(t) : "·"}
          tamanos={{ normal: "text-pie", media: "text-[11px]", chica: "text-[10px]" }}
        />
      </span>
      <span
        className={clases(
          "min-w-0 flex-1 truncate text-subencabezado",
          hecho ? "text-texto-secundario" : "text-texto",
          paso.estado === "actual" && "font-semibold",
        )}
      >
        {t
          ? `${t.paciente.nombre} · ${t.pendiente?.texto ?? t.titulo}`
          : paso.estado === "hecha"
            ? "Hecho"
            : "Ya no está abierto"}
      </span>
      {paso.estado === "hecha" ? (
        <em className="text-pie text-texto-secundario not-italic">
          {paso.toma.soltadaMotivo === "paso"
            ? "impresa"
            : paso.toma.soltadaMotivo === "otro_lo_hizo"
              ? "lo hizo otro"
              : "hecho"}
        </em>
      ) : paso.estado === "saltada" ? (
        <em className="text-pie text-texto-secundario not-italic">no ahora</em>
      ) : null}
    </li>
  );
}

// ── Escritorio: la mesa de trabajo ──────────────────────────────────────────────
function Mesa({
  cambios,
  alTocarPrioritario,
  pantalla,
  ahora,
  ocupado,
  empezar,
  hacer,
  pedirNoAhora,
  abrirTodos,
  cola,
  enCurso,
  abiertos,
  conTecla,
  eleccion: { elegido, escoger, seguirCon },
  prioritarios,
  alAbrirFicha,
}: Comun &
  Actos & {
    abiertos: NonNullable<PantallaModo["enCurso"]>["pasos"];
    conTecla: Actos;
    eleccion: ReturnType<typeof useElegido>;
    cola: Tanda[];
    enCurso: PantallaModo["enCurso"];
    prioritarios: LecturaPrioritarios;
    alAbrirFicha: (estanciaId: string, pendienteId?: string) => void;
  }) {
  const propuesta = enCurso ? null : (cola[0] ?? null);
  const cuantos = abiertos.length + (propuesta ? 1 : 0);
  const { suelto } = elegido;
  const sel = suelto
    ? null
    : (abiertos.find((p) => p.pendienteId === elegido.clave)?.tarea ?? null);
  const sigue = enCurso ? cola : cola.slice(1);

  // Atajos: ↑ ↓ mover · Enter hacer · N no ahora (fuera de campos y de hojas abiertas).
  useEffect(() => {
    function tecla(e: KeyboardEvent) {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (!window.matchMedia("(min-width: 1024px)").matches) return;
      const destino = e.target as HTMLElement | null;
      if (destino?.closest("input,textarea,select,[contenteditable],dialog")) return;
      if (document.querySelector("dialog[open]")) return;
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        if (!cuantos) return;
        e.preventDefault();
        if (suelto && e.repeat) return;
        const n = elegido.lugar + (suelto ? 0 : e.key === "ArrowDown" ? 1 : -1);
        escoger(Math.max(0, Math.min(cuantos - 1, n)));
      } else if (e.repeat || suelto) {
        // Dejarla apretada no hace uno tras otro.
        return;
      } else if (e.key === "Enter") {
        if (destino?.closest("button,a")) return;
        e.preventDefault();
        if (sel) conTecla.hacer(elegido.clave, sel);
        else if (propuesta) conTecla.empezar(elegido.clave, propuesta);
      } else if (e.key === "n" || e.key === "N") {
        e.preventDefault();
        if (sel) conTecla.pedirNoAhora(elegido.clave, [sel], conCama(sel));
        else if (propuesta)
          conTecla.pedirNoAhora(elegido.clave, propuesta.tareas, propuesta.titulo);
      }
    }
    window.addEventListener("keydown", tecla);
    return () => window.removeEventListener("keydown", tecla);
  });

  const accion = sel ? accionDe(sel) : null;
  return (
    <BajoElDedo cambios={cambios} className="flex flex-col gap-3 px-6 pb-6">
      <FranjaPrioritarios
        lectura={prioritarios}
        ahora={ahora}
        alAbrirFicha={alAbrirFicha}
        alTocar={alTocarPrioritario}
      />
      {/* Lo que el jefe o un médico de base le asignó (0595). */}
      <FranjaAsignados alAbrir={alAbrirFicha} />
      <div className="grid grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)_minmax(0,1fr)] items-start gap-3">
        <Caja
          titulo={
            enCurso
              ? `Lo mío, en curso · ${enCurso.titulo} ${Math.min(enCurso.total, enCurso.hechas + 1)} de ${enCurso.total}`
              : "Lo mío, en curso"
          }
          datos="mio"
        >
          {enCurso ? (
            <>
              <ul className="flex list-none flex-col gap-px pl-0">
                {enCurso.pasos.map((p) => (
                  <RenglonPaso
                    key={p.pendienteId}
                    paso={p}
                    elegido={p.tarea !== null && p.tarea === sel}
                    alElegir={() => {
                      escoger(abiertos.findIndex((x) => x.pendienteId === p.pendienteId));
                    }}
                  />
                ))}
              </ul>
              {sel && accion ? (
                <div key={sel.id} className="flex flex-wrap items-center gap-2 pt-2">
                  <Boton
                    tamano="compacto"
                    icono={accion.icono}
                    onClick={() => hacer(sel.id, sel)}
                    disabled={ocupado}
                    data-hacer=""
                  >
                    {accion.texto}{" "}
                    <kbd className="rounded bg-white/25 px-1 text-[0.6875rem]">Enter</kbd>
                  </Boton>
                  <Boton
                    tamano="compacto"
                    variante="gris"
                    onClick={() => pedirNoAhora(sel.id, [sel], conCama(sel))}
                    data-no-ahora=""
                  >
                    No ahora{" "}
                    <kbd className="rounded bg-relleno-fuerte px-1 text-[0.6875rem]">N</kbd>
                  </Boton>
                </div>
              ) : suelto ? (
                <p role="status" className="pt-2 text-subencabezado text-texto-secundario">
                  Ese paso ya no está pendiente. Escoge otro para seguir.
                </p>
              ) : null}
            </>
          ) : propuesta ? (
            <div
              key={propuesta.clave}
              className="flex flex-col gap-3"
              data-propuesta={propuesta.clave}
            >
              <span className={KICKER}>Sigue</span>
              <b className="text-titulo-3 font-bold text-texto">{propuesta.titulo}</b>
              <span className="-mt-2 text-subencabezado text-texto-secundario">
                {propuesta.donde}
              </span>
              <Porque razones={propuesta.razones} />
              {suelto ? (
                <div className="flex flex-wrap items-center gap-2">
                  <SeguirCon
                    compacto
                    que={conQuien(propuesta.tareas)}
                    alSeguir={() => seguirCon(elegido.lugar)}
                  />
                </div>
              ) : (
                <div className="flex gap-2">
                  <Boton
                    tamano="compacto"
                    onClick={() => empezar(claveDe(propuesta), propuesta)}
                    cargando={ocupado}
                    data-empezar=""
                  >
                    Empezar <kbd className="rounded bg-white/25 px-1 text-[0.6875rem]">Enter</kbd>
                  </Boton>
                  <Boton
                    tamano="compacto"
                    variante="gris"
                    onClick={() =>
                      pedirNoAhora(claveDe(propuesta), propuesta.tareas, propuesta.titulo)
                    }
                    data-no-ahora=""
                  >
                    No ahora{" "}
                    <kbd className="rounded bg-relleno-fuerte px-1 text-[0.6875rem]">N</kbd>
                  </Boton>
                </div>
              )}
            </div>
          ) : (
            <div className="flex flex-col gap-1 py-2" data-al-corriente="">
              <b className="text-cuerpo font-semibold text-texto">Por ahora, nada más para ti</b>
              <span className="text-subencabezado text-texto-secundario">
                Argus te avisa aquí mismo cuando haya algo que hacer.
              </span>
            </div>
          )}
        </Caja>

        <Caja titulo="Lo que sigue" datos="sigue">
          {sigue.length ? (
            <ul className="flex list-none flex-col pl-0 [&>li+li]:shadow-[inset_0_0.5px_0_var(--color-separador)]">
              {sigue.slice(0, 6).map((t) => (
                <li key={t.clave} className="flex items-center gap-2 py-2" data-tanda={t.clave}>
                  <div className="flex min-w-0 flex-1 flex-col">
                    <b className="text-subencabezado font-semibold text-texto">{t.titulo}</b>
                    <small className="truncate text-pie text-texto-secundario">
                      {t.razones[0] ?? t.donde}
                    </small>
                  </div>
                  <Boton
                    tamano="compacto"
                    variante="gris"
                    onClick={() => empezar(`renglon:${t.clave}`, t)}
                  >
                    Empezar
                  </Boton>
                </li>
              ))}
            </ul>
          ) : (
            <p className="py-2 text-subencabezado text-texto-secundario">Nada más por ahora.</p>
          )}
          {pantalla.deOtroLugar.length ? (
            <>
              <h4 className="pt-3 pb-1 text-pie font-bold text-texto-secundario">
                {pantalla.deOtroLugar[0].tanda.lugar === "recorrido"
                  ? "De recorrido · los lleva quien camina"
                  : "De escritorio · los lleva quien está sentado"}
              </h4>
              {pantalla.deOtroLugar.map(({ tanda, quien }) => (
                <p key={tanda.clave} className="py-1 text-pie text-texto-secundario">
                  {tanda.titulo} · {quien?.nombre ?? "nadie todavía"}
                </p>
              ))}
            </>
          ) : null}
          <button
            type="button"
            onClick={abrirTodos}
            className="mt-2 self-start text-pie font-semibold text-acento"
            data-ver-todos=""
          >
            Ver todos los pendientes del piso
          </button>
        </Caja>

        <Caja titulo="El equipo, ahora" datos="equipo">
          {pantalla.equipo.length ? (
            pantalla.equipo.map((c) => (
              <div
                key={c.persona.id}
                className="flex flex-col py-1.5"
                data-companero={c.persona.id}
              >
                <b className="text-subencabezado font-semibold text-texto">
                  {c.persona.nombre} ·{" "}
                  {c.dispositivo === "computadora" ? "computadora" : "recorrido"}
                </b>
                <small className="text-pie text-texto-secundario">
                  {c.titulo
                    ? `${c.titulo} · ${c.hechas} de ${c.total} · ${haceCuanto(c.desde, ahora)}`
                    : "con el modo abierto"}
                </small>
              </div>
            ))
          ) : (
            <p className="py-1.5 text-pie text-texto-secundario">Nadie más en el modo ahora.</p>
          )}
          <h4 className="pt-3 pb-1 text-pie font-bold text-texto-secundario">Relevos de hoy</h4>
          {pantalla.relevos.length ? (
            pantalla.relevos.map((r, k) => (
              <p
                key={`${r.en}${k}`}
                className="py-1 text-pie text-texto-secundario"
                data-relevo={r.clase}
              >
                {textoRelevo(r)}
              </p>
            ))
          ) : (
            <p className="py-1 text-pie text-texto-secundario">Sin relevos todavía.</p>
          )}
        </Caja>
      </div>
      <p className="flex flex-wrap gap-4 pt-1 text-pie text-texto-secundario" aria-hidden="true">
        <span>
          <kbd>↑</kbd> <kbd>↓</kbd> mover
        </span>
        <span>
          <kbd>Enter</kbd> hacer
        </span>
        <span>
          <kbd>N</kbd> no ahora
        </span>
        <span>Lo del compañero se ve con unos 10 segundos de retraso</span>
      </p>
    </BajoElDedo>
  );
}

function textoRelevo(r: Relevo): string {
  const donde = r.cama ? ` ${r.cama}` : "";
  if (r.clase === "no_se_pudo")
    return `${hora(r.en)} · ${r.persona.nombre}: no se pudo${donde}, ${r.texto.toLowerCase()} (${(r.motivo ?? "").toLowerCase()})`;
  if (r.clase === "paso")
    return `${hora(r.en)} · ${r.persona.nombre} pidió${donde}: ${r.texto.toLowerCase()} → toca recabar`;
  return `${hora(r.en)} · ${r.persona.nombre} lo hizo antes${donde}: ${r.texto.toLowerCase()}`;
}

function Caja({ titulo, datos, children }: { titulo: string; datos: string; children: ReactNode }) {
  return (
    <section
      data-caja={datos}
      className="esquina-continua flex min-w-0 flex-col rounded-grupo bg-superficie px-4 py-3"
    >
      <h2 className="pb-2 text-pie font-bold tracking-[0.03em] text-texto-secundario uppercase">
        {titulo}
      </h2>
      {children}
    </section>
  );
}
