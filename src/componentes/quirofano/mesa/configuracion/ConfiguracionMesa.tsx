"use client";

import { useState } from "react";
import { Boton, Campo, EnlaceTransicion, EstadoVacio, Hoja, Icono } from "@/componentes/ui";
import { congelar, type DatoCambiado, type Visto } from "@/lib/dominio/guardado";
import { textosDeServicio, type ServicioVisto } from "@/lib/dominio/quirofano/choque-servicio";
import type { ServicioMesa } from "@/lib/dominio/quirofano/mesa/tipos";
import { SE_CORTO } from "@/lib/dominio/quirofano/sin-respuesta";
import { fallaDeAccionCallada } from "@/lib/navegacion/acciones";
import {
  agregarApoyoAccion,
  guardarServicioMesaAccion,
} from "@/lib/servidor/quirofano/mesa/configuracion";
import { ChipServicio } from "../ChipServicio";
import { iconoDe } from "../iconos/catalogo";
import { IconoServicio } from "../iconos/IconoServicio";
import { SelectorIcono } from "../iconos/SelectorIcono";
import {
  Ayuda,
  useConfiguracionMesa,
  type DatosConfiguracionMesa,
  type PropsSeccion,
  type SinPisar,
} from "./comun";
import "../mesa.css";
import "./configuracion-mesa.css";

export type { AvisarMesa, DatosConfiguracionMesa } from "./comun";

/**
 * Lo de la colegiada que vive en la mesa (mesa-decisiones §9, §15; S5): los servicios de apoyo que
 * responden compromisos y el icono y las siglas de cada servicio. El horario del hospital, las
 * reglas de los espacios y las salas ya no se repiten aquí: viven en Configuración › Quirófano ›
 * Salas y horario (`SalasYHorario`), y arriba va un renglón que lleva ahí. La editan los moderadores
 * (y la jefatura del anfitrión); la base lo vuelve a comprobar en cada guardado.
 */
export function ConfiguracionMesa({
  inicial,
  rutaSalas,
}: {
  inicial: DatosConfiguracionMesa;
  /** Salas y horario (quien entra a Configuración); sin ella, la pieza va en la misma pantalla. */
  rutaSalas?: string;
}) {
  const { datos, recargar, avisar, sinPisar, aviso } = useConfiguracionMesa(inicial);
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
      {rutaSalas ? (
        <EnlaceTransicion
          href={rutaSalas}
          transicion="avanzar"
          className="cm-ir"
          data-ir-salas-y-horario=""
        >
          <Icono nombre="reloj" tamano={20} className="cm-ir-icono" />
          <span className="cm-ir-k">
            <b>Salas y horario</b>
            <small>Horario del hospital, espacios por turno y cada sala</small>
          </span>
          <Icono nombre="chevron-derecha" tamano={16} className="cm-ir-flecha" />
        </EnlaceTransicion>
      ) : null}
      <Apoyo
        config={config}
        editable={editable}
        alGuardar={recargar}
        avisar={avisar}
        sinPisar={sinPisar}
      />
      <IconosQuirurgicos
        config={config}
        editable={editable}
        alGuardar={recargar}
        avisar={avisar}
        sinPisar={sinPisar}
      />
      {aviso}
    </div>
  );
}

/**
 * Guarda datos de un servicio: solo choca el que otra persona cambió (1377). Al dejar uno se guardan los demás; `guardado`
 * dice cuáles se mandaron al final.
 */
async function guardarServicio(sinPisar: SinPisar, s: ServicioMesa, nuevo: ServicioVisto) {
  let guardado = nuevo;
  const paso = (d: ServicioVisto) => ({
    envio: ["servicio-mesa", s.id, d],
    lanzar: (visto: Visto<ServicioVisto>, clave: string) =>
      guardarServicioMesaAccion({
        servicioHospitalId: s.id,
        datos: {
          icono: d.icono,
          abreviatura: d.abreviatura,
          respondeCompromisos: d.responde_compromisos,
        },
        version: s.version,
        visto,
        clave,
      }).catch(fallaDeAccionCallada),
    textos: (c: DatoCambiado, visto: Visto<ServicioVisto>) =>
      textosDeServicio(c, d, visto, s.nombre, (x) => iconoDe(x)?.nombre ?? x),
  });
  const r = await sinPisar.guardar({
    ...paso(nuevo),
    visto: congelar<ServicioVisto>({
      ...("icono" in nuevo ? { icono: s.icono } : {}),
      ...("abreviatura" in nuevo ? { abreviatura: s.abreviatura } : {}),
      ...("responde_compromisos" in nuevo ? { responde_compromisos: s.respondeCompromisos } : {}),
    }),
    alDejar: (c) => {
      guardado = Object.fromEntries(Object.entries(guardado).filter(([k]) => k !== c.dato));
      return Object.keys(guardado).length ? paso(guardado) : null;
    },
  });
  return { r, guardado };
}

