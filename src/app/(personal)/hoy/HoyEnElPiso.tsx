"use client";

import { useMemo, useState, type ReactNode } from "react";
import {
  AlertaClinica,
  Casilla,
  clases,
  EnlaceTransicion,
  EstadoVacio,
  FilaLista,
  Icono,
  IconoRecuadro,
  Lista,
  Modal,
  Pantalla,
  type ColorSistema,
  type NombreIcono,
} from "@/componentes/ui";
import type { CensoDelDia, PacienteDelCenso } from "@/lib/datos/censo";
import {
  EMBUDO_DE_PENDIENTE,
  PREGUNTA_DE_PENDIENTE,
  ETIQUETA_ESTADO,
  ETIQUETA_GRUPO,
  camaAjena,
  fueraSinCama,
  umbralEsperaCama,
  esperaPasaDelUmbral,
  lugarEspera,
  porTiempoDeEspera,
  type EsperaCama,
  fueraPasaDelUmbral,
  horaCorta,
  queYDonde,
  type SalidaDeUnidad,
  condicionProgramar,
  ETIQUETA_TAREA_PREPARACION,
  ETIQUETA_VIA,
  esPendienteDeDiagnostico,
  textoPendiente,
  type GrupoPendiente,
  type HoyEnElPisoCrudo,
  type TareaPreparacion,
  type TipoPendiente,
  type TipoPendienteConFoto,
} from "@/lib/dominio/censo";
import { pendienteConFoto } from "../_piso/FotoDePendiente";
import { ProveedorPiso, usePiso } from "../_piso/contexto";
import { TiempoEspera } from "../_piso/EsperaCama";
import { HaceFuera, useLiberarCama, useRegresar } from "../_piso/FueraDeUnidad";
import { EnlaceMiAcceso } from "../_piso/EnlaceMiAcceso";
import { AvisoSesionVencida } from "../_piso/Estados";
import type { GuardiaEn } from "@/lib/datos/guardias";
import type { VentanaEntrega } from "@/lib/dominio/entrega";
import { useEntregaAbierta } from "@/componentes/navegacion/ventana-entrega";
import { textoDiagnostico } from "../_piso/Ficha";
import { AvisoDatosPrueba } from "../_piso/AvisoDatosPrueba";
import { BotonSigueIgual } from "../_piso/SigueIgual";
import { LineaEntrega } from "../_piso/LineaEntrega";
import { LineaGuardia } from "../_piso/LineaGuardia";
import { ANCHO_INSPECTOR, PanelFicha } from "../_piso/PanelFicha";
import { cuentaLista, tituloListaPendientes } from "../_piso/formato";
import {
  AlertasEnLinea,
  CajaCama,
  CifraToque,
  fechaCorta,
  fechaLarga,
  hora,
  ICONO_GRUPO,
  plural,
  TextoAntiguedad,
} from "../_piso/piezas";

type Grupo = GrupoPendiente | "sin_actualizar_hoy";

/** Una fila de las listas que se abren al tocar una cifra o un tipo de pendiente. */
interface FilaPaciente {
  clave: string;
  estanciaId: string | null;
  nombre: string;
  cama: string | null;
  detalle: string;
  /** Pendiente que se resuelve con ✓. */
  pendiente?: { id: string; texto: string; tipo: TipoPendiente };
  /** Desde cuándo está pendiente (nacimiento, nacio_en). */
  desde?: string | null;
  /** No se resalta aunque pase del umbral ("Programar" condicionado: alertan sus faltantes). */
  sinAlerta?: boolean;
  /** Enlace de acción a la derecha (Egresar, Actualizar). */
  enlace?: { etiqueta: string; href: string };
  /** «Sin actualizar hoy»: «Sigue igual» de un toque (e3-embudos-cortos). */
  sigueIgual?: boolean;
  /** Marcas discretas del pendiente. */
  nuevo?: boolean;
  delJefe?: boolean;
  /** Fuera de la unidad: su antigüedad (umbral propio) y "Regresó" de un toque. */
  fuera?: SalidaDeUnidad;
  /** Esperando cama (0193): cuánto lleva (umbral propio). */
  espera?: EsperaCama;
}

interface DefLista {
  titulo: string;
  icono: NombreIcono;
  color: ColorSistema;
  filas: FilaPaciente[];
  vacio: string;
}

/** Grupos que se muestran aunque estén en cero (atenuados al final), como la maqueta. */
const GRUPOS_FIJOS: Grupo[] = [
  "laboratorios",
  "rayos_x",
  "ecg",
  "vpo",
  "vpa",
  "curaciones",
  "sin_actualizar_hoy",
  "tercer_nivel",
  "hb_posquirurgica",
];
/** Pendientes que tienen su propia operación: no se resuelven con ✓ desde la lista. */
const SIN_TOQUE: Grupo[] = ["otro_servicio", "tercer_nivel", "sin_actualizar_hoy", "programar"];

const TAREAS: TareaPreparacion[] = [
  "ayuno",
  "indicaciones",
  "suspender_anticoagulante",
  "antibiotico",
];

