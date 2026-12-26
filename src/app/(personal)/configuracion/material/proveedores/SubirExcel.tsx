"use client";

import { useEffect, useId, useMemo, useRef, useState, useTransition, type ReactNode } from "react";
import {
  Aviso,
  Boton,
  clases,
  ControlSegmentado,
  Esqueleto,
  Icono,
  Insignia,
  Selector,
} from "@/componentes/ui";
import { ChoqueDeMaterial } from "@/componentes/material";
import {
  claveDe,
  congelar,
  vistoTrasChoque,
  type Choque,
  type ClaveDeGuardado,
  type Visto,
} from "@/lib/dominio/guardado";
import type { ChoqueEscrito } from "@/lib/material/pedido";
import type { CambioProveedor } from "@/lib/material/cambios";
import { formatoPesos, plural } from "@/lib/material/contratos";
import {
  cajaSiguiente,
  choqueDePrecios,
  corta,
  decisionesParaEnviar,
  dejarFueraJuntas,
  pendientes,
  regresarJuntas,
  type Decision,
  type ElementoCotejo,
  type PreciosVistos,
  type ResumenCarga,
  type TipoCotejo,
} from "@/lib/material/cotejo";
import {
  acomodoParaGuardar,
  CAMPOS_SIMPLES,
  camposPorSenalar,
  columnasDe,
  ETIQUETA_CAMPO,
  faltaParaLeer,
  FILAS_DE_ENCABEZADO,
  impideSeguir,
  lecturaEn,
  lecturaGuardada,
  leerRenglones,
  letraDeColumna,
  proponerLectura,
  renglonesParaEnviar,
  RENGLONES_MAX,
  senalar,
  type AcomodoGuardado,
  type CampoSimple,
  type Lectura,
  type LibroLeido,
} from "@/lib/material/excel";
import { loQueSeManda } from "@/lib/material/repetir";
import { leerArchivoExcel } from "@/lib/material/sheetjs";
import { siFallaLaAccion } from "@/lib/navegacion/acciones";
import { fichaDeClave } from "../acciones";
import {
  aplicarExcel,
  cotejarExcel,
  deshacerCarga,
  ensayarExcel,
  leerAcomodo,
} from "./acciones-excel";
import { useAntesDeAplicar } from "./PedidosQueCambian";
import { AvisoCambios } from "./AvisoCambios";
import { CotejoExcel } from "./CotejoExcel";
import { Grupo } from "./piezas";

export interface ContratoParaExcel {
  id: string;
  version: number;
  numero: string;
  anio: number;
}

type Paso = "archivo" | "columnas" | "cotejo" | "listo";

/** Las acciones de servidor que usa la carga (se pueden cambiar por un doble en una prueba). */
export interface AccionesExcel {
  cotejarExcel: typeof cotejarExcel;
  ensayarExcel: typeof ensayarExcel;
  aplicarExcel: typeof aplicarExcel;
  deshacerCarga: typeof deshacerCarga;
  leerAcomodo: typeof leerAcomodo;
  fichaDeClave: typeof fichaDeClave;
}
const ACCIONES: AccionesExcel = {
  cotejarExcel,
  ensayarExcel,
  aplicarExcel,
  deshacerCarga,
  leerAcomodo,
  fichaDeClave,
};

/** Lo que cabe en una acción del servidor (1 MB), con holgura. */
const ENVIO_MAX_BYTES = 900_000;
/** Cuánto se espera lo recordado con mala señal antes de proponer sin eso. */
const RECUERDO_MAX_MS = 5000;
const SIN_CONEXION = () => ({
  ok: false as const,
  error: "No hubo conexión. Vuelve a intentarlo.",
});

