"use client";

import { useState, type CSSProperties } from "react";
import { Boton, BurbujaIcono, ControlSegmentado, EnlaceTransicion, Icono } from "@/componentes/ui";
import { colorDe } from "@/lib/dominio/quirofano/colores";
import {
  abiertasTrasAlternar,
  celdaDe,
  DIAS_SEMANA,
  errorDeHorarios,
  horariosCompletos,
  horariosParaGuardar,
  mismosHorarios,
  porQueNoCierra,
  resumenHorario,
  versionDeHorarios,
  type HorariosPorTurno,
  type SalaConfigurada,
} from "@/lib/dominio/quirofano/mesa/configuracion";
import { rotuloTurno, TURNOS } from "@/lib/dominio/quirofano/mesa/horario";
import type { ConfiguracionMesa, ServicioMesa, Turno } from "@/lib/dominio/quirofano/mesa/tipos";
import { fallaDeAccionCallada } from "@/lib/navegacion/acciones";
import {
  devolverTramosAccion,
  guardarDiasSalaAccion,
  guardarHorarioAccion,
  guardarPermitidosAccion,
} from "@/lib/servidor/quirofano/mesa/configuracion";
import type { AvisarMesa } from "./ConfiguracionMesa";
import { EditorHorario } from "./EditorHorario";

const CORTO: Record<Turno, string> = { matutino: "TM", vespertino: "TV", nocturno: "TN" };

export function estiloServicio(s: Pick<ServicioMesa, "color" | "opera">): CSSProperties {
  const c = colorDe(s);
  return { "--cm-serv": `light-dark(${c.claro}, ${c.oscuro})` } as CSSProperties;
}

/**
 * Una sala en la configuración de la colegiada: «Igual que el hospital» u «Horario propio» (con
 * «Restablecer al del hospital»), sus días × turnos abiertos y qué servicios pueden usarla. Cada
 * cambio se guarda al momento. La rejilla es el ÚNICO lugar donde se abre o cierra un turno de una
 * sala (1187), también de la fija: vale para la mesa, «Mi servicio» y lo que se publica. Cerrar un
 * turno y quitar un servicio de la lista avisan con «Deshacer».
 */
