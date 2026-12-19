"use client";

import { useCallback, useRef, useState } from "react";
import {
  Boton,
  BurbujaIcono,
  Campo,
  EnlaceTransicion,
  EstadoVacio,
  Hoja,
  Icono,
  Notificacion,
  Stepper,
} from "@/componentes/ui";
import {
  ESPACIOS_MAX,
  ESPACIOS_MIN,
  errorDeHorarios,
  EXTRA_MAX,
  EXTRA_MIN,
  EXTRA_PASO,
  horariosCompletos,
  horariosParaGuardar,
  mismosHorarios,
  textoExtra,
  versionDeHorarios,
  type HorariosPorTurno,
  type SalaConfigurada,
} from "@/lib/dominio/quirofano/mesa/configuracion";
import type { ConfiguracionMesa as Config, ServicioMesa } from "@/lib/dominio/quirofano/mesa/tipos";
import { fallaDeAccionCallada } from "@/lib/navegacion/acciones";
import {
  agregarApoyoAccion,
  guardarHorarioAccion,
  guardarReglasAccion,
  guardarServicioMesaAccion,
  leerConfiguracionCompletaAccion,
} from "@/lib/servidor/quirofano/mesa/configuracion";
import { ChipServicio } from "../ChipServicio";
import { IconoServicio } from "../iconos/IconoServicio";
import { SelectorIcono } from "../iconos/SelectorIcono";
import { EditorHorario } from "./EditorHorario";
import { SalaMesa } from "./SalaMesa";
import "../mesa.css";
import "./configuracion-mesa.css";

export interface DatosConfiguracionMesa {
  config: Config | null;
  salas: SalaConfigurada[];
}

interface Aviso {
  n: number;
  titulo: string;
  mensaje?: string;
  tono: "verde" | "rojo" | "naranja";
  deshacer?: () => void;
}

/**
 * Aviso breve de la configuración de la colegiada; con `deshacer`, lleva la acción «Deshacer» (el
 * mismo patrón que el resto del producto: `useAviso` de Configuración del quirófano).
 */
export type AvisarMesa = (
  titulo: string,
  tono?: Aviso["tono"],
  mensaje?: string,
  deshacer?: () => void,
) => void;

/**
 * Configuración de la colegiada (mesa-decisiones §2, §4.1, §9, §15; maqueta v9 «Configuración de la
 * colegiada»): horario del hospital por turno, reglas de los espacios, salas (horario propio, días
 * y turnos, servicios), servicios de apoyo e iconos. La editan los moderadores (y la jefatura del
 * anfitrión); la base lo vuelve a comprobar en cada guardado. Quien no edita la ve sin controles.
 * La mesa se recalcula sola al guardar un horario.
 */