// ── D. Servicios de apoyo ──────────────────────────────────────────────────────
function Apoyo({ config, editable, alGuardar, avisar, sinPisar }: PropsSeccion) {
  const apoyo = config.servicios.filter((s) => s.respondeCompromisos);
  const otros = config.servicios.filter((s) => !s.respondeCompromisos);
  const [icono, setIcono] = useState<IconoAbierto | null>(null);
  const [agregar, setAgregar] = useState(false);
  const [nombre, setNombre] = useState("");
  const [siglas, setSiglas] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);

  async function responde(s: ServicioMesa, si: boolean) {
    const { r } = await guardarServicio(sinPisar, s, { responde_compromisos: si });
    if (!r) return;
    if (!r.ok) {
      if (!r.choque) avisar("No se guardó", "rojo", r.mensaje);
      if (r.choque || r.codigo === "conflicto") await alGuardar();
      return;
    }
    await alGuardar();
    avisar(
      si ? `${s.nombre} responde compromisos` : `${s.nombre} ya no responde compromisos`,
      "verde",
      undefined,
      // Quitar uno avisa con «Deshacer»: vuelve a responder compromisos. Si otra persona ya lo había quitado, no hay nada
      // que deshacer.
      si || !r.cambio
        ? undefined
        : () => void responde({ ...s, respondeCompromisos: false, version: undefined }, true),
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
                onClick={() => setIcono({ servicio: s })}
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

      <IconoYSiglas
        abierto={icono}
        alCambiar={setIcono}
        servicios={config.servicios}
        alGuardar={alGuardar}
        avisar={avisar}
        sinPisar={sinPisar}
      />
    </section>
  );
}

/** La hoja de un servicio; `siglas`: las que se habían escrito, si se vuelve a abrir. */
interface IconoAbierto {
  servicio: ServicioMesa;
  siglas?: string;
}
type PropsIconoYSiglas = Pick<PropsSeccion, "alGuardar" | "avisar" | "sinPisar"> & {
  /** Como están ahora. */
  servicios: readonly ServicioMesa[];
  alCambiar(abierto: IconoAbierto | null): void;
};

/** «tyo» → «Tyo»; null si no son de 2 a 4 letras. */
const siglasValidas = (x: string): string | null => {
  const limpia = x.trim();
  return /^[A-Za-zÁÉÍÓÚáéíóúÑñ][A-Za-zÁÉÍÓÚáéíóúÑñ]{1,3}$/.test(limpia)
    ? limpia.charAt(0).toUpperCase() + limpia.slice(1)
    : null;
};

/** El icono (un toque lo guarda y cierra) y, en la misma hoja, las siglas. */
function IconoYSiglas({
  abierto,
  alCambiar,
  ...comun
}: PropsIconoYSiglas & { abierto: IconoAbierto | null }) {
  return abierto ? (
    <HojaDeIcono key={abierto.servicio.id} {...comun} abierto={abierto} alCambiar={alCambiar} />
  ) : null;
}

function HojaDeIcono({
  abierto: { servicio: alAbrir, siglas: escritas },
  servicios,
  alCambiar,
  alGuardar,
  avisar,
  sinPisar,
}: PropsIconoYSiglas & { abierto: IconoAbierto }) {
  // Tras un rechazo por versión (interruptor apagado), se sigue con el servicio como está ahora.
  const [releido, setReleido] = useState(false);
  const s = (releido && servicios.find((x) => x.id === alAbrir.id)) || alAbrir;
  const [siglas, setSiglas] = useState(escritas ?? s.abreviatura);

  async function elegir(icono: string | null) {
    // Las siglas escritas sin guardar van con el icono: la hoja se cierra.
    const nuevas = siglasValidas(siglas);
    const nuevo: ServicioVisto = {
      ...(icono === s.icono ? {} : { icono }),
      ...(nuevas && nuevas !== s.abreviatura ? { abreviatura: nuevas } : {}),
    };
    if (!Object.keys(nuevo).length) return;
    const { r, guardado } = await guardarServicio(sinPisar, s, nuevo);
    if (!r?.ok) {
      // No se guardaron: la hoja vuelve con las siglas escritas.
      // Rechazado por versión: ya se dijo, y el siguiente intento va sin ella.
      const servicio = r?.codigo === "conflicto" ? { ...s, version: undefined } : s;
      if (guardado.abreviatura) alCambiar({ servicio, siglas });
      if (r && !r.choque) avisar("No se guardó", "rojo", r.mensaje);
      if (r?.choque || r?.codigo === "conflicto") await alGuardar();
      return;
    }
    await alGuardar();
    const conSiglas = guardado.abreviatura ? `Siglas de ${s.nombre}: ${guardado.abreviatura}` : "";
    if (!("icono" in guardado)) return avisar(conSiglas);
    avisar(
      guardado.icono ? `Icono de ${s.nombre} guardado` : `${s.nombre} queda sin icono`,
      "verde",
      conSiglas || undefined,
    );
  }

  return (
    <SelectorIcono
      abierto
      alCerrar={() => alCambiar(null)}
      servicio={s}
      alElegir={(icono) => void elegir(icono)}
      cabecera={
        <CampoSiglas
          servicio={s}
          siglas={siglas}
          setSiglas={setSiglas}
          alRechazar={async () => {
            await alGuardar();
            setReleido(true);
          }}
          alGuardado={async (abreviatura) => {
            alCambiar({ servicio: { ...s, abreviatura, version: (s.version ?? 0) + 1 } });
            await alGuardar();
          }}
          avisar={avisar}
          sinPisar={sinPisar}
        />
      }
    />
  );
}

