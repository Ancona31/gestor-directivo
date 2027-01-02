"use client";

import { useEffect, useState } from "react";
import { Aviso, Boton, ChoqueDeGuardado, Icono } from "@/componentes/ui";
import { ElegirFotoOPdf } from "@/componentes/fotos/ElegirFotoOPdf";
import { RecorteDocumento } from "@/componentes/fotos/RecorteDocumento";
import "@/componentes/quirofano/formulario/formulario.css";
import type { ArchivoDeSolicitud } from "@/lib/datos/quirofano/solicitud-externa";
import {
  clavesDeGuardado,
  congelar,
  quienYCuando,
  type Choque,
  type Visto,
} from "@/lib/dominio/guardado";
import {
  esActiva,
  protocoloDe,
  type PuntoVisto,
  type SolicitudServicio,
} from "@/lib/dominio/quirofano/concentrado";
import { diasEntre, fechaDiaMes, mayuscula, sumarDias } from "@/lib/dominio/quirofano/dia";
import {
  notaDeFalta,
  porActualizar,
  problemaDeRenovacion,
} from "@/lib/dominio/quirofano/mis-solicitudes";
import { modoDeRecorteQuirofano, TITULO_RECORTE } from "@/lib/dominio/quirofano/recorte-fotos";
import { SIN_SABER_SI_SE_GUARDO } from "@/lib/dominio/quirofano/sin-respuesta";
import { ARCHIVOS_POR_PUNTO, MENSAJE_ARCHIVOS } from "@/lib/dominio/quirofano/solicitud-externa";
import {
  AVISO_VENCE_DIAS,
  NOMBRE_PUNTO,
  nombresDePuntos,
  PUNTOS_PROTOCOLO,
  venceEl,
  type PuntoProtocolo,
  type VigenciasMeses,
} from "@/lib/dominio/quirofano/vigencias";
import { siFallaLaAccion } from "@/lib/navegacion/acciones";
import {
  abrirArchivoExterna,
  archivosDeSolicitudAccion,
  renovarEstudiosExterna,
} from "@/lib/servidor/quirofano/solicitud-externa";
import {
  archivoRecortado,
  elegido,
  esArchivoAdmitido,
  subirArchivoDePunto,
  type ArchivoElegido,
} from "./archivos";
import "./estudios.css";
import { sinCambiarLoVisto, soloLeer } from "@/lib/navegacion/fila";

type PorPunto<T> = Partial<Record<PuntoProtocolo, T>>;

/** Lo que se está poniendo en un estudio abierto. */
interface Borrador {
  fecha: string;
  archivo: ArchivoElegido | null;
  /** La fecha que tenía al abrirlo. */
  visto: Visto<{ fecha: string }>;
}

const minus = (p: PuntoProtocolo) => NOMBRE_PUNTO[p].toLowerCase();
const sin = <T,>(x: PorPunto<T>, puntos: readonly PuntoProtocolo[]): PorPunto<T> =>
  Object.fromEntries(Object.entries(x).filter(([p]) => !puntos.includes(p as PuntoProtocolo)));

/**
 * Actualizar los estudios de una solicitud viva (Ángel, 26-dic; maqueta solicitudes-estudios; 1416):
 * uno o varios de una vez, con su archivo si se tiene. Lo usan quien la mandó («Mis solicitudes») y
 * la jefatura («Solicitudes»). A quien la mandó se le abren solos los que faltan o ya no valen.
 *
 * Primero se guarda la fecha y luego se sube el archivo: si el archivo falla, la fecha ya quedó.
 */
