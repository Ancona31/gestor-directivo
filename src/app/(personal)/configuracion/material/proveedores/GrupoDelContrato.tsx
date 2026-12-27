"use client";

import { useEffect, useState, useTransition } from "react";
import {
  Alerta,
  Aviso,
  Boton,
  Esqueleto,
  Hoja,
  HojaAcciones,
  Icono,
  useVisto,
} from "@/componentes/ui";
import { congelar, type Choque, type Visto } from "@/lib/dominio/guardado";
import type { CambioProveedor } from "@/lib/material/cambios";
import {
  fechaCorta,
  formatoPrecio,
  leerPesos,
  plural,
  precioPorGuardar,
  type ClaveDeGrupo,
  type FichaEmpresa,
  type GrupoContrato,
} from "@/lib/material/contratos";
import { apartarChoque, esViejo, type ConChoque } from "@/lib/material/guardado";
import { loQueSeManda } from "@/lib/material/repetir";
import { claveCompleta } from "@/lib/material/terminaciones";
import { siFallaLaAccion } from "@/lib/navegacion/acciones";
import { useCambios } from "../../../jefatura/_componentes/useCambios";
import { BarraInferior, BuscadorDePiezas, CampoBusqueda } from "../sistemas/piezas";
import {
  agregarClavesAGrupo,
  leerGrupo,
  moverClave,
  ponerPrecio,
  quitarClave,
  quitarGrupo,
} from "./acciones";
import { AvisoCambios } from "./AvisoCambios";
import { BotonIcono, ConfirmarAjuste, Grupo } from "./piezas";
import { TarjetaDeChoque } from "./TarjetaDeChoque";
import { useDosValores } from "./useDosValores";

const SIN_CONEXION = () => ({
  ok: false as const,
  error: "No hubo conexión. Vuelve a intentarlo.",
});

/**
 * Un grupo del contrato (maqueta material-configuracion.html): sus claves con el precio unitario
 * sin IVA (se escribe y se guarda al salir del campo), «Mover a otro grupo», «Quitar grupo» y
 * «Agregar clave» (llega sin precio). Solo jefatura ve los precios.
 */