export function ConfiguracionMesa({
  inicial,
  rutaSalas,
}: {
  inicial: DatosConfiguracionMesa;
  /** Salas y turnos del quirófano, para quien entra a Configuración (agregar salas, sala fija). */
  rutaSalas?: string;
}) {
  const [datos, setDatos] = useState(inicial);
  const [aviso, setAviso] = useState<Aviso | null>(null);
  const [visible, setVisible] = useState(false);
  const turno = useRef(0);
  const n = useRef(0);

  const recargar = useCallback(async () => {
    const mio = ++turno.current;
    const d = await leerConfiguracionCompletaAccion().catch(fallaDeAccionCallada);
    if (d?.config && mio === turno.current) setDatos(d);
  }, []);
  const avisar = useCallback<AvisarMesa>((titulo, tono = "verde", mensaje, deshacer) => {
    n.current += 1;
    setAviso({ n: n.current, titulo, mensaje, tono, deshacer });
    setVisible(true);
  }, []);

  const config = datos.config;
  if (!config)
    return (
      <EstadoVacio
        icono="candado"
        titulo="No se pudo abrir la configuración de la colegiada"
        descripcion="Tu sesión no ve la mesa de la colegiada de este hospital."
      />
    );
  const editable = config.puedeEditar;

  return (
    <div className="cm" data-configuracion-mesa="" data-editable={editable ? "" : undefined}>
      {editable ? null : (
        <p className="cm-solo-lectura" role="note">
          <Icono nombre="candado" tamano={16} />
          La configuran los moderadores de la colegiada. Aquí solo se ve.
        </p>
      )}
      <HorarioHospital config={config} editable={editable} alGuardar={recargar} avisar={avisar} />
      <Reglas config={config} editable={editable} alGuardar={recargar} avisar={avisar} />
      <section className="cm-seccion" aria-labelledby="cm-salas" id="salas">
        <div className="cm-titulo-fila">
          <h2 id="cm-salas" className="cm-titulo">
            Salas
          </h2>
          <Ayuda
            titulo="Salas"
            texto="Por sala: su horario, los días y turnos que abre y los servicios que pueden usarla en la mesa. Las salas se agregan o quitan en Salas y turnos del quirófano."
          />
        </div>
        {datos.salas.length === 0 ? (
          <p className="cm-nota">
            Aún no hay salas. Se agregan en{" "}
            {rutaSalas ? (
              <EnlaceTransicion href={rutaSalas} transicion="avanzar" className="cm-enlace">
                Salas y turnos del quirófano
              </EnlaceTransicion>
            ) : (
              "Salas y turnos del quirófano"
            )}
            .
          </p>
        ) : (
          datos.salas.map((s) => (
            <SalaMesa
              key={s.salaId}
              config={config}
              sala={s}
              editable={editable}
              rutaSalas={rutaSalas}
              alGuardar={recargar}
              avisar={avisar}
            />
          ))
        )}
      </section>
      <Apoyo config={config} editable={editable} alGuardar={recargar} avisar={avisar} />
      <IconosQuirurgicos config={config} editable={editable} alGuardar={recargar} avisar={avisar} />
      {aviso ? (
        <Notificacion
          key={aviso.n}
          visible={visible}
          alCerrar={() => setVisible(false)}
          titulo={aviso.titulo}
          mensaje={aviso.mensaje}
          tono={aviso.tono}
          icono={aviso.tono === "verde" ? "cheque" : "atencion"}
          duracion={aviso.deshacer ? 7000 : aviso.tono === "verde" ? 3500 : 6000}
          accion={
            aviso.deshacer
              ? {
                  etiqueta: "Deshacer",
                  alElegir: () => {
                    setVisible(false);
                    aviso.deshacer?.();
                  },
                }
              : undefined
          }
        />
      ) : null}
    </div>
  );
}

interface PropsSeccion {
  config: Config;
  editable: boolean;
  alGuardar(): Promise<void>;
  avisar: AvisarMesa;
}

function Ayuda({ titulo, texto }: { titulo: string; texto: string }) {
  return (
    <BurbujaIcono titulo={titulo} texto={texto} className="cm-ayuda">
      <Icono nombre="info" tamano={14} />
    </BurbujaIcono>
  );
}