export function useEstudios(
  s: SolicitudServicio,
  {
    hoy,
    zona,
    vigencias,
    jefatura = false,
  }: { hoy: string; zona: string; vigencias: VigenciasMeses; jefatura?: boolean },
) {
  const activa = esActiva(s);
  const piso = s.estudios?.piso ?? null;
  const puntos = protocoloDe(s, hoy).puntos;
  const vistoDe = (p: PuntoProtocolo) => congelar({ fecha: s.protocolo[p].fecha });
  const vacio = (p: PuntoProtocolo): Borrador => ({ fecha: "", archivo: null, visto: vistoDe(p) });

  const [b, setB] = useState<PorPunto<Borrador>>(() =>
    jefatura
      ? {}
      : Object.fromEntries(porActualizar(s, hoy).map(({ punto }) => [punto, vacio(punto)])),
  );
  const [claves] = useState(() => clavesDeGuardado());
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [choque, setChoque] = useState<Choque | null>(null);
  /** Otra persona ya había puesto una fecha más nueva que la mía. */
  const [adelantado, setAdelantado] = useState<{ punto: PuntoProtocolo; fecha: string } | null>(
    null,
  );
  const [listo, setListo] = useState<{
    puntos: PuntoProtocolo[];
    faltan: PuntoProtocolo[];
    avisada: boolean;
  } | null>(null);
  const [subiendo, setSubiendo] = useState<PuntoProtocolo[]>([]);
  const [sinSubir, setSinSubir] = useState<PorPunto<{ archivo: ArchivoElegido; error: string }>>(
    {},
  );
  const [archivos, setArchivos] = useState<ArchivoDeSolicitud[] | null>(null);
  const [recarga, setRecarga] = useState(0);

  const pedirArchivos = activa && !piso;
  useEffect(() => {
    if (!pedirArchivos) return;
    let vigente = true;
    soloLeer(archivosDeSolicitudAccion, s.solicitudId)
      .catch(siFallaLaAccion(() => null))
      .then((r) => {
        if (vigente && r?.ok) setArchivos(r.valor.filter((a) => !a.anulado));
        else if (vigente) setError("No se pudieron leer los archivos.");
      });
    return () => {
      vigente = false;
    };
  }, [s.solicitudId, s.archivos, recarga, pedirArchivos]);

  const fechaDe = (p: PuntoProtocolo) => s.protocolo[p].fecha;
  const falta = (p: PuntoProtocolo) => !!s.estudios?.faltan.includes(p);
  const archivosDe = (p: PuntoProtocolo, anterior: boolean) =>
    (archivos ?? []).filter((a) => a.punto === p && a.anterior === anterior);
  const problema = (p: PuntoProtocolo): string | null => {
    const x = b[p];
    if (!x?.fecha) return null;
    const mal = problemaDeRenovacion(p, x.fecha, fechaDe(p), hoy, vigencias, falta(p));
    if (mal) return mal;
    if (x.fecha !== fechaDe(p)) return null;
    if (!x.archivo) return "Es la fecha que ya tiene.";
    return archivosDe(p, false).length >= ARCHIVOS_POR_PUNTO
      ? `Ya hay ${ARCHIVOS_POR_PUNTO} archivos de esa fecha.`
      : null;
  };
  // Si otra persona ya lo actualizó y aquí no se había puesto nada, se ve cerrado con lo nuevo.
  const abierto = (p: PuntoProtocolo) => {
    const x = b[p];
    return !!x && !piso && (!!x.fecha || !!x.archivo || x.visto.fecha === fechaDe(p));
  };
  const puestos = PUNTOS_PROTOCOLO.filter((p) => abierto(p) && (b[p]!.fecha || b[p]!.archivo));

  async function subir(p: PuntoProtocolo, archivo: ArchivoElegido) {
    setSubiendo((l) => [...l, p]);
    setSinSubir((x) => sin(x, [p]));
    const e = await subirArchivoDePunto(s.solicitudId, p, archivo.pdf);
    setSubiendo((l) => l.filter((x) => x !== p));
    if (e) setSinSubir((x) => ({ ...x, [p]: { archivo, error: e } }));
    else setRecarga((n) => n + 1);
  }

  /** Con `vistos`, tras «Poner lo mío»: lo que se acaba de enseñar es lo visto. */
  async function guardar(vistos: PorPunto<Visto<{ fecha: string }>> = {}) {
    if (guardando || !puestos.length) return;
    setGuardando(true);
    setError(null);
    setAdelantado(null);
    setListo(null);
    const fechas = Object.fromEntries(puestos.map((p) => [p, b[p]!.fecha]));
    const visto = Object.fromEntries(puestos.map((p) => [p, (vistos[p] ?? b[p]!.visto).fecha]));
    const r = await renovarEstudiosExterna(s.cirugiaId, {
      fechas,
      visto,
      clave: claves.clave([s.cirugiaId, fechas]),
    }).catch(siFallaLaAccion(() => ({ ok: false as const, error: SIN_SABER_SI_SE_GUARDO })));
    setGuardando(false);
    if (!r.ok) {
      const suyo = "choque" in r && r.choque?.tipo === "cambio" ? r.choque.datos[0] : null;
      if (!suyo) setError(r.error);
      else if (String(suyo.ahora) > b[suyo.dato as PuntoProtocolo]!.fecha) {
        // La de la otra persona es más nueva: la mía ya no se puede poner.
        const p = suyo.dato as PuntoProtocolo;
        setB((x) => sin(x, [p]));
        setAdelantado({ punto: p, fecha: String(suyo.ahora) });
      } else setChoque((r as { choque: Choque }).choque);
      return;
    }
    claves.soltar();
    setListo({ puntos: puestos, faltan: r.faltan, avisada: r.avisada });
    setRecarga((n) => n + 1);
    setB((x) => sin(x, puestos));
    for (const p of puestos) {
      const archivo = b[p]!.archivo;
      if (archivo) void subir(p, archivo);
    }
  }

  const cambiar = (p: PuntoProtocolo, c: Partial<Borrador>) => {
    setError(null);
    setB((x) => ({ ...x, [p]: { ...(x[p] ?? vacio(p)), ...c } }));
  };

  return {
    s,
    hoy,
    zona,
    vigencias,
    jefatura,
    activa,
    piso,
    puntos,
    b,
    cambiar,
    abrir: (p: PuntoProtocolo) => setB((x) => ({ ...x, [p]: vacio(p) })),
    cerrar: (p: PuntoProtocolo) => setB((x) => sin(x, [p])),
    abierto,
    puestos,
    problema,
    guardar,
    guardando,
    error,
    choque,
    /** El primer dato que chocó; si hay otro, chocará al volver a guardar. */
    dejarLoSuyo: () => {
      if (choque?.tipo === "cambio") setB((x) => sin(x, [choque.datos[0].dato as PuntoProtocolo]));
      setChoque(null);
      setRecarga((n) => n + 1);
    },
    ponerLoMio: () => {
      if (choque?.tipo !== "cambio") return;
      const p = choque.datos[0].dato as PuntoProtocolo;
      const visto = congelar({ fecha: String(choque.datos[0].ahora) });
      claves.soltar(choque);
      setB((x) => (x[p] ? { ...x, [p]: { ...x[p], visto } } : x));
      setChoque(null);
      void guardar({ [p]: visto });
    },
    cerrarChoque: () => setChoque(null),
    adelantado,
    listo,
    archivosDe,
    subiendo,
    sinSubir,
    subirOtraVez: (p: PuntoProtocolo) => {
      const x = sinSubir[p];
      if (x) void subir(p, x.archivo);
    },
    dejarSinArchivo: (p: PuntoProtocolo) => setSinSubir((x) => sin(x, [p])),
    hayAlgo: activa && PUNTOS_PROTOCOLO.some(abierto),
  };
}

