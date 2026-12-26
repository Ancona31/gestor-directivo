"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useChoque } from "@/componentes/quirofano/useChoque";
import { Alerta, Boton, Hoja, Icono } from "@/componentes/ui";
import {
  claveDe,
  congelar,
  type ClaveDeGuardado,
  type DatoCambiado,
  type Visto,
} from "@/lib/dominio/guardado";
import {
  textosDeMarcados,
  textosDeQuitarServicio,
  textosDeServicio,
  vistoMarcados,
  type ServicioVisto,
} from "@/lib/dominio/quirofano/choque-servicio";
import type {
  ConfiguracionQuirofano,
  UsoServicioHospital,
} from "@/lib/datos/quirofano/configuracion";
import { colorLibre, PALETA_SERVICIOS } from "@/lib/dominio/quirofano/colores";
import { salasDelServicio } from "@/lib/dominio/quirofano/pantalla-configuracion";
import {
  choqueDeAbreviatura,
  gruposDeServicios,
  normalizarAbreviatura,
  PATRON_ABREVIATURA,
  proponerAbreviatura,
  type ServicioHospital,
} from "@/lib/dominio/quirofano/servicios-hospital";
import {
  elegirServiciosHospitalAccion,
  guardarServicioHospitalAccion,
  quitarServicioHospitalAccion,
  usoServicioHospitalAccion,
  type DatosServicioHospital,
} from "@/lib/servidor/quirofano/configuracion";
import { RUTA_QUIROFANO_CONFIGURACION } from "@/lib/navegacion/bloques";
import { conLoMio } from "@/lib/dominio/quirofano/lista-a-medias";
import { SIN_SABER_SI_SE_GUARDO } from "@/lib/dominio/quirofano/sin-respuesta";
import { fallaDeAccionCallada, siFallaLaAccion } from "@/lib/navegacion/acciones";
import { useAviso, useConfiguracion, type DatosAviso } from "./estado";
import { Abreviatura, estiloColor, Pie, Segmentos, Titulo } from "./Piezas";

const sinRespuesta = () => ({
  ok: false as const,
  error: SIN_SABER_SI_SE_GUARDO,
  codigo: null,
});

type Grupo = "operan" | "asisten";

const TEXTO_GRUPO: Record<Grupo, { titulo: string; nota: string; ejemplo: string }> = {
  operan: {
    titulo: "Especialidades que operan",
    nota: "programan cirugías y ocupan salas",
    ejemplo: "Por ejemplo, Cirugía de mano",
  },
  asisten: {
    titulo: "Servicios de apoyo que asisten",
    nota: "van a la junta; no ocupan salas",
    ejemplo: "Por ejemplo, Hemodiálisis",
  },
};

/** El servicio no se quita ni deja de operar: lo usa la plataforma (el anfitrión incluido). */
const fijo = (s: ServicioHospital) => s.usaPlataforma || s.anfitrion;

/**
 * Configuración › Servicios (maqueta `vSvPrimera` y `cfgServicios`): dos grupos, «Especialidades
 * que operan» y «Servicios de apoyo que asisten», como casillas compactas en cuadrícula (no una
 * lista larga). Vienen de fábrica ya marcados.
 *  - Primera vez (al estrenar): se desmarca lo que el hospital no tiene, «Agregar otro» y «Listo».
 *  - Después: tocar una casilla abre a un lado su editor (nombre, abreviatura única de 2 a 4
 *    letras, color de la paleta de 12, opera o solo asiste, y lo que tiene); en pantallas angostas,
 *    en una hoja. Quitar uno con personas, salas o cirugías no se puede (la base dice qué tiene);
 *    el servicio dueño de la plataforma no se quita.
 */
export function ServiciosHospital({
  inicial,
  primeraVez,
}: {
  inicial: ConfiguracionQuirofano;
  primeraVez: boolean;
}) {
  const { config, recargar } = useConfiguracion(inicial);
  const { avisar, aviso } = useAviso();
  const { guardar: sinPisar, tarjeta } = useChoque(config.zona);
  const vista = { config, recargar, avisar, sinPisar };
  return (
    <>
      {aviso}
      {tarjeta}
      {primeraVez ? <PrimeraVez {...vista} /> : <Despues {...vista} />}
    </>
  );
}