export function GrupoDelContrato({
  id,
  empresaId,
  empresa,
  escritorio,
  hoy,
  soloLectura = false,
  inicial,
  alVolver,
  alCambiarFicha,
}: {
  id: string;
  empresaId: string;
  empresa: string;
  escritorio: boolean;
  hoy: string;
  /** Su contrato está desactivado: se ve, pero no se cambia (hay que reactivarlo). */
  soloLectura?: boolean;
  /** El grupo ya leído (una demostración o una prueba): no se pide a la base al abrir. */
  inicial?: GrupoContrato;
  /** cambio: true o un mensaje si algo cambió en la ficha (se vuelve a leer). */
  alVolver: (cambio: boolean | string) => void;
  alCambiarFicha: (f: FichaEmpresa) => void;
}) {
  const [g, setG] = useState<GrupoContrato | null | undefined>(inicial);
  const [error, setError] = useState<string | null>(null);
  const [cambio, setCambio] = useState(false);
  /** La clave que se mueve; con destino, ya se eligió a dónde. */
  const [mover, setMover] = useState<{ k: ClaveDeGrupo; destino: string | null } | null>(null);
  const [choque, setChoque] = useState<Choque | null>(null);
  const deMover = useVisto(mover?.k.id ?? null, { grupo: id });
  const [opciones, setOpciones] = useState<ClaveDeGrupo | null>(null);
  const [quitarK, setQuitarK] = useState<ClaveDeGrupo | null>(null);
  const [cambiosHechos, setCambiosHechos] = useState<CambioProveedor[]>([]);
  const [quitando, setQuitando] = useState(false);
  const [choqueAlQuitar, setChoqueAlQuitar] = useState<Choque | null>(null);
  const deQuitar = useVisto(quitando ? id : null, {
    claves: (g?.claves ?? []).map(claveCompleta),
  });
  const [agregando, setAgregando] = useState(false);
  const [texto, setTexto] = useState("");
  // Agregar no pisa nada: solo la clave, para que repetirlo por mala señal no vuelva a poner lo que otra persona quitó.
  const deAgregar = useVisto(id, {});
  const { guardar, ocupado, avisos } = useCambios();
  const dosValores = useDosValores("en_contrato", { guardar, ocupado }, releer);

  useEffect(() => {
    if (inicial) return;
    let vigente = true;
    void leerGrupo(id)
      .catch(siFallaLaAccion(() => ({ ok: false as const, error: "No hubo conexión." })))
      .then((r) => {
        if (!vigente) return;
        if (r.ok) setG(r.valor);
        else setError(r.error);
      });
    return () => {
      vigente = false;
    };
  }, [id, inicial]);

  const volver = escritorio ? (
    <button
      type="button"
      onClick={() => alVolver(cambio)}
      className="inline-flex min-h-11 items-center gap-1 self-start rounded-[10px] pr-2 text-cuerpo text-acento focus-visible:outline-3 focus-visible:outline-foco active:opacity-50"
    >
      <Icono nombre="chevron-derecha" tamano={17} grosor={2.6} className="rotate-180" />
      {empresa || "Proveedor"}
    </button>
  ) : null;

  if (error)
    return (
      <div className="flex flex-col gap-3">
        {volver}
        <Aviso tono="error" titulo="No se pudo abrir el grupo">
          {error}
        </Aviso>
      </div>
    );
  if (g === undefined)
    return (
      <div className="flex flex-col gap-4" role="status">
        {volver}
        <Esqueleto forma="bloque" className="h-28 w-full" etiqueta="Abriendo el grupo" />
        <Esqueleto forma="linea" lineas={5} />
      </div>
    );
  if (g === null)
    return (
      <div className="flex flex-col gap-3">
        {volver}
        <Aviso tono="atencion">Ese grupo ya no está en el contrato.</Aviso>
      </div>
    );

  const grupo = g;
  const puestas = new Set(grupo.claves.map((k) => k.clave));

  function quitar(visto: Visto<{ claves: string[] }>, tras: Choque | null = null) {
    setQuitando(false);
    guardar<ConChoque<FichaEmpresa>>(
      () =>
        quitarGrupo(grupo.id, empresaId, grupo.contratoVersion, {
          visto,
          clave: deQuitar.clave(loQueSeManda(grupo.id, visto, tras)),
        })
          .catch(siFallaLaAccion(SIN_CONEXION))
          .then((r) => {
            if (esViejo(r)) {
              dejarElGrupo();
            }
            return apartarChoque(r);
          }),
      (r) => {
        setChoqueAlQuitar(r.choque);
        if (r.choque) return null;
        alCambiarFicha(r.valor);
        alVolver(`«${grupo.nombre}» ya no está en el contrato.`);
        return null;
      },
      (ok) => {
        if (!ok) setChoqueAlQuitar(null);
      },
    );
  }

  function moverA(
    k: ClaveDeGrupo,
    destino: string,
    desde = deMover.visto,
    tras: Choque | null = null,
  ) {
    setMover({ k, destino });
    guardar<ConChoque<GrupoContrato | null>>(
      () =>
        moverClave(k.id, destino, grupo.id, grupo.contratoVersion, {
          visto: desde,
          clave: deMover.clave(loQueSeManda(destino, desde, tras)),
        })
          .catch(siFallaLaAccion(SIN_CONEXION))
          .then((r) => {
            if (esViejo(r)) {
              deMover.guardado({ grupo: grupo.id });
              releer();
            }
            return apartarChoque(r);
          }),
      (r) => {
        setChoque(r.choque);
        if (r.choque) return null;
        setMover(null);
        setCambio(true);
        setG(r.valor);
        return { mensaje: `${k.nombreCorto} pasó a otro grupo del contrato.` };
      },
      (ok) => {
        if (ok) return;
        setChoque(null);
        setMover(null);
      },
    );
  }
  /** Tras «Dejar lo de ahora» o un rechazo por versión vieja: el grupo como quedó. Si no se pudo leer, sigue el que hay. */
  function releer() {
    setCambio(true);
    void leerGrupo(id)
      .catch(siFallaLaAccion(SIN_CONEXION))
      .then((r) => {
        if (r.ok) setG(r.valor);
      });
  }
  function dejarElGrupo() {
    setChoqueAlQuitar(null);
    deQuitar.guardado({ claves: grupo.claves.map(claveCompleta) });
    releer();
  }
  // Quitarlo se repitió por mala señal y ya estaba otra vez en el contrato (1382).
  const volvioElGrupo =
    choqueAlQuitar?.tipo === "cambio" && choqueAlQuitar.datos[0]?.dato === "grupo";
  const nombreDeGrupo = (_: string, de: unknown) =>
    de === grupo.id
      ? grupo.nombre
      : (grupo.otrosGrupos.find((o) => o.id === de)?.nombre ?? "Otro grupo");

  function quitarOReponer(k: ClaveDeGrupo, quitar: boolean) {
    setQuitarK(null);
    setCambiosHechos([]);
    dosValores.poner(
      { id: k.id, nombre: `${k.nombreCorto} · ${claveCompleta(k)}` },
      !quitar,
      (g) =>
        quitarClave(k.id, grupo.id, quitar, grupo.contratoVersion, g).catch(
          siFallaLaAccion(SIN_CONEXION),
        ),
      (v) => {
        setCambio(true);
        setG(v.grupo);
        setCambiosHechos(v.cambios);
        return {
          mensaje: quitar
            ? `${k.nombreCorto} ya no está en el contrato desde hoy.`
            : `${k.nombreCorto} volvió al contrato.`,
        };
      },
    );
  }

  function agregar(clave: string, nombre: string) {
    guardar<GrupoContrato | null>(
      () =>
        agregarClavesAGrupo(grupo.id, [clave], deAgregar.clave(loQueSeManda(clave, null)))
          .catch(siFallaLaAccion(SIN_CONEXION))
          .then((r) => {
            if (esViejo(r)) {
              deAgregar.guardado({});
              releer();
            }
            return r;
          }),
      (nuevo) => {
        deAgregar.guardado({});
        setCambio(true);
        setG(nuevo);
        return { mensaje: `${nombre} quedó en el grupo, sin precio todavía.` };
      },
    );
  }

  return (
    <div className="flex flex-col gap-1 pb-6">
      {volver}
      <Grupo className="px-4 pt-3 pb-4">
        <p className="text-pie font-semibold text-texto-secundario">Grupo del contrato</p>
        <h2 className="pt-0.5 text-titulo-2 font-bold text-texto [overflow-wrap:anywhere]">
          {grupo.nombre}
        </h2>
        <p className="pt-1 text-subencabezado text-texto-secundario">
          Contrato {grupo.contratoAnio} · {grupo.contratoNumero}
          {grupo.pasaEn ? ` · pasó a otro proveedor el ${fechaCorta(grupo.pasaEn)}` : ""}
        </p>
        {soloLectura ? (
          <p className="pt-2 text-pie text-texto-secundario">
            Su contrato está desactivado: reactívalo para cambiarlo.
          </p>
        ) : (
          <div className="pt-3">
            <Boton
              variante="gris"
              icono="cruz"
              onClick={() => setQuitando(true)}
              disabled={ocupado}
              className="text-rojo-texto"
            >
              Quitar grupo
            </Boton>
          </div>
        )}
      </Grupo>

      <div className="flex items-center gap-2 px-4 pt-3 pb-1.5 text-pie font-semibold text-texto-secundario">
        <span className="flex-1">{plural(grupo.claves.length, "clave", "claves")}</span>
        <span>Precio sin IVA</span>
        <span className="w-11" aria-hidden="true" />
      </div>
      <Grupo>
        <ul role="list" className="flex list-none flex-col pl-0">
          {grupo.claves.map((k) => (
            <FilaPrecio
              key={k.id}
              k={k}
              alOpciones={soloLectura ? null : () => setOpciones(k)}
              alReleer={releer}
              alGuardado={(version, precio) => {
                setCambio(true);
                setG((x) =>
                  x
                    ? {
                        ...x,
                        claves: x.claves.map((y) =>
                          y.id === k.id ? { ...y, version, precio } : y,
                        ),
                      }
                    : x,
                );
              }}
            />
          ))}
          <li className="border-t border-separador first:border-t-0" hidden={soloLectura}>
            {agregando ? (
              <div className="flex flex-col gap-1 px-3 py-3">
                <div className="flex items-center gap-2">
                  <CampoBusqueda
                    valor={texto}
                    alCambiar={setTexto}
                    etiqueta="Buscar una clave del catálogo"
                    marcador="Busca la pieza o su clave"
                    enfocar
                  />
                  <Boton
                    variante="plano"
                    onClick={() => {
                      setAgregando(false);
                      setTexto("");
                    }}
                  >
                    Listo
                  </Boton>
                </div>
                <BuscadorDePiezas
                  texto={texto}
                  puestas={puestas}
                  ocupado={ocupado}
                  alAlternar={(r, puesta) => {
                    if (!puesta) agregar(r.clave, r.nombreCorto);
                  }}
                />
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setAgregando(true)}
                className="flex min-h-[3.25rem] w-full items-center gap-2.5 px-4 text-left text-cuerpo font-semibold text-acento focus-visible:outline-3 focus-visible:-outline-offset-3 focus-visible:outline-foco active:bg-resaltado"
              >
                <Icono nombre="mas" tamano={18} grosor={2.4} />
                Agregar clave
              </button>
            )}
          </li>
        </ul>
      </Grupo>
      <p className="px-4 pt-1.5 text-pie text-texto-secundario">
        Solo jefatura ve los precios. Se pueden poner después. El médico no ve los grupos: escoge
        sistemas de osteosíntesis.
      </p>
      {/* A la vista desde cualquier renglón: la lista puede ser más larga que la pantalla. */}
      {avisos ? <BarraInferior arriba={avisos} /> : null}
      <AvisoCambios cambios={cambiosHechos} hoy={hoy} className="pt-2" />

      <HojaAcciones
        abierto={opciones !== null}
        alCerrar={() => setOpciones(null)}
        titulo={opciones ? `${opciones.nombreCorto} · ${claveCompleta(opciones)}` : undefined}
        acciones={
          opciones
            ? [
                ...(grupo.otrosGrupos.length && !opciones.quitada
                  ? [
                      {
                        etiqueta: "Mover a otro grupo",
                        icono: "mover" as const,
                        alElegir: () => {
                          const k = opciones;
                          setOpciones(null);
                          setMover({ k, destino: null });
                        },
                      },
                    ]
                  : []),
                opciones.quitada
                  ? {
                      etiqueta: "Volver a ponerla",
                      icono: "deshacer" as const,
                      alElegir: () => {
                        const k = opciones;
                        setOpciones(null);
                        quitarOReponer(k, false);
                      },
                    }
                  : {
                      etiqueta: "Quitar del contrato",
                      icono: "cruz" as const,
                      destructiva: true,
                      alElegir: () => {
                        const k = opciones;
                        setOpciones(null);
                        setQuitarK(k);
                      },
                    },
              ]
            : []
        }
      />
      <ConfirmarAjuste
        abierto={quitarK !== null}
        titulo={quitarK ? `¿Quitar ${quitarK.nombreCorto}?` : "¿Quitar la clave?"}
        accion="Quitar"
        destructiva
        ocupado={ocupado}
        consecuencias={[
          {
            icono: "intercambio",
            color: "naranja",
            titulo: `${empresa || "Este proveedor"} deja de traerla desde hoy`,
            detalle: "Te avisamos si cambia de proveedor.",
          },
          {
            icono: "reloj",
            color: "azul",
            titulo: "Lo de antes no cambia",
            detalle: "Su precio y las cirugías antes de hoy siguen igual.",
          },
          {
            icono: "deshacer",
            color: "gris",
            titulo: "Se puede volver a poner",
            detalle: "Nada se borra.",
          },
        ]}
        alConfirmar={() => quitarK && quitarOReponer(quitarK, true)}
        alCerrar={() => setQuitarK(null)}
      />

      <Hoja
        abierto={mover !== null && mover.destino === null}
        alCerrar={() => setMover(null)}
        titulo="Mover a otro grupo"
        tamano="chico"
        accionIzquierda={
          <Boton variante="plano" onClick={() => setMover(null)}>
            Cancelar
          </Boton>
        }
      >
        <div className="flex flex-col gap-3">
          {mover ? (
            <p className="text-subencabezado text-texto-secundario">
              <b className="text-texto">{mover.k.nombreCorto}</b> · {claveCompleta(mover.k)}
            </p>
          ) : null}
          <Grupo>
            <ul role="list" className="flex list-none flex-col pl-0">
              {grupo.otrosGrupos.map((o) => (
                <li key={o.id} className="border-t border-separador first:border-t-0">
                  <button
                    type="button"
                    onClick={() => mover && moverA(mover.k, o.id)}
                    className="flex min-h-[3.25rem] w-full items-center gap-2 px-4 text-left text-cuerpo font-semibold text-texto focus-visible:outline-3 focus-visible:-outline-offset-3 focus-visible:outline-foco active:bg-resaltado"
                  >
                    <span className="flex-1 [overflow-wrap:anywhere]">{o.nombre}</span>
                    <Icono
                      nombre="chevron-derecha"
                      tamano={15}
                      grosor={2.6}
                      className="shrink-0 text-texto-cuaternario"
                    />
                  </button>
                </li>
              ))}
            </ul>
          </Grupo>
          <p className="text-pie text-texto-secundario">
            Solo cambia dónde aparece en el contrato; sigue con el mismo proveedor.
          </p>
        </div>
      </Hoja>
      <TarjetaDeChoque
        choque={choque}
        mio={{ grupo: mover?.destino }}
        visto={{ ...deMover.visto }}
        escribir={nombreDeGrupo}
        textos={{
          titulo: "Ya está en otro grupo",
          alAbrir: `Al abrir estaba en ${grupo.nombre}`,
          textoDejar: "Dejarla donde está",
          textoPoner: "Moverla al mío",
        }}
        descripcion={mover ? `${mover.k.nombreCorto} · ${claveCompleta(mover.k)}` : undefined}
        guardando={ocupado}
        // No hay nada escrito que conservar. El grupo no se relee: volver a moverla choca otra vez.
        alCerrar={() => {
          setChoque(null);
          setMover(null);
        }}
        alDejar={() => {
          setChoque(null);
          setMover(null);
          releer();
        }}
        alPoner={() =>
          choque &&
          mover?.destino &&
          moverA(mover.k, mover.destino, deMover.trasChoque(choque), choque)
        }
      />
      <TarjetaDeChoque
        choque={choqueAlQuitar}
        escribir={(_, v) =>
          (Array.isArray(v) ? v : [])
            .map((c) => grupo.claves.find((k) => claveCompleta(k) === c)?.nombreCorto ?? String(c))
            .join(", ")
        }
        textos={{
          titulo: volvioElGrupo ? "Alguien volvió a agregarlo" : "El grupo tiene claves nuevas",
          tuyo: "Quitar el grupo",
          alAbrir: `Al abrir tenía ${plural(grupo.claves.length, "clave", "claves")}`,
          textoDejar: "Dejar el grupo",
          textoPoner: "Quitarlo con todo",
        }}
        descripcion={grupo.nombre}
        guardando={ocupado}
        // Ya vio cómo está: quitarlo después es otro cambio, no una repetición.
        alCerrar={dejarElGrupo}
        alDejar={dejarElGrupo}
        alPoner={() => {
          const d = choqueAlQuitar?.tipo === "cambio" ? choqueAlQuitar.datos[0] : null;
          if (d)
            quitar(
              congelar({ claves: Array.isArray(d.ahora) ? d.ahora.map(String) : [] }),
              choqueAlQuitar,
            );
        }}
      />
      {dosValores.tarjeta}
      <Alerta
        abierto={quitando}
        alCerrar={() => setQuitando(false)}
        titulo={`¿Quitar «${grupo.nombre}»?`}
        mensaje={`Sus ${plural(grupo.claves.length, "clave", "claves")} dejan de estar en este contrato. Nada se borra: se puede volver a agregar con sus precios.`}
        acciones={[
          { etiqueta: "Cancelar", estilo: "cancelar", alElegir: () => setQuitando(false) },
          { etiqueta: "Quitar", estilo: "destructiva", alElegir: () => quitar(deQuitar.visto) },
        ]}
      />
    </div>
  );
}