type E = ReturnType<typeof useEstudios>;

/** Los tres estudios, cada uno con «Actualizar». */
export function Estudios({ e }: { e: E }) {
  const [recortar, setRecortar] = useState<{ punto: PuntoProtocolo; original: File } | null>(null);
  const [malo, setMalo] = useState(false);
  const elegir = (punto: PuntoProtocolo, f: File) => {
    setMalo(!esArchivoAdmitido(f));
    if (!esArchivoAdmitido(f)) return;
    // Como en Piso: la foto pasa por el recorte; el PDF, directo.
    if (f.type.startsWith("image/")) setRecortar({ punto, original: f });
    else e.cambiar(punto, { archivo: elegido(f.name, f) });
  };
  const dato = e.choque?.tipo === "cambio" ? e.choque.datos[0] : null;
  const punto = dato?.dato as PuntoProtocolo | undefined;
  const mia = punto ? (e.b[punto]?.fecha ?? "") : "";
  const suya = String(dato?.ahora ?? "");
  const conFecha = (f: string) => (f ? fechaDiaMes(f) : "");
  return (
    <>
      <ul role="list" className="me-lista" data-estudios="">
        {e.puntos.map((x) =>
          e.abierto(x.punto) ? (
            <Abierto key={x.punto} e={e} x={x} alElegir={(f) => elegir(x.punto, f)} />
          ) : (
            <Cerrado key={x.punto} e={e} x={x} />
          ),
        )}
      </ul>
      {malo || e.error ? (
        <Aviso tono="error" anunciar="urgente">
          {malo ? "Sube un PDF o una imagen." : e.error}
        </Aviso>
      ) : null}
      {e.adelantado ? (
        <Aviso tono="info" anunciar="cortes">
          Ya habían puesto una fecha más nueva de {minus(e.adelantado.punto)}:{" "}
          {fechaDiaMes(e.adelantado.fecha)}. Se quedó esa.
          {e.puestos.length ? " Falta guardar lo demás." : null}
        </Aviso>
      ) : null}
      <RecorteDocumento
        foto={recortar?.original ?? null}
        titulo={recortar ? TITULO_RECORTE[recortar.punto] : undefined}
        modoInicial={recortar ? modoDeRecorteQuirofano(recortar.punto) : undefined}
        ladoSalida={2000}
        alUsar={(recortada) => {
          setRecortar(null);
          if (recortar)
            e.cambiar(recortar.punto, {
              archivo: elegido(
                recortar.original.name,
                archivoRecortado(recortada, recortar.original.name),
              ),
            });
        }}
        alCancelar={() => setRecortar(null)}
      />
      <ChoqueDeGuardado
        choque={e.choque}
        alCerrar={e.cerrarChoque}
        modo="elegir"
        titulo="Ya pusieron otra fecha"
        descripcion={punto ? NOMBRE_PUNTO[punto] : undefined}
        zona={e.zona}
        escribir={(_d, v) => conFecha(String(v ?? ""))}
        tuyo={conFecha(mia)}
        alAbrir={punto && e.b[punto] ? `Al abrir decía ${conFecha(e.b[punto].visto.fecha)}` : ""}
        textoDejar={`Dejar ${conFecha(suya)}`}
        textoPoner={`Poner ${conFecha(mia)}`}
        alDejar={e.dejarLoSuyo}
        alPoner={e.ponerLoMio}
        guardando={e.guardando}
      />
    </>
  );
}