interface PropsVista {
  config: ConfiguracionQuirofano;
  recargar: () => Promise<void>;
  avisar: (a: DatosAviso) => void;
  /** Guardar sin pisar lo de otra persona (1377). */
  sinPisar: ReturnType<typeof useChoque>["guardar"];
}

// ── Agregar otro ─────────────────────────────────────────────────────────────

function AgregarOtro({
  grupo,
  servicios,
  alAgregar,
}: {
  grupo: Grupo;
  servicios: readonly ServicioHospital[];
  alAgregar: (id: string, nombre: string) => void;
}) {
  const [abierto, setAbierto] = useState(false);
  const [nombre, setNombre] = useState("");
  const [abrev, setAbrev] = useState("");
  const [tocada, setTocada] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [guardando, setGuardando] = useState(false);
  const clave = useRef<ClaveDeGuardado | null>(null);
  const usadas = servicios.filter((s) => !s.quitado).map((s) => s.abreviatura);
  const sugerida = nombre.trim() ? proponerAbreviatura(nombre, usadas) : "";
  const a = tocada ? normalizarAbreviatura(abrev) : sugerida;

  function cerrar() {
    setAbierto(false);
    setNombre("");
    setAbrev("");
    setTocada(false);
    setError(null);
  }

  async function agregar() {
    const n = nombre.replace(/\s+/g, " ").trim();
    if (!n) return setError("Escribe el nombre del servicio.");
    if (!PATRON_ABREVIATURA.test(a)) return setError("La abreviatura lleva de 2 a 4 letras.");
    const otro = choqueDeAbreviatura(a, servicios);
    if (otro) return setError(`La abreviatura ${a} ya es de ${otro}.`);
    setGuardando(true);
    const datos = { nombre: n, abreviatura: a, opera: grupo === "operan" };
    clave.current = claveDe(clave.current, datos, () => crypto.randomUUID());
    const r = await guardarServicioHospitalAccion(null, datos, null, {
      clave: clave.current.clave,
    }).catch(
      siFallaLaAccion<Awaited<ReturnType<typeof guardarServicioHospitalAccion>>>(sinRespuesta),
    );
    setGuardando(false);
    // Tras un «conflicto» la base rechaza siempre esa clave.
    if (r.ok || r.codigo === "conflicto") clave.current = null;
    if (!r.ok) return setError(r.error);
    alAgregar(r.id, n);
    cerrar();
  }

  if (!abierto)
    return (
      <button type="button" className="cq-casilla cq-casilla-mas" onClick={() => setAbierto(true)}>
        <Icono nombre="mas" tamano={15} grosor={2.6} />
        Agregar otro
      </button>
    );
  return (
    <div
      className="cq-form-sv"
      role="group"
      aria-label={`Agregar otro: ${TEXTO_GRUPO[grupo].titulo}`}
    >
      <input
        className="cq-campo"
        autoFocus
        placeholder={TEXTO_GRUPO[grupo].ejemplo}
        aria-label="Nombre del servicio"
        autoComplete="off"
        maxLength={80}
        value={nombre}
        onChange={(e) => {
          setNombre(e.target.value);
          setError(null);
        }}
        onKeyDown={(e) => e.key === "Enter" && void agregar()}
      />
      <input
        className="cq-campo cq-abrev"
        placeholder="ABR"
        aria-label="Abreviatura (2 a 4 letras)"
        autoComplete="off"
        spellCheck={false}
        maxLength={4}
        aria-invalid={error?.includes("abreviatura") ? true : undefined}
        value={a}
        onChange={(e) => {
          setTocada(true);
          setAbrev(e.target.value);
          setError(null);
        }}
        onKeyDown={(e) => e.key === "Enter" && void agregar()}
      />
      <span className="cq-acciones">
        <Boton variante="plano" tamano="compacto" onClick={cerrar}>
          Cancelar
        </Boton>
        <Boton tamano="compacto" cargando={guardando} onClick={() => void agregar()}>
          Agregar
        </Boton>
      </span>
      <p data-error={error ? "" : undefined} role={error ? "alert" : undefined}>
        {error ??
          (a
            ? `Abreviatura sugerida; la puedes cambiar.${grupo === "operan" ? ` Color: ${PALETA_SERVICIOS[colorLibre(servicios)].nombre.toLowerCase()}, asignado solo.` : " Va en gris, como los de apoyo."}`
            : "Escribe el nombre y te sugerimos la abreviatura.")}
      </p>
    </div>
  );
}