// ── A. Horario del hospital ─────────────────────────────────────────────────────
function HorarioHospital({ config, editable, alGuardar, avisar }: PropsSeccion) {
  const guardado = horariosCompletos(config.hospital);
  const [borrador, setBorrador] = useState<HorariosPorTurno>(guardado);
  const [base, setBase] = useState(config.hospital);
  const [error, setError] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);
  if (base !== config.hospital) {
    setBase(config.hospital);
    setBorrador(guardado);
  }
  const sucio = !mismosHorarios(borrador, guardado);

  async function guardar() {
    const e = errorDeHorarios(borrador);
    if (e) return setError(e.texto);
    setGuardando(true);
    const r = await guardarHorarioAccion({
      salaId: null,
      horarios: horariosParaGuardar(borrador),
      version: versionDeHorarios(config.hospital),
    }).catch(fallaDeAccionCallada);
    setGuardando(false);
    if (!r) return;
    if (!r.ok) return setError(r.mensaje);
    setError(null);
    await alGuardar();
    avisar(
      "Horario del hospital guardado",
      "verde",
      r.recalculados ? `Se recalcularon ${r.recalculados} turnos de la mesa.` : undefined,
    );
  }

  return (
    <section className="cm-seccion" aria-labelledby="cm-horario">
      <div className="cm-titulo-fila">
        <h2 id="cm-horario" className="cm-titulo">
          Horario del hospital
        </h2>
        <Ayuda
          titulo="Horario del hospital"
          texto="Vale para todas las salas salvo las que tengan horario propio. Las horas de cada espacio y el espacio extra salen de aquí."
        />
      </div>
      <div className="cm-tarjeta">
        <EditorHorario
          valor={borrador}
          alCambiar={(h) => {
            setError(null);
            setBorrador(h);
          }}
          soloLectura={!editable}
        />
        {error ? (
          <p className="cm-error" role="alert">
            {error}
          </p>
        ) : null}
        {editable && sucio ? (
          <div className="cm-acciones">
            <Boton
              variante="gris"
              tamano="compacto"
              onClick={() => {
                setError(null);
                setBorrador(guardado);
              }}
            >
              Descartar
            </Boton>
            <Boton tamano="compacto" cargando={guardando} onClick={guardar}>
              Guardar horario
            </Boton>
          </div>
        ) : null}
      </div>
    </section>
  );
}

// ── B. Reglas ──────────────────────────────────────────────────────────────────
function Reglas({ config, editable, alGuardar, avisar }: PropsSeccion) {
  const [reglas, setReglas] = useState(config.reglas);
  const [base, setBase] = useState(config.reglas);
  if (base !== config.reglas) {
    setBase(config.reglas);
    setReglas(config.reglas);
  }
  const cola = useRef(Promise.resolve());

  function cambiar(nuevas: { espaciosPorTurno: number; extraSiSobranMin: number }) {
    setReglas((r) => ({ ...r, ...nuevas }));
    // En fila: cada toque del stepper espera al anterior (la versión la pone la base).
    cola.current = cola.current.then(async () => {
      const r = await guardarReglasAccion(nuevas).catch(fallaDeAccionCallada);
      if (r && !r.ok) avisar("No se guardó", "rojo", r.mensaje);
      await alGuardar();
    });
  }

  return (
    <section className="cm-seccion" aria-labelledby="cm-reglas">
      <h2 id="cm-reglas" className="cm-titulo">
        Reglas
      </h2>
      <div className="cm-tarjeta">
        <div className="cm-regla">
          <span className="cm-regla-k">
            Espacios por turno
            <Ayuda
              titulo="Espacios por turno"
              texto="Cuántos cuadros nace cada turno en la mesa. De fábrica, 2."
            />
          </span>
          <Stepper
            etiqueta="Espacios por turno"
            valor={reglas.espaciosPorTurno}
            minimo={ESPACIOS_MIN}
            maximo={ESPACIOS_MAX}
            alCambiar={(v) =>
              editable &&
              cambiar({ espaciosPorTurno: v, extraSiSobranMin: reglas.extraSiSobranMin })
            }
            className={editable ? undefined : "cm-apagado"}
          />
        </div>
        <div className="cm-regla">
          <span className="cm-regla-k">
            Ofrecer espacio extra si sobran más de
            <Ayuda
              titulo="Espacio extra"
              texto="Con los espacios del turno llenos, aparece un cuadro extra si al turno le sobra más de este tiempo. De fábrica, 3 h."
            />
          </span>
          <Stepper
            etiqueta="Ofrecer espacio extra si sobran más de"
            valor={reglas.extraSiSobranMin}
            minimo={EXTRA_MIN}
            maximo={EXTRA_MAX}
            paso={EXTRA_PASO}
            formato={textoExtra}
            alCambiar={(v) =>
              editable &&
              cambiar({ espaciosPorTurno: reglas.espaciosPorTurno, extraSiSobranMin: v })
            }
            className={editable ? undefined : "cm-apagado"}
          />
        </div>
      </div>
    </section>
  );
}