type Tono = "rojo" | "naranja" | "ok";

function estadoDe(e: E, x: PuntoVisto): { texto: string; tono: Tono } {
  const dias = diasEntre(e.hoy, x.vence);
  if (x.falta) return { texto: "Falta el nuevo", tono: "rojo" };
  if (dias <= 0) return { texto: `Venció el ${fechaDiaMes(x.vence)}`, tono: "rojo" };
  if (x.antesDeLaCirugia)
    return { texto: `Vence el ${fechaDiaMes(x.vence)}, antes de la cirugía`, tono: "rojo" };
  if (dias <= AVISO_VENCE_DIAS)
    return { texto: `Vence en ${dias} ${dias === 1 ? "día" : "días"}`, tono: "naranja" };
  return { texto: `Vigente hasta el ${fechaDiaMes(x.vence)}`, tono: "ok" };
}

/** Sale sola: puesta con una fecha que vale; vacía sin fecha, o con una vencida o futura. */
function Palomita({ puesta }: { puesta: boolean }) {
  return (
    <span className="me-pal" data-puesta={puesta ? "" : undefined}>
      {puesta ? (
        <svg
          viewBox="0 0 16 16"
          width="14"
          height="14"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.4"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M3.5 8.5l3 3 6-7" />
        </svg>
      ) : null}
      <span className="sr-only">{puesta ? "Puesto" : "Sin poner"}</span>
    </span>
  );
}