export function HoyEnElPiso(props: {
  hoy: HoyEnElPisoCrudo;
  censo: CensoDelDia;
  esJefe: boolean;
  miAcceso?: boolean;
  pacienteInicial: string | null;
  /** Guardia de hoy (rol de guardias, 0174); null si no hay rotación. */
  guardia?: GuardiaEn | null;
  /** De cuándo a cuándo se ve el acceso a la entrega (05:00 a la hora de corte); null: nunca. */
  ventanaEntrega?: VentanaEntrega | null;
}) {
  return (
    <ProveedorPiso
      esJefe={props.esJefe}
      versionDatos={props.hoy.generado_en}
      cuotaAdjuntos={{
        archivos: props.censo.config.adjuntos_max_por_estancia,
        mb: props.censo.config.adjuntos_mb_por_estancia,
      }}
      umbralAntiguedad={props.censo.config.alerta_pendiente_horas}
      umbralFuera={props.censo.config.fuera_alerta_horas}
      umbralEspera={umbralEsperaCama(props.censo.config)}
    >
      <Contenido {...props} />
    </ProveedorPiso>
  );
}

function Contenido({
  hoy,
  censo,
  esJefe,
  miAcceso = false,
  pacienteInicial,
  guardia: guardiaHoy = null,
  ventanaEntrega = null,
}: {
  hoy: HoyEnElPisoCrudo;
  censo: CensoDelDia;
  esJefe: boolean;
  miAcceso?: boolean;
  pacienteInicial: string | null;
  guardia?: GuardiaEn | null;
  ventanaEntrega?: VentanaEntrega | null;
}) {
  const piso = usePiso();
  // El acceso a la entrega solo se ve de las 05:00 a la hora de corte (ronda del 2 dic, punto 3).
  const entregaVisible = useEntregaAbierta(ventanaEntrega, hoy.generado_en);
  const [lista, setLista] = useState<string | null>(null);
  const [activa, setActiva] = useState<string | null>(pacienteInicial);
  const porId = useMemo(
    () => new Map(censo.pacientes.map((p) => [p.estancia_id, p])),
    [censo.pacientes],
  );
  const elegido = activa ? (porId.get(activa) ?? null) : null;

  const pendientes = useMemo(() => {
    const conCifra = hoy.pendientes_por_tipo
      .map((g) => ({
        ...g,
        grupo: g.grupo as Grupo,
        pacientes: g.pacientes.filter((x) => !piso.oculto(x.pendiente_id)),
      }))
      .map((g) => ({
        ...g,
        conteo: g.pacientes.length,
        nuevos: g.pacientes.filter((x) => x.nuevo).length,
        delJefe: g.pacientes.filter((x) => x.del_jefe).length,
      }))
      .filter((g) => g.conteo > 0)
      .sort((a, b) => b.conteo - a.conteo);
    const ceros = GRUPOS_FIJOS.filter((g) => !conCifra.some((x) => x.grupo === g)).map((g) => ({
      grupo: g,
      conteo: 0,
      nuevos: 0,
      delJefe: 0,
      pacientes: [],
    }));
    return [...conCifra, ...ceros];
  }, [hoy.pendientes_por_tipo, piso]);

  const ocupacion = hoy.ocupacion;
  // En espera de cama (0193): sin cama propia ni ajena y en la unidad (fuera sin cama no espera);
  // quien lleva más tiempo esperando, primero.
  const enEspera = porTiempoDeEspera(
    censo.pacientes.filter((p) => p.cama === null && !camaAjena(p) && !fueraSinCama(p)),
  );
  const esperaMucho = enEspera.filter((p) =>
    esperaPasaDelUmbral(p.espera_cama, piso.umbralEspera),
  ).length;
  const enOtro = censo.pacientes.filter((p) => camaAjena(p));
  // Fuera de la unidad: siguen en su cama (apartada); solo se cuentan aparte.
  const fuera = censo.pacientes.filter((p) => p.fuera);
  const fueraMucho = fuera.filter((p) => fueraPasaDelUmbral(p.fuera, piso.umbralFuera)).length;
  const sinAyuno = hoy.preparar_manana.filter(
    (m) => !piso.tarea(m.cirugia_id, "ayuno", m.tareas.ayuno),
  ).length;

  function filaCenso(p: PacienteDelCenso, detalle: string): FilaPaciente {
    return {
      clave: p.estancia_id,
      estanciaId: p.estancia_id,
      nombre: p.paciente.nombre,
      cama: p.cama,
      detalle,
    };
  }
  const diag = (id: string | null) => {
    const p = id ? porId.get(id) : undefined;
    return p ? textoDiagnostico(p) : "";
  };

  function definir(clave: string): DefLista | null {
    const ing = hoy.ingresos.lista;
    const ingreso = (i: (typeof ing)[number]): FilaPaciente => ({
      clave: i.estancia_id,
      estanciaId: i.egresado ? null : i.estancia_id,
      nombre: i.nombre,
      cama: i.cama,
      detalle: [
        hora(i.ingreso_en),
        ETIQUETA_VIA[i.via_ingreso],
        i.egresado ? "ya egresó" : diag(i.estancia_id),
      ]
        .filter(Boolean)
        .join(" · "),
    });
    const cx = hoy.cirugias_hoy.lista;
    const cirugia = (c: (typeof cx)[number]): FilaPaciente => ({
      clave: c.cirugia_id,
      estanciaId: c.estancia_id,
      nombre: c.nombre,
      cama: c.cama,
      detalle: [
        c.procedimiento ?? "Procedimiento sin capturar",
        ESTADO_CX[c.estado] ?? c.estado,
      ].join(" · "),
    });
    switch (clave) {
      case "graves":
        return {
          titulo: "Pacientes graves",
          icono: "atencion",
          color: "rojo",
          vacio: "No hay pacientes graves.",
          filas: hoy.graves.map((g) => ({
            clave: g.estancia_id,
            estanciaId: g.estancia_id,
            nombre: g.nombre,
            cama: g.cama,
            detalle: g.motivo ?? "Sin motivo",
          })),
        };
      case "ing":
        return {
          titulo: "Ingresos de la guardia",
          icono: "entrar",
          color: "azul",
          vacio: "Sin ingresos desde las 07:00.",
          filas: ing.map(ingreso),
        };
      case "ingp":
        return {
          titulo: "Ingresos con pendientes",
          icono: "entrar",
          color: "azul",
          vacio: "Ningún ingreso tiene pendientes.",
          filas: ing
            .filter((i) => i.pendientes > 0)
            .map((i) => ({
              ...ingreso(i),
              detalle: `${plural(i.pendientes, "pendiente", "pendientes")} · ${hora(i.ingreso_en)}`,
            })),
        };
      case "ingsc":
        return {
          titulo: "Ingresos sin cama",
          icono: "cama",
          color: "naranja",
          vacio: "Todos los ingresos tienen cama.",
          filas: ing.filter((i) => i.cama === null && !camaAjena(i) && !i.egresado).map(ingreso),
        };
      case "qx":
        return {
          titulo: "Cirugías de hoy",
          icono: "bisturi",
          color: "indigo",
          vacio: "Sin cirugías hoy.",
          filas: cx.map(cirugia),
        };
      case "qxr":
        return {
          titulo: "Cirugías realizadas",
          icono: "bisturi",
          color: "indigo",
          vacio: "Aún no hay cirugías realizadas.",
          filas: cx.filter((c) => c.estado === "realizada").map(cirugia),
        };
      case "qxs":
        return {
          titulo: "Cirugías suspendidas",
          icono: "bisturi",
          color: "gris",
          vacio: "Ninguna suspendida.",
          filas: cx.filter((c) => c.estado === "suspendida").map(cirugia),
        };
      case "qxp":
        return {
          titulo: "Por operar",
          icono: "bisturi",
          color: "indigo",
          vacio: "No queda nadie por operar.",
          filas: cx.filter((c) => c.estado === "programada").map(cirugia),
        };
      case "egr":
        return {
          titulo: "Por egresar hoy",
          icono: "salir",
          color: "verde",
          vacio: "Nadie está listo para alta.",
          filas: hoy.salidas.por_egresar.map((s) => ({
            clave: s.estancia_id,
            estanciaId: s.estancia_id,
            nombre: s.nombre,
            cama: s.cama,
            detalle: [
              `${ETIQUETA_ESTADO[s.estado === "prealta" ? "listo_para_alta" : s.estado]} desde ${fechaCorta(s.desde)}`,
              s.ambulancia_sugerida ? "sugerir ambulancia" : null,
            ]
              .filter(Boolean)
              .join(" · "),
            enlace: { etiqueta: "Egresar", href: `/censo/${s.estancia_id}/egreso` },
          })),
        };
      case "det":
        return {
          titulo: "Altas detenidas",
          icono: "pausa",
          color: "gris",
          vacio: "No hay altas detenidas.",
          filas: hoy.salidas.altas_detenidas.map((s) => ({
            clave: s.estancia_id,
            estanciaId: s.estancia_id,
            nombre: s.nombre,
            cama: s.cama,
            detalle: [
              s.causa ?? "Sin causa",
              s.dias_cama_perdidos ? `${s.dias_cama_perdidos} días-cama perdidos` : null,
            ]
              .filter(Boolean)
              .join(" · "),
            enlace: { etiqueta: "Egresar", href: `/censo/${s.estancia_id}/egreso` },
          })),
        };
      case "pre":
        return {
          titulo: "Prealtas",
          icono: "reloj",
          color: "turquesa",
          vacio: "No hay prealtas corriendo.",
          filas: hoy.salidas.prealtas.map((s) => ({
            clave: s.estancia_id,
            estanciaId: s.estancia_id,
            nombre: s.nombre,
            cama: s.cama,
            detalle: `Listo para alta: ${fechaCorta(s.prealta_hasta)} ${hora(s.prealta_hasta)}`,
          })),
        };
      case "esp":
        return {
          titulo: "En espera de cama",
          icono: "cama",
          color: "naranja",
          vacio: "Nadie espera cama.",
          filas: enEspera.map((p) => ({
            ...filaCenso(
              p,
              p.espera_cama
                ? `${lugarEspera(p.espera_cama)} · ${textoDiagnostico(p)}`
                : textoDiagnostico(p),
            ),
            espera: p.espera_cama ?? undefined,
          })),
        };
      case "otr":
        return {
          titulo: "En cama de otro servicio",
          icono: "edificio",
          color: "morado",
          vacio: "Nadie está en cama de otro servicio.",
          filas: enOtro.map((p) =>
            filaCenso(p, [p.cama ?? "Sin cama", textoDiagnostico(p)].join(" · ")),
          ),
        };
      case "fue":
        return {
          titulo: "Fuera de la unidad",
          icono: "salir",
          color: "gris",
          vacio: "Nadie está fuera de la unidad.",
          filas: fuera.map((p) => ({
            ...filaCenso(
              p,
              `${queYDonde(p.fuera!)} · desde ${horaCorta(p.fuera!.salio_en)}${
                fueraSinCama(p) ? " · sin cama" : ""
              }`,
            ),
            fuera: p.fuera!,
          })),
        };
    }
    if (clave.startsWith("p:")) {
      const grupo = clave.slice(2) as Grupo;
      const g = pendientes.find((x) => x.grupo === grupo);
      const ig = ICONO_GRUPO[grupo];
      return {
        titulo:
          grupo === "sin_actualizar_hoy"
            ? "Sin actualizar hoy"
            : grupo === "programar"
              ? "Por programar"
              : tituloListaPendientes(ETIQUETA_GRUPO[grupo]),
        icono: ig.icono,
        color: ig.color,
        vacio: "Nada pendiente de este tipo.",
        filas: (g?.pacientes ?? []).map((x) => {
          const texto = textoPendiente(x);
          return {
            clave: x.pendiente_id,
            estanciaId: x.estancia_id,
            nombre: x.nombre,
            cama: x.cama,
            detalle:
              grupo === "sin_actualizar_hoy" ? `${texto} · falta la actualización de hoy` : texto,
            // Código CIE-10 y complemento no se palomean: se corrigen en la ficha (toca la fila).
            pendiente:
              SIN_TOQUE.includes(grupo) ||
              esPendienteDeDiagnostico(x.tipo) ||
              EMBUDO_DE_PENDIENTE[x.tipo]
                ? undefined
                : { id: x.pendiente_id, texto, tipo: x.tipo },
            sigueIgual: grupo === "sin_actualizar_hoy",
            enlace:
              grupo === "sin_actualizar_hoy"
                ? undefined
                : EMBUDO_DE_PENDIENTE[x.tipo]
                  ? {
                      etiqueta: EMBUDO_DE_PENDIENTE[x.tipo]!.etiqueta,
                      href: `/censo/${x.estancia_id}/${EMBUDO_DE_PENDIENTE[x.tipo]!.embudo}`,
                    }
                  : undefined,
            nuevo: Boolean(x.nuevo),
            delJefe: Boolean(x.del_jefe),
            // Nacimiento (0141): deshacer o volver a pedirlo enseguida no lo reinicia.
            desde: grupo === "sin_actualizar_hoy" ? null : (x.nacio_en ?? x.creado_en ?? null),
            sinAlerta:
              x.tipo === "programar_cirugia" &&
              (() => {
                const pr = porId.get(x.estancia_id)?.programar;
                return pr ? condicionProgramar(pr).condicion === "condicionado" : false;
              })(),
          };
        }),
      };
    }
    return null;
  }

  const def = lista ? definir(lista) : null;
  const resumen = hoy.pendientes_resumen;
  const resumenNuevos = resumen
    ? [
        resumen.nuevos ? `${resumen.nuevos} ${resumen.nuevos === 1 ? "nuevo" : "nuevos"}` : null,
        resumen.del_jefe ? `${resumen.del_jefe} del jefe` : null,
      ]
        .filter(Boolean)
        .join(" · ")
    : "";
  const abrirFicha = (id: string | null) => {
    if (!id || !porId.has(id)) return;
    setLista(null);
    setActiva(id);
  };

  const servicio = censo.servicio?.nombre ?? "Servicio";
  const n = censo.pacientes.length;

  // ── Bloques ────────────────────────────────────────────────────────────────
  const prioritarios = (
    <Seccion titulo="Prioritarios">
      <Lista aria-label="Prioritarios">
        <FilaLista
          icono="atencion"
          colorIcono={hoy.graves.length > 0 ? "rojo" : "gris"}
          titulo="Pacientes graves"
          detalle={
            hoy.graves.length > 0
              ? hoy.graves
                  .map((g) => `${g.cama ?? "Espera"} · ${nombreCorto(g.nombre)}`)
                  .join(" · ")
              : "Ninguno"
          }
          valor={
            <span
              className={clases(
                "text-titulo-1 font-bold",
                hoy.graves.length > 0 ? "text-rojo-texto" : "text-texto-secundario",
              )}
            >
              {hoy.graves.length}
            </span>
          }
          onClick={hoy.graves.length > 0 ? () => setLista("graves") : undefined}
          etiqueta={`Pacientes graves: ${hoy.graves.length}`}
        />
      </Lista>
    </Seccion>
  );

  const guardia = (
    <Seccion titulo="Cómo va la guardia" aparte={`desde las ${hora(hoy.guardia.desde)}`}>
      <div className="esquina-continua flex flex-col rounded-grupo bg-superficie">
        <div className="flex flex-col gap-1.5 px-4 py-3.5">
          <Rotulo icono="entrar">Ingresos</Rotulo>
          <div className="flex flex-wrap gap-x-5 gap-y-1">
            <CifraToque
              n={hoy.ingresos.total}
              texto={hoy.ingresos.total === 1 ? "ingreso" : "ingresos"}
              alTocar={() => setLista("ing")}
            />
            <CifraToque
              n={hoy.ingresos.con_pendientes}
              texto="con pendientes"
              alTocar={() => setLista("ingp")}
            />
            <CifraToque
              n={hoy.ingresos.sin_cama}
              texto="sin cama"
              alTocar={() => setLista("ingsc")}
            />
          </div>
        </div>
        <div className="mx-4 h-px bg-separador" />
        <div className="flex flex-col gap-1.5 px-4 py-3.5">
          <Rotulo icono="tijeras">Cirugías de hoy</Rotulo>
          <div className="flex flex-wrap gap-x-5 gap-y-1">
            <CifraToque
              n={hoy.cirugias_hoy.programadas}
              texto={hoy.cirugias_hoy.programadas === 1 ? "programada" : "programadas"}
              alTocar={() => setLista("qx")}
            />
            <CifraToque
              n={hoy.cirugias_hoy.realizadas}
              texto={hoy.cirugias_hoy.realizadas === 1 ? "realizada" : "realizadas"}
              alTocar={() => setLista("qxr")}
            />
            <CifraToque
              n={hoy.cirugias_hoy.suspendidas}
              texto={hoy.cirugias_hoy.suspendidas === 1 ? "suspendida" : "suspendidas"}
              alTocar={() => setLista("qxs")}
            />
            <CifraToque
              n={hoy.cirugias_hoy.por_operar}
              texto="por operar"
              alTocar={() => setLista("qxp")}
            />
          </div>
        </div>
      </div>
    </Seccion>
  );

  const diasCama =
    Math.round(
      hoy.salidas.altas_detenidas.reduce((s, a) => s + Number(a.dias_cama_perdidos ?? 0), 0) * 10,
    ) / 10;
  const salidas = (
    <Seccion titulo="Salidas">
      <Lista aria-label="Salidas">
        <FilaSalida
          icono="salir"
          color="verde"
          titulo="Por egresar hoy"
          n={hoy.salidas.por_egresar.length}
          alTocar={() => setLista("egr")}
        />
        <FilaSalida
          icono="pausa"
          color="gris"
          titulo="Altas detenidas"
          detalle={
            diasCama > 0 ? `${diasCama.toLocaleString("es-MX")} días-cama perdidos` : undefined
          }
          n={hoy.salidas.altas_detenidas.length}
          alTocar={() => setLista("det")}
        />
        <FilaSalida
          icono="reloj"
          color="turquesa"
          titulo="Prealtas"
          n={hoy.salidas.prealtas.length}
          alTocar={() => setLista("pre")}
        />
      </Lista>
    </Seccion>
  );

  const pendientesPiso = (
    <Seccion titulo="Pendientes del piso" aparte="por tipo">
      {resumenNuevos ? (
        <p className="-mt-1 px-1 text-subencabezado text-texto-secundario">{resumenNuevos}</p>
      ) : null}
      <Lista aria-label="Pendientes del piso por tipo">
        {pendientes.map((g) => {
          const ig = ICONO_GRUPO[g.grupo];
          const cero = g.conteo === 0;
          return (
            <FilaLista
              key={g.grupo}
              icono={ig.icono}
              colorIcono={ig.color}
              className={cero ? "opacity-45" : undefined}
              titulo={ETIQUETA_GRUPO[g.grupo]}
              detalle={marcasGrupo(g.nuevos, g.delJefe)}
              valor={
                <span
                  className={clases(
                    "text-titulo-3 font-bold",
                    cero ? "text-texto-secundario" : "text-texto",
                  )}
                >
                  {g.conteo}
                </span>
              }
              onClick={cero ? undefined : () => setLista(`p:${g.grupo}`)}
              etiqueta={`${ETIQUETA_GRUPO[g.grupo]}: ${g.conteo}`}
            />
          );
        })}
      </Lista>
    </Seccion>
  );

  const manana = (
    <Seccion titulo="Preparar para mañana">
      <p className="-mt-1 px-1 text-subencabezado text-texto-secundario">
        <b className="text-texto">{hoy.preparar_manana.length}</b>{" "}
        {hoy.preparar_manana.length === 1 ? "se opera mañana" : "se operan mañana"}
        {hoy.preparar_manana.length > 0 ? (
          <>
            {" · "}
            <b className="text-texto">{sinAyuno}</b> sin ayuno indicado
          </>
        ) : null}
      </p>
      {hoy.preparar_manana.length === 0 ? (
        <div className="esquina-continua rounded-grupo bg-superficie">
          <EstadoVacio
            icono="calendario"
            titulo="Nadie se opera mañana"
            descripcion="Cuando el jefe programe una cirugía para mañana, aparecerá aquí con sus tareas."
            className="py-8"
          />
        </div>
      ) : (
        hoy.preparar_manana.map((m) => {
          const p = porId.get(m.estancia_id);
          const aplican = TAREAS.filter(
            (t) => t !== "suspender_anticoagulante" || m.tareas.suspender_anticoagulante !== null,
          );
          const hechas = aplican.filter((t) =>
            piso.tarea(m.cirugia_id, t, Boolean(m.tareas[t])),
          ).length;
          return (
            <article
              key={m.cirugia_id}
              className="esquina-continua flex flex-col gap-1 rounded-grupo bg-superficie px-4 pt-3.5 pb-2"
            >
              <header className="flex items-start gap-3">
                <CajaCama
                  cama={m.cama}
                  ajena={p ? camaAjena(p) : false}
                  fuera={!!p?.fuera}
                  tamano="chico"
                />
                <div className="flex min-w-0 flex-1 flex-col">
                  <span className="flex min-w-0 items-center gap-2">
                    <button
                      type="button"
                      onClick={() => abrirFicha(m.estancia_id)}
                      className="min-w-[45%] shrink-[0.2] truncate text-left text-encabezado font-semibold text-texto hover:underline"
                    >
                      {m.nombre}
                    </button>
                    {p ? (
                      <AlertasEnLinea
                        alergias={p.paciente.alergias}
                        anticoagulante={false}
                        anticoagulanteDetalle={null}
                      />
                    ) : null}
                  </span>
                  <span className="truncate text-pie text-texto-secundario">
                    {m.procedimiento ?? "Procedimiento por definir"} · {fechaCorta(m.fecha_cirugia)}
                  </span>
                </div>
                <span className="mt-0.5 rounded-full bg-relleno px-2 py-0.5 text-pie font-semibold text-texto-secundario tabular-nums">
                  {hechas}/{aplican.length}
                </span>
              </header>
              {m.anticoagulante ? (
                <AlertaClinica
                  tipo="anticoagulante"
                  forma="franja"
                  detalle={`Toma ${m.anticoagulante_detalle ?? "anticoagulante"}`}
                  nota="suspender antes de la cirugía"
                  className="mt-2"
                />
              ) : null}
              <div className="flex flex-col">
                {aplican.map((t) => (
                  <Casilla
                    key={t}
                    checked={piso.tarea(m.cirugia_id, t, Boolean(m.tareas[t]))}
                    onChange={(e) => piso.marcarTarea(m.cirugia_id, t, e.target.checked)}
                    etiqueta={
                      t === "suspender_anticoagulante"
                        ? `Suspender ${m.anticoagulante_detalle ?? "anticoagulante"}`
                        : ETIQUETA_TAREA_PREPARACION[t]
                    }
                    descripcion={
                      t === "antibiotico" && p && p.paciente.alergias.length > 0
                        ? `Alergia: ${p.paciente.alergias.join(", ")}`
                        : undefined
                    }
                  />
                ))}
              </div>
            </article>
          );
        })
      )}
    </Seccion>
  );

  return (
    <>
      <div
        data-reserva-inspector={elegido ? "si" : "no"}
        style={{ paddingRight: elegido ? ANCHO_INSPECTOR + 8 : undefined }}
        className="flex flex-1 flex-col max-lg:pr-0!"
      >
        <Pantalla
          titulo="Hoy en el piso"
          ancho="amplio"
          izquierda={<AvisoDatosPrueba className="lg:hidden" />}
          acciones={
            <>
              {miAcceso ? <EnlaceMiAcceso /> : null}
              {entregaVisible ? (
                <EnlaceTransicion
                  data-acceso-entrega=""
                  href="/hoy/entrega"
                  transicion="presentar"
                  className="vidrio vidrio-barra boton-resorte texto-sobre-vidrio relative inline-flex h-9 items-center gap-1.5 rounded-full px-3.5 text-subencabezado font-semibold text-acento after:absolute after:-inset-1 after:content-['']"
                >
                  <Icono nombre="documento" tamano={16} grosor={2.2} />
                  {/* Solo la guardia que entrega la cierra (0187); los demás la abren en lectura. */}
                  {guardiaHoy?.entrega?.puedo_cerrar ? (
                    <span className="whitespace-nowrap">
                      Entregar<span className="max-sm:hidden"> guardia</span>
                    </span>
                  ) : (
                    <span className="whitespace-nowrap">
                      Entrega<span className="max-sm:hidden"> de guardia</span>
                    </span>
                  )}
                </EnlaceTransicion>
              ) : null}
            </>
          }
          subtitulo={
            <>
              <span className="block text-pie font-semibold">{servicio}</span>
              {fechaLarga(hoy.generado_en)} · {plural(n, "paciente", "pacientes")} en el servicio
            </>
          }
          encabezado={
            <>
              <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-subencabezado text-texto-secundario">
                <Icono nombre="cama" tamano={16} grosor={2} />
                <span>
                  <b className="text-texto tabular-nums">
                    {ocupacion?.camas_censables
                      ? `${ocupacion.estancias_activas}/${ocupacion.camas_censables}`
                      : (ocupacion?.estancias_activas ?? n)}
                  </b>{" "}
                  camas
                  {ocupacion?.porcentaje !== null && ocupacion?.porcentaje !== undefined ? (
                    <span className="tabular-nums"> · {Math.round(ocupacion.porcentaje)} %</span>
                  ) : null}
                </span>
                {ocupacion?.sobreocupacion ? (
                  <>
                    <span aria-hidden="true">·</span>
                    <span
                      data-aviso="sobreocupacion"
                      className="rounded-full bg-naranja-suave px-2 py-0.5 font-semibold text-naranja-texto tabular-nums"
                    >
                      Sobreocupación +{Math.round(ocupacion.sobreocupacion)} %
                    </span>
                  </>
                ) : null}
                <span aria-hidden="true">·</span>
                <CifraLinea
                  n={enEspera.length}
                  texto={
                    esperaMucho
                      ? `esperando cama (${esperaMucho} más de ${piso.umbralEspera} h)`
                      : "esperando cama"
                  }
                  alerta={esperaMucho > 0}
                  alTocar={() => setLista("esp")}
                />
                <span aria-hidden="true">·</span>
                <CifraLinea
                  n={enOtro.length}
                  texto="en otro servicio"
                  alTocar={() => setLista("otr")}
                />
                {fuera.length > 0 ? (
                  <>
                    <span aria-hidden="true">·</span>
                    <CifraLinea
                      n={fuera.length}
                      texto={
                        fueraMucho
                          ? `fuera de la unidad (${fueraMucho} más de ${piso.umbralFuera} h)`
                          : "fuera de la unidad"
                      }
                      alerta={fueraMucho > 0}
                      alTocar={() => setLista("fue")}
                    />
                  </>
                ) : null}
              </p>
              <LineaGuardia guardia={guardiaHoy} className="mt-1" />
              <LineaEntrega guardia={guardiaHoy} ahora={hoy.generado_en} className="mt-1" />
            </>
          }
        >
          <div className="flex flex-col gap-4 pb-8">
            <AvisoSesionVencida esJefe={esJefe} />
            <div
              className={clases(
                "flex flex-col gap-7 lg:grid lg:items-start lg:gap-x-5 lg:gap-y-7",
                elegido ? "lg:grid-cols-2" : "lg:grid-cols-3",
              )}
            >
              <div className="contents lg:flex lg:flex-col lg:gap-7">
                <div className="order-1">{prioritarios}</div>
                <div className="order-2">{guardia}</div>
                <div className="order-5">{salidas}</div>
              </div>
              <div className="order-3 lg:order-none">{pendientesPiso}</div>
              <div className="order-4 lg:order-none">{manana}</div>
            </div>
          </div>
        </Pantalla>
      </div>

      <Modal
        abierto={def !== null}
        alCerrar={() => setLista(null)}
        titulo={
          def ? (
            <span className="flex items-center gap-3">
              <IconoRecuadro
                icono={def.icono}
                color={def.color}
                className="size-10! rounded-[11px]! [&_svg]:size-[22px]"
              />
              {def.titulo}
            </span>
          ) : (
            ""
          )
        }
        descripcion={
          def
            ? `${cuentaLista(def.filas, Boolean(lista?.startsWith("p:")))} · toca un nombre para abrir su ficha`
            : undefined
        }
      >
        {def ? <ListaModal def={def} porId={porId} alAbrir={abrirFicha} /> : null}
      </Modal>

      <PanelFicha p={elegido} alCerrar={() => setActiva(null)} volverEtiqueta="Hoy" />
    </>
  );
}

