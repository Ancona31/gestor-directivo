"use client";

import { usePathname, useRouter } from "next/navigation";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  useTransition,
  type ReactNode,
} from "react";
import { Alerta, Boton, Icono, Modal, Notificacion } from "@/componentes/ui";
import { inicioDeMes, lunesDe, sumarDias, sumarMeses } from "@/lib/dominio/quirofano/dia";
import { proponerEspacios } from "@/lib/dominio/quirofano/mesa/acomodo";
import { ETIQUETA_TIEMPO_SALA } from "@/lib/dominio/quirofano/tiempo-sala";
import { hhmm } from "@/lib/dominio/quirofano/mesa/cadena";
import { armarEspacios, filasDeTurno } from "@/lib/dominio/quirofano/mesa/espacios";
import type {
  BandejaMesa,
  CirugiaMesa,
  DiaMes,
  ItemCola,
  LecturaMesa,
  ResultadoMesa,
  TurnoMesa,
} from "@/lib/dominio/quirofano/mesa/tipos";
import {
  apartarAccion,
  apartarLoteAccion,
  llegueAccion,
  moverAccion,
} from "@/lib/servidor/quirofano/mesa/mesa";
import { fallaDeAccionCallada } from "@/lib/navegacion/acciones";
import { BarraMesa, EncabezadoMesa, type VistaMesaUi } from "./BarraMesa";
import { CapturaCodigo, faltaCodigoDe } from "./CapturaCodigo";
import { ChipServicio } from "./ChipServicio";
import { AvisosMesa } from "./autorizar/AvisosMesa";
import { ProveedorCompromisos } from "./compromisos/contexto";
import { HojaCompromiso } from "./compromisos/HojaCompromiso";
import { VistaCompromisos } from "./compromisos/VistaCompromisos";
import {
  Contexto,
  type ContextoMesa,
  type HojaMesa,
  type OpcionesEjecutar,
  type PropuestaMesa,
} from "./contexto";
import { FichaCirugia } from "./FichaCirugia";
import { HojaCola } from "./HojaCola";
import { HojaPedirLugar } from "./HojaPedirLugar";
import { BotonOficial } from "./impresos/BotonOficial";
import { PanelBandeja, pendientesDeBandeja } from "./PanelBandeja";
import { PanelJefe } from "./PanelJefe";
import { PanelModerador } from "./PanelModerador";
import { RanuraRequisitos } from "./RanuraRequisitos";
import { MesaTelefono } from "./telefono/MesaTelefono";
import {
  claveTurno,
  duracionDeTomada,
  duracionTexto,
  mapaServicios,
  pacienteCorto,
  plural,
  revisarLugar,
  servicioDeTomada,
  type Tomada,
} from "./util";
import { VistaDia } from "./VistaDia";
import { VistaMes } from "./VistaMes";
import { VistaSemana } from "./VistaSemana";
import { VistaTodos } from "./VistaTodos";
import "./mesa.css";

export interface PropsMesa {
  lectura: LecturaMesa;
  cola: ItemCola[];
  vista: "semana" | "dia" | "mes" | "todos" | "compromisos";
  /** Día abierto en la vista Día («AAAA-MM-DD»). */
  dia?: string;
  /** Lo que espera a quien mira (Me piden, propuestas, por autorizar). */
  bandeja?: BandejaMesa;
  /** La vista Mes: los días del mes y su primer día. */
  mes?: DiaMes[] | null;
  mesInicio?: string;
  /** Hoy en la unidad («AAAA-MM-DD») y su zona horaria. */
  hoy?: string;
  zona?: string | null;
  /** «Subir cirugía» (médico de la colegiada: el formulario corto). */
  enlaceSubir?: string | null;
  /** Lo que va al inicio de la barra (volver, píldora del marco). */
  inicioBarra?: ReactNode;
}

const BANDEJA_VACIA: BandejaMesa = { porAutorizar: [], mePiden: [], propuestas: [] };
const NO_SE_PUDO = "No se pudo. Vuelve a intentarlo.";

const suscribirAncho = (cb: () => void) => {
  const q = window.matchMedia("(max-width: 767px)");
  q.addEventListener("change", cb);
  return () => q.removeEventListener("change", cb);
};
const esAngosto = () => window.matchMedia("(max-width: 767px)").matches;