function Archivos({ e, punto }: { e: E; punto: PuntoProtocolo }) {
  const [abierto, setAbierto] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const actuales = e.archivosDe(punto, false);
  const anteriores = e.archivosDe(punto, true);
  if (!actuales.length && !anteriores.length) return null;
  async function ver(id: string) {
    const r = await sinCambiarLoVisto(abrirArchivoExterna, id).catch(siFallaLaAccion(() => null));
    if (r?.ok) window.open(r.valor.url, "_blank", "noopener,noreferrer");
    setError(r?.ok ? null : (r?.error ?? "No se pudo abrir el archivo."));
  }
  const botones = (l: ArchivoDeSolicitud[]) =>
    l.map((a, i) => (
      <button
        key={a.archivoId}
        type="button"
        className="me-ver"
        aria-label={`Ver archivo ${i + 1} de ${minus(punto)}, del ${fechaDiaMes(a.fecha)}`}
        onClick={() => void ver(a.archivoId)}
      >
        <Icono nombre="documento" tamano={14} />
        Ver{l.length > 1 ? ` ${i + 1}` : ""}
      </button>
    ));
  const fechas = [...new Set(anteriores.map((a) => a.fecha))].sort().reverse();
  return (
    <span className="me-archivos" data-archivos-punto={punto}>
      {botones(actuales)}
      {anteriores.length ? (
        <button
          type="button"
          className="me-ver"
          aria-expanded={abierto}
          onClick={() => setAbierto(!abierto)}
        >
          Anteriores ({anteriores.length})
        </button>
      ) : null}
      {abierto
        ? fechas.map((f) => (
            <span key={f} className="me-ant" data-anteriores={f}>
              Del {fechaDiaMes(f)} {botones(anteriores.filter((a) => a.fecha === f))}
            </span>
          ))
        : null}
      {error ? (
        <span className="me-ant" role="alert">
          {error}
        </span>
      ) : null}
    </span>
  );
}

function Cerrado({ e, x }: { e: E; x: PuntoVisto }) {
  const { punto } = x;
  const s = estadoDe(e, x);
  const falla = e.sinSubir[punto];
  const por = e.s.estudios?.por[punto];
  const enPiso = e.piso?.[punto];
  return (
    <li className="me-fila" data-estudio={punto}>
      <div className="me-l1">
        <Palomita puesta={e.piso ? !!enPiso : s.tono !== "rojo"} />
        <span className="me-tx">
          <b>{NOMBRE_PUNTO[punto]}</b>
          {e.piso ? (
            <span className="me-est">
              {enPiso ? `Del ${fechaDiaMes(enPiso)}` : "Aún no está en Piso"}
            </span>
          ) : (
            <>
              <span className="me-est" data-tono={s.tono}>
                {s.texto}
              </span>
              <span className="me-dato">Del {fechaDiaMes(x.fecha)}</span>
              {por ? (
                <span className="me-dato" data-quien="">
                  Actualizó: {quienYCuando(quien(por), e.zona) || por.nombre}
                </span>
              ) : null}
            </>
          )}
        </span>
        {e.piso ? null : (
          <Boton
            tamano="compacto"
            variante="tintado"
            className="me-act"
            aria-label={`Actualizar ${minus(punto)}`}
            data-actualizar={punto}
            onClick={() => e.abrir(punto)}
          >
            Actualizar
          </Boton>
        )}
      </div>
      {e.piso ? null : <Archivos e={e} punto={punto} />}
      {e.subiendo.includes(punto) ? (
        <p className="me-dato" role="status">
          Subiendo el archivo…
        </p>
      ) : null}
      {falla ? (
        <div className="me-falla" role="alert">
          <span>
            La fecha se guardó. <b>{falla.archivo.nombre}</b> no se subió. {falla.error}
          </span>
          <span className="me-falla-b">
            <Boton tamano="compacto" className="me-act" onClick={() => e.subirOtraVez(punto)}>
              Subir otra vez
            </Boton>
            <Boton
              tamano="compacto"
              variante="plano"
              className="me-act"
              onClick={() => e.dejarSinArchivo(punto)}
            >
              Dejarlo sin archivo
            </Boton>
          </span>
        </div>
      ) : null}
    </li>
  );
}

