"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Boton, ControlSegmentado, Icono, Modal } from "@/componentes/ui";
import { ContextoMs, type ContextoMiServicio } from "@/componentes/quirofano/mi-servicio/contexto";
import { CeldaPrestado } from "@/componentes/quirofano/mi-servicio/prestamos/CeldaPrestado";
import {
  AvisoJuntaMs,
  EtiquetaOfrecido,
} from "@/componentes/quirofano/mi-servicio/prestamos/Etiquetas";
import { FichaPrestado } from "@/componentes/quirofano/mi-servicio/prestamos/FichaPrestado";
import { HojaPrestar } from "@/componentes/quirofano/mi-servicio/prestamos/HojaPrestar";
import { textoHoras } from "@/lib/dominio/quirofano/mesa/cadena";
import { abrevTurno, aMinutos, HORARIO_DE_FABRICA } from "@/lib/dominio/quirofano/mesa/horario";
import { diaCorto } from "@/lib/dominio/quirofano/mesa/textos";
import type { FaseMesa, Turno } from "@/lib/dominio/quirofano/mesa/tipos";
import { apilar, inverso, type PasoDeshacer } from "@/lib/dominio/quirofano/mi-servicio/deshacer";
import { completarPaso, espacioParaPrestar } from "@/lib/dominio/quirofano/mi-servicio/prestamos";
import type {
  CirugiaMs,
  LecturaMiServicio,
  PrestamoMs,
  TurnoMs,
} from "@/lib/dominio/quirofano/mi-servicio/tipos";
import {
  leerMiServicioSemanaAccion,
  prestarMsAccion,
  recuperarMsAccion,
} from "@/lib/servidor/quirofano/mi-servicio/acciones";

const COLA_VACIA = { piso: [], externa: [], suspendidas: [] };
const TURNOS: Turno[] = ["matutino", "vespertino"];

// ── Datos ficticios (en memoria) ────────────────────────────────────────────────────────────────
const DIAS = ["2026-12-21", "2026-12-22", "2026-12-23"];
function turnoFicticio(salaId: string, fecha: string, turno: Turno): TurnoMs {
  return {
    salaId,
    fecha,
    turno,
    jornada: "entre_semana",
    abierto: true,
    soloServicioHospitalId: "tyo",
    permitidos: ["tyo"],
    propiaDe: "tyo",
    horario: aMinutos(HORARIO_DE_FABRICA[turno]),
    espacios: [1, 2].map((espacio) => ({
      espacio,
      extra: false,
      cirugia: null,
      bloqueo: null,
      inicioMin: null,
      finMin: null,
      prestamo: null,
    })),
    extraLibre: null,
    turnoCompleto: false,
    quedanMin: 330,
    noRealizadas: [],
    ofrece: salaId === "s1",
    ofrecido: salaId === "s1",
  };
}
function lecturaFicticia(fase: FaseMesa): LecturaMiServicio {
  const turnos = ["s1", "s2"].flatMap((s) =>
    DIAS.flatMap((d) => TURNOS.map((t) => turnoFicticio(s, d, t))),
  );
  const cirugia = (nombre: string, ini: number, fin: number) =>
    ({
      programacionId: `p-${nombre}`,
      paciente: { nombre, iniciales: "", edad: 54, nss: null },
      complemento: "Rodilla izq.",
      inicioMin: ini,
      finMin: fin,
    }) as unknown as CirugiaMs;
  turnos[0].espacios[0].cirugia = cirugia("Ismael Couoh Ficticio", 480, 630);
  turnos[1].espacios[1].prestamo = {
    id: "k1",
    version: 1,
    salaId: "s1",
    fecha: DIAS[0],
    turno: "vespertino",
    espacio: 2,
    turnoCompleto: false,
    prestadoEn: "2026-12-19T17:20:00Z",
    prestadoPor: "Dr. Pérez Ficticio",
    tomado: null,
  };
  turnos[9].turnoCompleto = true;
  turnos[9].espacios = [
    {
      ...turnos[9].espacios[0],
      prestamo: {
        id: "k2",
        version: 1,
        salaId: "s2",
        fecha: DIAS[1],
        turno: "vespertino",
        espacio: 1,
        turnoCompleto: true,
        prestadoEn: "2026-12-18T15:00:00Z",
        prestadoPor: "Dr. Pérez Ficticio",
        tomado: {
          servicioHospitalId: "cg",
          abreviatura: "CG",
          cirugia: {
            paciente: { nombre: null, iniciales: "P.F.U.", edad: null, nss: null },
            codigo: "51.23",
            complemento: "Colecistectomía",
            inicio: "2026-12-22T21:00:00Z",
            fin: "2026-12-23T02:30:00Z",
          },
          apartadoEn: "2026-12-22T16:15:00Z",
          apartadoPor: "Dr. Ruiz Ficticio",
        },
      },
    },
  ];
  return {
    lunes: DIAS[0],
    dias: DIAS,
    hoy: DIAS[0],
    zona: "America/Mexico_City",
    servicio: {
      id: "tyo",
      abreviatura: "TyO",
      nombre: "Ortopedia",
      color: 1,
      icono: null,
      opera: true,
      respondeCompromisos: false,
    },
    reglas: { espaciosPorTurno: 2, extraSiSobranMin: 180, tiempoSalaMin: 120 },
    salas: [
      { id: "s1", nombre: "Sala 1", orden: 1, ofreceLibres: true },
      { id: "s2", nombre: "Sala 2", orden: 2, ofreceLibres: false },
    ],
    turnos,
    franjaColegiada: [],
    fueraDeTurno: [],
    festivos: {},
    publicados: {},
    faseJunta: fase,
    puedeProgramar: true,
    generadoEn: "2026-12-21T10:00:00Z",
  };
}