/**
 * La mesa de la colegiada (P1): barra con el momento del ciclo y los pasos de la junta; panel
 * izquierdo (jefe: Mi cola; moderador: el orden del día); al centro la mesa en Semana, Día, Mes o
 * Todos con desplazamiento propio (encabezados y salas fijos); a la derecha, lo que espera
 * respuesta. Bajo 768 px se monta la versión de teléfono (P2).
 */
export function Mesa(props: PropsMesa) {
  const angosto = useSyncExternalStore(suscribirAncho, esAngosto, () => false);
  return (
    <ProveedorCompromisos lectura={props.lectura}>
      {angosto ? (
        <MesaTelefono
          lectura={props.lectura}
          cola={props.cola}
          zona={props.zona ?? null}
          inicio={props.inicioBarra}
        />
      ) : (
        <MesaEscritorio {...props} />
      )}
    </ProveedorCompromisos>
  );
}

function MesaEscritorio({
  lectura,
  cola,
  vista: vistaInicial,
  dia: diaInicial,
  bandeja = BANDEJA_VACIA,
  mes = null,
  mesInicio,
  hoy: hoyDado,
  zona = null,
  enlaceSubir = null,
  inicioBarra,
}: PropsMesa) {
  const router = useRouter();
  const ruta = usePathname();
  const [, iniciar] = useTransition();
  const hoy = hoyDado ?? lectura.generadoEn.slice(0, 10);
  const moderador = lectura.rol === "moderador";
  const [vista, setVista] = useState<VistaMesaUi>(
    vistaInicial === "todos" && !moderador ? "semana" : vistaInicial,
  );
  const [dia, setDia] = useState(
    diaInicial && lectura.dias.includes(diaInicial) ? diaInicial : (lectura.dias[0] ?? hoy),
  );
  const [tomada, setTomada] = useState<Tomada | null>(null);
  const [hoja, setHoja] = useState<HojaMesa | null>(null);
  const [paso, setPaso] = useState(2);
  const [servicioEnTurno, setServicioEnTurno] = useState<string | null>(null);
  const [resaltar, setResaltar] = useState<string | null>(null);
  const [borrador, setBorrador] = useState<{ sh: string; propuestas: PropuestaMesa[] } | null>(
    null,
  );
  const [derecha, setDerecha] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const [aviso, setAviso] = useState<{ texto: string; n: number } | null>(null);
  const [forzar, setForzar] = useState<{ mensaje: string; resolver(v: boolean): void } | null>(
    null,
  );

  // Llegó otra vista o día desde la dirección (flechas, Mes): manda lo que leyó el servidor.
  const [pedida, setPedida] = useState({ vista: vistaInicial, dia: diaInicial });
  if (pedida.vista !== vistaInicial || pedida.dia !== diaInicial) {
    setPedida({ vista: vistaInicial, dia: diaInicial });
    setVista(vistaInicial === "todos" && !moderador ? "semana" : vistaInicial);
    if (diaInicial && lectura.dias.includes(diaInicial)) setDia(diaInicial);
  }
  // La lectura cambió (otra semana, o en vivo): lo tomado y el borrador ya no valen.
  const lunes = lectura.lunes;
  const [lunesVisto, setLunesVisto] = useState(lunes);
  if (lunesVisto !== lunes) {
    setLunesVisto(lunes);
    setTomada(null);
    setBorrador(null);
    if (!lectura.dias.includes(dia)) setDia(diaInicial ?? lectura.dias[0]);
  }

  const servicios = useMemo(() => mapaServicios(lectura), [lectura]);
  const salas = useMemo(() => new Map(lectura.salas.map((s) => [s.id, s])), [lectura]);
  const mapaBorrador = useMemo(() => {
    const out = new Map<string, Map<number, PropuestaMesa>>();
    for (const p of borrador?.propuestas ?? []) {
      const k = claveTurno(p.salaId, p.fecha, p.turno);
      if (!out.has(k)) out.set(k, new Map());
      out.get(k)!.set(p.espacio, p);
    }
    return out;
  }, [borrador]);
  const turnos = useMemo(() => {
    const out = new Map<string, TurnoMesa>(
      lectura.turnos.map((t) => [claveTurno(t.salaId, t.fecha, t.turno), t]),
    );
    const n = lectura.reglas.espaciosPorTurno;
    for (const [k, props] of mapaBorrador) {
      const t = out.get(k);
      if (!t) continue;
      const filas = [
        ...filasDeTurno(t),
        ...[...props.values()].map((p) => ({
          espacio: p.espacio,
          duracionMin: p.duracionMin,
          turnoCompleto: p.completo,
          horaFija: false,
        })),
      ];
      const armado = armarEspacios(t, filas, n, lectura.reglas.extraSiSobranMin);
      out.set(k, {
        ...t,
        ...armado,
        turnoCompleto: t.turnoCompleto || filas.some((f) => f.turnoCompleto),
      });
    }
    return out;
  }, [lectura, mapaBorrador]);

  const refrescar = useCallback(() => iniciar(() => router.refresh()), [router]);
  const avisar = useCallback(
    (texto: string) => setAviso((a) => ({ texto, n: (a?.n ?? 0) + 1 })),
    [],
  );

  const ejecutar = useCallback(
    async (
      f: () => Promise<ResultadoMesa<object>>,
      op: OpcionesEjecutar = {},
    ): Promise<boolean> => {
      const correr = async (g: () => Promise<ResultadoMesa<object>>) => {
        setOcupado(true);
        try {
          return await g().catch(fallaDeAccionCallada);
        } finally {
          setOcupado(false);
        }
      };
      let r = await correr(f);
      if (r && !r.ok && r.codigo === "confirmar_forzar" && op.conForzar) {
        const mensaje = r.mensaje;
        const sigue = await new Promise<boolean>((resolver) => setForzar({ mensaje, resolver }));
        if (!sigue) return false;
        const conForzar = op.conForzar;
        r = await correr(() => conForzar(true));
      }
      if (!r) {
        avisar(NO_SE_PUDO);
        return false;
      }
      if (r.ok) {
        refrescar();
        const textos = [op.exito, ...r.avisos].filter(Boolean);
        if (textos.length) avisar(textos.join(" · "));
        return true;
      }
      avisar(r.mensaje);
      if (r.codigo === "conflicto" || r.codigo === "ocupado" || r.codigo === "no_existe")
        refrescar();
      return false;
    },
    [avisar, refrescar],
  );

  // Auto-presente: quien abre la mesa durante la junta queda presente («En la app · HH:MM»).
  const ciclo = lectura.ciclo;
  const yaLlegue = useRef<string | null>(null);
  useEffect(() => {
    if (lectura.fase !== "en_sesion" || !ciclo || yaLlegue.current === ciclo.id) return;
    yaLlegue.current = ciclo.id;
    void llegueAccion({ cicloId: ciclo.id }).catch(fallaDeAccionCallada);
  }, [lectura.fase, ciclo]);

  // Esc suelta lo que se está colocando.
  useEffect(() => {
    if (!tomada) return;
    const tecla = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !document.querySelector("dialog[open]")) setTomada(null);
    };
    window.addEventListener("keydown", tecla);
    return () => window.removeEventListener("keydown", tecla);
  }, [tomada]);

  const url = useCallback(
    (q: Record<string, string>) => `${ruta}?${new URLSearchParams(q).toString()}`,
    [ruta],
  );
  const recordar = useCallback(
    (q: Record<string, string>) => window.history.replaceState(null, "", url(q)),
    [url],
  );
  const irADia = useCallback(
    (f: string) => {
      if (lectura.dias.includes(f)) {
        setVista("dia");
        setDia(f);
        recordar({ vista: "dia", dia: f });
      } else router.push(url({ vista: "dia", dia: f }));
    },
    [lectura.dias, recordar, router, url],
  );
  const irASemana = useCallback(
    (l: string) => {
      if (l === lectura.lunes) {
        setVista("semana");
        recordar({ vista: "semana", semana: l });
      } else router.push(url({ vista: "semana", semana: l }));
    },
    [lectura.lunes, recordar, router, url],
  );
  const mesVisto = mesInicio ?? inicioDeMes(dia);
  const cambiarVista = (v: VistaMesaUi) => {
    setResaltar(null);
    if (v === "mes") {
      if (mes && vistaInicial === "mes") {
        setVista("mes");
        recordar({ vista: "mes", mes: mesVisto });
      } else router.push(url({ vista: "mes", mes: inicioDeMes(dia), semana: lectura.lunes }));
      return;
    }
    setVista(v);
    recordar(v === "dia" ? { vista: v, dia } : { vista: v, semana: lectura.lunes });
  };
  const mover = (sentido: -1 | 1) => {
    if (vista === "mes") {
      const m2 = sumarMeses(mesVisto, sentido);
      router.push(url({ vista: "mes", mes: m2, semana: lunesDe(m2) }));
      return;
    }
    if (vista === "dia") router.push(url({ vista: "dia", dia: sumarDias(dia, 7 * sentido) }));
    else router.push(url({ vista, semana: sumarDias(lectura.lunes, 7 * sentido) }));
  };

  const tocarEspacio = useCallback(
    (t: TurnoMesa, espacio: number, extra: boolean) => {
      if (!tomada) {
        setHoja({ tipo: "cola", turno: t, espacio, extra });
        return;
      }
      const r = revisarLugar(lectura, t, espacio, tomada);
      if (!r.valido) {
        avisar(r.motivo ?? "No se puede poner aquí");
        return;
      }
      if (!r.cabe && !moderador) {
        avisar(
          `No cabe: terminaría a las ${hhmm(r.terminaMin - 1)}; quedan ${duracionTexto(t.quedanMin)} en este turno`,
        );
        return;
      }
      const lugar = {
        salaId: t.salaId,
        fecha: t.fecha,
        turno: t.turno,
        espacio: tomada.completo ? 1 : espacio,
        completo: tomada.completo,
      };
      const s = servicios.get(servicioDeTomada(tomada));
      const exito = `${s?.abreviatura ?? ""} · ${salas.get(t.salaId)?.nombre ?? ""}`;
      const x = tomada;
      const correr =
        x.tipo === "cola"
          ? (forzar: boolean) =>
              apartarAccion({
                ref: x.item.ref,
                lugar,
                duracionMin: x.duracionMin !== x.item.duracionMin ? x.duracionMin : undefined,
                forzar,
                clave: crypto.randomUUID(),
              })
          : (forzar: boolean) =>
              moverAccion({
                programacionId: x.cirugia.programacionId,
                version: x.cirugia.version,
                lugar,
                forzar,
              });
      void ejecutar(() => correr(false), { exito, conForzar: correr }).then((ok) => {
        if (ok) setTomada(null);
      });
    },
    [tomada, lectura, moderador, servicios, salas, avisar, ejecutar],
  );

  const proponer = useCallback(
    (sh: string) => {
      // Sin código no se aparta (1185): «Proponer espacios» las deja en la cola.
      const conCodigo = cola.filter((i) => !faltaCodigoDe(i));
      const propuestas = proponerEspacios(lectura, conCodigo, sh).filter((p) => p.fecha >= hoy);
      if (!propuestas.length) {
        avisar("No cupo ninguna sin pasarse del turno");
        return;
      }
      setTomada(null);
      setBorrador({ sh, propuestas: propuestas.map((p) => ({ ...p, servicioHospitalId: sh })) });
      avisar(`Propuesta: ${propuestas.length} ${plural(propuestas.length, "cirugía", "cirugías")}`);
    },
    [lectura, cola, hoy, avisar],
  );
  const enviarBorrador = async () => {
    if (!borrador) return;
    const ok = await ejecutar(
      () =>
        apartarLoteAccion({
          items: borrador.propuestas.map((p) => ({
            ref: p.ref,
            lugar: {
              salaId: p.salaId,
              fecha: p.fecha,
              turno: p.turno,
              espacio: p.espacio,
              completo: p.completo,
            },
            duracionMin: p.duracionMin,
          })),
          clave: crypto.randomUUID(),
        }),
      { exito: "Enviada al jefe" },
    );
    if (ok) setBorrador(null);
  };

  const contexto: ContextoMesa = {
    lectura,
    cola,
    bandeja,
    hoy,
    zona,
    servicios,
    salas,
    turnos,
    borrador: mapaBorrador,
    tomada,
    resaltar,
    moderador,
    servicioEnTurno,
    ocupado,
    borradorServicio: borrador?.sh ?? null,
    irADia,
    irASemana,
    resaltarServicio: setResaltar,
    ponerEnTurno: (sh) => {
      setServicioEnTurno(sh);
      setResaltar(sh);
    },
    proponer,
    descartarBorrador: () => setBorrador(null),
    tocarEspacio,
    abrirFicha: (c) => setHoja({ tipo: "ficha", programacionId: c.programacionId }),
    abrir: setHoja,
    tomar: (x) => {
      setTomada(x);
      if (x) {
        setHoja(null);
        if (vista === "mes" || vista === "todos" || vista === "compromisos") setVista("semana");
      }
    },
    avisar,
    refrescar,
    ejecutar,
  };

  const pendientes = pendientesDeBandeja(contexto);
  const tieneIzq = moderador || lectura.rol === "jefe";
  const cirugiaDe = (id: string): CirugiaMesa | null => {
    for (const t of lectura.turnos)
      for (const e of t.espacios) if (e.cirugia?.programacionId === id) return e.cirugia;
    return lectura.fueraDeTurno.find((c) => c.programacionId === id) ?? null;
  };

  let cuerpo: ReactNode;
  if (vista === "dia") cuerpo = <VistaDia dia={dia} />;
  else if (vista === "mes")
    cuerpo = mes ? (
      <VistaMes mes={mes} mesInicio={mesVisto} />
    ) : (
      <p className="mesa-calma">Cargando el mes…</p>
    );
  else if (vista === "todos") cuerpo = <VistaTodos />;
  else if (vista === "compromisos")
    cuerpo = (
      <VistaCompromisos
        lectura={lectura}
        alAbrirCirugia={(id) => setHoja({ tipo: "ficha", programacionId: id })}
      />
    );
  else cuerpo = <VistaSemana />;

  return (
    <Contexto.Provider value={contexto}>
      <div
        className="mesa"
        data-sosteniendo={tomada ? "" : undefined}
        data-mesa
        data-rol={lectura.rol}
      >
        <EncabezadoMesa
          paso={paso}
          alPaso={(n) => {
            setPaso(n);
            setTomada(null);
            setResaltar(null);
            if ((n === 1 || n === 5) && moderador) setVista("todos");
            // Paso 2: el Equilibrio va en el panel; al centro, el calendario (Semana si venía de Todos).
            if (n === 2 && vista === "todos") setVista("semana");
          }}
          inicio={inicioBarra}
          fin={moderador ? <BotonOficial lunes={lectura.lunes} /> : null}
        />
        <AvisosMesa
          lectura={lectura}
          alAbrirBandeja={moderador ? () => setDerecha(true) : undefined}
        />
        <div
          className="mesa-cuerpo"
          data-izq={tieneIzq || undefined}
          data-der={derecha || undefined}
        >
          {tieneIzq ? (
            <aside className="mesa-izq" aria-label={moderador ? "Orden del día" : "Mi cola"}>
              {moderador ? (
                <PanelModerador paso={paso} alPaso={setPaso} />
              ) : (
                <PanelJefe enlaceSubir={enlaceSubir} />
              )}
            </aside>
          ) : null}
          <section className="mesa-cen" aria-label="Mesa">
            <BarraMesa
              vista={vista}
              dia={dia}
              mesInicio={mesVisto}
              alVista={cambiarVista}
              alMover={mover}
            />
            <Banda
              tomada={tomada}
              alSoltar={() => setTomada(null)}
              alCompleto={() => setTomada((t) => (t ? { ...t, completo: !t.completo } : t))}
              borrador={borrador}
              alDescartar={() => setBorrador(null)}
              alEnviar={() => void enviarBorrador()}
              contexto={contexto}
            />
            <div className="mesa-lienzo mesa-scroll" data-mesa-lienzo data-vista={vista}>
              {cuerpo}
            </div>
          </section>
          <aside className="mesa-der" aria-label={moderador ? "Pendientes" : "Me piden"}>
            {derecha ? (
              <PanelBandeja alPlegar={() => setDerecha(false)} />
            ) : (
              <div className="mesa-riel">
                <button
                  type="button"
                  className="mesa-ib"
                  onClick={() => setDerecha(true)}
                  aria-label={moderador ? "Abrir pendientes" : "Abrir lo que te piden"}
                  data-mesa-pista={
                    moderador
                      ? "Por autorizar y solicitudes de lugar"
                      : "Lo que te piden y te proponen"
                  }
                >
                  <Icono nombre="bandeja" tamano={20} />
                </button>
                <span
                  className="mesa-riel-n"
                  data-hay={pendientes > 0 || undefined}
                  aria-label={pendientes ? `${pendientes} pendientes` : "Nada pendiente"}
                  data-mesa-pista={pendientes ? `${pendientes} por contestar` : "Nada pendiente"}
                >
                  {pendientes || <Icono nombre="cheque" tamano={16} />}
                </span>
              </div>
            )}
          </aside>
        </div>
        <Hojas
          hoja={hoja}
          cirugiaDe={cirugiaDe}
          alCerrar={() => setHoja(null)}
          contexto={contexto}
        />
        <Alerta
          abierto={!!forzar}
          alCerrar={() => {
            forzar?.resolver(false);
            setForzar(null);
          }}
          icono="atencion"
          tonoIcono="naranja"
          titulo="Se pasa del turno"
          mensaje={`${forzar?.mensaje ?? ""} Quedará con aviso.`}
          acciones={[
            {
              etiqueta: "Cancelar",
              estilo: "cancelar",
              alElegir: () => {
                forzar?.resolver(false);
                setForzar(null);
              },
            },
            {
              etiqueta: "Ponerla así",
              alElegir: () => {
                forzar?.resolver(true);
                setForzar(null);
              },
            },
          ]}
        />
        <Notificacion
          key={aviso?.n ?? 0}
          visible={!!aviso}
          alCerrar={() => setAviso(null)}
          titulo={aviso?.texto ?? ""}
          icono="info"
          duracion={3200}
          posicion="pantalla"
        />
        <Pistas />
      </div>
    </Contexto.Provider>
  );
}