const ESTADO_CX: Record<string, string> = {
  programada: "por operar",
  realizada: "realizada",
  suspendida: "suspendida",
  en_quirofano: "en quirófano",
};

/** "2 nuevos · 1 del jefe" bajo el tipo de pendiente (discreto; nada si no hay). */
function marcasGrupo(nuevos: number, delJefe: number) {
  if (!nuevos && !delJefe) return undefined;
  return (
    <span className="text-pie">
      {nuevos ? (
        <span className="font-semibold text-acento">
          {nuevos} {nuevos === 1 ? "nuevo" : "nuevos"}
        </span>
      ) : null}
      {nuevos && delJefe ? " · " : null}
      {delJefe ? <span>{delJefe} del jefe</span> : null}
    </span>
  );
}

function nombreCorto(nombre: string): string {
  const partes = nombre.split(" ");
  return partes.length > 2 ? partes.slice(1).join(" ") : nombre;
}

function Seccion({
  titulo,
  aparte,
  children,
}: {
  titulo: string;
  aparte?: string;
  children: ReactNode;
}) {
  return (
    <section className="flex flex-col gap-2.5">
      <h2 className="flex items-baseline gap-2 px-1 text-titulo-3 font-bold text-texto">
        {titulo}
        {aparte ? (
          <span className="text-pie font-normal text-texto-secundario">{aparte}</span>
        ) : null}
      </h2>
      {children}
    </section>
  );
}

