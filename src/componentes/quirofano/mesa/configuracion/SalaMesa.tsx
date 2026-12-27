"use client";

import { useState, type CSSProperties } from "react";
import {
  Boton,
  BurbujaIcono,
  Campo,
  ControlSegmentado,
  Hoja,
  Icono,
  Interruptor,
} from "@/componentes/ui";
import { congelar, type Visto } from "@/lib/dominio/guardado";
import { colorDe } from "@/lib/dominio/quirofano/colores";
import {
  horasDe,
  textosDeHorario,
  textosDelNombre,
  vistoDelNombre,
  type HorarioVisto,
} from "@/lib/dominio/quirofano/mesa/choque-horario";
import {
  casillasAbiertas,
  casillasConLoMio,
  reabrir,
  serviciosDeSala,
  serviciosTrasChoque,
  textosDeOfrecer,
  textosDeQuitarSala,
  textosDeServicios,
  textosDeTurno,
  textoServicios,
  type DiasVistos,
  type ServiciosDeSala,
} from "@/lib/dominio/quirofano/mesa/choque-sala";
import {
  abiertasTrasAlternar,
  celdaDe,
  chipsTrasTocar,
  DIAS_SEMANA,
  errorDeHorarios,
  etiquetaDeSala,
  horariosCompletos,
  porQueNoCierra,
  resumenDias,
  versionDeHorarios,
  type HorariosPorTurno,
  type SalaConfigurada,
} from "@/lib/dominio/quirofano/mesa/configuracion";
import { rotuloTurno, TURNOS } from "@/lib/dominio/quirofano/mesa/horario";
import type { ConfiguracionMesa, ServicioMesa, Turno } from "@/lib/dominio/quirofano/mesa/tipos";
import { SE_CORTO, SIN_SABER_SI_SE_GUARDO } from "@/lib/dominio/quirofano/sin-respuesta";
import { fallaDeAccionCallada } from "@/lib/navegacion/acciones";
import {
  guardarDiasSalaAccion,
  guardarHorarioAccion,
  guardarPermitidosAccion,
  quitarSalaAccion,
  renombrarSalaAccion,
  restaurarSalaAccion,
} from "@/lib/servidor/quirofano/mesa/configuracion";
import { ofrecerMsAccion } from "@/lib/servidor/quirofano/mi-servicio/acciones";
import { CerrarPorFecha } from "./CerrarPorFecha";
import type { AvisarMesa, SinPisar } from "./comun";
import { EditorHorario } from "./EditorHorario";
import { useBorradorHorario } from "./useBorradorHorario";

const CORTO: Record<Turno, string> = { matutino: "TM", vespertino: "TV", nocturno: "TN" };

export function estiloServicio(s: Pick<ServicioMesa, "color" | "opera">): CSSProperties {
  const c = colorDe(s);
  return { "--cm-serv": `light-dark(${c.claro}, ${c.oscuro})` } as CSSProperties;
}

/** «08:00–13:30 · 15:00–20:30 · 21:00–07:00»: lo aprovechable de cada turno, entre semana. */
function horasDeLosTurnos(h: HorariosPorTurno): string {
  return TURNOS.map((t) => `${h.entre_semana[t].primera}–${h.entre_semana[t].fin}`).join(" · ");
}

/**
 * Una sala en «Salas y horario» (S5; maqueta v2, lámina «Configuración»): nombre, «Igual que el
 * hospital | Horario propio» (con «Restablecer»), la etiqueta llana de lo que es (sala propia de un
 * servicio o de la colegiada, que dicen los chips), los servicios que pueden usarla, los días y
 * turnos que abre (el ÚNICO lugar donde se abre o cierra un turno, 1187), «Ofrecer los espacios
 * libres en la mesa» (solo sala propia), «Cerrar por fecha» y «Quitar la sala». Cada cambio se
 * guarda al momento; los que quitan algo avisan con «Deshacer» y los que no proceden, con su motivo.
 */