/** En memoria: lo que hace la base al prestar o recuperar (cortesía de la muestra). */
function prestarEnMemoria(
  l: LecturaMiServicio,
  op: { salaId: string; fecha: string; turno: Turno; completo: boolean },
): { lectura: LecturaMiServicio; id: string } {
  const id = `k-${Math.random().toString(36).slice(2, 8)}`;
  const turnos = l.turnos.map((t) => {
    if (t.salaId !== op.salaId || t.fecha !== op.fecha || t.turno !== op.turno) return t;
    const e = op.completo ? 1 : espacioParaPrestar(t, l.reglas.espaciosPorTurno);
    const prestamo: PrestamoMs = {
      id,
      version: 1,
      salaId: t.salaId,
      fecha: t.fecha,
      turno: t.turno,
      espacio: e ?? 1,
      turnoCompleto: op.completo,
      prestadoEn: new Date().toISOString(),
      prestadoPor: "Tú",
      tomado: null,
    };
    if (op.completo)
      return { ...t, turnoCompleto: true, espacios: [{ ...t.espacios[0], prestamo }] };
    return { ...t, espacios: t.espacios.map((x) => (x.espacio === e ? { ...x, prestamo } : x)) };
  });
  return { lectura: { ...l, turnos }, id };
}
function recuperarEnMemoria(l: LecturaMiServicio, id: string): LecturaMiServicio {
  return {
    ...l,
    turnos: l.turnos.map((t) => {
      if (!t.espacios.some((x) => x.prestamo?.id === id)) return t;
      if (t.turnoCompleto) {
        const base = turnoFicticio(t.salaId, t.fecha, t.turno);
        return { ...base, ofrece: t.ofrece, ofrecido: t.ofrecido };
      }
      return {
        ...t,
        espacios: t.espacios.map((x) => (x.prestamo?.id === id ? { ...x, prestamo: null } : x)),
      };
    }),
  };
}

// ── La muestra ─────────────────────────────────────────────────────────────────────────────────
type Hoja = { tipo: "elegir"; turno: TurnoMs; espacio: number } | { tipo: "prestado"; id: string };