// ── D. Servicios de apoyo ──────────────────────────────────────────────────────
function Apoyo({ config, editable, alGuardar, avisar }: PropsSeccion) {
  const apoyo = config.servicios.filter((s) => s.respondeCompromisos);
  const otros = config.servicios.filter((s) => !s.respondeCompromisos);
  const [icono, setIcono] = useState<ServicioMesa | null>(null);
  const [agregar, setAgregar] = useState(false);
  const [nombre, setNombre] = useState("");
  const [siglas, setSiglas] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);

  async function responde(s: ServicioMesa, si: boolean) {
    const r = await guardarServicioMesaAccion({
      servicioHospitalId: s.id,
      datos: { respondeCompromisos: si },
      version: s.version,
    }).catch(fallaDeAccionCallada);
    if (!r) return;
    if (!r.ok) return avisar("No se guardó", "rojo", r.mensaje);
    await alGuardar();
    avisar(
      si ? `${s.nombre} responde compromisos` : `${s.nombre} ya no responde compromisos`,
      "verde",
      undefined,
      // Quitar uno avisa con «Deshacer»: vuelve a responder compromisos.
      si ? undefined : () => void responde({ ...s, version: undefined }, true),
    );
  }

  async function nuevo() {
    setGuardando(true);
    const r = await agregarApoyoAccion({ nombre, abreviatura: siglas || null }).catch(
      fallaDeAccionCallada,
    );
    setGuardando(false);
    if (!r) return;
    if (!r.ok) return setError(r.mensaje);
    setNombre("");
    setSiglas("");
    setError(null);
    setAgregar(false);
    await alGuardar();
    avisar(`${nombre.trim()} agregado`);
  }

  return (
    <section className="cm-seccion" aria-labelledby="cm-apoyo">
      <div className="cm-titulo-fila">
        <h2 id="cm-apoyo" className="cm-titulo">
          Servicios de apoyo
        </h2>
        <Ayuda
          titulo="Servicios de apoyo"
          texto="Los que responden compromisos de la junta: Banco de Sangre, CEyE, Almacén… Quitar uno no lo borra: deja de salir como responsable."
        />
      </div>
      <div className="cm-tarjeta">
        {apoyo.length === 0 ? (
          <p className="cm-nota">Ningún servicio responde compromisos.</p>
        ) : null}
        <ul className="cm-lista">
          {apoyo.map((s) => (
            <li key={s.id} className="cm-servicio" data-apoyo={s.abreviatura}>
              <button
                type="button"
                className="cm-icono-boton"
                disabled={!editable}
                onClick={() => setIcono(s)}
                aria-label={`Icono de ${s.nombre}`}
              >
                {s.icono ? (
                  <IconoServicio
                    icono={s.icono}
                    tamano={22}
                    etiqueta={s.nombre}
                    enColor={s}
                    decorativo
                  />
                ) : (
                  <span className="cm-sin-icono">{s.abreviatura}</span>
                )}
              </button>
              <span className="cm-servicio-k">
                <b>{s.nombre}</b>
                <small>{s.abreviatura}</small>
              </span>
              {editable ? (
                <Boton variante="sutil" tamano="compacto" onClick={() => void responde(s, false)}>
                  Quitar
                </Boton>
              ) : null}
            </li>
          ))}
        </ul>
        {editable ? (
          <Boton
            variante="tintado"
            tamano="compacto"
            onClick={() => {
              setError(null);
              setAgregar(true);
            }}
            className="cm-agregar"
          >
            <Icono nombre="mas" tamano={16} grosor={2.4} />
            Agregar servicio de apoyo
          </Boton>
        ) : null}
      </div>

      <Hoja
        abierto={agregar}
        alCerrar={() => setAgregar(false)}
        titulo="Agregar servicio de apoyo"
        tamano="mediano"
        detentes={["completa"]}
      >
        <div className="cm-hoja">
          {otros.length ? (
            <>
              <h3 className="cm-hoja-k">Del hospital</h3>
              <ul className="cm-lista">
                {otros.map((s) => (
                  <li key={s.id} className="cm-servicio">
                    <span className="cm-icono-boton" aria-hidden="true">
                      {s.icono ? (
                        <IconoServicio
                          icono={s.icono}
                          tamano={22}
                          etiqueta={s.nombre}
                          enColor={s}
                          decorativo
                        />
                      ) : (
                        <span className="cm-sin-icono">{s.abreviatura}</span>
                      )}
                    </span>
                    <span className="cm-servicio-k">
                      <b>{s.nombre}</b>
                      <small>
                        {s.abreviatura}
                        {s.opera ? " · opera" : ""}
                      </small>
                    </span>
                    <Boton
                      variante="tintado"
                      tamano="compacto"
                      onClick={async () => {
                        setAgregar(false);
                        await responde(s, true);
                      }}
                    >
                      Agregar
                    </Boton>
                  </li>
                ))}
              </ul>
            </>
          ) : null}
          <h3 className="cm-hoja-k">Otro servicio</h3>
          <div className="cm-nuevo">
            <Campo
              etiqueta="Nombre"
              value={nombre}
              maxLength={80}
              placeholder="Lavandería"
              onChange={(e) => {
                setError(null);
                setNombre(e.target.value);
              }}
            />
            <Campo
              etiqueta="Siglas (opcional)"
              value={siglas}
              maxLength={4}
              placeholder="LAV"
              onChange={(e) => {
                setError(null);
                setSiglas(e.target.value);
              }}
            />
          </div>
          {error ? (
            <p className="cm-error" role="alert">
              {error}
            </p>
          ) : null}
          <Boton
            ancho="completo"
            disabled={!nombre.trim()}
            cargando={guardando}
            onClick={() => void nuevo()}
          >
            Agregar {nombre.trim() || "servicio"}
          </Boton>
        </div>
      </Hoja>

      {icono ? (
        <SelectorIcono
          abierto={!!icono}
          alCerrar={() => setIcono(null)}
          servicio={icono}
          alElegir={(clave) => void guardarIcono(icono, clave, alGuardar, avisar)}
          cabecera={
            <CampoSiglas
              key={icono.id}
              servicio={icono}
              alGuardado={async (abreviatura) => {
                setIcono((x) => (x ? { ...x, abreviatura, version: (x.version ?? 0) + 1 } : x));
                await alGuardar();
              }}
              avisar={avisar}
            />
          }
        />
      ) : null}
    </section>
  );
}