export function SalaMesa({
  config,
  sala,
  editable,
  gestionaSalas,
  alInicioAbierta = false,
  alGuardar,
  avisar,
  sinPisar,
}: {
  config: ConfiguracionMesa;
  sala: SalaConfigurada;
  editable: boolean;
  /** Renombrar y quitar la sala (la jefatura que configura el quirófano). */
  gestionaSalas: boolean;
  /** Teléfono: la recién agregada sale abierta, para ponerle nombre. */
  alInicioAbierta?: boolean;
  alGuardar(): Promise<void>;
  avisar: AvisarMesa;
  sinPisar: SinPisar;
}) {
  const horarioSala = config.salas.find((s) => s.salaId === sala.salaId);
  const propioGuardado = !!horarioSala?.propio;
  const vigente = horariosCompletos(propioGuardado ? horarioSala!.horarios : config.hospital);
  const [modo, setModo] = useState<"hospital" | "propio">(propioGuardado ? "propio" : "hospital");
  const borrador = useBorradorHorario(
    vigente,
    propioGuardado ? versionDeHorarios(horarioSala!.horarios) : undefined,
  );
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [renombrar, setRenombrar] = useState(false);
  // Teléfono: cada sala es un renglón que se abre al tocarlo (en escritorio siempre está abierta).
  const [abierta, setAbierta] = useState(alInicioAbierta);
  // Si otra persona lo estrenó o lo quitó mientras aquí se edita, lo escrito se queda y se pregunta al guardar.
  const [propioVisto, setPropioVisto] = useState(propioGuardado);
  if (!borrador.tocado && propioVisto !== propioGuardado) {
    setPropioVisto(propioGuardado);
    setModo(propioGuardado ? "propio" : "hospital");
  }

  const servicios = config.servicios.filter((s) => s.opera);
  const siglasDe = (id: string) => config.servicios.find((s) => s.id === id)?.abreviatura;
  const etiqueta = etiquetaDeSala(sala, siglasDe);
  const duena = etiqueta.propia ? servicios.find((s) => s.id === etiqueta.propia) : null;
  const sucio = modo === "propio" && (!propioGuardado || borrador.tocado);
  const errorHorario = sucio ? errorDeHorarios(borrador.valor) : null;
  const deLaSala = `Horario de la ${sala.nombre}`;

  /** Se perdió la respuesta: repetirlo es seguro, y si otra persona lo cambió se pregunta. */
  const sinSaber = () => avisar(SIN_SABER_SI_SE_GUARDO, "naranja");

  async function restablecer() {
    setGuardando(true);
    const visto = congelar<HorarioVisto>({ horario: { ...horasDe(vigente), ...borrador.visto } });
    const r = await sinPisar.guardar({
      envio: ["horario", sala.salaId, null],
      visto,
      lanzar: (visto, clave) =>
        guardarHorarioAccion({ salaId: sala.salaId, horarios: null, visto, clave }).catch(
          fallaDeAccionCallada,
        ),
      textos: (c, visto) => textosDeHorario(c, vigente, visto, deLaSala),
    });
    setGuardando(false);
    if (!r?.ok) {
      // No se quitó: sigue siendo propio.
      setModo("propio");
      if (!r) return setError(SE_CORTO);
      if (!r.choque) setError(r.mensaje);
      return alGuardar();
    }
    setError(null);
    borrador.descartar();
    await alGuardar();
    avisar(`${sala.nombre}: igual que el hospital`);
  }

  async function guardarPropio() {
    if (errorHorario) return setError(errorHorario.texto);
    setError(null);
    setGuardando(true);
    const r = await borrador.guardar(sinPisar, {
      salaId: sala.salaId,
      de: deLaSala,
      propio: propioVisto,
      // Va con el del hospital: ya no hay horario propio donde guardar las horas.
      alDejarSinPropio: () => {
        borrador.descartar();
        setModo("hospital");
      },
    });
    setGuardando(false);
    if (!r) return setError(SE_CORTO);
    if (!r.ok && r.choque) return alGuardar();
    if (!r.ok) {
      setError(r.mensaje);
      if (r.codigo !== "conflicto") return;
      borrador.reintentar();
      return alGuardar();
    }
    setError(null);
    borrador.quedo();
    await alGuardar();
    avisar(
      `Horario propio de la ${sala.nombre} guardado`,
      "verde",
      r.recalculados ? `Se recalcularon ${r.recalculados} turnos.` : undefined,
    );
  }

  async function alternar(dia: number, turno: Turno) {
    const c = celdaDe(sala.celdas, dia, turno);
    const no = porQueNoCierra(c);
    if (no) return avisar("No se puede cerrar ese turno", "naranja", no);
    const nombre = `${DIAS_SEMANA.find((d) => d.dia === dia)?.nombre ?? ""} ${rotuloTurno(
      turno,
      dia >= 6 ? "acumulada" : "entre_semana",
    ).toLowerCase()}`;
    // Es una lista: la base aplica solo el turno que se abrió o cerró. Solo choca si se repite y otra persona ya lo regresó.
    const guardarDias = (
      abiertas: DiasVistos["abiertos"],
      visto: Visto<DiasVistos>,
      clave: string,
      version?: number,
    ) =>
      guardarDiasSalaAccion({ salaId: sala.salaId, abiertas, version, visto, clave }).catch(
        fallaDeAccionCallada,
      );
    const abria = casillasAbiertas(sala.celdas);
    const dejo = abiertasTrasAlternar(sala.celdas, dia, turno);
    const r = await sinPisar.guardar({
      envio: ["dias-sala", sala.salaId, dia, turno],
      visto: congelar<DiasVistos>({ abiertos: abria }),
      lanzar: (visto, clave) =>
        guardarDias(casillasConLoMio(abria, dejo, visto.abiertos), visto, clave, sala.version),
      textos: () => textosDeTurno(!c?.abierto, nombre, sala.nombre),
    });
    if (!r) return sinSaber();
    if (!r.ok) {
      if (!r.choque)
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
    // Se deshace lo que este guardado cerró, con el servicio que tenía. Si otra persona ya lo había cerrado, nada.
    const conDueno = sala.celdas.map((x) => ({
      dia: x.dia,
      turno: x.turno,
      servicio: sala.fijaServicioHospitalId ? null : x.servicioHospitalId,
    }));
    const quedaron = conDueno.filter((x) =>
      dejo.some((y) => x.dia === y.dia && x.turno === y.turno),
    );
    avisar(
      `${sala.nombre}: se cerró el ${nombre}`,
      "verde",
      undefined,
      r.cambio
        ? async () => {
            const d = await guardarDias(
              reabrir(quedaron, r.cerradas),
              congelar<DiasVistos>({ abiertos: dejo }),
              crypto.randomUUID(),
            );
            if (d && !d.ok) avisar("No se pudo deshacer", "naranja", d.mensaje);
            await alGuardar();
          }
        : undefined,
    );
  }

  async function tocarChip(tocado: string | "todos") {
    const n = chipsTrasTocar(sala, tocado);
    const mio: ServiciosDeSala = { todos: n.todos, servicios: n.servicios };
    const abria = serviciosDeSala(sala);
    const r = await sinPisar.guardar({
      envio: ["servicios-sala", sala.salaId, mio],
      visto: congelar(abria),
      lanzar: (visto, clave) => {
        const x = serviciosTrasChoque(abria, mio, visto);
        return guardarPermitidosAccion({
          salaId: sala.salaId,
          ...x.mio,
          version: sala.version,
          visto: congelar(x.visto),
          clave,
        }).catch(fallaDeAccionCallada);
      },
      textos: (c) =>
        textosDeServicios(
          c,
          serviciosTrasChoque(abria, mio, { servicios: c.ahora as ServiciosDeSala }).mio,
          abria,
          siglasDe,
          sala.nombre,
        ),
    });
    if (!r) return sinSaber();
    if (!r.ok) {
      // P. ej. pasar a propia una sala con cirugías futuras de otros servicios (1205).
      if (!r.choque) avisar("No se puede cambiar", "naranja", r.mensaje);
      await alGuardar();
      return;
    }
    await alGuardar();
    // Se dice y se deshace lo que cambió en la base, que puede traer lo que otra persona puso o quitó.
    const { antes, despues: quedo, soltados } = r;
    if (!r.cambio || !antes || !quedo) return;
    const etiquetaDe = (x: ServiciosDeSala) =>
      etiquetaDeSala({ admite: x.todos ? "todos" : "lista", permitidos: x.servicios }, siglasDe);
    const despues = etiquetaDe(quedo);
    const cambioDeTipo = despues.propia !== etiquetaDe(antes).propia;
    // Deshacer cuando se quita alguien (un servicio, o «Todos» que pasa a una lista) o cambia lo que
    // es la sala: la lista como estaba y, si algo se soltó, de vuelta a su servicio.
    if (!n.quitado && !(antes.todos && !quedo.todos) && !cambioDeTipo) return;
    const quitado = n.quitado ? siglasDe(n.quitado) : null;
    avisar(
      cambioDeTipo
        ? `La ${sala.nombre} ahora es ${
            despues.propia
              ? `sala propia de ${siglasDe(despues.propia) ?? "un servicio"}`
              : "de la colegiada"
          }`
        : quitado
          ? `${quitado} ya no usa la ${sala.nombre}`
          : `La ${sala.nombre} ya no es de todos`,
      "verde",
      cambioDeTipo ? despues.texto : undefined,
      async () => {
        const d = await sinPisar.deshacer({
          envio: ["servicios-sala", sala.salaId, antes],
          visto: congelar(quedo),
          lanzar: (visto, clave) =>
            guardarPermitidosAccion({
              salaId: sala.salaId,
              ...antes,
              visto,
              clave,
              devolver:
                soltados.casillas.length + soltados.excepciones.length ? soltados : undefined,
            }).catch(fallaDeAccionCallada),
          textos: (c) => ({
            tuyo: textoServicios(quedo, siglasDe),
            ahora: textoServicios(c.ahora, siglasDe),
            descripcion: `Servicios que pueden usarla · ${sala.nombre}`,
          }),
        });
        if (d && !d.ok && !d.choque) avisar("No se pudo deshacer", "naranja", d.mensaje);
        await alGuardar();
      },
    );
  }

  async function ofrecer(si: boolean) {
    // Solo hay sí o no: si otra persona ya lo cambió, quedó como se quería. Al repetirlo, puede haberlo regresado.
    const r = await sinPisar.guardar({
      envio: ["ofrecer", sala.salaId, si],
      visto: congelar({ ofrece: !!sala.ofreceLibres }),
      lanzar: (visto, clave) =>
        ofrecerMsAccion({ salaId: sala.salaId, ofrecer: si, visto, clave }).catch(
          fallaDeAccionCallada,
        ),
      textos: () => textosDeOfrecer(si, sala.nombre),
    });
    if (!r) return sinSaber();
    if (!r.ok) {
      if (!r.choque) avisar("No se guardó", "naranja", r.mensaje);
      await alGuardar();
      return;
    }
    await alGuardar();
    avisar(
      si
        ? `La ${sala.nombre} ofrece sus espacios libres`
        : `La ${sala.nombre} ya no ofrece sus libres`,
      "verde",
      si ? "Aparecen con «+» en la mesa al iniciar la junta." : undefined,
    );
  }

  async function quitar() {
    // Si se perdió la respuesta y otra persona la regresó, se pregunta; ya leída otra vez, la versión es otra y se quita
    // de nuevo.
    const r = await sinPisar.guardar({
      envio: ["quitar-sala", sala.salaId, sala.version],
      visto: congelar({ quitada: false }),
      lanzar: (_visto, clave) =>
        quitarSalaAccion({ salaId: sala.salaId, clave }).catch(fallaDeAccionCallada),
      textos: () => textosDeQuitarSala(sala.nombre),
    });
    if (!r) return sinSaber();
    if (!r.ok) {
      if (!r.choque) avisar("No se puede quitar la sala", "naranja", r.mensaje);
      return alGuardar();
    }
    await alGuardar();
    avisar(
      `Se quitó la ${sala.nombre}`,
      "verde",
      "Ya no sale en «Mi servicio» ni en la mesa.",
      async () => {
        const d = await sinPisar.deshacer({
          envio: ["restaurar-sala", sala.salaId],
          visto: congelar({ quitada: r.quitada }),
          lanzar: (visto, clave) =>
            restaurarSalaAccion({ salaId: sala.salaId, visto, clave }).catch(fallaDeAccionCallada),
          textos: () => ({
            tuyo: "Quitar la sala",
            ahora: "Quitada otra vez",
            descripcion: sala.nombre,
          }),
        });
        if (d && !d.ok && !d.choque) avisar("No se pudo deshacer", "naranja", d.mensaje);
        await alGuardar();
      },
    );
  }

  return (
    <article
      className="cm-sala"
      aria-label={sala.nombre}
      data-sala={sala.nombre}
      data-tipo={etiqueta.propia ? "propia" : "colegiada"}
      data-plegada={abierta ? undefined : ""}
    >
      <button
        type="button"
        className="cm-sala-abrir"
        aria-expanded={abierta}
        onClick={() => setAbierta((v) => !v)}
        data-abrir-sala=""
      >
        <span>
          <b>{sala.nombre}</b>
          <small>{resumenDias(sala.celdas)}</small>
        </span>
        <span className="cm-insignia" data-propio={etiqueta.propia ? "" : undefined}>
          {etiqueta.propia ? `Propia de ${duena?.abreviatura ?? "un servicio"}` : "Colegiada"}
        </span>
        <Icono nombre="chevron-abajo" tamano={14} grosor={2.4} />
      </button>
      <header className="cm-sala-cabeza">
        <span className="cm-sala-nombre">
          <h3>{sala.nombre}</h3>
          {gestionaSalas ? (
            <button
              type="button"
              className="cm-ib"
              aria-label={`Cambiar el nombre de la ${sala.nombre}`}
              data-cm-pista="Cambiar el nombre"
              onClick={() => setRenombrar(true)}
            >
              <Icono nombre="lapiz" tamano={15} />
            </button>
          ) : null}
          {duena ? (
            <span className="cm-insignia cm-duena" style={estiloServicio(duena)}>
              {duena.abreviatura}
            </span>
          ) : (
            <span className="cm-insignia">
              {sala.admite === "todos" ? "Todos" : `${sala.permitidos.length} servicios`}
            </span>
          )}
        </span>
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
              if (propioGuardado) void restablecer();
              else borrador.descartar();
            } else {
              setModo("propio");
              borrador.descartar(horariosCompletos(config.hospital));
            }
          }}
          className="cm-segmento"
        />
      </header>

      {modo === "propio" ? (
        <div className="cm-propio">
          <EditorHorario
            valor={borrador.valor}
            alCambiar={(h) => {
              setError(null);
              borrador.editar(h);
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
      ) : null}
      {error ? (
        <p className="cm-error" role="alert">
          {error}
        </p>
      ) : null}

      <div
        className="cm-etiqueta"
        data-etiqueta-sala={etiqueta.propia ? "propia" : "colegiada"}
        role="note"
      >
        <Icono nombre={etiqueta.propia ? "candado" : "personas"} tamano={18} />
        <span>
          <b>{etiqueta.titulo}</b>
          <span>{etiqueta.texto}</span>
        </span>
      </div>

      <div className="cm-bloque">
        <div className="cm-sub">
          <span>Servicios que pueden usarla</span>
          <BurbujaIcono
            titulo="Servicios que pueden usarla"
            texto="Un solo servicio: es su sala propia y se programa en su «Mi servicio». Varios o «Todos»: es de la colegiada y se reparte en la mesa."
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
            onClick={() => void tocarChip("todos")}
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
              onClick={() => void tocarChip(s.id)}
            >
              {s.abreviatura}
            </button>
          ))}
        </div>
      </div>

      <div className="cm-bloque">
        <div className="cm-sub cm-sub-columna">
          <span className="cm-sub-fila">
            <span>Días y turnos que abre</span>
            <BurbujaIcono
              titulo="Días y turnos"
              texto="Es el único lugar donde se abre o se cierra un turno de la sala: vale para «Mi servicio» y la mesa. Un turno con cirugías no se cierra: primero muévelas o libéralas."
              className="cm-ayuda"
            >
              <Icono nombre="info" tamano={14} />
            </BurbujaIcono>
          </span>
          <small className="cm-horas">{horasDeLosTurnos(vigente)}</small>
        </div>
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
                      data-con-cirugias={c?.cirugias ? "" : undefined}
                      onClick={() => void alternar(d.dia, t)}
                    >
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
        {sala.celdas.some((c) => c.cirugias) ? (
          <p className="cm-nota cm-solo-telefono">El número son cirugías ya puestas.</p>
        ) : null}
      </div>

      {etiqueta.propia ? (
        <div className="cm-bloque">
          <Interruptor
            etiqueta={<b className="cm-interruptor-k">Ofrecer sus espacios libres en la mesa</b>}
            descripcion={`Durante la semana la sala es solo de ${duena?.abreviatura ?? "su servicio"}. Lo que siga libre se ofrece con «+» al iniciar la junta.`}
            checked={!!sala.ofreceLibres}
            disabled={!editable}
            onChange={(e) => void ofrecer(e.target.checked)}
            data-ofrecer=""
          />
        </div>
      ) : null}

      <CerrarPorFecha
        sala={sala}
        editable={editable}
        propia={!!etiqueta.propia}
        alGuardar={alGuardar}
        avisar={avisar}
        sinPisar={sinPisar}
      />

      {gestionaSalas ? (
        <div className="cm-bloque cm-quitar">
          <Boton
            variante="gris"
            className="cm-solo-telefono"
            onClick={() => setRenombrar(true)}
            data-renombrar-sala=""
          >
            Cambiar el nombre
          </Boton>
          <Boton
            variante="sutil"
            tamano="compacto"
            className="cm-rojo"
            onClick={() => void quitar()}
          >
            Quitar la sala
          </Boton>
        </div>
      ) : null}

      {gestionaSalas ? (
        <Renombrar
          abierto={renombrar}
          sala={sala}
          alCerrar={() => setRenombrar(false)}
          alGuardar={alGuardar}
          avisar={avisar}
          sinPisar={sinPisar}
        />
      ) : null}
    </article>
  );
}

