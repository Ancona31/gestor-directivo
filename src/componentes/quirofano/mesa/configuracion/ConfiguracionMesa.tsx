"use client";

import { useState } from "react";
import { Boton, Campo, EnlaceTransicion, EstadoVacio, Hoja, Icono } from "@/componentes/ui";
import { congelar } from "@/lib/dominio/guardado";
import { textosDeServicio, type ServicioVisto } from "@/lib/dominio/quirofano/choque-servicio";
import type { ServicioMesa } from "@/lib/dominio/quirofano/mesa/tipos";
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

/** Guarda un dato de un servicio: solo choca si otra persona cambió ese mismo dato (1464). */
function guardarServicio(sinPisar: SinPisar, s: ServicioMesa, nuevo: ServicioVisto) {
  const visto = congelar<ServicioVisto>({
    ...("icono" in nuevo ? { icono: s.icono } : {}),
    ...("abreviatura" in nuevo ? { abreviatura: s.abreviatura } : {}),
    ...("responde_compromisos" in nuevo ? { responde_compromisos: s.respondeCompromisos } : {}),
  });
  return sinPisar.guardar({
    envio: ["servicio-mesa", s.id, visto, nuevo],
    visto,
    lanzar: (visto, clave) =>
      guardarServicioMesaAccion({
        servicioHospitalId: s.id,
        datos: {
          icono: nuevo.icono,
          abreviatura: nuevo.abreviatura,
          respondeCompromisos: nuevo.responde_compromisos,
        },
        version: s.version,
        visto,
        clave,
      }).catch(fallaDeAccionCallada),
    textos: (c, visto) =>
      textosDeServicio(c, nuevo, visto, s.nombre, (x) => iconoDe(x)?.nombre ?? x),
  });
}

// ── D. Servicios de apoyo ──────────────────────────────────────────────────────
function Apoyo({ config, editable, alGuardar, avisar, sinPisar }: PropsSeccion) {
  const apoyo = config.servicios.filter((s) => s.respondeCompromisos);
  const otros = config.servicios.filter((s) => !s.respondeCompromisos);
  const [icono, setIcono] = useState<ServicioMesa | null>(null);
  const [agregar, setAgregar] = useState(false);
  const [nombre, setNombre] = useState("");
  const [siglas, setSiglas] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);

  async function responde(s: ServicioMesa, si: boolean) {
    const r = await guardarServicio(sinPisar, s, { responde_compromisos: si });
    if (!r) return;
    if (!r.ok) return avisar("No se guardó", "rojo", r.mensaje);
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
          alElegir={(clave) => void guardarIcono(icono, clave, alGuardar, avisar, sinPisar)}
          cabecera={
            <CampoSiglas
              key={icono.id}
              servicio={icono}
              alGuardado={async (abreviatura) => {
                setIcono((x) => (x ? { ...x, abreviatura, version: (x.version ?? 0) + 1 } : x));
                await alGuardar();
              }}
              alDejar={async () => {
                setIcono(null);
                await alGuardar();
              }}
              avisar={avisar}
              sinPisar={sinPisar}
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
  sinPisar: SinPisar,
) {
  if (s.icono === clave) return;
  const r = await guardarServicio(sinPisar, s, { icono: clave });
  if (!r) return;
  if (!r.ok && r.choque) return alGuardar();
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
  alDejar,
  avisar,
  sinPisar,
}: {
  servicio: ServicioMesa;
  alGuardado(abreviatura: string): Promise<void>;
  /** Otra persona ya las cambió y se dejaron las suyas. */
  alDejar(): Promise<void>;
  avisar: PropsSeccion["avisar"];
  sinPisar: SinPisar;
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
    const nuevas = limpia.charAt(0).toUpperCase() + limpia.slice(1);
    const r = await guardarServicio(sinPisar, s, { abreviatura: nuevas });
    setGuardando(false);
    if (!r) return setError("No se pudo. Vuelve a intentarlo.");
    if (!r.ok && r.choque) return alDejar();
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
function IconosQuirurgicos({ config, editable, alGuardar, avisar, sinPisar }: PropsSeccion) {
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
          alElegir={(clave) => void guardarIcono(icono, clave, alGuardar, avisar, sinPisar)}
          cabecera={
            <CampoSiglas
              key={icono.id}
              servicio={icono}
              alGuardado={async (abreviatura) => {
                setIcono((x) => (x ? { ...x, abreviatura, version: (x.version ?? 0) + 1 } : x));
                await alGuardar();
              }}
              alDejar={async () => {
                setIcono(null);
                await alGuardar();
              }}
              avisar={avisar}
              sinPisar={sinPisar}
            />
          }
        />
      ) : null}
    </section>
  );
}