export function MuestraPrestamos({ vivo, lunes }: { vivo: boolean; lunes: string | null }) {
  const [fase, setFase] = useState<FaseMesa>("carga");
  const [lectura, setLectura] = useState<LecturaMiServicio | null>(() =>
    vivo ? null : lecturaFicticia("carga"),
  );
  const [hoja, setHoja] = useState<Hoja | null>(null);
  const [pila, setPila] = useState<PasoDeshacer[]>([]);
  const [aviso, setAviso] = useState<string | null>(null);
  const [cargando, setCargando] = useState(vivo);

  const leer = useCallback(async () => {
    if (!vivo || !lunes) return;
    const l = await leerMiServicioSemanaAccion({ lunes });
    setLectura(l);
    setCargando(false);
  }, [vivo, lunes]);
  useEffect(() => {
    // Carga inicial de la semana real (solo con ?vivo=1).
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void leer();
  }, [leer]);

  const vista = useMemo(
    () => (lectura && !vivo ? { ...lectura, faseJunta: fase } : lectura),
    [lectura, fase, vivo],
  );

  const ejecutar: ContextoMiServicio["ejecutar"] = useCallback(
    async (op, opciones) => {
      if (op.op !== "prestar" && op.op !== "recuperar")
        return { ok: false, mensaje: "La muestra solo presta y recupera", codigo: null };
      let r: Awaited<ReturnType<ContextoMiServicio["ejecutar"]>>;
      if (vivo) {
        r =
          op.op === "prestar"
            ? await prestarMsAccion({ ...op, clave: crypto.randomUUID() })
            : await recuperarMsAccion({ prestamoId: op.prestamoId });
        if (r.ok) await leer();
      } else if (lectura) {
        if (op.op === "prestar") {
          const x = prestarEnMemoria(lectura, op);
          setLectura(x.lectura);
          r = { ok: true as const, avisos: [] as string[], ...{ prestamoId: x.id } };
        } else {
          setLectura(recuperarEnMemoria(lectura, op.prestamoId));
          r = { ok: true, avisos: [] };
        }
      } else r = { ok: false, mensaje: "Sin datos", codigo: null };
      if (r.ok) {
        if (opciones?.deshacer) {
          const paso = completarPaso(opciones.deshacer, r);
          setPila((p) => apilar(p, paso));
        }
        if (opciones?.exito) setAviso(opciones.exito);
      }
      return r;
    },
    [vivo, lectura, leer],
  );

  const deshacerUltimo = useCallback(async () => {
    const paso = pila.at(-1);
    if (!paso) return;
    setPila((p) => p.slice(0, -1));
    const op = inverso(paso);
    await ejecutar(op, { exito: "Deshecho" });
  }, [pila, ejecutar]);

  const ctx: ContextoMiServicio = {
    lectura: vista,
    cola: COLA_VACIA,
    tomada: null,
    hoja: null,
    pilaDeshacer: pila,
    tomar: () => undefined,
    abrir: () => setHoja(null),
    ejecutar,
    deshacerUltimo,
    avisar: setAviso,
  };

  if (cargando) return <p className="text-texto-secundario">Cargando…</p>;
  if (!vista)
    return <p className="text-texto-secundario">Tu servicio no tiene salas propias esa semana.</p>;
  const prestamoAbierto =
    hoja?.tipo === "prestado"
      ? vista.turnos.flatMap((t) => t.espacios).find((e) => e.prestamo?.id === hoja.id)?.prestamo
      : null;
  return (
    <ContextoMs.Provider value={ctx}>
      <div className="flex flex-wrap items-center gap-2" data-muestra-barra="">
        {vivo ? null : (
          <ControlSegmentado
            etiqueta="Fase de la colegiada"
            opciones={[
              { valor: "carga", etiqueta: "Semana" },
              { valor: "en_sesion", etiqueta: "Junta abierta" },
              { valor: "cerrada", etiqueta: "Cerrada" },
            ]}
            valor={fase}
            alCambiar={(v) => setFase(v as FaseMesa)}
          />
        )}
        <AvisoJuntaMs fase={vista.faseJunta} />
        <span className="flex-1" />
        <Boton
          variante="gris"
          tamano="compacto"
          icono="deshacer"
          disabled={!pila.length}
          onClick={() => void deshacerUltimo()}
          aria-label="Deshacer"
        >
          Deshacer
        </Boton>
      </div>
      {aviso ? (
        <p role="status" className="text-subencabezado text-texto-secundario" data-muestra-aviso="">
          {aviso}
        </p>
      ) : null}
      {vista.salas.map((sala) => (
        <section key={sala.id} className="flex flex-col gap-2" data-ms-sala={sala.id}>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-titulo-3 text-texto">{sala.nombre}</h2>
            <EtiquetaOfrecido ofrece={sala.ofreceLibres} fase={vista.faseJunta} />
          </div>
          <div className="flex flex-wrap gap-3">
            {vista.dias.map((d) => (
              <div
                key={d}
                className="flex w-full min-w-0 flex-col gap-2 rounded-2xl bg-superficie p-3 sm:w-[17rem]"
              >
                <b className="text-texto capitalize">{diaCorto(d)}</b>
                {vista.turnos
                  .filter((t) => t.salaId === sala.id && t.fecha === d)
                  .map((t) => (
                    <div
                      key={t.turno}
                      className="grid grid-cols-[2.5rem_1fr] gap-2"
                      data-ms-turno={`${t.salaId}|${t.fecha}|${t.turno}`}
                    >
                      <span className="pt-2 text-subencabezado font-semibold text-texto-secundario">
                        {abrevTurno(t.turno, t.jornada)}
                      </span>
                      <div className="flex min-w-0 flex-col gap-2">
                        {t.abierto ? (
                          t.espacios.map((e) => (
                            <Espacio
                              key={e.espacio}
                              t={t}
                              e={e}
                              zona={vista.zona}
                              hoy={vista.hoy}
                              alPrestado={(id) => setHoja({ tipo: "prestado", id })}
                              alMas={() =>
                                setHoja({ tipo: "elegir", turno: t, espacio: e.espacio })
                              }
                            />
                          ))
                        ) : (
                          <span className="grid min-h-14 place-items-center rounded-xl bg-relleno text-subencabezado text-texto-terciario">
                            Sin turno
                          </span>
                        )}
                      </div>
                    </div>
                  ))}
              </div>
            ))}
          </div>
        </section>
      ))}
      {hoja?.tipo === "elegir" ? (
        <Modal
          abierto
          alCerrar={() => setHoja(null)}
          titulo="Elige la cirugía"
          descripcion={`${vista.salas.find((s) => s.id === hoja.turno.salaId)?.nombre ?? "Sala"} · ${diaCorto(hoja.turno.fecha)} · ${abrevTurno(hoja.turno.turno, hoja.turno.jornada)}`}
        >
          <div className="flex flex-col gap-3 px-5 pb-5">
            <HojaPrestar turno={hoja.turno} espacio={hoja.espacio} alHecho={() => setHoja(null)} />
            <p className="text-subencabezado text-texto-secundario">
              O programa una de tu cola (lo arma el tablero).
            </p>
          </div>
        </Modal>
      ) : null}
      {prestamoAbierto ? (
        <FichaPrestado prestamo={prestamoAbierto} alCerrar={() => setHoja(null)} />
      ) : null}
    </ContextoMs.Provider>
  );
}