const precioDe = (texto: string | null): number | null => {
  const v = leerPesos(texto ?? "");
  return v.ok ? v.valor : null;
};

function FilaPrecio({
  k,
  alOpciones,
  alReleer,
  alGuardado,
}: {
  k: ClaveDeGrupo;
  /** Mover a otro grupo, quitar o volver a poner (null: solo lectura). */
  alOpciones: (() => void) | null;
  alReleer: () => void;
  alGuardado: (version: number, precio: number | null) => void;
}) {
  // Solo mientras se escribe manda el campo; si no, enseña el precio que hay.
  const [texto, setTexto] = useState<string | null>(null);
  const { visto, clave, trasChoque, guardado } = useVisto(texto !== null ? k.id : null, {
    precio: k.precio,
  });
  const [choque, setChoque] = useState<Choque | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [listo, setListo] = useState(false);
  /** Se cerró la tarjeta con la X: el precio escrito sigue en el campo, pero no es el que hay. */
  const [sinGuardar, setSinGuardar] = useState(false);
  const [ocupado, iniciar] = useTransition();

  function guardar(desde = visto, tras: Choque | null = null) {
    if (texto === null) return;
    setSinGuardar(false);
    const x = precioPorGuardar(texto, desde.precio);
    setError(x.que === "invalido" ? "Precio no válido" : null);
    if (x.que === "nada") setTexto(null);
    if (x.que !== "guardar") return;
    const mio = x.precio;
    iniciar(async () => {
      const r = await ponerPrecio(k.id, mio, k.version, {
        visto: desde,
        clave: clave(loQueSeManda(mio, desde, tras)),
      }).catch(siFallaLaAccion(SIN_CONEXION));
      const d = apartarChoque(r);
      if (!d.ok) {
        setChoque(null);
        setError(d.error);
        if (esViejo(r)) {
          // Otra persona ya lo cambió: el campo enseña el que hay, y volver a escribir es otro guardado.
          guardado({ precio: k.precio });
          setTexto(null);
          alReleer();
        }
        return;
      }
      setChoque(d.valor.choque);
      if (d.valor.choque) return;
      guardado({ precio: mio });
      setTexto(null);
      setListo(true);
      alGuardado(d.valor.valor, mio);
    });
  }

  return (
    <li className="flex min-h-[3.75rem] items-center gap-2 py-1.5 pr-1 pl-4 [&+&]:border-t [&+&]:border-separador">
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="text-subencabezado font-semibold text-texto [overflow-wrap:anywhere]">
          {k.nombreCorto}
        </span>
        <span className="text-pie text-texto-secundario tabular-nums">
          {claveCompleta(k)}
          {k.excluida ? <span className="text-rojo-texto"> · excluida</span> : null}
          {k.pasaEn && k.quitada ? (
            <span className="text-naranja-texto"> · quitada desde el {fechaCorta(k.pasaEn)}</span>
          ) : k.pasaEn ? (
            ` · pasó a otro proveedor el ${fechaCorta(k.pasaEn)}`
          ) : (
            ""
          )}
        </span>
        {error ? (
          <span className="text-pie font-semibold text-rojo-texto" role="alert">
            {error}
          </span>
        ) : sinGuardar && texto !== null ? (
          <span className="text-pie font-semibold text-naranja-texto">Precio sin guardar</span>
        ) : null}
      </span>
      <label className="flex shrink-0 items-center gap-1.5">
        <span className="sr-only">Precio de {k.nombreCorto}</span>
        <span aria-hidden="true" className="text-cuerpo text-texto-secundario">
          $
        </span>
        <input
          value={texto ?? formatoPrecio(k.precio)}
          onFocus={() => setTexto((t) => t ?? formatoPrecio(k.precio))}
          onChange={(e) => {
            setTexto(e.currentTarget.value);
            setListo(false);
          }}
          onBlur={() => guardar()}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              e.currentTarget.blur();
            }
          }}
          inputMode="decimal"
          autoComplete="off"
          placeholder="Precio"
          disabled={ocupado}
          aria-invalid={error ? true : undefined}
          className="min-h-11 w-[7.5rem] rounded-[10px] bg-relleno px-3 text-right text-cuerpo text-texto tabular-nums outline-none placeholder:text-texto-terciario focus-visible:outline-3 focus-visible:outline-foco aria-invalid:bg-rojo-suave sm:w-32"
        />
      </label>
      <span className="sr-only" role="status">
        {listo ? `Precio de ${k.nombreCorto} guardado` : ""}
      </span>
      {alOpciones ? (
        <BotonIcono
          icono="mas-opciones"
          tono="neutro"
          etiqueta={`Opciones de ${k.nombreCorto}`}
          ayuda={k.quitada ? "Volver a ponerla" : "Mover a otro grupo o quitarla"}
          alTocar={alOpciones}
        />
      ) : (
        <span className="w-11 shrink-0" aria-hidden="true" />
      )}
      <TarjetaDeChoque
        choque={choque}
        mio={{ precio: precioDe(texto) }}
        visto={{ ...visto }}
        descripcion={`${k.nombreCorto} · ${claveCompleta(k)}`}
        guardando={ocupado}
        alCerrar={() => {
          setChoque(null);
          setSinGuardar(true);
        }}
        alDejar={() => {
          setChoque(null);
          if (choque) alGuardado(k.version, trasChoque(choque).precio);
          setTexto(null);
          alReleer();
        }}
        alPoner={() => choque && guardar(trasChoque(choque), choque)}
      />
    </li>
  );
}