/** Clave de envío (uuid v4) para que un doble toque no aplique dos veces. */
function nuevaClave(): string {
  if (typeof crypto.randomUUID === "function") return crypto.randomUUID();
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = [...b].map((x) => x.toString(16).padStart(2, "0")).join("");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

/**
 * «Subir su Excel» (maqueta material-configuracion.html; especificación §4): Archivo → Columnas →
 * Cotejo → Listo. El archivo se lee aquí y no se guarda: a la base solo viajan los renglones que
 * la jefatura confirmó con «Así está bien». La base coteja contra el catálogo nacional (por clave y
 * por descripción); cada diferencia la decide la jefatura y nada se aplica hasta decidirlas todas.
 * Aplicar es todo o nada y se puede deshacer.
 */
export function SubirExcel({
  contrato,
  empresaId,
  empresa,
  alSalir,
  hoy = "",
  acciones = ACCIONES,
}: {
  contrato: ContratoParaExcel;
  empresaId: string;
  empresa: string;
  /** cambio: algo se aplicó o se deshizo (hay que volver a leer la ficha). */
  alSalir: (cambio: boolean, mensaje?: string) => void;
  /** Hoy (AAAA-MM-DD), para decir «desde hoy» en el aviso de cambio de proveedor. */
  hoy?: string;
  acciones?: AccionesExcel;
}) {
  const [paso, setPaso] = useState<Paso>("archivo");
  const [archivo, setArchivo] = useState<{ nombre: string; libro: LibroLeido } | null>(null);
  const [leyendo, setLeyendo] = useState(false);
  const [errorArchivo, setErrorArchivo] = useState<string | null>(null);
  /** Lo que se señaló la vez pasada: al elegir el archivo se espera, para no proponer sin eso. */
  const recuerdo = useRef<Promise<AcomodoGuardado | null>>(Promise.resolve(null));
  const [lectura, setLectura] = useState<Lectura | null>(null);
  const [cambiar, setCambiar] = useState(false);
  const [elementos, setElementos] = useState<ElementoCotejo[] | null>(null);
  const [decisiones, setDecisiones] = useState<Record<string, Decision>>({});
  /** Las que se dejaron fuera juntas: «Deshacer» las regresa. */
  const [juntas, setJuntas] = useState<string[]>([]);
  const [caja, setCaja] = useState<TipoCotejo>("cuadra");
  const [error, setError] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [version, setVersion] = useState(contrato.version);
  const { antesDeAplicar, revisando, dialogo } = useAntesDeAplicar();
  // La misma mientras se mande lo mismo sobre lo mismo: cambiar una decisión o ver otro precio ya es otro envío.
  // Sin el choque: elegir «Poner los del Excel» ya cambia los precios vistos, y repetir desde «Aplicar» debe ser el mismo.
  const envioHecho = useRef<ClaveDeGuardado | null>(null);
  const [resultado, setResultado] = useState<ResumenCarga | null>(null);
  const [cambios, setCambios] = useState<CambioProveedor[]>([]);
  const [cambio, setCambio] = useState(false);
  const [ocupado, iniciar] = useTransition();
  const [actualizando, iniciarActualizar] = useTransition();
  const turno = useRef(0);
  const idImpide = useId();
  const idDeshacer = useId();
  const idJuntas = useId();
  /** A dónde va el foco del teclado cuando se quita de la pantalla el botón que se tocó. */
  const foco = useRef<string | null>(null);
  useEffect(() => {
    const destino = foco.current ? document.getElementById(foco.current) : null;
    if (!destino) return;
    foco.current = null;
    destino.focus();
  });
  // Los precios al cotejar: aunque cada decisión vuelva a cotejar, estos no cambian hasta que se avise.
  const [precios, setPrecios] = useState<Visto<PreciosVistos>>(() => congelar({}));
  const [choco, setChoco] = useState<{
    choque: Choque;
    escrito: ChoqueEscrito;
    carga: readonly [unknown, unknown, Record<string, Decision>];
    abierto: boolean;
  } | null>(null);

  useEffect(() => {
    recuerdo.current = acciones
      .leerAcomodo(empresaId)
      .catch(siFallaLaAccion(() => ({ ok: true as const, valor: null })))
      .then((r) => (r.ok ? r.valor : null));
  }, [empresaId, acciones]);

  const leido = useMemo(
    () => (archivo && lectura ? leerRenglones(archivo.libro, lectura) : null),
    [archivo, lectura],
  );
  const envio = useMemo(() => (leido ? renglonesParaEnviar(leido.renglones) : []), [leido]);

  function olvidarCotejo() {
    setElementos(null);
    setDecisiones({});
    setJuntas([]);
  }

  async function elegir(f: File) {
    setErrorArchivo(null);
    setLeyendo(true);
    try {
      const libro = await leerArchivoExcel(f);
      const guardado = await Promise.race([
        recuerdo.current,
        new Promise<null>((seguir) => setTimeout(() => seguir(null), RECUERDO_MAX_MS)),
      ]);
      const l =
        (guardado ? lecturaGuardada(libro, guardado) : null) ??
        proponerLectura(libro) ??
        lecturaEn(
          libro,
          Math.max(
            0,
            libro.hojas.findIndex((h) => !h.oculta),
          ),
          0,
        );
      setArchivo({ nombre: f.name, libro });
      setLectura(l);
      setCambiar(impideSeguir(l, leerRenglones(libro, l)) !== null);
      olvidarCotejo();
    } catch (e) {
      setArchivo(null);
      setErrorArchivo(e instanceof Error ? e.message : "No se pudo leer ese Excel.");
    } finally {
      setLeyendo(false);
    }
  }

  function irA(p: Paso) {
    setError(null);
    setPaso(p);
    window.scrollTo({ top: 0 });
  }

  /** Coteja en la base con las decisiones dadas; reemplaza la lista. */
  function cotejar(
    dec: Record<string, Decision>,
    alListo?: (l: ElementoCotejo[], precios: PreciosVistos) => void,
  ) {
    const n = ++turno.current;
    return acciones
      .cotejarExcel(contrato.id, envio, dec)
      .catch(siFallaLaAccion(SIN_CONEXION))
      .then((r) => {
        if (n !== turno.current) return;
        if (!r.ok) return setError(r.error);
        setElementos(r.valor.elementos);
        alListo?.(r.valor.elementos, r.valor.precios);
      });
  }

  function confirmarColumnas() {
    if (!leido || !lectura || impide) return;
    if (leido.renglones.length > RENGLONES_MAX)
      return setError(`El Excel trae más de ${RENGLONES_MAX} renglones; súbelo por partes.`);
    if (new Blob([JSON.stringify(envio)]).size > ENVIO_MAX_BYTES)
      return setError("El Excel es demasiado grande para mandarlo de una vez; súbelo por partes.");
    setError(null);
    iniciar(async () => {
      await cotejar(decisiones, (l, vistos) => {
        setPrecios(congelar(vistos));
        setCaja(cajaSiguiente(l, null));
        irA("cotejo");
      });
    });
  }

  function decidir(id: string, d: Decision | null) {
    const sig = { ...decisiones };
    if (d) sig[id] = d;
    else delete sig[id];
    setAviso(null);
    setJuntas((ids) => ids.filter((x) => x !== id));
    ponerDecisiones(sig, [id], d !== null);
  }

  /** Se ve al instante; la base vuelve a cotejar (puede aparecer una clave repetida o con dueño). */
  function ponerDecisiones(sig: Record<string, Decision>, ids: string[], seguir: boolean) {
    setDecisiones(sig);
    setElementos((l) =>
      (l ?? []).map((e) => {
        if (!ids.includes(e.id)) return e;
        const d = sig[e.id] ?? null;
        return { ...e, decision: d, pendiente: d === null, fuera: d?.decision === "fuera" };
      }),
    );
    iniciarActualizar(async () => {
      await cotejar(decisionesParaEnviar(sig, elementos ?? []), (l) =>
        setCaja((c) => (seguir ? cajaSiguiente(l, c) : c)),
      );
    });
  }

  function dejarFuera(ids: string[]) {
    setAviso(null);
    foco.current = idDeshacer;
    setJuntas((x) => [...new Set([...x, ...ids])]);
    ponerDecisiones(dejarFueraJuntas(decisiones, ids), ids, true);
    window.scrollTo({ top: 0 });
  }

  function regresar() {
    setAviso(`${plural(juntas.length, "clave volvió", "claves volvieron")} a quedar por decidir.`);
    ponerDecisiones(regresarJuntas(decisiones, juntas), juntas, false);
    foco.current = idJuntas;
    setJuntas([]);
    setCaja("noesta");
  }

  /** Primero se ven los pedidos abiertos que cambian de proveedor (1286); si no hay, se aplica. */
  function aplicar() {
    if (!archivo || !lectura || !elementos) return;
    setError(null);
    const carga = [
      {
        nombre: archivo.nombre.slice(0, 200),
        hoja: archivo.libro.hojas[lectura.hoja]?.nombre ?? "Hoja",
        filaEncabezado: lectura.encabezado + 1,
        acomodo: acomodoParaGuardar(archivo.libro, lectura),
      },
      envio,
      decisionesParaEnviar(decisiones, elementos),
    ] as const;
    antesDeAplicar(
      () => acciones.ensayarExcel(contrato.id, version, ...carga),
      () => aplicarDeVerdad(carga),
    );
  }

  function aplicarDeVerdad(
    carga: readonly [unknown, unknown, Record<string, Decision>],
    visto = precios,
  ) {
    iniciar(async () => {
      envioHecho.current = claveDe(
        envioHecho.current,
        loQueSeManda([version, ...carga], visto),
        nuevaClave,
      );
      const r = await acciones
        .aplicarExcel(contrato.id, version, envioHecho.current.clave, ...carga, visto)
        .catch(siFallaLaAccion(SIN_CONEXION));
      const choque = !r.ok && "choque" in r && r.choque;
      if (choque) {
        const escrito = choqueDePrecios(elementos ?? [], choque);
        return setChoco({ choque, escrito, carga, abierto: true });
      }
      setChoco((x) => x && { ...x, abierto: false });
      if (!r.ok) {
        setError(r.error);
        await cotejar(carga[2]);
        return;
      }
      setResultado(r.valor.carga);
      setCambios(r.valor.cambios ?? []);
      setCambio(true);
      irA("listo");
    });
  }

  function deshacer() {
    if (!resultado) return;
    setError(null);
    iniciar(async () => {
      const r = await acciones
        .deshacerCarga(resultado.id, resultado.version)
        .catch(siFallaLaAccion(SIN_CONEXION));
      if (!r.ok) return setError(r.error);
      setVersion(r.valor);
      envioHecho.current = null;
      setResultado(null);
      setCambios([]);
      setAviso("Se deshizo: el contrato quedó como antes.");
      await cotejar(decisionesParaEnviar(decisiones, elementos ?? []), (_, vistos) =>
        setPrecios(congelar(vistos)),
      );
      irA("cotejo");
    });
  }

  const pasos: { id: Paso; texto: string }[] = [
    { id: "archivo", texto: "Archivo" },
    { id: "columnas", texto: "Columnas" },
    { id: "cotejo", texto: "Cotejo" },
  ];
  const indice = paso === "listo" ? 3 : pasos.findIndex((p) => p.id === paso);
  const faltan = elementos ? pendientes(elementos) : 0;
  /** Por qué todavía no se puede tocar «Así está bien»; se quita solo al corregirlo. */
  const impide = lectura && leido ? impideSeguir(lectura, leido) : null;

  return (
    <div
      className={clases(
        "mx-auto flex w-full flex-col gap-4 pb-4",
        paso === "cotejo" ? "max-w-6xl" : "max-w-3xl",
      )}
    >
      <button
        type="button"
        onClick={() => alSalir(cambio)}
        className="inline-flex min-h-11 items-center gap-1 self-start rounded-[10px] pr-2 text-cuerpo text-acento focus-visible:outline-3 focus-visible:outline-foco active:opacity-50"
      >
        <Icono nombre="chevron-derecha" tamano={17} grosor={2.6} className="rotate-180" />
        {empresa}
      </button>
      <h2 className="sr-only">Subir su Excel</h2>
      {dialogo}
      <ChoqueDeMaterial
        escrito={choco?.escrito ?? null}
        abierto={choco?.abierto ?? false}
        descripcion={`Contrato ${contrato.numero} · ${empresa}`}
        guardando={ocupado}
        alPoner={() => {
          if (!choco) return;
          const visto = vistoTrasChoque(precios, choco.choque);
          setPrecios(visto);
          aplicarDeVerdad(choco.carga, visto);
        }}
        // «No aplicar todavía» es lo mismo que la X: el cotejo y sus decisiones siguen, sin aplicar.
        alDejar={() => setChoco((x) => x && { ...x, abierto: false })}
        alCerrar={() => setChoco((x) => x && { ...x, abierto: false })}
      />
      <p className="-mt-2 px-1 text-subencabezado text-texto-secundario [overflow-wrap:anywhere]">
        Contrato {contrato.anio} · {contrato.numero}
      </p>
      <ol aria-label="Pasos" className="grid list-none grid-cols-3 gap-2 pl-0">
        {pasos.map((p, i) => (
          <li
            key={p.id}
            aria-current={i === indice ? "step" : undefined}
            className={clases(
              "border-t-4 pt-1.5 text-pie font-semibold",
              i < indice && "border-acento/45 text-texto-secundario",
              i === indice && "border-acento text-texto",
              i > indice && "border-relleno-fuerte text-texto-secundario",
            )}
          >
            {i + 1}. {p.texto}
          </li>
        ))}
      </ol>

      {paso === "archivo" ? (
        <PasoArchivo
          archivo={archivo}
          renglones={leido?.renglones.length ?? null}
          grupos={leido?.grupos ?? 0}
          leyendo={leyendo}
          error={errorArchivo}
          alElegir={(f) => void elegir(f)}
          alQuitar={() => {
            setArchivo(null);
            setLectura(null);
            olvidarCotejo();
          }}
          pie={
            <Barra>
              <Boton variante="gris" tamano="grande" onClick={() => alSalir(cambio)}>
                Cancelar
              </Boton>
              <Boton
                variante="primario"
                tamano="grande"
                disabled={!archivo || leyendo}
                onClick={() => irA("columnas")}
              >
                Siguiente
              </Boton>
            </Barra>
          }
        />
      ) : paso === "columnas" && archivo && lectura && leido ? (
        <PasoColumnas
          libro={archivo.libro}
          lectura={lectura}
          leido={leido}
          cambiar={cambiar}
          alCambiarLectura={(l) => {
            setLectura(l);
            setError(null);
            olvidarCotejo();
          }}
          pie={
            <>
              {error ? (
                <Aviso tono="error" titulo="Falta algo" anunciar="urgente">
                  {error}
                </Aviso>
              ) : null}
              <Barra
                texto={
                  impide ? (
                    <span
                      id={idImpide}
                      className="inline-flex items-center gap-1.5 text-naranja-texto"
                    >
                      <Icono nombre="atencion" tamano={15} grosor={2.4} className="shrink-0" />
                      {impide}
                    </span>
                  ) : null
                }
              >
                <Boton variante="gris" tamano="grande" onClick={() => irA("archivo")}>
                  Atrás
                </Boton>
                <Boton
                  variante="gris"
                  tamano="grande"
                  onClick={() => setCambiar((v) => !v)}
                  aria-pressed={cambiar}
                >
                  {cambiar ? "Listo" : "Cambiar"}
                </Boton>
                <Boton
                  variante="primario"
                  tamano="grande"
                  onClick={confirmarColumnas}
                  disabled={!!impide}
                  aria-describedby={impide ? idImpide : undefined}
                  cargando={ocupado}
                  textoCargando="Comparando…"
                >
                  Así está bien
                </Boton>
              </Barra>
            </>
          }
        />
      ) : paso === "cotejo" && elementos ? (
        <CotejoExcel
          elementos={elementos}
          caja={caja}
          actualizando={actualizando}
          alElegirCaja={setCaja}
          alDecidir={decidir}
          alDejarFuera={dejarFuera}
          idJuntas={idJuntas}
          buscarClave={acciones.fichaDeClave}
          aviso={
            error || aviso || juntas.length ? (
              <div className="flex flex-col gap-2">
                {juntas.length ? (
                  <Aviso
                    tono="exito"
                    anunciar="cortes"
                    titulo={
                      juntas.length === 1
                        ? "1 clave se queda fuera"
                        : `${juntas.length} claves se quedan fuera`
                    }
                    accion={
                      <Boton
                        id={idDeshacer}
                        variante="gris"
                        icono="deshacer"
                        onClick={regresar}
                        disabled={ocupado}
                      >
                        Deshacer
                      </Boton>
                    }
                  >
                    No están en el catálogo y no entran al contrato.
                  </Aviso>
                ) : null}
                {aviso ? (
                  <Aviso tono="exito" anunciar="cortes">
                    {aviso}
                  </Aviso>
                ) : null}
                {error ? (
                  <Aviso tono="error" titulo="No se aplicó" anunciar="urgente">
                    {error}
                  </Aviso>
                ) : null}
              </div>
            ) : null
          }
          pie={
            <Barra
              texto={
                <span
                  className={clases(
                    "inline-flex items-center gap-1.5",
                    faltan ? "text-naranja-texto" : "text-verde-texto",
                  )}
                >
                  <Icono nombre={faltan ? "atencion" : "exito"} tamano={15} grosor={2.4} />
                  {faltan
                    ? faltan === 1
                      ? "Falta 1 por decidir"
                      : `Faltan ${faltan} por decidir`
                    : "Todo decidido"}
                </span>
              }
            >
              <Boton
                variante="gris"
                tamano="grande"
                onClick={() => irA("columnas")}
                disabled={ocupado}
              >
                Atrás
              </Boton>
              <Boton
                variante="primario"
                tamano="grande"
                onClick={aplicar}
                disabled={faltan > 0 || actualizando}
                cargando={ocupado || revisando}
                textoCargando={revisando ? "Revisando pedidos…" : "Aplicando…"}
              >
                Aplicar
              </Boton>
            </Barra>
          }
        />
      ) : paso === "listo" && resultado ? (
        <PasoListo
          r={resultado}
          cambios={cambios}
          hoy={hoy}
          error={error}
          ocupado={ocupado}
          alDeshacer={deshacer}
          alTerminar={() =>
            alSalir(
              true,
              `Excel aplicado · ${plural(resultado.claves, "clave", "claves")} en ${plural(resultado.grupos, "grupo", "grupos")}`,
            )
          }
        />
      ) : (
        <div role="status">
          <Esqueleto forma="linea" lineas={4} etiqueta="Abriendo" />
        </div>
      )}
    </div>
  );
}

export function Barra({ texto, children }: { texto?: ReactNode; children: ReactNode }) {
  return (
    <div className="sticky bottom-[calc(-7rem-env(safe-area-inset-bottom))] z-10 -mx-4 flex flex-wrap items-center justify-end gap-2 bg-[linear-gradient(to_bottom,transparent,var(--color-fondo)_1rem)] px-4 pt-4 pb-[max(env(safe-area-inset-bottom),0.75rem)] lg:bottom-0 lg:mx-0 lg:px-0">
      {texto ? (
        <span className="mr-auto text-pie font-semibold tabular-nums" role="status">
          {texto}
        </span>
      ) : null}
      {children}
    </div>
  );
}

// ── 1. Archivo ───────────────────────────────────────────────────────────────────────────────────
function PasoArchivo({
  archivo,
  renglones,
  grupos,
  leyendo,
  error,
  alElegir,
  alQuitar,
  pie,
}: {
  archivo: { nombre: string } | null;
  renglones: number | null;
  grupos: number;
  leyendo: boolean;
  error: string | null;
  alElegir: (f: File) => void;
  alQuitar: () => void;
  pie: ReactNode;
}) {
  const entrada = useRef<HTMLInputElement>(null);
  const [encima, setEncima] = useState(false);
  return (
    <>
      <h3 className="px-1 text-titulo-3 font-bold text-texto">El Excel del contrato</h3>
      {archivo ? (
        <Grupo>
          <div className="flex min-h-[4rem] items-center gap-3 py-2 pr-1 pl-4">
            <span
              aria-hidden="true"
              className="inline-flex size-10 shrink-0 items-center justify-center rounded-[11px] bg-verde-suave text-verde-texto"
            >
              <Icono nombre="cuadricula" tamano={20} grosor={2.1} />
            </span>
            <span className="flex min-w-0 flex-1 flex-col">
              <b className="text-cuerpo text-texto [overflow-wrap:anywhere]">{archivo.nombre}</b>
              <span className="text-pie text-texto-secundario">
                {renglones === null
                  ? "Sin tabla reconocida"
                  : `${plural(renglones, "renglón", "renglones")} · ${plural(grupos, "grupo", "grupos")}`}
              </span>
            </span>
            <button
              type="button"
              onClick={alQuitar}
              aria-label="Quitar archivo"
              title="Quitar archivo"
              className="inline-flex size-11 shrink-0 items-center justify-center rounded-full text-texto-secundario focus-visible:outline-3 focus-visible:outline-foco active:bg-relleno [@media(hover:hover)]:hover:bg-relleno-suave"
            >
              <Icono nombre="cruz" tamano={16} grosor={2.6} />
            </button>
          </div>
        </Grupo>
      ) : (
        <button
          type="button"
          onClick={() => entrada.current?.click()}
          onDragOver={(e) => {
            e.preventDefault();
            setEncima(true);
          }}
          onDragLeave={() => setEncima(false)}
          onDrop={(e) => {
            e.preventDefault();
            setEncima(false);
            const f = e.dataTransfer.files?.[0];
            if (f) alElegir(f);
          }}
          disabled={leyendo}
          className={clases(
            "esquina-continua flex min-h-[11rem] flex-col items-center justify-center gap-1.5 rounded-grupo border-2 border-dashed px-4 py-6 text-center focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-foco",
            encima ? "border-acento bg-acento-suave" : "border-relleno-fuerte bg-superficie",
          )}
        >
          <span className="inline-flex size-12 items-center justify-center rounded-full bg-acento-suave text-acento">
            <Icono nombre="subir" tamano={24} grosor={2.1} />
          </span>
          <b className="text-cuerpo text-texto">
            {leyendo ? "Leyendo el Excel…" : "Elegir el Excel del contrato"}
          </b>
          <span className="text-subencabezado text-texto-secundario">o arrástralo aquí</span>
        </button>
      )}
      <input
        ref={entrada}
        type="file"
        accept=".xlsx,.xlsm,.xls,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel"
        className="sr-only"
        tabIndex={-1}
        aria-label="Excel del contrato"
        onChange={(e) => {
          const f = e.currentTarget.files?.[0];
          e.currentTarget.value = "";
          if (f) alElegir(f);
        }}
      />
      <p className="flex items-start gap-1.5 px-1 text-pie text-texto-secundario">
        <Icono nombre="candado" tamano={14} grosor={2.4} className="mt-0.5 shrink-0" />
        <span>Se lee aquí y no se guarda, solo sus renglones.</span>
      </p>
      {error ? (
        <Aviso tono="error" titulo="No se pudo leer" anunciar="urgente">
          {error}
        </Aviso>
      ) : null}
      {pie}
    </>
  );
}

// ── 2. Columnas ──────────────────────────────────────────────────────────────────────────────────
const NO_VIENE = "no";

function PasoColumnas({
  libro,
  lectura,
  leido,
  cambiar,
  alCambiarLectura,
  pie,
}: {
  libro: LibroLeido;
  lectura: Lectura;
  leido: ReturnType<typeof leerRenglones>;
  cambiar: boolean;
  alCambiarLectura: (l: Lectura) => void;
  pie: ReactNode;
}) {
  const a = lectura.acomodo;
  const columnas = columnasDe(libro, lectura);
  const primero = leido.renglones[0];
  const hoja = libro.hojas[lectura.hoja];
  const falta = faltaParaLeer(lectura);
  const porSenalar = camposPorSenalar(lectura);
  const opciones = [
    { valor: NO_VIENE, etiqueta: "No viene" },
    ...columnas.map((c) => ({
      valor: String(c.indice),
      etiqueta: `${letraDeColumna(c.indice)}${c.texto ? ` · ${corta(c.texto, 34)}` : ""}`,
    })),
  ];
  const poner = (campo: CampoSimple, v: string) =>
    alCambiarLectura(senalar(lectura, { [campo]: v === NO_VIENE ? null : Number(v) }));
  const letras = (cols: number[]) =>
    cols
      .map(letraDeColumna)
      .join(", ")
      .replace(/, ([^,]*)$/, " y $1");
  const ejemploClave = primero
    ? `${primero.claveExcel || "—"} → ${primero.clave ?? "no se pudo armar"}`
    : "—";

  const tarjeta = (titulo: string, columna: string | null, ejemplo: ReactNode, nota?: string) => (
    <div className="flex min-w-0 flex-col gap-1 rounded-[14px] bg-superficie px-3.5 py-3 shadow-tarjeta">
      <span className="text-pie font-semibold text-texto-secundario">{titulo}</span>
      <b className={clases("text-cuerpo", columna ? "text-texto" : "text-naranja-texto")}>
        {columna ?? "Sin reconocer"}
      </b>
      <span className="text-pie text-texto-secundario [overflow-wrap:anywhere]">{ejemplo}</span>
      {nota ? <span className="text-pie text-texto-terciario">{nota}</span> : null}
    </div>
  );

  return (
    <>
      <h3 className="px-1 text-titulo-3 font-bold text-texto">¿Así se lee bien?</h3>
      {falta ? (
        <Aviso tono="atencion" titulo={`No reconocí la columna ${falta}`}>
          {porSenalar.length === 1 ? "Señálala" : "Señálalas"} abajo
          {porSenalar.some((c) => c !== "clave" && c !== "descripcion")
            ? " o elige «No viene»"
            : ""}
          : el resto se lee igual.
        </Aviso>
      ) : null}
      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
        {tarjeta(
          "Clave",
          a.clave
            ? a.clave.tipo === "tres"
              ? `Columnas ${letras(a.clave.cols)}`
              : `Columna ${letraDeColumna(a.clave.col)}`
            : null,
          ejemploClave,
          a.clave?.tipo === "tres" ? "Junta las tres y repone los ceros." : undefined,
        )}
        {tarjeta(
          "Descripción",
          a.descripcion !== null ? `Columna ${letraDeColumna(a.descripcion)}` : null,
          primero?.descripcion ? `«${corta(primero.descripcion, 60)}»` : "—",
        )}
        {tarjeta(
          "Grupo del contrato",
          a.grupo !== null ? `Columna ${letraDeColumna(a.grupo)}` : null,
          primero ? `«${corta(primero.grupo, 50)}»` : "—",
          a.grupo === null
            ? "Sin columna: se usa el título de arriba o un grupo único."
            : undefined,
        )}
        {tarjeta(
          "Precio sin IVA",
          a.precio !== null ? `Columna ${letraDeColumna(a.precio)}` : null,
          primero && primero.precio !== null ? formatoPesos(primero.precio) : "—",
          a.precio !== null
            ? undefined
            : lectura.dudas?.precio
              ? "No quedó claro cuál es."
              : "Sin columna: las claves llegan sin precio.",
        )}
      </div>
      {(["region", "cantidadMaxima", "marca"] as const).some((c) => a[c] !== null) && !cambiar ? (
        <p className="px-1 text-pie text-texto-secundario">
          También:{" "}
          {(["region", "cantidadMaxima", "marca", "fabricante", "registro"] as const)
            .filter((c) => a[c] !== null)
            .map((c) => `${ETIQUETA_CAMPO[c].toLowerCase()} (${letraDeColumna(a[c] as number)})`)
            .join(", ")}
          .
        </p>
      ) : null}

      {cambiar ? (
        <Grupo className="flex flex-col gap-3 p-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Selector
              etiqueta="Hoja"
              value={String(lectura.hoja)}
              onChange={(e) => {
                const h = Number(e.currentTarget.value);
                alCambiarLectura(proponerEnHoja(libro, h));
              }}
              opciones={libro.hojas.map((h, i) => ({
                valor: String(i),
                etiqueta: h.oculta ? `${h.nombre} (oculta)` : h.nombre,
              }))}
            />
            <Selector
              etiqueta="Fila de encabezados"
              value={String(lectura.encabezado)}
              onChange={(e) =>
                alCambiarLectura(lecturaEn(libro, lectura.hoja, Number(e.currentTarget.value)))
              }
              opciones={libro.hojas[lectura.hoja].filas
                .slice(0, FILAS_DE_ENCABEZADO)
                .map((f, i) => ({
                  valor: String(i),
                  etiqueta: `Fila ${i + 1}${f.some((v) => v !== null && v !== "") ? ` · ${corta(f.filter((v) => v !== null && v !== "").join(" · "), 40)}` : ""}`,
                }))}
            />
          </div>
          <div className="flex flex-col gap-2">
            <span className="text-subencabezado font-semibold text-texto">Clave</span>
            <ControlSegmentado
              etiqueta="La clave viene en"
              anchoCompleto
              valor={a.clave?.tipo ?? "una"}
              alCambiar={(v) => {
                const base = a.clave?.tipo === "tres" ? a.clave.cols[0] : (a.clave?.col ?? 0);
                alCambiarLectura(
                  senalar(lectura, {
                    clave:
                      v === "tres"
                        ? { tipo: "tres", cols: [base, base + 1, base + 2] }
                        : { tipo: "una", col: base },
                  }),
                );
              }}
              opciones={[
                { valor: "una", etiqueta: "Una columna" },
                { valor: "tres", etiqueta: "Tres columnas" },
              ]}
            />
            <div
              className={clases(
                "grid gap-2",
                a.clave?.tipo === "tres" ? "grid-cols-1 sm:grid-cols-3" : "grid-cols-1",
              )}
            >
              {(a.clave?.tipo === "tres" ? a.clave.cols : [a.clave?.col ?? null]).map(
                (c, i, todas) => (
                  <Selector
                    key={i}
                    etiqueta={
                      todas.length === 3
                        ? ["Grupo", "Genérico", "Específico"][i]
                        : "Columna de la clave"
                    }
                    value={c === null ? "" : String(c)}
                    opciones={opciones.slice(1)}
                    marcador="Elige la columna"
                    onChange={(e) => {
                      const v = Number(e.currentTarget.value);
                      alCambiarLectura(
                        senalar(lectura, {
                          clave:
                            a.clave?.tipo === "tres"
                              ? {
                                  tipo: "tres",
                                  cols: a.clave.cols.map((x, j) => (j === i ? v : x)) as [
                                    number,
                                    number,
                                    number,
                                  ],
                                }
                              : { tipo: "una", col: v },
                        }),
                      );
                    }}
                  />
                ),
              )}
            </div>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {CAMPOS_SIMPLES.map((c) => (
              <Selector
                key={c}
                etiqueta={ETIQUETA_CAMPO[c]}
                value={a[c] !== null ? String(a[c]) : porSenalar.includes(c) ? "" : NO_VIENE}
                opciones={opciones}
                marcador={porSenalar.includes(c) ? "Elige la columna" : undefined}
                onChange={(e) => poner(c, e.currentTarget.value)}
              />
            ))}
          </div>
        </Grupo>
      ) : null}

      <div className="flex items-center gap-2 px-1 pt-1">
        <span className="flex-1 text-pie font-semibold tracking-[0.02em] text-texto-secundario uppercase">
          Así quedan los primeros renglones
        </span>
      </div>
      <Grupo>
        {leido.renglones.length === 0 ? (
          <p className="px-4 py-4 text-subencabezado text-texto-secundario">
            Con estas columnas no sale ningún renglón con clave.
          </p>
        ) : (
          <ul role="list" className="flex list-none flex-col pl-0">
            {leido.renglones.slice(0, 3).map((r) => (
              <li
                key={r.fila}
                className="flex items-start gap-3 px-4 py-2.5 [&+&]:border-t [&+&]:border-separador"
              >
                <span className="flex min-w-0 flex-1 flex-col">
                  <b className="text-subencabezado text-texto tabular-nums">
                    {r.clave ?? r.claveExcel}
                  </b>
                  <span className="text-pie text-texto-secundario [overflow-wrap:anywhere]">
                    {corta(r.descripcion, 70)} · {r.grupo}
                  </span>
                </span>
                <span className="shrink-0 text-subencabezado text-texto tabular-nums">
                  {r.precio !== null ? formatoPesos(r.precio) : "Sin precio"}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Grupo>
      <p className="px-1 text-pie text-texto-secundario">
        Hoja «{hoja.nombre}», encabezados en la fila {lectura.encabezado + 1} ·{" "}
        {plural(leido.renglones.length, "renglón", "renglones")} en{" "}
        {plural(leido.grupos, "grupo", "grupos")}.
        {leido.filaTotales ? ` La fila de totales (${leido.filaTotales}) se aparta.` : ""}
      </p>
      {pie}
    </>
  );
}

/** Al cambiar de hoja: lo que se proponga en esa hoja, o su primera fila. */
function proponerEnHoja(libro: LibroLeido, hoja: number): Lectura {
  const sola = proponerLectura({
    hojas: libro.hojas.map((h, i) => (i === hoja ? { ...h, oculta: false } : { ...h, filas: [] })),
  });
  return sola && sola.hoja === hoja ? sola : lecturaEn(libro, hoja, 0);
}

// ── 4. Listo ─────────────────────────────────────────────────────────────────────────────────────
const SISTEMAS_A_LA_VISTA = 6;

export function PasoListo({
  r,
  cambios,
  hoy,
  error,
  ocupado,
  alDeshacer,
  alTerminar,
}: {
  r: ResumenCarga;
  /** Qué claves cambiaron de proveedor con esta carga (1282; los pedidos son de Quirófano). */
  cambios: readonly CambioProveedor[];
  hoy: string;
  error: string | null;
  ocupado: boolean;
  alDeshacer: () => void;
  alTerminar: () => void;
}) {
  const [todos, setTodos] = useState(false);
  const incompletos = r.sistemas.filter((s) => s.sinContrato > 0).length;
  const visibles = todos ? r.sistemas : r.sistemas.slice(0, SISTEMAS_A_LA_VISTA);
  return (
    <>
      <h3 className="px-1 text-titulo-3 font-bold text-texto">Listo</h3>
      <div className="flex flex-wrap items-center gap-3 rounded-[14px] bg-verde-suave px-4 py-3">
        <Icono nombre="exito" tamano={22} grosor={2.2} className="shrink-0 text-verde-texto" />
        <span className="min-w-[12rem] flex-1 text-subencabezado">
          <b className="text-texto">
            {plural(r.claves, "clave", "claves")} en {plural(r.grupos, "grupo", "grupos")}
          </b>
          {r.fuera ? <span className="text-texto"> · {r.fuera} fuera</span> : null}
          <span className="text-texto">
            {" "}
            · {plural(r.discrepancias, "discrepancia resuelta", "discrepancias resueltas")}
          </span>
          <br />
          <span className="text-texto-secundario">
            {r.cambio ? "Se puede deshacer." : "El contrato ya estaba así."}
          </span>
        </span>
        {r.cambio ? (
          <Boton
            variante="gris"
            icono="deshacer"
            onClick={alDeshacer}
            cargando={ocupado}
            textoCargando="Deshaciendo…"
          >
            Deshacer
          </Boton>
        ) : null}
      </div>
      {error ? (
        <Aviso tono="error" titulo="No se deshizo" anunciar="urgente">
          {error}
        </Aviso>
      ) : null}
      <AvisoCambios cambios={cambios} hoy={hoy} />
      <div className="flex items-center gap-2 px-1 pt-1">
        <span className="flex-1 text-pie font-semibold tracking-[0.02em] text-texto-secundario uppercase">
          Sistemas que usan estas claves
        </span>
        {r.sistemas.length ? (
          <span className="text-pie text-texto-secundario">
            {incompletos ? `${incompletos} con piezas sin contrato` : "Todos completos"}
          </span>
        ) : null}
      </div>
      <Grupo>
        {r.sistemas.length === 0 ? (
          <p className="px-4 py-3.5 text-subencabezado text-texto-secundario">
            Ningún sistema usa estas claves.
          </p>
        ) : (
          <ul role="list" className="flex list-none flex-col pl-0">
            {visibles.map((s) => (
              <li
                key={s.id}
                className="flex min-h-[3.25rem] flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2 [&+&]:border-t [&+&]:border-separador"
              >
                <span className="flex min-w-0 flex-1 flex-col">
                  <b className="text-subencabezado text-texto [overflow-wrap:anywhere]">
                    {s.nombre}
                  </b>
                  {s.origen === "sugerido" ? (
                    <span className="text-pie text-texto-secundario">Sistema sugerido</span>
                  ) : null}
                </span>
                {s.sinContrato ? (
                  <Insignia tono="naranja">
                    {plural(s.sinContrato, "pieza sin contrato", "piezas sin contrato")}
                  </Insignia>
                ) : (
                  <Insignia tono="verde" icono="cheque">
                    Todas contratadas
                  </Insignia>
                )}
              </li>
            ))}
          </ul>
        )}
        {r.sistemas.length > SISTEMAS_A_LA_VISTA ? (
          <button
            type="button"
            aria-expanded={todos}
            onClick={() => setTodos((v) => !v)}
            className="flex min-h-11 w-full items-center justify-center border-t border-separador text-subencabezado font-semibold text-acento focus-visible:outline-3 focus-visible:-outline-offset-3 focus-visible:outline-foco active:bg-resaltado"
          >
            {todos ? "Ver menos" : `Ver los ${r.sistemas.length}`}
          </button>
        ) : null}
      </Grupo>
      <Barra>
        <Boton variante="primario" tamano="grande" onClick={alTerminar}>
          Ver el contrato
        </Boton>
      </Barra>
    </>
  );
}