function Espacio({
  t,
  e,
  zona,
  hoy,
  alPrestado,
  alMas,
}: {
  t: TurnoMs;
  e: TurnoMs["espacios"][number];
  zona: string;
  hoy: string;
  alPrestado: (id: string) => void;
  alMas: () => void;
}) {
  const alto = t.turnoCompleto ? "min-h-[7.5rem]" : "min-h-14";
  if (e.prestamo)
    return (
      <div className={`grid ${alto}`}>
        <CeldaPrestado
          prestamo={e.prestamo}
          zona={zona}
          alTocar={() => alPrestado(e.prestamo!.id)}
        />
      </div>
    );
  if (e.cirugia)
    return (
      <span
        className={`grid ${alto} content-start gap-0.5 rounded-xl bg-[var(--color-acento-suave)] px-3 py-2 text-texto`}
        data-ms-chip={e.cirugia.programacionId}
      >
        <span className="text-subencabezado tabular-nums">
          {textoHoras(e.cirugia.inicioMin, e.cirugia.finMin)}
        </span>
        <b className="truncate-none break-words">
          {e.cirugia.paciente.nombre ?? e.cirugia.paciente.iniciales}
        </b>
      </span>
    );
  const pasado = t.fecha < hoy;
  return (
    <button
      type="button"
      className={`grid ${alto} place-items-center rounded-xl text-[var(--color-verde-texto)] shadow-[inset_0_0_0_1px_var(--color-verde-borde)] disabled:opacity-40`}
      style={{ background: "color-mix(in srgb, var(--color-verde) 9%, transparent)" }}
      disabled={pasado}
      data-ms-libre={`${t.salaId}|${t.fecha}|${t.turno}|${e.espacio}`}
      aria-label={`Libre: espacio ${e.espacio}`}
      title={pasado ? "Día pasado" : "Libre: prestar o programar"}
      onClick={alMas}
    >
      <Icono nombre="mas" tamano={17} />
    </button>
  );
}