async function guardarIcono(
  s: ServicioMesa,
  clave: string | null,
  alGuardar: () => Promise<void>,
  avisar: PropsSeccion["avisar"],
) {
  if (s.icono === clave) return;
  const r = await guardarServicioMesaAccion({
    servicioHospitalId: s.id,
    datos: { icono: clave },
    version: s.version,
  }).catch(fallaDeAccionCallada);
  if (!r) return;
  if (!r.ok) return avisar("No se guardó el icono", "rojo", r.mensaje);
  await alGuardar();
  avisar(clave ? `Icono de ${s.nombre} guardado` : `${s.nombre} queda sin icono`);
}

/**
 * Las siglas del servicio (las que se ven en el chip de la mesa y en lo impreso): 2 a 4 letras, la
 * primera mayúscula; se respetan las minúsculas del dueño («TyO», «GyO»).
 */
function CampoSiglas({
  servicio: s,
  alGuardado,
  avisar,
}: {
  servicio: ServicioMesa;
  alGuardado(abreviatura: string): Promise<void>;
  avisar: PropsSeccion["avisar"];
}) {
  const [siglas, setSiglas] = useState(s.abreviatura);
  const [error, setError] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);
  const limpia = siglas.trim();
  const valida = /^[A-Za-zÁÉÍÓÚáéíóúÑñ][A-Za-zÁÉÍÓÚáéíóúÑñ]{1,3}$/.test(limpia);
  const guardar = async () => {
    if (!valida || limpia === s.abreviatura) return;
    setGuardando(true);
    setError(null);
    const r = await guardarServicioMesaAccion({
      servicioHospitalId: s.id,
      datos: { abreviatura: limpia },
      version: s.version,
    }).catch(fallaDeAccionCallada);
    setGuardando(false);
    if (!r) return setError("No se pudo. Vuelve a intentarlo.");
    if (!r.ok) return setError(r.mensaje);
    const nueva = limpia.charAt(0).toUpperCase() + limpia.slice(1);
    setSiglas(nueva);
    await alGuardado(nueva);
    avisar(`Siglas de ${s.nombre}: ${nueva}`);
  };
  return (
    <div className="cm-siglas-caja" data-campo-siglas="">
      <div className="cm-siglas">
        <Campo
          etiqueta="Siglas"
          error={error ?? undefined}
          value={siglas}
          maxLength={4}
          autoCapitalize="off"
          spellCheck={false}
          onChange={(e) => {
            setError(null);
            setSiglas(e.target.value);
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") void guardar();
          }}
        />
        <Boton
          disabled={!valida || limpia === s.abreviatura || guardando}
          onClick={() => void guardar()}
          data-guardar-siglas=""
        >
          Guardar
        </Boton>
      </div>
      <p className="cm-siglas-ayuda">2 a 4 letras; la primera, mayúscula (TyO, GyO, URO).</p>
    </div>
  );
}