/** La franja de arriba de la mesa cuando se coloca algo o hay un borrador del moderador. */
function Banda({
  tomada,
  alSoltar,
  alCompleto,
  borrador,
  alDescartar,
  alEnviar,
  contexto: m,
}: {
  tomada: Tomada | null;
  alSoltar(): void;
  alCompleto(): void;
  borrador: { sh: string; propuestas: PropuestaMesa[] } | null;
  alDescartar(): void;
  alEnviar(): void;
  contexto: ContextoMesa;
}) {
  if (tomada) {
    const s = m.servicios.get(servicioDeTomada(tomada));
    const quien =
      tomada.tipo === "cola"
        ? pacienteCorto(tomada.item.paciente)
        : pacienteCorto(tomada.cirugia.paciente);
    return (
      <div className="mesa-banda" data-mesa-banda="tomada" role="status">
        <Icono nombre="asa" tamano={18} />
        <span className="mesa-banda-t">
          {tomada.tipo === "mover"
            ? "Toca el espacio a donde la mueves"
            : "Toca un espacio resaltado"}{" "}
          · {s ? <ChipServicio servicio={s} tamano="semana" /> : null} {quien} ·{" "}
          {duracionTexto(duracionDeTomada(tomada))} de sala
        </span>
        <Boton
          tamano="compacto"
          variante={tomada.completo ? "primario" : "gris"}
          aria-pressed={tomada.completo}
          onClick={alCompleto}
        >
          Turno completo
        </Boton>
        <Boton tamano="compacto" variante="gris" onClick={alSoltar}>
          Cancelar
        </Boton>
      </div>
    );
  }
  if (borrador && m.moderador) {
    const s = m.servicios.get(borrador.sh);
    const n = borrador.propuestas.length;
    const sinEspacio = m.cola.filter(
      (i) =>
        i.servicioHospitalId === borrador.sh &&
        i.protocolo.completo &&
        !borrador.propuestas.some((p) => p.ref.id === i.ref.id),
    ).length;
    return (
      <div className="mesa-banda" data-borrador data-mesa-banda="borrador" role="status">
        <span className="mesa-banda-punto" aria-hidden="true" />
        <span className="mesa-banda-t">
          Propuesta para {s?.nombre ?? "el servicio"}: {n} {plural(n, "cirugía", "cirugías")}
          {sinEspacio ? ` · ${sinEspacio} sin espacio` : ""}
        </span>
        <Boton tamano="compacto" variante="gris" onClick={alDescartar}>
          Descartar
        </Boton>
        <Boton tamano="compacto" onClick={alEnviar} disabled={m.ocupado}>
          Enviar al jefe
        </Boton>
      </div>
    );
  }
  return null;
}