function Renombrar({
  abierto,
  sala,
  alCerrar,
  alGuardar,
  avisar,
  sinPisar,
}: {
  abierto: boolean;
  sala: SalaConfigurada;
  alCerrar(): void;
  alGuardar(): Promise<void>;
  avisar: AvisarMesa;
  sinPisar: SinPisar;
}) {
  const [nombre, setNombre] = useState(sala.nombre);
  const [visto, setVisto] = useState(() => vistoDelNombre(sala.nombre));
  const [error, setError] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);
  const [antes, setAntes] = useState(abierto);
  if (abierto !== antes) {
    setAntes(abierto);
    if (abierto) {
      setNombre(sala.nombre);
      setVisto(vistoDelNombre(sala.nombre));
      setError(null);
    }
  }
  const limpio = nombre.trim();

  async function guardar() {
    if (!limpio || limpio === visto.nombre) return alCerrar();
    setGuardando(true);
    const poner = (nombre: string) => (visto: typeof alAbrir, clave: string) =>
      renombrarSalaAccion({ salaId: sala.salaId, nombre, visto, clave }).catch(
        fallaDeAccionCallada,
      );
    const alAbrir = visto;
    const r = await sinPisar.guardar({
      envio: ["nombre", sala.salaId, limpio],
      visto: alAbrir,
      lanzar: poner(limpio),
      textos: (c) => textosDelNombre(c, limpio, alAbrir.nombre),
    });
    setGuardando(false);
    if (!r) return setError(SE_CORTO);
    if (!r.ok && r.choque) {
      // Al dejarlo, el de ahora se ve en la sala.
      if (r.dejo) alCerrar();
      return alGuardar();
    }
    if (!r.ok) return setError(r.mensaje);
    alCerrar();
    await alGuardar();
    // Se deshace a lo que este guardado reemplazó; si ya se llamaba así, no hay nada que deshacer.
    const { antes } = r;
    avisar(
      `${antes || alAbrir.nombre} ahora se llama ${limpio}`,
      "verde",
      undefined,
      r.cambio
        ? async () => {
            const d = await sinPisar.deshacer({
              envio: ["nombre", sala.salaId, antes],
              visto: vistoDelNombre(limpio),
              lanzar: poner(antes),
              textos: (c) => ({
                tuyo: limpio,
                ahora: String(c.ahora ?? ""),
                descripcion: "Nombre de la sala",
              }),
            });
            if (d && !d.ok && !d.choque) avisar("No se pudo deshacer", "naranja", d.mensaje);
            await alGuardar();
          }
        : undefined,
    );
  }

  return (
    <Hoja
      abierto={abierto}
      alCerrar={alCerrar}
      titulo="Nombre de la sala"
      tamano="chico"
      acciones={
        <>
          <Boton variante="gris" onClick={alCerrar}>
            Cancelar
          </Boton>
          <Boton cargando={guardando} disabled={!limpio} onClick={() => void guardar()}>
            Guardar
          </Boton>
        </>
      }
    >
      <div className="cm-hoja">
        <Campo
          etiqueta="Nombre de la sala"
          value={nombre}
          maxLength={40}
          error={error ?? undefined}
          onChange={(e) => {
            setError(null);
            setNombre(e.target.value);
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") void guardar();
          }}
        />
      </div>
    </Hoja>
  );
}