// ── Primera vez ──────────────────────────────────────────────────────────────

function PrimeraVez({ config, recargar, avisar, sinPisar }: PropsVista) {
  const router = useRouter();
  const [marcados, setMarcados] = useState(
    () => new Set(config.servicios.filter((s) => !s.quitado).map((s) => s.id)),
  );
  const [vistos, setVistos] = useState(() => [...marcados]);
  // Los que otra persona agrega mientras se elige salen marcados, como están.
  const nuevos = config.servicios.filter((s) => !s.quitado && !vistos.includes(s.id));
  if (nuevos.length) {
    setVistos([...vistos, ...nuevos.map((s) => s.id)]);
    setMarcados(new Set([...marcados, ...nuevos.map((s) => s.id)]));
  }
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { operan, asisten } = gruposDeServicios(config.servicios);
  const n = (L: ServicioHospital[]) => L.filter((s) => marcados.has(s.id)).length;

  function alternar(s: ServicioHospital) {
    if (fijo(s)) return;
    setError(null);
    setMarcados((m) => {
      const x = new Set(m);
      if (x.has(s.id)) x.delete(s.id);
      else x.add(s.id);
      return x;
    });
  }

  async function listo() {
    setGuardando(true);
    const r = await elegir(sinPisar, config.servicios, vistos, [...marcados]);
    setGuardando(false);
    if (!r.ok && r.choque?.tipo === "cambio") {
      // Se dejó lo de ahora: se ve marcado lo que hay.
      if (r.dejo) {
        const ahora = r.choque.datos[0].ahora as string[];
        setVistos(ahora);
        setMarcados(new Set(ahora));
      }
      return recargar();
    }
    if (!r.ok) return setError(r.error);
    await recargar();
    avisar({
      titulo: `Listo: ${n(operan)} especialidades y ${n(asisten)} servicios de apoyo.`,
      mensaje: "Ya salen en los chips de cada sala, en Salas y horario.",
    });
    router.replace(`${RUTA_QUIROFANO_CONFIGURACION}/servicios`);
  }

  const grupo = (g: Grupo, L: ServicioHospital[]) => (
    <section className="cq-sv-g" aria-label={TEXTO_GRUPO[g].titulo}>
      <div className="cq-sv-gh">
        <h2>{TEXTO_GRUPO[g].titulo}</h2>
        <span>
          {n(L)} de {L.length} · {TEXTO_GRUPO[g].nota}
        </span>
      </div>
      <div className="cq-cuadricula">
        {L.map((s) => {
          const on = marcados.has(s.id);
          return (
            <button
              key={s.id}
              type="button"
              role="checkbox"
              aria-checked={on}
              aria-disabled={fijo(s) ? true : undefined}
              title={fijo(s) ? "Usa la plataforma: siempre va" : undefined}
              className="cq-casilla"
              onClick={() => alternar(s)}
            >
              <span className="cq-palomita" aria-hidden="true">
                {on ? <Icono nombre="cheque" tamano={12} grosor={3} /> : null}
              </span>
              <Abreviatura servicio={s} />
              <span className="nm">{s.nombre}</span>
            </button>
          );
        })}
        <AgregarOtro
          grupo={g}
          servicios={config.servicios}
          alAgregar={(id) => {
            setMarcados((m) => new Set(m).add(id));
            void recargar();
          }}
        />
      </div>
    </section>
  );

  return (
    <div>
      <div className="cq-aviso" data-tono="info" role="status" style={{ marginBottom: 16 }}>
        <span>
          <b>El quirófano de tu hospital ya está listo con lo de fábrica.</b>
          Tres turnos, 45 min de preparación de sala y los festivos del Seguro. Cámbialo cuando
          quieras.
        </span>
      </div>
      <div className="cq-primera-h">
        <h2>Elige los servicios de tu hospital</h2>
        <p>Ya vienen marcados. Desmarca los que tu hospital no tiene y agrega los que falten.</p>
      </div>
      {grupo("operan", operan)}
      {grupo("asisten", asisten)}
      {error ? (
        <p className="cq-error" role="alert">
          {error}
        </p>
      ) : null}
      <div className="cq-barra-listo vidrio vidrio-barra">
        <span>
          <b>{n(operan)}</b> especialidades · <b>{n(asisten)}</b> de apoyo
        </span>
        <Boton cargando={guardando} disabled={!n(operan)} onClick={() => void listo()}>
          Listo
        </Boton>
      </div>
    </div>
  );
}