function Rotulo({ icono, children }: { icono: NombreIcono; children: ReactNode }) {
  return (
    <span className="flex items-center gap-1.5 text-pie text-texto-secundario">
      <Icono nombre={icono} tamano={14} grosor={2} />
      {children}
    </span>
  );
}

function CifraLinea({
  n,
  texto,
  alTocar,
  alerta = false,
}: {
  n: number;
  texto: string;
  alTocar: () => void;
  /** Tono de atención (p. ej. alguien lleva fuera más del umbral). */
  alerta?: boolean;
}) {
  const cuerpo = (
    <>
      <b className="text-acento tabular-nums">{n}</b>{" "}
      <span className={alerta ? "font-semibold text-naranja-texto" : undefined}>{texto}</span>
    </>
  );
  return n > 0 ? (
    <button
      type="button"
      onClick={alTocar}
      className="rounded-[6px] text-texto-secundario hover:text-texto"
    >
      {cuerpo}
    </button>
  ) : (
    <span>{cuerpo}</span>
  );
}

function FilaSalida({
  icono,
  color,
  titulo,
  detalle,
  n,
  alTocar,
}: {
  icono: NombreIcono;
  color: ColorSistema;
  titulo: string;
  detalle?: string;
  n: number;
  alTocar: () => void;
}) {
  return (
    <FilaLista
      icono={icono}
      colorIcono={color}
      titulo={titulo}
      detalle={detalle}
      className={n === 0 ? "opacity-45" : undefined}
      valor={<span className="text-titulo-3 font-bold text-texto">{n}</span>}
      onClick={n > 0 ? alTocar : undefined}
      etiqueta={`${titulo}: ${n}`}
    />
  );
}

