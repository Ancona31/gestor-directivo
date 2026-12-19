"use client";

import { AYUDA_TIEMPO_SALA, ETIQUETA_TIEMPO_SALA } from "@/lib/dominio/quirofano/tiempo-sala";
import { useMemo, useState } from "react";
import { Boton, Hoja, Interruptor } from "@/componentes/ui";
import { esFinDeSemana, fechaCorta, mayuscula, sumarDias } from "@/lib/dominio/quirofano/dia";
import { TIPOS_SANGRE, tipoVisible, type TipoSangre } from "@/lib/dominio/quirofano/sangre";
import {
  DURACIONES_RAPIDAS,
  nombreDeCirugia,
  ocupadasDeSala,
  revisarProgramacion,
  tramosDelDia,
  ventanaEnSala,
} from "@/lib/dominio/quirofano/tablero/ocupacion";
import type {
  CirugiaTablero,
  ContextoTablero,
  DatosProgramar,
  LugarSala,
  PacienteCola,
  SalaTablero,
} from "@/lib/dominio/quirofano/tablero/tipos";
import {
  duracionCorta,
  duracionLarga,
  horaDeMinuto,
  huecosLibres,
  NOMBRE_TURNO,
  turnoDelMinuto,
  type TurnoQuirurgico,
} from "@/lib/dominio/quirofano/tiempo";
import { vencenAntesDeLaCirugia } from "@/lib/dominio/quirofano/vigencias";
import {
  CAPTURA_VACIA,
  codigosParaProgramar,
  faltaParaProgramar,
  type CapturaCodigos,
} from "@/lib/dominio/quirofano/codigo-al-programar";
import { PildoraMaterial, Resultado } from "./Piezas";
import { CodigoYTexto } from "./CodigoYTexto";
import { PedirCodigo } from "./PedirCodigo";

export interface PropsHojaProgramar {
  abierto: boolean;
  paciente: PacienteCola | null;
  /** Donde se soltó o se eligió (fecha, sala y hora propuestas). */
  lugar: LugarSala | null;
  contexto: ContextoTablero;
  salas: readonly SalaTablero[];
  cirugias: readonly CirugiaTablero[];
  alCancelar: () => void;
  alProgramar: (d: DatosProgramar) => void;
  /** Mientras se guarda. */
  guardando?: boolean;
}

/**
 * Hoja de programar (solo la primera vez: paciente sin fecha). Lista de ajustes: fecha, sala y hora
 * (vienen de donde se soltó, «para que no haya errores»), DURACIÓN obligatoria de un toque, cirujano,
 * material, sangre y notas. Regla de oro: si se encima, no se deja programar; los demás avisos no
 * impiden. Material (regla del 16-dic, 0980): en un paciente de Piso el renglón siempre está, con su
 * estado (No requiere, Sin contestar, Solicitado, Confirmado, Sin existencia); el jefe y su suplente
 * lo piden aquí con un toque («Sí requiere» y qué material) y se pide al programar. Consulta externa
 * y suspendidas: solo se ve (su material viene de la solicitud).
 */
export function HojaProgramar(props: PropsHojaProgramar) {
  const { abierto, paciente, lugar } = props;
  // La hoja se vuelve a montar por paciente y lugar: su estado arranca de ahí.
  return (
    <Hoja
      abierto={abierto && !!paciente && !!lugar}
      alCerrar={props.alCancelar}
      titulo="Programar"
      tamano="grande"
      cerrarConGesto={false}
      accionIzquierda={
        <Boton variante="plano" onClick={props.alCancelar}>
          Cancelar
        </Boton>
      }
    >
      {paciente && lugar ? (
        <Contenido
          key={`${paciente.id}|${lugar.fecha}|${lugar.salaId}|${lugar.inicioMin}`}
          {...props}
          paciente={paciente}
          lugar={lugar}
        />
      ) : null}
    </Hoja>
  );
}