export function SalaMesa({
  config,
  sala,
  editable,
  rutaSalas,
  alGuardar,
  avisar,
}: {
  config: ConfiguracionMesa;
  sala: SalaConfigurada;
  editable: boolean;
  /** Salas y turnos del quirófano (solo quien entra a Configuración): ahí se cambia la sala fija. */
  rutaSalas?: string;
  alGuardar(): Promise<void>;
  avisar: AvisarMesa;
}) {
  const horarioSala = config.salas.find((s) => s.salaId === sala.salaId);
  const propioGuardado = !!horarioSala?.propio;
  const vigente = horariosCompletos(propioGuardado ? horarioSala!.horarios : config.hospital);
  const [modo, setModo] = useState<"hospital" | "propio">(propioGuardado ? "propio" : "hospital");
  const [borrador, setBorrador] = useState<HorariosPorTurno>(vigente);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [previo, setPrevio] = useState({ propioGuardado, vigente: resumenHorario(vigente) });
  // Otra lectura (guardado propio, otra sesión): el borrador vuelve a lo guardado.
  if (previo.propioGuardado !== propioGuardado || previo.vigente !== resumenHorario(vigente)) {
    setPrevio({ propioGuardado, vigente: resumenHorario(vigente) });
    setModo(propioGuardado ? "propio" : "hospital");
    setBorrador(vigente);
  }

  const servicios = config.servicios.filter((s) => s.opera);
  const fija = servicios.find((s) => s.id === sala.fijaServicioHospitalId) ?? null;
  const sucio = modo === "propio" && (!propioGuardado || !mismosHorarios(borrador, vigente));
  const errorHorario = sucio ? errorDeHorarios(borrador) : null;
  const usanTexto =
    sala.admite === "todos"
      ? "Todos los servicios"
      : sala.permitidos
          .map((id) => servicios.find((s) => s.id === id)?.abreviatura)
          .filter(Boolean)
          .join(" · ") || "Ningún servicio";

  async function restablecer() {
    setGuardando(true);
    const r = await guardarHorarioAccion({ salaId: sala.salaId, horarios: null }).catch(
      fallaDeAccionCallada,
    );
    setGuardando(false);
    if (!r) return;
    if (!r.ok) return setError(r.mensaje);
    setError(null);
    await alGuardar();
    avisar(`${sala.nombre}: igual que el hospital`);
  }

  async function guardarPropio() {
    if (errorHorario) return setError(errorHorario.texto);
    setGuardando(true);
    const r = await guardarHorarioAccion({
      salaId: sala.salaId,
      horarios: horariosParaGuardar(borrador),
      version: propioGuardado ? versionDeHorarios(horarioSala!.horarios) : undefined,
    }).catch(fallaDeAccionCallada);
    setGuardando(false);
    if (!r) return;
    if (!r.ok) return setError(r.mensaje);
    setError(null);
    await alGuardar();
    avisar(
      `Horario propio de la ${sala.nombre} guardado`,
      "verde",
      r.recalculados ? `Se recalcularon ${r.recalculados} turnos de la mesa.` : undefined,
    );
  }

  async function alternar(dia: number, turno: Turno) {
    const c = celdaDe(sala.celdas, dia, turno);
    const no = porQueNoCierra(c);
    if (no) return avisar("No se puede cerrar ese turno", "naranja", no);
    // Para deshacer un cierre: las mismas abiertas de antes, y la cerrada vuelve a ser de quien era.
    const antes = sala.celdas
      .filter((x) => x.abierto)
      .map((x) => ({
        dia: x.dia,
        turno: x.turno,
        servicio: sala.fijaServicioHospitalId ? null : x.servicioHospitalId,
      }));
    const r = await guardarDiasSalaAccion({
      salaId: sala.salaId,
      abiertas: abiertasTrasAlternar(sala.celdas, dia, turno),
      version: sala.version,
    }).catch(fallaDeAccionCallada);
    if (!r) return;
    if (!r.ok) {
      avisar(
        r.codigo === "regla" ? "No se puede cerrar ese turno" : "No se guardó",
        "naranja",
        r.mensaje,
      );
      await alGuardar();
      return;
    }
    await alGuardar();
    if (!c?.abierto) return;
    const nombre = `${DIAS_SEMANA.find((d) => d.dia === dia)?.nombre ?? ""} ${rotuloTurno(
      turno,
      dia >= 6 ? "acumulada" : "entre_semana",
    ).toLowerCase()}`;
    avisar(`${sala.nombre}: se cerró el ${nombre}`, "verde", undefined, async () => {
      const d = await guardarDiasSalaAccion({ salaId: sala.salaId, abiertas: antes }).catch(
        fallaDeAccionCallada,
      );
      if (d && !d.ok) avisar("No se pudo deshacer", "naranja", d.mensaje);
      await alGuardar();
    });
  }

  async function usar(todos: boolean, ids: string[], quitado?: string) {
    const antes = { todos: sala.admite === "todos", servicios: [...sala.permitidos] };
    const r = await guardarPermitidosAccion({
      salaId: sala.salaId,
      todos,
      servicios: ids,
      version: sala.version,
    }).catch(fallaDeAccionCallada);
    if (!r) return;
    if (!r.ok) {
      avisar("No se guardó", "naranja", r.mensaje);
      await alGuardar();
      return;
    }
    await alGuardar();
    // Deshacer al quitar un servicio (o al pasar de «Todos» a una lista): la lista como estaba y lo
    // que se soltó a «Colegiada» de vuelta a su servicio.
    const angosta = quitado || (antes.todos && !todos);
    if (!angosta) return;
    const nombreQuitado = servicios.find((s) => s.id === quitado)?.abreviatura;
    const n = r.soltados.casillas.length + r.soltados.excepciones.length;
    avisar(
      quitado
        ? `${nombreQuitado ?? "El servicio"} ya no usa la ${sala.nombre}`
        : `La ${sala.nombre} ya no es de todos`,
      "verde",
      n
        ? `${n === 1 ? "Su turno pasó" : `Sus ${n} turnos pasaron`} a «Colegiada» en «Mi servicio».`
        : undefined,
      async () => {
        const a = await guardarPermitidosAccion({
          salaId: sala.salaId,
          todos: antes.todos,
          servicios: antes.servicios,
        }).catch(fallaDeAccionCallada);
        if (a && !a.ok) avisar("No se pudo deshacer", "naranja", a.mensaje);
        else if (a && n) {
          const b = await devolverTramosAccion({
            salaId: sala.salaId,
            soltados: r.soltados,
          }).catch(fallaDeAccionCallada);
          if (b && !b.ok) avisar("No se pudo deshacer", "naranja", b.mensaje);
        }
        await alGuardar();
      },
    );
  }

  function alternarServicio(id: string) {
    if (sala.admite === "todos") return void usar(false, [id]);
    const ya = sala.permitidos.includes(id);
    const nuevos = ya ? sala.permitidos.filter((x) => x !== id) : [...sala.permitidos, id];
    // Sin ninguno, vuelve a «Todos» (una sala sin servicios no tendría quién la use).
    void usar(nuevos.length === 0, nuevos, ya && nuevos.length > 0 ? id : undefined);
  }

  return (
    <article className="cm-sala" aria-label={sala.nombre} data-sala={sala.nombre}>
      <header className="cm-sala-cabeza">
        <h3>{sala.nombre}</h3>
        <span className="cm-insignia" data-propio={propioGuardado ? "" : undefined}>
          {propioGuardado ? "Horario propio" : "Igual que el hospital"}
        </span>
        <span className="cm-sala-usan" data-sala-usan="">
          {usanTexto}
        </span>
      </header>

      <ControlSegmentado
        etiqueta={`Horario de la ${sala.nombre}`}
        opciones={[
          { valor: "hospital", etiqueta: "Igual que el hospital" },
          { valor: "propio", etiqueta: "Horario propio" },
        ]}
        valor={modo}
        alCambiar={(v) => {
          if (!editable) return;
          setError(null);
          if (v === "hospital") {
            setModo("hospital");
            setBorrador(vigente);
            if (propioGuardado) void restablecer();
          } else {
            setModo("propio");
            setBorrador(horariosCompletos(config.hospital));
          }
        }}
        className="cm-segmento"
      />

      {modo === "hospital" ? (
        <p className="cm-resumen">{resumenHorario(horariosCompletos(config.hospital))}</p>
      ) : (
        <div className="cm-propio">
          <EditorHorario
            valor={borrador}
            alCambiar={(h) => {
              setError(null);
              setBorrador(h);
            }}
            soloLectura={!editable}
            prefijo={sala.nombre}
          />
          {editable ? (
            <div className="cm-acciones">
              {propioGuardado ? (
                <Boton variante="gris" tamano="compacto" cargando={guardando} onClick={restablecer}>
                  Restablecer al del hospital
                </Boton>
              ) : null}
              {sucio ? (
                <Boton tamano="compacto" cargando={guardando} onClick={guardarPropio}>
                  Guardar horario propio
                </Boton>
              ) : null}
            </div>
          ) : null}
        </div>
      )}
      {error ? (
        <p className="cm-error" role="alert">
          {error}
        </p>
      ) : null}

      <div className="cm-sub">
        <span>Días y turnos que abre</span>
        <BurbujaIcono
          titulo="Días y turnos"
          texto="Es el único lugar donde se abre o se cierra un turno de la sala: vale para la mesa y para «Mi servicio». Toca un cuadro para cambiarlo. Un turno con cirugías no se cierra: primero muévelas o libéralas."
          className="cm-ayuda"
        >
          <Icono nombre="info" tamano={14} />
        </BurbujaIcono>
      </div>
      {fija ? (
        <p className="cm-nota">
          En «Mi servicio» es la sala de {fija.nombre}; eso se cambia en{" "}
          {rutaSalas ? (
            <EnlaceTransicion href={rutaSalas} transicion="avanzar" className="cm-enlace">
              Salas y turnos del quirófano
            </EnlaceTransicion>
          ) : (
            "Salas y turnos del quirófano"
          )}
          . Lo que abre aquí es de {fija.abreviatura}.
        </p>
      ) : null}
      <div
        className="cm-dias"
        role="grid"
        aria-label={`Días y turnos de la ${sala.nombre}`}
        aria-readonly={!editable || undefined}
      >
        <div role="row" className="cm-dias-fila">
          <span role="columnheader" className="cm-dias-k" aria-label="Turno" />
          {DIAS_SEMANA.map((d) => (
            <span key={d.dia} role="columnheader" className="cm-dias-dia" aria-label={d.nombre}>
              {d.letra}
            </span>
          ))}
        </div>
        {TURNOS.map((t) => (
          <div key={t} role="row" className="cm-dias-fila">
            <span role="rowheader" className="cm-dias-k">
              <span className="cm-largo">{rotuloTurno(t, "entre_semana")}</span>
              <span className="cm-corto" aria-hidden="true">
                {CORTO[t]}
              </span>
            </span>
            {DIAS_SEMANA.map((d) => {
              const c = celdaDe(sala.celdas, d.dia, t);
              const nombre = `${d.nombre} ${rotuloTurno(t, d.dia >= 6 ? "acumulada" : "entre_semana").toLowerCase()}`;
              return (
                <span key={d.dia} role="gridcell" className="cm-celda-caja">
                  <button
                    type="button"
                    className="cm-celda"
                    aria-pressed={!!c?.abierto}
                    aria-label={`${nombre}: ${c?.abierto ? "abierto" : "cerrado"}${
                      c?.cirugias ? ` · ${c.cirugias} cirugías` : ""
                    }`}
                    disabled={!editable}
                    data-dia={d.dia}
                    data-turno={t}
                    onClick={() => void alternar(d.dia, t)}
                  >
                    {/* Solo si abre: de quién es el turno en «Mi servicio» no se repite aquí
                        (Salas y turnos); quién aparta lo dicen los chips de abajo (1186). */}
                    {c?.abierto ? <Icono nombre="cheque" tamano={16} grosor={2.6} /> : null}
                    {c?.cirugias ? (
                      <span className="cm-celda-n" aria-hidden="true">
                        {c.cirugias}
                      </span>
                    ) : null}
                  </button>
                </span>
              );
            })}
          </div>
        ))}
      </div>

      <div className="cm-sub">
        <span>Servicios que pueden usarla</span>
        <BurbujaIcono
          titulo="Servicios de la sala"
          texto="Es la regla de la mesa: «Todos», cualquier servicio aparta en ella; si eliges algunos, solo esos. Cambia al momento quién puede apartar. Quien sale de la lista suelta sus turnos a la colegiada."
          className="cm-ayuda"
        >
          <Icono nombre="info" tamano={14} />
        </BurbujaIcono>
      </div>
      <div className="cm-chips" role="group" aria-label={`Servicios de la ${sala.nombre}`}>
        <button
          type="button"
          className="cm-chip"
          aria-pressed={sala.admite === "todos"}
          disabled={!editable || sala.admite === "todos"}
          onClick={() => void usar(true, [])}
        >
          Todos
        </button>
        {servicios.map((s) => (
          <button
            key={s.id}
            type="button"
            className="cm-chip"
            style={estiloServicio(s)}
            aria-pressed={sala.admite === "lista" && sala.permitidos.includes(s.id)}
            aria-label={`${s.abreviatura} (${s.nombre})`}
            disabled={!editable}
            onClick={() => alternarServicio(s.id)}
          >
            {s.abreviatura}
          </button>
        ))}
      </div>
    </article>
  );
}