function Hojas({
  hoja,
  cirugiaDe,
  alCerrar,
  contexto: m,
}: {
  hoja: HojaMesa | null;
  cirugiaDe(id: string): CirugiaMesa | null;
  alCerrar(): void;
  contexto: ContextoMesa;
}) {
  if (!hoja) return null;
  switch (hoja.tipo) {
    case "cola": {
      const t =
        m.turnos.get(claveTurno(hoja.turno.salaId, hoja.turno.fecha, hoja.turno.turno)) ??
        hoja.turno;
      return <HojaCola turno={t} espacio={hoja.espacio} extra={hoja.extra} alCerrar={alCerrar} />;
    }
    case "cambiar": {
      const c = hoja.cirugia;
      const t = c.turno ? m.turnos.get(claveTurno(c.salaId, c.fecha, c.turno)) : undefined;
      if (!t) return null;
      return (
        <HojaCola
          turno={t}
          espacio={c.espacio ?? 1}
          extra={false}
          cambiar={c}
          alCerrar={alCerrar}
        />
      );
    }
    case "ficha": {
      const c = cirugiaDe(hoja.programacionId);
      if (!c) return null;
      return (
        <FichaCirugia
          key={`${c.programacionId}-${c.version}`}
          cirugia={c}
          lectura={m.lectura}
          alCerrar={alCerrar}
        />
      );
    }
    case "pedir":
      return <HojaPedirLugar cirugia={hoja.cirugia} alCerrar={alCerrar} />;
    case "compromiso":
      return <HojaCompromiso cirugia={hoja.cirugia} lectura={m.lectura} alCerrar={alCerrar} />;
    case "detalle":
      return <HojaDetalle item={hoja.item} alCerrar={alCerrar} />;
    case "leyenda":
      return <HojaLeyenda alCerrar={alCerrar} />;
    case "codigo": {
      const i = hoja.item;
      return (
        <Modal
          abierto
          alCerrar={alCerrar}
          titulo="Falta el código"
          descripcion={`${pacienteCorto(i.paciente)} · ${i.complemento || "Cirugía"}`}
        >
          <div className="mesa-hoja" data-mesa-hoja="codigo">
            <CapturaCodigo
              item={i}
              falta={faltaCodigoDe(i) ?? { operacion: true, diagnostico: false }}
              textoBoton="Guardar"
              alCancelar={alCerrar}
              alListo={() => {
                m.refrescar();
                m.tomar({
                  tipo: "cola",
                  item: { ...i, faltaCodigo: { operacion: false, diagnostico: false } },
                  duracionMin: i.duracionMin ?? i.duracionSugeridaMin,
                  completo: false,
                });
                m.avisar("Código guardado · toca un espacio resaltado");
              }}
            />
          </div>
        </Modal>
      );
    }
  }
}