const quien = (por: { nombre: string; en: string }) => ({
  por: { nombre: por.nombre, tipo: null, grado: null, tu: false },
  en: por.en,
});

function Abierto({ e, x, alElegir }: { e: E; x: PuntoVisto; alElegir: (f: File) => void }) {
  const { punto } = x;
  const v = e.b[punto]!;
  const s = estadoDe(e, x);
  const urge = s.tono === "rojo";
  const problema = e.problema(punto);
  const pideFecha = !!v.archivo && !v.fecha;
  const vale = !!v.fecha && !problema;
  const ayer = sumarDias(e.hoy, -1);
  const otra = !!v.fecha && ![e.hoy, ayer, x.fecha].includes(v.fecha);
  const poner = (fecha: string) => e.cambiar(punto, { fecha: v.fecha === fecha ? "" : fecha });
  const chip = (texto: string, fecha: string) => (
    <button
      type="button"
      className="qf-chip"
      aria-pressed={v.fecha === fecha}
      onClick={() => poner(fecha)}
    >
      {texto}
    </button>
  );
  const mal = problema || pideFecha ? "" : undefined;
  return (
    <li className="me-fila" data-estudio={punto} data-abierto="" data-falta={mal}>
      <div className="me-l1">
        <Palomita puesta={vale} />
        <span className="me-tx">
          <b>{NOMBRE_PUNTO[punto]}</b>
          <span className="me-est" data-tono={vale ? "ok" : s.tono}>
            {vale
              ? `Vigente hasta el ${fechaDiaMes(venceEl(v.fecha, e.vigencias[punto]))}`
              : s.texto}
          </span>
        </span>
        {urge && !e.jefatura ? null : (
          <button
            type="button"
            className="me-x"
            aria-label={`No actualizar ${minus(punto)}`}
            onClick={() => e.cerrar(punto)}
          >
            <Icono nombre="cruz" tamano={13} grosor={2.6} />
          </button>
        )}
      </div>
      <p className="me-preg" data-problema={mal} aria-live="polite">
        {problema ?? (pideFecha ? "¿De qué fecha es el archivo?" : "¿De cuándo es el nuevo?")}
      </p>
      <div className="me-chips" role="group" aria-label={`Fecha de ${minus(punto)}`}>
        {chip("Hoy", e.hoy)}
        {chip("Ayer", ayer)}
        <label className="qf-chip" data-elegida={otra ? "" : undefined}>
          <span aria-hidden="true">{otra ? fechaDiaMes(v.fecha) : "Otra fecha"}</span>
          <input
            type="date"
            value={v.fecha}
            max={e.hoy}
            min={x.fecha}
            aria-label={`Fecha de ${minus(punto)}`}
            aria-invalid={problema ? true : undefined}
            data-fecha={punto}
            // Con ratón, tocar el texto de un campo de fecha no abre el calendario: se pide.
            onClick={(ev) => {
              try {
                ev.currentTarget.showPicker?.();
              } catch {
                /* El navegador ya lo abrió o no lo permite: se escribe. */
              }
            }}
            onChange={(ev) => e.cambiar(punto, { fecha: ev.target.value })}
          />
        </label>
        {urge || !v.archivo ? null : chip("La misma", x.fecha)}
      </div>
      {v.archivo ? (
        <div className="me-arch">
          <Icono nombre="documento" tamano={17} />
          <span>{v.archivo.nombre}</span>
          <button
            type="button"
            className="me-x"
            aria-label={`Quitar ${v.archivo.nombre}`}
            onClick={() => e.cambiar(punto, { archivo: null })}
          >
            <Icono nombre="cruz" tamano={12} grosor={2.6} />
          </button>
        </div>
      ) : (
        <div className="me-sub">
          <span>Archivo, si lo tienes</span>
          <ElegirFotoOPdf
            etiqueta={`Subir ${minus(punto)}`}
            className="me-elegir"
            data-subir={punto}
            alElegir={([f]) => f && alElegir(f)}
          />
        </div>
      )}
    </li>
  );
}