function ListaModal({
  def,
  porId,
  alAbrir,
}: {
  def: DefLista;
  porId: Map<string, PacienteDelCenso>;
  alAbrir: (id: string | null) => void;
}) {
  const piso = usePiso();
  const { regresar, ocupado } = useRegresar();
  const liberarCama = useLiberarCama();
  const filas = def.filas.filter((f) => !f.pendiente || !piso.oculto(f.pendiente.id));
  if (filas.length === 0) {
    return <EstadoVacio icono="cheque" titulo="Listo" descripcion={def.vacio} className="py-8" />;
  }
  return (
    <ul
      role="list"
      className="esquina-continua flex list-none flex-col overflow-hidden rounded-grupo bg-superficie pl-0"
    >
      {filas.map((f) => {
        const p = f.estanciaId ? porId.get(f.estanciaId) : undefined;
        return (
          <li
            key={f.clave}
            className="relative flex min-h-fila items-center gap-3 px-3 py-2.5 after:absolute after:right-0 after:bottom-0 after:left-[3.9rem] after:h-px after:bg-separador after:content-[''] last:after:hidden"
          >
            <CajaCama
              cama={f.cama}
              ajena={p ? camaAjena(p) : false}
              fuera={!!p?.fuera}
              espera={!!p?.espera_cama}
              tamano="chico"
            />
            <button
              type="button"
              disabled={!p}
              onClick={() => alAbrir(f.estanciaId)}
              className="flex min-w-0 flex-1 flex-col text-left disabled:cursor-default"
            >
              <span className="flex min-w-0 items-center gap-2">
                <span className="min-w-[45%] shrink-[0.2] truncate text-encabezado font-semibold text-texto">
                  {f.nombre}
                </span>
                {p ? (
                  <AlertasEnLinea
                    alergias={p.paciente.alergias}
                    anticoagulante={p.anticoagulante}
                    anticoagulanteDetalle={p.anticoagulante_detalle}
                  />
                ) : null}
              </span>
              <span className="line-clamp-2 text-subencabezado text-texto-secundario">
                {f.detalle}
              </span>
              {f.fuera ? (
                <span className="text-pie text-texto-secundario">
                  <HaceFuera f={f.fuera} umbral={piso.umbralFuera} />
                </span>
              ) : null}
              {f.espera ? (
                <span className="text-pie text-texto-secundario">
                  Esperando <TiempoEspera e={f.espera} umbral={piso.umbralEspera} />
                </span>
              ) : null}
              {f.nuevo || f.delJefe || f.desde ? (
                <span className="flex items-center gap-1.5 text-pie">
                  {f.nuevo ? (
                    <span className="inline-flex items-center gap-1 font-semibold text-acento">
                      <span aria-hidden="true" className="size-1.5 rounded-full bg-acento-solido" />
                      Nuevo
                    </span>
                  ) : null}
                  {f.nuevo && f.delJefe ? <span aria-hidden="true">·</span> : null}
                  {f.delJefe ? <span className="text-texto-secundario">Del jefe</span> : null}
                  {(f.nuevo || f.delJefe) && f.desde ? <span aria-hidden="true">·</span> : null}
                  {f.desde ? (
                    <span className="text-texto-secundario">
                      <TextoAntiguedad
                        nacio={f.desde}
                        umbral={piso.umbralAntiguedad}
                        sinAlerta={f.sinAlerta}
                      />
                    </span>
                  ) : null}
                </span>
              ) : null}
            </button>
            {f.pendiente && f.estanciaId && pendienteConFoto(f.pendiente.tipo) ? (
              // Lugar fijo de la foto (VPO, VPA, ECG, tele, Rx de control): discreto, en gris.
              <button
                type="button"
                aria-label={`Tomar foto: ${f.pendiente.texto} de ${f.nombre}`}
                onClick={() =>
                  piso.tomarFoto({
                    pendienteId: f.pendiente!.id,
                    estanciaId: f.estanciaId!,
                    tipo: f.pendiente!.tipo as TipoPendienteConFoto,
                    paciente: f.nombre,
                  })
                }
                className="boton-resorte relative inline-flex size-9 shrink-0 items-center justify-center rounded-full text-texto-secundario after:absolute after:-inset-1 after:content-[''] hover:bg-relleno"
              >
                <Icono nombre="camara" tamano={18} grosor={2.1} />
              </button>
            ) : null}
            {f.pendiente ? (
              <button
                type="button"
                // Las preguntas del ingreso se contestan en su hoja (D1), no se palomean.
                aria-label={`${PREGUNTA_DE_PENDIENTE[f.pendiente.tipo] ? "Contestar" : "Resolver"}: ${f.pendiente.texto} de ${f.nombre}`}
                onClick={() =>
                  piso.resolver(
                    f.pendiente!.id,
                    `${f.pendiente!.texto} · ${f.nombre}`,
                    f.estanciaId
                      ? { estanciaId: f.estanciaId, tipo: f.pendiente!.tipo, paciente: f.nombre }
                      : undefined,
                  )
                }
                className="boton-resorte relative inline-flex size-11 shrink-0 items-center justify-center rounded-full bg-verde-suave text-verde-texto after:absolute after:-inset-0.5 after:content-['']"
              >
                <Icono nombre="cheque" tamano={20} grosor={2.6} />
              </button>
            ) : f.fuera && f.estanciaId ? (
              <span className="flex shrink-0 items-center gap-1.5">
                {/* «Liberar su cama» también desde aquí (decisión del dueño, 1 dic): un toque,
                    con aviso y Deshacer, mientras su cama siga apartada. */}
                {f.cama && !f.fuera.cama_liberada_en ? (
                  <button
                    type="button"
                    disabled={liberarCama.ocupado}
                    aria-label={`Liberar su cama: ${f.nombre}`}
                    onClick={() =>
                      liberarCama.liberar(
                        { estanciaId: f.estanciaId!, nombre: f.nombre, cama: f.cama! },
                        () => {},
                      )
                    }
                    className="boton-resorte inline-flex h-9 shrink-0 items-center rounded-full px-2.5 text-pie font-semibold text-acento disabled:opacity-50"
                  >
                    Liberar cama
                  </button>
                ) : null}
                <button
                  type="button"
                  disabled={ocupado}
                  aria-label={`Regresó: ${f.nombre}`}
                  onClick={() =>
                    regresar({
                      estanciaId: f.estanciaId!,
                      nombre: f.nombre,
                      cama: f.cama,
                      camaLiberada: p && fueraSinCama(p) ? (p.fuera?.cama_liberada ?? null) : null,
                    })
                  }
                  className="boton-resorte inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full bg-acento-suave px-3.5 text-subencabezado font-semibold text-acento disabled:opacity-50"
                >
                  <Icono nombre="entrar" tamano={16} grosor={2.2} />
                  Regresó
                </button>
              </span>
            ) : f.sigueIgual && f.estanciaId ? (
              <BotonSigueIgual estanciaId={f.estanciaId} nombre={f.nombre} />
            ) : f.enlace ? (
              <EnlaceTransicion
                href={f.enlace.href}
                transicion="presentar"
                className="boton-resorte inline-flex h-9 shrink-0 items-center rounded-full bg-acento-suave px-3.5 text-subencabezado font-semibold text-acento"
              >
                {f.enlace.etiqueta}
              </EnlaceTransicion>
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}