function Contenido({
  paciente: p,
  lugar,
  contexto: ctx,
  salas,
  cirugias,
  alProgramar,
  alCancelar,
  guardando,
}: PropsHojaProgramar & { paciente: PacienteCola; lugar: LugarSala }) {
  const [fecha, setFecha] = useState(lugar.fecha);
  const [salaId, setSalaId] = useState(lugar.salaId);
  const [inicio, setInicio] = useState(lugar.inicioMin);
  const [duracion, setDuracion] = useState<number | null>(null);
  const [otro, setOtro] = useState(false);
  const [cirujano, setCirujano] = useState(p.cirujano);
  const [conSangre, setConSangre] = useState(!!p.sangre);
  const [paquetes, setPaquetes] = useState(p.sangre?.paquetes ?? 2);
  const [tipo, setTipo] = useState<TipoSangre | null>(
    p.sangre?.tipo ?? p.tipoSangreExpediente ?? null,
  );
  const [notas, setNotas] = useState("");
  // 1138: lo que falta de código (solo Piso, sin cirugía con código) y lo que el médico elige.
  const falta = p.origen === "piso" && !p.suspension ? (p.faltaCodigo ?? null) : null;
  const [codigos, setCodigos] = useState<CapturaCodigos>(CAPTURA_VACIA);
  const faltaCodigo = faltaParaProgramar(falta, codigos);
  // Piso (0980): el material se puede pedir aquí mismo; nunca bloquea por «no requiere».
  const conPregunta = p.origen === "piso" && !p.suspension;
  const [pedirMaterial, setPedirMaterial] = useState(false);
  const [textoMaterial, setTextoMaterial] = useState(p.material?.nombre ?? "");
  const materialNuevo = textoMaterial.replace(/\s+/g, " ").trim();
  const materialAlProgramar =
    conPregunta &&
    ctx.puedeProgramar &&
    pedirMaterial &&
    materialNuevo !== (p.material?.nombre ?? null)
      ? materialNuevo
      : undefined;

  const sala = salas.find((s) => s.id === salaId) ?? salas[0];
  const fechas = useMemo(() => {
    const out: string[] = [];
    for (let k = sumarDias(ctx.hoy, 1); k <= ctx.hasta; k = sumarDias(k, 1))
      if (tramosDelDia(ctx, salas, k).length) out.push(k);
    if (!out.includes(fecha)) out.unshift(fecha);
    return out;
  }, [ctx, salas, fecha]);
  const salasDelDia = salas.filter((s) => tramosDelDia(ctx, [s], fecha).length || s.id === salaId);
  const turnosSala = ctx.turnos.filter((h) => ventanaEnSala(ctx, sala, fecha, h.turno));
  const horas: [number, TurnoQuirurgico][] = [];
  for (const h of turnosSala) {
    const v = ventanaEnSala(ctx, sala, fecha, h.turno)!;
    for (let a = v.inicio; a < v.fin; a += 15) horas.push([a, h.turno]);
  }
  if (!horas.some(([a]) => a === inicio))
    horas.unshift([inicio, turnoDelMinuto(inicio, ctx.turnos) ?? "matutino"]);

  const turno = turnoDelMinuto(inicio, ctx.turnos);
  const primerMomento = (() => {
    if (!turno) return null;
    const v = ventanaEnSala(ctx, sala, fecha, turno);
    if (!v) return null;
    const h = huecosLibres({
      ocupadas: ocupadasDeSala(cirugias, sala.id, fecha),
      ventana: v,
      preparacionMin: ctx.preparacionMin,
      minimoMin: 15,
    });
    return h[0]?.inicio ?? null;
  })();

  /** Al cambiar fecha o sala: el mismo turno si existe, en su primer momento libre. */
  const reubicar = (f: string, sId: string) => {
    const s = salas.find((x) => x.id === sId) ?? salas[0];
    const ts = ctx.turnos.filter((h) => ventanaEnSala(ctx, s, f, h.turno)).map((h) => h.turno);
    const t = turno && ts.includes(turno) ? turno : ts[0];
    if (!t) return;
    const v = ventanaEnSala(ctx, s, f, t)!;
    const h = huecosLibres({
      ocupadas: ocupadasDeSala(cirugias, s.id, f),
      ventana: v,
      preparacionMin: ctx.preparacionMin,
      minimoMin: 15,
    });
    setInicio(h[0]?.inicio ?? v.inicio);
  };

  const revision = duracion
    ? revisarProgramacion(ctx, sala, cirugias, { fecha, inicioMin: inicio, duracionMin: duracion })
    : null;
  const sinTurnoEseDia = !turnosSala.length;
  const avisos: string[] = [];
  if (revision && !revision.bloqueo) avisos.push(...revision.textos);
  if (ctx.festivos[fecha])
    avisos.push(`Es día festivo (${ctx.festivos[fecha]}): al programar te pedimos confirmarlo.`);
  const ausente = ctx.ausenciaDe?.(cirujano, fecha);
  if (ausente) avisos.push(ausente);
  if (conSangre && !tipo)
    avisos.push("Falta el tipo de sangre: queda «Sin tipificar» como pendiente.");
  if (p.protocolo) avisos.push(...vencenAntesDeLaCirugia(p.protocolo, fecha, ctx.vigencias));
  if (p.sinProtocolo)
    avisos.push(
      `Va sin protocolo completo: falta ${p.sinProtocolo.falta.join(", ").toLowerCase()}. Lo registró ${p.sinProtocolo.quien}.`,
    );

  const bloqueo = sinTurnoEseDia
    ? `${sala.nombre} no opera ese día. Elige otra fecha o sala.`
    : (revision?.bloqueo ?? null);
  const nombre = duracion
    ? nombreDeCirugia(
        ctx,
        [...cirugias, provisional(p, sala.id, fecha, inicio, duracion)],
        provisional(p, sala.id, fecha, inicio, duracion),
      )
    : "";
  const listo = !!duracion && !bloqueo && !guardando && !faltaCodigo;

  return (
    <div className="qx pb-2" data-hoja-programar="">
      <p className="mx-1 mb-2 text-pie text-texto-secundario">
        <b className="text-texto">{p.paciente}</b> · {p.edad} años · NSS {p.nss} · {p.agregado} ·{" "}
        {p.origen === "piso" ? `piso, cama ${p.cama}` : "consulta externa"} ·{" "}
        <CodigoYTexto codigo={p.diagnosticoCie10} texto={p.diagnostico} /> ·{" "}
        <CodigoYTexto codigo={p.procedimientoCie9} texto={p.procedimiento} />
      </p>
      {p.labsAlterados?.length ? (
        // Piso 0960: lo dejaron «Programar de todos modos» con laboratorios alterados. Al programar
        // se manda la confirmación (quien programa ya lo vio aquí).
        <div data-labs-alterados="">
          <Resultado tono="mal" titulo="Laboratorios alterados">
            {p.labsAlterados.join(" · ")}. Lo dejaron programar de todos modos.
          </Resultado>
        </div>
      ) : null}

      {falta ? (
        <PedirCodigo
          falta={falta}
          textoOperacion={p.procedimiento}
          textoDiagnostico={p.diagnostico}
          valor={codigos}
          alCambiar={setCodigos}
        />
      ) : null}

      <div className="qx-gt">Lugar</div>
      <div className="qx-grp">
        <label className="qx-set">
          <span className="qx-k">Fecha</span>
          <select
            aria-label="Fecha"
            value={fecha}
            onChange={(e) => {
              setFecha(e.target.value);
              const s =
                salas.find(
                  (x) => x.id === salaId && tramosDelDia(ctx, [x], e.target.value).length,
                ) ??
                salas.find((x) => tramosDelDia(ctx, [x], e.target.value).length) ??
                sala;
              setSalaId(s.id);
              reubicar(e.target.value, s.id);
            }}
          >
            {fechas.map((k) => (
              <option key={k} value={k}>
                {mayuscula(fechaCorta(k))}
                {ctx.festivos[k]
                  ? ` · festivo (${ctx.festivos[k]})`
                  : esFinDeSemana(k)
                    ? " · jornada acumulada"
                    : ""}
              </option>
            ))}
          </select>
        </label>
        <label className="qx-set">
          <span className="qx-k">Sala</span>
          <select
            aria-label="Sala"
            value={salaId}
            onChange={(e) => {
              setSalaId(e.target.value);
              reubicar(fecha, e.target.value);
            }}
          >
            {salasDelDia.map((s) => (
              <option key={s.id} value={s.id}>
                {s.nombre}
              </option>
            ))}
          </select>
        </label>
        <label className="qx-set">
          <span className="qx-k">
            Hora de inicio
            <small>
              {primerMomento === null
                ? turno
                  ? "Ese turno no tiene tiempo libre"
                  : "Fuera de turno"
                : inicio === primerMomento
                  ? "Propuesta: el primer momento libre del turno"
                  : `Primer momento libre del turno: ${horaDeMinuto(primerMomento)}`}
            </small>
          </span>
          <select
            aria-label="Hora de inicio"
            value={inicio}
            onChange={(e) => setInicio(Number(e.target.value))}
          >
            {horas.map(([a, t]) => (
              <option key={a} value={a}>
                {horaDeMinuto(a)} · {NOMBRE_TURNO[t].toLowerCase()}
              </option>
            ))}
          </select>
        </label>
        <div className="qx-set" data-columna="">
          <span className="qx-k">
            {ETIQUETA_TIEMPO_SALA}
            <span className="qx-obl">obligatoria</span>
            <small>{AYUDA_TIEMPO_SALA}</small>
            <small>
              {duracion
                ? `${horaDeMinuto(inicio)} a ${horaDeMinuto(inicio + duracion)} · ${duracionLarga(duracion)}`
                : "La pone quien programa"}
            </small>
          </span>
          <div className="qx-quick" role="group" aria-label={ETIQUETA_TIEMPO_SALA}>
            {DURACIONES_RAPIDAS.map((d) => (
              <button
                key={d}
                type="button"
                aria-pressed={!otro && duracion === d}
                onClick={() => {
                  setOtro(false);
                  setDuracion(d);
                }}
              >
                {duracionCorta(d)}
              </button>
            ))}
            <button
              type="button"
              aria-pressed={otro}
              onClick={() => {
                setOtro(true);
                setDuracion((x) => x ?? 300);
              }}
            >
              Otro
            </button>
          </div>
          {otro && duracion ? (
            <div className="qx-stp" role="group" aria-label="Otra duración">
              <button
                type="button"
                aria-label="15 minutos menos"
                disabled={duracion <= 15}
                onClick={() => setDuracion(Math.max(15, duracion - 15))}
              >
                −
              </button>
              <b className="tabular-nums">{duracionCorta(duracion)}</b>
              <button
                type="button"
                aria-label="15 minutos más"
                onClick={() => setDuracion(Math.min(720, duracion + 15))}
              >
                +
              </button>
            </div>
          ) : null}
        </div>
      </div>
      <LineaDeTiempo
        contexto={ctx}
        sala={sala}
        cirugias={cirugias}
        fecha={fecha}
        inicio={inicio}
        duracion={duracion}
        encima={!!revision?.bloqueo}
      />

      <div data-resultado-programar="">
        {bloqueo ? (
          <Resultado
            tono="mal"
            titulo={revision?.encima ? "No se puede: se encima." : "No se puede."}
          >
            {revision?.encima
              ? `Se encima con ${revision.encima.paciente} (${horaDeMinuto(revision.encima.inicioMin)}–${horaDeMinuto(
                  revision.encima.inicioMin + revision.encima.duracionMin,
                )}). ${bloqueo}: cambia la hora, la duración o la sala.`
              : bloqueo}
          </Resultado>
        ) : !duracion ? (
          <Resultado tono="gris" titulo="Elige la duración">
            Es obligatoria: al elegirla ves al instante si cabe en {sala.nombre} sin encimarse.
          </Resultado>
        ) : (
          <Resultado
            tono="ok"
            titulo={`Cabe: ${horaDeMinuto(inicio)} a ${horaDeMinuto(inicio + duracion)}, sin encimarse`}
          >
            Queda «Programada». Se llamará «{mayuscula(nombre)}», {sala.nombre}.
          </Resultado>
        )}
        {bloqueo
          ? null
          : avisos.map((a) => (
              <Resultado key={a} tono="aviso" titulo="Aviso, no impide">
                {a}
              </Resultado>
            ))}
      </div>

      <div className="qx-gt">Equipo y material</div>
      <div className="qx-grp">
        <label className="qx-set">
          <span className="qx-k">
            Cirujano
            {ausente ? (
              <small className="text-naranja-texto">Ausente o no es su día</small>
            ) : (
              <small>De fábrica, el tratante</small>
            )}
          </span>
          <select
            aria-label="Cirujano"
            value={cirujano}
            onChange={(e) => setCirujano(e.target.value)}
          >
            {[...new Set([p.cirujano, ...ctx.cirujanos])].map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </label>
        {conPregunta ? (
          <MaterialDePiso
            paciente={p}
            puedePedir={ctx.puedeProgramar}
            pedir={pedirMaterial}
            texto={textoMaterial}
            alPedir={setPedirMaterial}
            alEscribir={setTextoMaterial}
          />
        ) : (
          <div className="qx-set">
            <span className="qx-k">
              Material
              <small>
                {p.material
                  ? "Se eligió y se pidió antes de programar"
                  : "Esta cirugía no requiere material de osteosíntesis"}
              </small>
            </span>
            {p.material ? (
              <span className="qx-v">
                <b className="text-texto">{p.material.nombre}</b>
                <PildoraMaterial material={p.material} />
              </span>
            ) : null}
          </div>
        )}
        <div className="qx-set">
          <Interruptor
            className="w-full"
            etiqueta="Requiere sangre"
            checked={conSangre}
            onChange={(e) => setConSangre(e.target.checked)}
          />
        </div>
        {conSangre ? (
          <div className="qx-set" data-columna="">
            <span className="qx-k">Paquetes y tipo</span>
            <div className="qx-quick" role="group" aria-label="Paquetes">
              {[1, 2, 3, 4].map((n) => (
                <button
                  key={n}
                  type="button"
                  aria-pressed={paquetes === n}
                  onClick={() => setPaquetes(n)}
                >
                  {n}
                </button>
              ))}
            </div>
            <div className="qx-quick" role="group" aria-label="Tipo de sangre">
              {TIPOS_SANGRE.map((t) => (
                <button key={t} type="button" aria-pressed={tipo === t} onClick={() => setTipo(t)}>
                  {tipoVisible(t)}
                </button>
              ))}
              <button
                type="button"
                aria-pressed={tipo === "sin_tipificar"}
                onClick={() => setTipo("sin_tipificar")}
              >
                Sin tipificar
              </button>
            </div>
          </div>
        ) : null}
      </div>
      <div className="qx-gt">Notas</div>
      <div className="qx-grp">
        <div className="qx-set">
          <textarea
            aria-label="Notas"
            className="min-h-16 w-full resize-y bg-transparent text-subencabezado outline-none"
            placeholder="Por ejemplo: torre de artroscopia"
            maxLength={500}
            value={notas}
            onChange={(e) => setNotas(e.target.value)}
          />
        </div>
      </div>
      {faltaCodigo ? (
        <p
          className="mx-1 mt-3 text-pie break-words text-texto-secundario"
          role="status"
          data-falta-codigo=""
        >
          {faltaCodigo}
        </p>
      ) : null}
      <div className="mt-4 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Boton variante="gris" onClick={alCancelar}>
          Cancelar
        </Boton>
        <Boton
          disabled={!listo}
          data-programar=""
          onClick={() =>
            duracion &&
            alProgramar({
              pacienteId: p.id,
              fecha,
              salaId: sala.id,
              inicioMin: inicio,
              duracionMin: duracion,
              cirujano,
              sangre: conSangre ? { paquetes, tipo: tipo ?? "sin_tipificar" } : null,
              notas,
              ...(materialAlProgramar !== undefined ? { material: materialAlProgramar } : {}),
              ...codigosParaProgramar(falta, codigos),
            })
          }
        >
          Programar
        </Boton>
      </div>
    </div>
  );
}

function provisional(
  p: PacienteCola,
  salaId: string,
  fecha: string,
  inicioMin: number,
  duracionMin: number,
): CirugiaTablero {
  return {
    id: "__nueva__",
    salaId,
    fecha,
    inicioMin,
    duracionMin,
    estado: "programada",
    origen: p.origen,
    paciente: p.paciente,
    edad: p.edad,
    nss: p.nss,
    agregado: p.agregado,
    diagnostico: p.diagnostico,
    diagnosticoCie10: p.diagnosticoCie10,
    procedimiento: p.procedimiento,
    procedimientoCie9: p.procedimientoCie9,
    cirujano: p.cirujano,
    version: 0,
  };
}

/** Línea de tiempo de la sala ese día: dónde cae la nueva y si se encima. */
function LineaDeTiempo({
  contexto: ctx,
  sala,
  cirugias,
  fecha,
  inicio,
  duracion,
  encima,
}: {
  contexto: ContextoTablero;
  sala: SalaTablero;
  cirugias: readonly CirugiaTablero[];
  fecha: string;
  inicio: number;
  duracion: number | null;
  encima: boolean;
}) {
  const ventanas = ctx.turnos
    .map((h) => ventanaEnSala(ctx, sala, fecha, h.turno))
    .filter((v) => v !== null);
  if (!ventanas.length) return null;
  const A = Math.min(...ventanas.map((v) => v.inicio));
  const B = Math.max(...ventanas.map((v) => v.fin));
  const L = B - A;
  const x = (m: number) => `${(((Math.max(A, Math.min(B, m)) - A) / L) * 100).toFixed(2)}%`;
  const w = (a: number, b: number) =>
    `${(((Math.min(B, b) - Math.max(A, a)) / L) * 100).toFixed(2)}%`;
  const ejes = [...new Set(ventanas.flatMap((v) => [v.inicio, v.fin]))].sort((a, b) => a - b);
  return (
    <div aria-hidden="true">
      <div className="qx-tl">
        {ventanas.slice(1).map((v) => (
          <i key={v.inicio} className="qx-tl-tf" style={{ left: x(v.inicio) }} />
        ))}
        {ocupadasDeSala(cirugias, sala.id, fecha)
          .filter((o) => o.fin > A && o.inicio < B)
          .map((o) => (
            <div
              key={o.cirugia.id}
              className="qx-tl-bk"
              data-origen={o.cirugia.origen}
              style={{ left: x(o.inicio), width: w(o.inicio, o.fin) }}
            >
              {horaDeMinuto(o.inicio)} {o.cirugia.paciente.split(" ").slice(-2).join(" ")}
            </div>
          ))}
        {duracion ? (
          <div
            className="qx-tl-bk"
            data-nuevo={encima ? "encima" : ""}
            style={{ left: x(inicio), width: w(inicio, inicio + duracion) }}
          >
            {encima ? "Se encima" : "Aquí"} {horaDeMinuto(inicio)}
          </div>
        ) : null}
      </div>
      <div className="qx-tl-ax">
        {ejes.map((m) => (
          <span key={m} style={{ left: x(m) }}>
            {horaDeMinuto(m)}
          </span>
        ))}
      </div>
    </div>
  );
}

/** El estado del material de un paciente de Piso, en una línea. */
function estadoMaterial(p: PacienteCola): string {
  if (p.material)
    return p.material.estado === "confirmado"
      ? "Confirmado"
      : p.material.estado === "sin_existencia"
        ? "Sin existencia"
        : "Solicitado";
  if (p.requiereMaterial) return "Falta pedirlo";
  return p.materialRespuesta === false ? "No requiere" : "Sin contestar";
}

/**
 * «Material de osteosíntesis» de un paciente de Piso (0980): su estado y, para quien programa, un
 * toque «Sí requiere» (o «Cambiar» si ya se pidió) que abre «¿Qué material?». Se pide al programar.
 * No hay «No» que borre un pedido.
 */
function MaterialDePiso({
  paciente: p,
  puedePedir,
  pedir,
  texto,
  alPedir,
  alEscribir,
}: {
  paciente: PacienteCola;
  puedePedir: boolean;
  pedir: boolean;
  texto: string;
  alPedir: (v: boolean) => void;
  alEscribir: (v: string) => void;
}) {
  const estado = estadoMaterial(p);
  return (
    <div className="qx-set" data-columna={pedir ? "" : undefined} data-material-programar="">
      <span className="qx-k">
        Material de osteosíntesis
        <small data-estado-material="">
          {pedir
            ? p.material
              ? "Se cambia al programar"
              : "Se pide al programar"
            : p.material
              ? `${estado}: ${p.material.nombre}`
              : estado}
        </small>
      </span>
      {p.material && !pedir ? (
        <span className="qx-v">
          <PildoraMaterial material={p.material} />
        </span>
      ) : null}
      {puedePedir ? (
        <div className="qx-quick" role="group" aria-label="Material de osteosíntesis">
          <button
            type="button"
            aria-pressed={pedir}
            onClick={() => {
              if (pedir) alEscribir(p.material?.nombre ?? "");
              alPedir(!pedir);
            }}
          >
            {p.material ? "Cambiar" : "Sí requiere"}
          </button>
        </div>
      ) : null}
      {pedir ? (
        <input
          type="text"
          className="qx-campo"
          aria-label="¿Qué material?"
          placeholder="¿Qué material? Por ejemplo: DHS 135°"
          maxLength={200}
          autoFocus
          value={texto}
          onChange={(e) => alEscribir(e.target.value)}
        />
      ) : null}
    </div>
  );
}