/** «Guardar» o «Guardar los 2»; si falta una fecha, lo dice. */
export function BarraGuardar({ e }: { e: E }) {
  const n = e.puestos.length;
  const sinFecha = e.puestos.filter((p) => !e.b[p]!.fecha);
  const mal = e.puestos.filter((p) => e.problema(p));
  const pide = sinFecha.length
    ? `Falta la fecha de ${nombresDePuntos(sinFecha)}.`
    : mal.length
      ? `Revisa la fecha de ${nombresDePuntos(mal)}.`
      : null;
  return (
    <div className="me-barra" data-barra="">
      {pide ? <p role="status">{pide}</p> : null}
      <Boton
        ancho="completo"
        forma="redondeada"
        disabled={!n || !!pide}
        cargando={e.guardando}
        textoCargando="Guardando…"
        onClick={() => void e.guardar()}
        data-guardar=""
      >
        {n > 1 ? `Guardar los ${n}` : "Guardar"}
      </Boton>
    </div>
  );
}

/** Lo que pasó al guardar. */
export function AvisoEstudios({ e }: { e: E }) {
  if (!e.listo) return null;
  const { puntos, faltan, avisada } = e.listo;
  const suspendida = e.s.estado === "suspendida";
  if (suspendida && faltan.length)
    return (
      <Aviso tono="atencion" titulo={`Todavía falta ${nombresDePuntos(faltan)}`} anunciar="cortes">
        {e.jefatura ? null : "Se avisará a la jefatura cuando esté todo."}
      </Aviso>
    );
  // A la jefatura no se le avisa de lo que ella misma completó.
  if (avisada || (suspendida && e.jefatura))
    return notaDeFalta(e.s) ? (
      <Aviso tono="exito" titulo="Estudios al día" anunciar="cortes">
        {e.jefatura ? "Falta lo que se anotó al suspenderla." : "Se avisó a la jefatura."}
      </Aviso>
    ) : (
      <Aviso tono="exito" titulo="Ya no falta nada" anunciar="cortes">
        {e.jefatura ? "Ya se puede reprogramar." : "Se avisó a la jefatura para que la reprograme."}
      </Aviso>
    );
  const varios = puntos.length > 1 || puntos[0] === "laboratorios";
  return (
    <Aviso
      tono="exito"
      titulo={`${mayuscula(nombresDePuntos(puntos))}: ${varios ? "actualizados" : "actualizada"}`}
      anunciar="cortes"
    >
      {e.s.estado === "programada"
        ? "Conserva su fecha de cirugía."
        : e.s.estado === "en_cola"
          ? "Sigue en el mismo lugar de la cola."
          : null}
    </Aviso>
  );
}

/** Arriba del detalle de quien la mandó, en la computadora y en el teléfono. */
export function PanelEstudios({ e }: { e: E }) {
  const nota = notaDeFalta(e.s);
  const urgen = e.puntos.some((x) => x.estado === "vencido");
  const pidieron = e.puntos.some((x) => x.falta);
  const cama = e.piso?.cama;
  return (
    <section className="me-panel" aria-label="Estudios">
      <AvisoEstudios e={e} />
      <div>
        <h3 className="me-h">{urgen || nota ? "Necesita algo de ti" : "Estudios"}</h3>
        {e.piso ? (
          <p className="me-sub2">
            {cama ? `Está en la cama ${cama}.` : "Está internado."} Se leen de Piso: aquí no
            captures nada.
          </p>
        ) : pidieron ? (
          <p className="me-sub2">La suspendieron porque falta esto.</p>
        ) : urgen ? (
          <p className="me-sub2">Pon la fecha nueva y guarda.</p>
        ) : null}
        {nota ? (
          <p className="me-sub2" data-nota-falta="">
            Falta: {nota}
          </p>
        ) : null}
      </div>
      <Estudios e={e} />
      {e.piso ? null : <p className="me-dato">{MENSAJE_ARCHIVOS}</p>}
    </section>
  );
}