/** El detalle de una cirugía de la cola: datos y requisitos (los palomea P5). */
function HojaDetalle({ item: i, alCerrar }: { item: ItemCola; alCerrar(): void }) {
  return (
    <Modal abierto alCerrar={alCerrar} titulo={i.complemento || "Cirugía"} descripcion="En la cola">
      <div className="mesa-hoja" data-mesa-hoja="detalle">
        <dl className="mesa-dl">
          <dt>Paciente</dt>
          <dd>
            <b>{pacienteCorto({ ...i.paciente, edad: null }, true)}</b>
            {i.paciente.edad !== null ? ` · ${i.paciente.edad} años` : ""}
            {i.paciente.nss ? ` · NSS ${i.paciente.nss}` : ""}
          </dd>
          <dt>Procedimiento</dt>
          <dd>
            {i.codigo ? <span className="mesa-cod">{i.codigo}</span> : null}
            {i.complemento}
          </dd>
          <dt>{ETIQUETA_TIEMPO_SALA}</dt>
          <dd>
            <b>{duracionTexto(i.duracionMin ?? i.duracionSugeridaMin)}</b>
            {i.duracionMin === null ? (
              <small className="mesa-dd-nota">Sugerido; se ajusta al apartar</small>
            ) : null}
          </dd>
          {i.cirujano ? (
            <>
              <dt>Cirujano</dt>
              <dd>{i.cirujano}</dd>
            </>
          ) : null}
          {!i.protocolo.completo ? (
            <>
              <dt>Protocolo</dt>
              <dd className="mesa-dd-no">
                Incompleto: falta {i.protocolo.falta.join(", ")}. No se puede apartar hasta
                completarlo.
              </dd>
            </>
          ) : null}
        </dl>
        <RanuraRequisitos
          cirugia={i.ref}
          servicioHospitalId={i.servicioHospitalId}
          protocolo={i.protocolo}
          version={i.version}
        />
      </div>
    </Modal>
  );
}