/**
 * Las siglas del servicio (las que se ven en el chip de la mesa y en lo impreso): 2 a 4 letras, la
 * primera mayúscula; se respetan las minúsculas del dueño («TyO», «GyO»).
 */
function CampoSiglas({
  servicio: s,
  siglas,
  setSiglas,
  alGuardado,
  alRechazar,
  avisar,
  sinPisar,
}: {
  servicio: ServicioMesa;
  siglas: string;
  setSiglas(siglas: string): void;
  /** Las que quedaron: las suyas o, si las dejó, las que puso otra persona. */
  alGuardado(abreviatura: string): Promise<void>;
  /** Rechazadas por versión (interruptor apagado): se vuelve a leer. */
  alRechazar(): Promise<void>;
  avisar: PropsSeccion["avisar"];
  sinPisar: SinPisar;
}) {
  const [error, setError] = useState<string | null>(null);
  const [rechazadas, setRechazadas] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const nuevas = siglasValidas(siglas);
  const guardar = async () => {
    if (!nuevas || siglas.trim() === s.abreviatura) return;
    setGuardando(true);
    setError(null);
    setRechazadas(false);
    const { r } = await guardarServicio(sinPisar, s, { abreviatura: nuevas });
    if (r && !r.ok && !r.choque && r.codigo === "conflicto") {
      await alRechazar();
      setRechazadas(true);
    }
    setGuardando(false);
    if (!r) return setError(SE_CORTO);
    if (!r.ok && r.choque && r.choque.tipo !== "egresado") {
      if (!r.dejo) return;
      const ahora = String(r.choque.datos[0].ahora ?? "");
      setSiglas(ahora);
      return alGuardado(ahora);
    }
    if (!r.ok) return setError(r.mensaje);
    setSiglas(nuevas);
    await alGuardado(nuevas);
    avisar(`Siglas de ${s.nombre}: ${nuevas}`);
  };
  return (
    <div className="cm-siglas-caja" data-campo-siglas="">
      <div className="cm-siglas">
        <Campo
          etiqueta="Siglas"
          error={(rechazadas ? `Ya cambiaron: ahora dice ${s.abreviatura}.` : error) ?? undefined}
          value={siglas}
          maxLength={4}
          autoCapitalize="off"
          spellCheck={false}
          onChange={(e) => {
            setRechazadas(false);
            setError(null);
            setSiglas(e.target.value);
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") void guardar();
          }}
        />
        <Boton
          disabled={!nuevas || siglas.trim() === s.abreviatura || guardando}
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
function IconosQuirurgicos({ config, editable, alGuardar, avisar, sinPisar }: PropsSeccion) {
  const [icono, setIcono] = useState<IconoAbierto | null>(null);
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
            onClick={() => setIcono({ servicio: s })}
            aria-label={`${s.abreviatura} (${s.nombre}): ${s.icono ? "cambiar icono" : "sin icono"}`}
            data-servicio-icono={s.abreviatura}
          >
            <ChipServicio servicio={s} tamano="dia" />
            <span className="cm-icono-nombre">{s.nombre}</span>
          </button>
        ))}
      </div>
      <IconoYSiglas
        abierto={icono}
        alCambiar={setIcono}
        servicios={config.servicios}
        alGuardar={alGuardar}
        avisar={avisar}
        sinPisar={sinPisar}
      />
    </section>
  );
}