/**
 * Se manda lo que se veía marcado: la base aplica solo lo que se marcó y desmarcó. Solo choca al repetirlo tras perder la
 * respuesta, si otra persona ya lo regresó (1380).
 */
const elegir = (
  sinPisar: PropsVista["sinPisar"],
  servicios: readonly ServicioHospital[],
  vistos: string[],
  marcados: string[],
) =>
  sinPisar({
    envio: ["marcados", marcados],
    visto: vistoMarcados(vistos),
    lanzar: (visto, clave) =>
      elegirServiciosHospitalAccion(conLoMio(vistos, marcados, visto.marcados), {
        visto,
        clave,
      }).catch(
        siFallaLaAccion<Awaited<ReturnType<typeof elegirServiciosHospitalAccion>>>(sinRespuesta),
      ),
    textos: (c) =>
      textosDeMarcados(c, vistos, marcados, (id) => servicios.find((s) => s.id === id)?.nombre),
  });

// ── Después: cuadrícula con su editor a un lado ──────────────────────────────

function Despues({ config, recargar, avisar, sinPisar }: PropsVista) {
  const vivos = config.servicios.filter((s) => !s.quitado);
  const quitados = config.servicios.filter((s) => s.quitado);
  const { operan, asisten } = gruposDeServicios(vivos);
  const anfitrion = vivos.find((s) => s.anfitrion) ?? vivos[0];
  const [elegido, setElegido] = useState<string | null>(anfitrion?.id ?? null);
  const [hoja, setHoja] = useState(false);
  const envoltura = useRef<HTMLDivElement>(null);
  const actual = vivos.find((s) => s.id === elegido) ?? anfitrion ?? null;

  function tocar(s: ServicioHospital) {
    setElegido(s.id);
    if ((envoltura.current?.clientWidth ?? 1000) < 760) setHoja(true);
  }

  async function marcarDeNuevo(s: ServicioHospital) {
    const ids = vivos.map((x) => x.id);
    const r = await elegir(sinPisar, config.servicios, ids, [...ids, s.id]);
    if (!r.ok && r.choque) return recargar();
    if (!r.ok) return avisar({ titulo: r.error, tono: "rojo" });
    await recargar();
    setElegido(s.id);
    avisar({ titulo: `Se agregó ${s.nombre}.`, mensaje: "Ya sale al elegir servicio." });
  }

  const grupo = (g: Grupo, L: ServicioHospital[]) => (
    <section className="cq-sv-g" aria-label={TEXTO_GRUPO[g].titulo}>
      <div className="cq-sv-gh">
        <h2>{TEXTO_GRUPO[g].titulo}</h2>
        <span>
          {L.length} · {TEXTO_GRUPO[g].nota}
        </span>
      </div>
      <div className="cq-cuadricula">
        {L.map((s) => (
          <button
            key={s.id}
            type="button"
            className="cq-casilla"
            aria-pressed={s.id === actual?.id}
            onClick={() => tocar(s)}
          >
            <Abreviatura servicio={s} />
            <span className="nm">{s.nombre}</span>
          </button>
        ))}
        <AgregarOtro
          grupo={g}
          servicios={config.servicios}
          alAgregar={(id, nombre) => {
            void recargar().then(() => setElegido(id));
            avisar({ titulo: `Se agregó ${nombre}.`, mensaje: "Ya sale al elegir servicio." });
          }}
        />
      </div>
    </section>
  );

  const editor = actual ? (
    <EditorServicio
      key={actual.id}
      servicio={actual}
      config={config}
      recargar={recargar}
      avisar={avisar}
      sinPisar={sinPisar}
      alQuitar={(siguiente) => {
        setHoja(false);
        setElegido(siguiente);
      }}
    />
  ) : null;

  return (
    <div className="cq-sv-envoltura" ref={envoltura}>
      <div className="cq-sv">
        <div>
          {grupo("operan", operan)}
          {grupo("asisten", asisten)}
          {quitados.length ? (
            <details className="cq-disponibles">
              <summary>
                Disponibles para agregar{" "}
                <span className="cq-ab" data-tipo="sin_turno">
                  {quitados.length}
                </span>
              </summary>
              <div className="cq-cuadricula">
                {quitados.map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    className="cq-casilla"
                    role="checkbox"
                    aria-checked={false}
                    aria-label={`Agregar ${s.nombre}`}
                    onClick={() => void marcarDeNuevo(s)}
                  >
                    <span className="cq-palomita" aria-hidden="true" />
                    <Abreviatura servicio={s} />
                    <span className="nm">{s.nombre}</span>
                  </button>
                ))}
              </div>
            </details>
          ) : null}
          <Pie>Lo marcado aquí es lo que sale al elegir servicio en salas y tablero.</Pie>
        </div>
        <aside className="cq-sv-editor" aria-label="Servicio elegido">
          {hoja ? null : editor}
        </aside>
      </div>
      <Hoja abierto={hoja} alCerrar={() => setHoja(false)} titulo={actual?.nombre ?? "Servicio"}>
        {hoja ? editor : null}
      </Hoja>
    </div>
  );
}