function HojaLeyenda({ alCerrar }: { alCerrar(): void }) {
  const muestra = (estado: string, texto: string, extra?: ReactNode) => (
    <div className="mesa-ley-f">
      <span
        className="mesa-bl"
        data-chip
        data-estado={estado}
        style={{ ["--mesa-serv" as string]: "light-dark(#00727a, #4fd6d6)" }}
        aria-hidden="true"
      >
        {extra}
        <span className="mesa-bl-ctr">
          <span className="mesa-bl-ab">TyO</span>
        </span>
      </span>
      <span>{texto}</span>
    </div>
  );
  return (
    <Modal abierto alCerrar={alCerrar} titulo="Leyenda" tamano="chico">
      <div className="mesa-hoja mesa-ley" data-mesa-hoja="leyenda">
        <div className="mesa-ley-f">
          <span className="mesa-bl" data-libre aria-hidden="true">
            <Icono nombre="mas" tamano={15} />
          </span>
          <span>Espacio libre: tócalo para elegir una cirugía</span>
        </div>
        {muestra("apartado", "Apartado, sin confirmar en la junta")}
        {muestra("propuesto", "Propuesto por el moderador, sin aceptar")}
        {muestra("confirmado", "Confirmado en la junta")}
        {muestra("por_autorizar", "Extemporáneo, por autorizar")}
        {muestra(
          "confirmado",
          "Punto naranja: tiene un aviso (ver la ficha)",
          <span className="mesa-mk">
            <i className="mesa-mk-punto" />
          </span>,
        )}
        <div className="mesa-ley-f">
          <span className="mesa-bl" data-bloqueo aria-hidden="true">
            <Icono nombre="candado" tamano={14} />
          </span>
          <span>Lugar guardado mientras el moderador decide un cambio</span>
        </div>
        <div className="mesa-ley-f">
          <span className="mesa-bl" data-sin aria-hidden="true">
            Sin turno
          </span>
          <span>La sala no abre ese turno</span>
        </div>
        <p className="mesa-nota">P pediátrico en la esquina. Un chip alto es turno completo.</p>
      </div>
    </Modal>
  );
}