// ── E. Icono por servicio quirúrgico ───────────────────────────────────────────
function IconosQuirurgicos({ config, editable, alGuardar, avisar }: PropsSeccion) {
  const [icono, setIcono] = useState<ServicioMesa | null>(null);
  const quirurgicos = config.servicios.filter((s) => s.opera);
  return (
    <section className="cm-seccion" aria-labelledby="cm-iconos">
      <div className="cm-titulo-fila">
        <h2 id="cm-iconos" className="cm-titulo">
          Iconos y siglas de los servicios
        </h2>
        <Ayuda
          titulo="Iconos"
          texto="Se ven junto a las siglas en la mesa, la cola y el equilibrio. En lo impreso van solo las siglas. Toca un servicio para cambiar su icono o sus siglas."
        />
      </div>
      <div className="cm-iconos cm-tarjeta">
        {quirurgicos.map((s) => (
          <button
            key={s.id}
            type="button"
            className="cm-icono-servicio"
            disabled={!editable}
            onClick={() => setIcono(s)}
            aria-label={`${s.abreviatura} (${s.nombre}): ${s.icono ? "cambiar icono" : "sin icono"}`}
            data-servicio-icono={s.abreviatura}
          >
            <ChipServicio servicio={s} tamano="dia" />
            <span className="cm-icono-nombre">{s.nombre}</span>
          </button>
        ))}
      </div>
      {icono ? (
        <SelectorIcono
          abierto={!!icono}
          alCerrar={() => setIcono(null)}
          servicio={icono}
          alElegir={(clave) => void guardarIcono(icono, clave, alGuardar, avisar)}
          cabecera={
            <CampoSiglas
              key={icono.id}
              servicio={icono}
              alGuardado={async (abreviatura) => {
                setIcono((x) => (x ? { ...x, abreviatura, version: (x.version ?? 0) + 1 } : x));
                await alGuardar();
              }}
              avisar={avisar}
            />
          }
        />
      ) : null}
    </section>
  );
}