const ESCRITOS = ["nombre", "abreviatura"] as const;
type Escrito = (typeof ESCRITOS)[number];
type AMedias = Partial<Record<Escrito, { texto: string; visto: string }>>;

function EditorServicio({
  servicio: s,
  config,
  recargar,
  avisar,
  sinPisar,
  alQuitar,
}: PropsVista & {
  servicio: ServicioHospital;
  alQuitar: (siguiente: string | null) => void;
}) {
  // Lo escrito sin guardar y lo que se veía al empezar: no se pierde aunque el servicio se vuelva a leer.
  const [aMedias, setAMedias] = useState<AMedias>({});
  /** Lo mismo, al momento: mientras se guarda (o se pregunta) se puede seguir escribiendo. */
  const escrito = useRef<AMedias>({});
  const cambiarAMedias = (cambio: AMedias) => {
    escrito.current = { ...escrito.current, ...cambio };
    setAMedias(escrito.current);
  };
  const valor = (k: Escrito) => aMedias[k]?.texto ?? s[k];
  const escribir = (k: Escrito, texto: string) =>
    cambiarAMedias({ [k]: { texto, visto: escrito.current[k]?.visto ?? s[k] } });
  const soltar = (k: Escrito) => cambiarAMedias({ [k]: undefined });
  /** Quedó `que`: sale lo que se había escrito, salvo lo que se haya cambiado mientras tanto. */
  const quedo = (k: Escrito, texto: string | undefined, que: string) => {
    const y = escrito.current[k];
    cambiarAMedias({ [k]: !y || y.texto === texto ? undefined : { ...y, visto: que } });
  };
  /** Los que se terminaron de escribir mientras se guardaba otro dato: se guardan después. */
  const esperan = useRef(new Set<Escrito>());
  const enCurso = useRef(false);
  const [error, setError] = useState<{ campo: "nombre" | "abreviatura"; texto: string } | null>(
    null,
  );
  const [uso, setUso] = useState<UsoServicioHospital | null>(null);
  const [noSe, setNoSe] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const salas = salasDelServicio(config.salas, s.id);

  useEffect(() => {
    let vivo = true;
    void usoServicioHospitalAccion(s.id)
      .catch(fallaDeAccionCallada)
      .then((u) => vivo && setUso(u));
    return () => {
      vivo = false;
    };
  }, [s.id, s.version]);

  /** Lo escrito en ese campo, si cambió y se puede guardar. Si no se puede, dice por qué y sigue escrito. */
  function porGuardar(k: Escrito): string | null {
    const y = escrito.current[k];
    if (!y) return null;
    if (k === "nombre") {
      const n = y.texto.replace(/\s+/g, " ").trim();
      if (n && n !== s.nombre && n !== y.visto) return n;
      soltar(k);
      return null;
    }
    const a = normalizarAbreviatura(y.texto);
    const otro = choqueDeAbreviatura(a, config.servicios, s.id);
    if (a === s.abreviatura || a === y.visto) soltar(k);
    else if (!PATRON_ABREVIATURA.test(a))
      setError({ campo: k, texto: "La abreviatura lleva de 2 a 4 letras." });
    else if (otro) setError({ campo: k, texto: `La abreviatura ${a} ya es de ${otro}.` });
    else return a;
    return null;
  }
  /** Lo escrito en esos campos. */
  function deLoEscrito(campos: Iterable<Escrito>): DatosServicioHospital {
    const d: DatosServicioHospital = {};
    for (const k of campos) {
      const x = porGuardar(k);
      if (x !== null) d[k] = x;
    }
    return d;
  }

  async function guardar(nuevo: DatosServicioHospital) {
    enCurso.current = true;
    setOcupado(true);
    let d = nuevo;
    let textos = escrito.current;
    const dejados: [Escrito, string][] = [];
    const paso = () => ({
      envio: ["servicio", s.id, d],
      lanzar: (visto: Visto<ServicioVisto>, clave: string) =>
        guardarServicioHospitalAccion(s.id, d, null, { visto, clave }).catch(
          siFallaLaAccion<Awaited<ReturnType<typeof guardarServicioHospitalAccion>>>(sinRespuesta),
        ),
      textos: (c: DatoCambiado, visto: Visto<ServicioVisto>) =>
        textosDeServicio(c, d, visto, s.nombre),
    });
    const r = await sinPisar({
      ...paso(),
      visto: congelar<ServicioVisto>({
        color: s.color,
        opera: s.opera,
        // También lo que aún no se manda: si se deja un dato, se guarda lo demás que esté escrito.
        ...Object.fromEntries(ESCRITOS.map((k) => [k, escrito.current[k]?.visto ?? s[k]])),
      }),
      alDejar: ({ dato, ahora }) => {
        const campo = ESCRITOS.find((k) => k === dato);
        if (campo) {
          // Se ve lo de la otra persona mientras llega la relectura.
          const texto = String(ahora ?? "");
          dejados.push([campo, texto]);
          cambiarAMedias({ [campo]: { texto, visto: texto } });
        }
        const { [dato as keyof DatosServicioHospital]: _dejado, ...resto } = d;
        void _dejado;
        const demas = ESCRITOS.filter((k) => !dejados.some(([x]) => x === k));
        d = { ...resto, ...deLoEscrito(demas) };
        textos = escrito.current;
        return Object.keys(d).length ? paso() : null;
      },
    });
    const campos = ESCRITOS.filter((k) => k in d);
    if (r.ok) setError((e) => (e && !campos.includes(e.campo) ? e : null));
    else if (!r.choque) {
      const campo = campos.at(-1);
      if (campo) setError({ campo, texto: r.error });
      else avisar({ titulo: r.error, tono: "rojo" });
      // Si solo se perdió la respuesta, lo escrito sigue para repetirlo.
      if (campo === "nombre" && r.codigo) soltar(campo);
    }
    await recargar();
    for (const [k, texto] of dejados) quedo(k, texto, texto);
    if (r.ok) for (const k of campos) quedo(k, textos[k]?.texto, String(d[k]));
    enCurso.current = false;
    setOcupado(false);
    // Cerró la tarjeta (la X): no se guarda nada y lo escrito sigue.
    if (!r.ok && r.choque && !r.dejo) return;
    const siguen = deLoEscrito(esperan.current);
    esperan.current.clear();
    if (Object.keys(siguen).length) await guardar(siguen);
  }

  function alSalir(k: Escrito) {
    if (enCurso.current) return void esperan.current.add(k);
    if (k === "abreviatura") setError(null);
    const d = deLoEscrito([k]);
    if (Object.keys(d).length) void guardar(d);
  }

  async function quitar() {
    const u = await usoServicioHospitalAccion(s.id);
    if (u && !u.sePuedeQuitar) return setNoSe(u.porque ?? "Tiene personas, salas o cirugías.");
    setOcupado(true);
    const r = await sinPisar({
      envio: ["quitar-servicio", s.id, s.version],
      visto: congelar({ quitado: false }),
      lanzar: (_visto, clave) =>
        quitarServicioHospitalAccion(s.id, clave).catch(
          siFallaLaAccion<Awaited<ReturnType<typeof quitarServicioHospitalAccion>>>(sinRespuesta),
        ),
      textos: () => textosDeQuitarServicio(s.nombre),
    });
    if (!r.ok) {
      setOcupado(false);
      return r.choque ? recargar() : setNoSe(r.error);
    }
    const vivos = config.servicios.filter((x) => !x.quitado);
    const i = vivos.findIndex((x) => x.id === s.id);
    alQuitar((vivos[i + 1] ?? vivos[i - 1])?.id ?? null);
    await recargar();
    avisar({
      titulo: `Se quitó ${s.nombre}.`,
      mensaje: "Quedó en «Disponibles para agregar».",
      // Si otra persona ya lo había quitado, no hay nada que deshacer.
      deshacer: r.cambio
        ? async () => {
            const ids = vivos.map((x) => x.id);
            const sinEl = ids.filter((x) => x !== s.id);
            const d = await elegir(sinPisar, config.servicios, sinEl, ids);
            if (!d.ok && !d.choque) avisar({ titulo: d.error, tono: "rojo" });
            await recargar();
          }
        : undefined,
    });
  }

  const err = (c: "nombre" | "abreviatura") => (error?.campo === c ? error.texto : null);
  return (
    <div>
      <div className="cq-sv-editor-h">
        <Abreviatura servicio={s} />
        <div style={{ minWidth: 0 }}>
          <h2>{s.nombre}</h2>
          <p>
            {s.opera ? "Opera" : "Solo asiste"}
            {s.anfitrion
              ? " · dueño de la plataforma"
              : s.usaPlataforma
                ? " · usa la plataforma"
                : ""}
            {s.deFabrica ? "" : " · agregado por el hospital"}
          </p>
        </div>
      </div>
      <Titulo>Datos</Titulo>
      <div className="cq-grupo">
        <label className="cq-fila">
          <span className="cq-k">Nombre</span>
          <input
            className="cq-campo"
            style={{ flex: "1 1 60%" }}
            value={valor("nombre")}
            maxLength={80}
            autoComplete="off"
            aria-invalid={err("nombre") ? true : undefined}
            onChange={(e) => escribir("nombre", e.target.value)}
            onBlur={() => alSalir("nombre")}
            onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
          />
        </label>
        <label className="cq-fila">
          <span className="cq-k">
            Abreviatura
            <small>Única, de 2 a 4 letras</small>
          </span>
          <input
            className="cq-campo cq-abrev"
            style={{ width: 84 }}
            value={valor("abreviatura")}
            maxLength={4}
            autoComplete="off"
            spellCheck={false}
            aria-invalid={err("abreviatura") ? true : undefined}
            aria-describedby={err("abreviatura") ? "cq-abrev-error" : undefined}
            onChange={(e) => {
              escribir("abreviatura", e.target.value);
              setError(null);
            }}
            onBlur={() => alSalir("abreviatura")}
            onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
          />
        </label>
      </div>
      {error ? (
        <p className="cq-error" role="alert" id="cq-abrev-error">
          <Icono nombre="atencion" tamano={15} />
          {error.texto}
        </p>
      ) : null}

      <Titulo>Color</Titulo>
      {s.opera ? (
        <div className="cq-grupo">
          <div className="cq-paleta" role="radiogroup" aria-label={`Color de ${s.nombre}`}>
            {PALETA_SERVICIOS.map((c, i) => (
              <button
                key={c.nombre}
                type="button"
                role="radio"
                aria-checked={s.color === i}
                aria-label={c.nombre}
                title={c.nombre}
                className="cq-muestra"
                style={estiloColor(i)}
                disabled={ocupado}
                onClick={() => s.color !== i && void guardar({ color: i })}
              >
                {s.color === i ? <Icono nombre="cheque" tamano={14} grosor={3} /> : null}
              </button>
            ))}
          </div>
        </div>
      ) : (
        <div className="cq-grupo">
          <div className="cq-fila">
            <span className="cq-k">
              Gris
              <small>Los servicios de apoyo van en gris: no ocupan salas.</small>
            </span>
          </div>
        </div>
      )}

      <Titulo>¿Opera o solo asiste?</Titulo>
      <div className="cq-grupo">
        <div className="cq-fila">
          <span className="cq-k">
            {s.opera ? "Programa cirugías y ocupa salas" : "Va a la junta; no ocupa salas"}
            {fijo(s) ? <small>Usa la plataforma: siempre opera.</small> : null}
          </span>
          <Segmentos
            etiqueta="Opera o solo asiste"
            opciones={[
              { valor: "opera", texto: "Opera" },
              { valor: "asiste", texto: "Solo asiste" },
            ]}
            valor={s.opera ? "opera" : "asiste"}
            deshabilitado={fijo(s) || ocupado}
            alCambiar={(v) => void guardar({ opera: v === "opera" })}
          />
        </div>
      </div>

      <Titulo>Lo que tiene</Titulo>
      <div className="cq-grupo">
        <div className="cq-fila">
          <span className="cq-k">Personas</span>
          <span className="num">{uso ? uso.personas : "…"}</span>
        </div>
        <div className="cq-fila">
          <span className="cq-k">
            Salas
            {salas.length ? <small>{salas.map((x) => x.nombre).join(", ")}</small> : null}
          </span>
          <span className="num">{salas.length}</span>
        </div>
        <div className="cq-fila">
          <span className="cq-k">Cirugías programadas</span>
          <span className="num">{uso ? uso.cirugias : "…"}</span>
        </div>
      </div>

      <div className="cq-quitar">
        <Boton
          variante="peligro"
          tamano="compacto"
          disabled={fijo(s) || ocupado}
          onClick={() => void quitar()}
        >
          Quitar {s.nombre}
        </Boton>
        <p>
          {s.anfitrion
            ? "Es el servicio dueño de la plataforma: no se puede quitar."
            : s.usaPlataforma
              ? "Usa la plataforma: no se puede quitar."
              : "Con personas, salas o cirugías no se puede quitar."}
        </p>
      </div>
      <Alerta
        abierto={noSe !== null}
        alCerrar={() => setNoSe(null)}
        icono="atencion"
        tonoIcono="rojo"
        titulo="No se puede quitar"
        mensaje={noSe}
        acciones={[{ etiqueta: "Entendido", estilo: "cancelar", alElegir: () => setNoSe(null) }]}
      />
    </div>
  );
}