/**
 * Burbujas de la mesa: una sola, en la capa superior (no la recorta ningún desplazamiento), para todo
 * lo que lleva `data-mesa-pista` (iconos y cuadros sin texto). Aparece con el cursor encima o con el
 * foco del teclado; el texto también está en su `aria-label`.
 */
function Pistas() {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const b = ref.current;
    if (!b || !window.matchMedia("(hover: hover)").matches) return;
    let temporizador = 0;
    let actual: HTMLElement | null = null;
    const ocultar = () => {
      window.clearTimeout(temporizador);
      actual = null;
      try {
        if (b.matches(":popover-open")) b.hidePopover();
      } catch {
        b.hidden = true;
      }
    };
    const mostrar = (el: HTMLElement) => {
      const texto = el.getAttribute("data-mesa-pista");
      if (!texto) return;
      b.textContent = texto;
      try {
        if (!b.matches(":popover-open")) b.showPopover();
      } catch {
        b.hidden = false;
      }
      const r = el.getBoundingClientRect();
      const w = b.offsetWidth;
      const h = b.offsetHeight;
      const x = Math.min(Math.max(8, r.left + r.width / 2 - w / 2), window.innerWidth - w - 8);
      const abajo = r.bottom + 8 + h < window.innerHeight;
      b.style.left = `${Math.round(x)}px`;
      b.style.top = `${Math.round(abajo ? r.bottom + 6 : r.top - h - 6)}px`;
    };
    const sobre = (e: Event) => {
      const el = (e.target as Element | null)?.closest?.<HTMLElement>("[data-mesa-pista]") ?? null;
      if (el === actual) return;
      ocultar();
      if (!el) return;
      actual = el;
      temporizador = window.setTimeout(() => mostrar(el), e.type === "focusin" ? 0 : 450);
    };
    document.addEventListener("pointerover", sobre);
    document.addEventListener("focusin", sobre);
    document.addEventListener("pointerdown", ocultar, true);
    document.addEventListener("scroll", ocultar, true);
    return () => {
      ocultar();
      document.removeEventListener("pointerover", sobre);
      document.removeEventListener("focusin", sobre);
      document.removeEventListener("pointerdown", ocultar, true);
      document.removeEventListener("scroll", ocultar, true);
    };
  }, []);
  return <div ref={ref} className="mesa-pista" popover="manual" role="tooltip" />;
}
