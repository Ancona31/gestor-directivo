"use client";

import { useSearchParams } from "next/navigation";
import { useEffect, useId, useState, useSyncExternalStore, type ReactNode } from "react";
import {
  Aviso,
  Boton,
  clases,
  EstadoVacio,
  Esqueleto,
  Icono,
  Insignia,
  Pantalla,
  PantallaEmpujada,
  prefiereMenosMovimiento,
} from "@/componentes/ui";
import { normalizarConsulta } from "@/lib/material/claves";
import {
  loTraeCorto,
  plural,
  type ClaveContratada,
  type RepartoSistema,
} from "@/lib/material/contratos";
import {
  agregarRenglon,
  agruparPorRegion,
  borradorDe,
  borradorVacio,
  copiaDe,
  juegoComoRenglon,
  nombreDeRegion,
  resumenRenglones,
  sistemaTrasRechazo,
  tieneCambios,
  type BorradorSistema,
  type DetalleSistema,
  type FilaSistema,
  type JuegoMaterial,
  type RegionConConteo,
} from "@/lib/material/sistemas";
import { siFallaLaAccion } from "@/lib/navegacion/acciones";
import { buscarSistemas, leerSistema } from "./acciones";
import { ProveedorDeQuienLoTrae, useQuienLoTrae } from "./contratadas";
import { EditorJuego } from "./EditorJuego";
import { EditorSistema } from "./EditorSistema";
import { CrearSistema, type Creacion } from "./CrearSistema";
import { CampoBusqueda } from "./piezas";
import { PestanasMaterial } from "../_comun/PestanasMaterial";
import { soloLeer } from "@/lib/navegacion/fila";

const ESPERA_BUSQUEDA_MS = 220;

/** Lo que se ve a la derecha (o empujado en el teléfono). */
type Vista =
  | { tipo: "nada" }
  | { tipo: "sistema"; id: string }
  | { tipo: "crear" }
  | { tipo: "juego"; id: string | null; volverA: Vista };

/**
 * Configuración › Material › Sistemas de osteosíntesis (maqueta material-completo.html, 2.ª vuelta):
 * «Crear sistema», buscador y la lista por región (plegada: nunca 141 filas de golpe), con los
 * juegos completos al final. Escritorio: lista angosta y editor ancho. Teléfono: el editor entra
 * empujando. Los borradores sin guardar, y el sistema a medio crear, sobreviven a mirar otro.
 */
export function Sistemas({
  contratadas = [],
  repartos = {},
  ...props
}: {
  sistemas: FilaSistema[];
  regiones: RegionConConteo[];
  juegos: JuegoMaterial[];
  /** Quién trae cada clave hoy y el reparto de cada sistema (Proveedores y contratos). */
  contratadas?: readonly ClaveContratada[];
  repartos?: Record<string, RepartoSistema>;
}) {
  return (
    <ProveedorDeQuienLoTrae contratadas={contratadas} repartos={repartos}>
      <ListaYEditor {...props} />
    </ProveedorDeQuienLoTrae>
  );
}

function ListaYEditor({
  sistemas,
  regiones,
  juegos,
}: {
  sistemas: FilaSistema[];
  regiones: RegionConConteo[];
  juegos: JuegoMaterial[];
}) {
  const quien = useQuienLoTrae();
  const parametros = useSearchParams();
  const [vista, setVista] = useState<Vista>(() => {
    const id = parametros.get("sistema");
    return id && sistemas.some((s) => s.id === id) ? { tipo: "sistema", id } : { tipo: "nada" };
  });
  const [consulta, setConsulta] = useState("");
  const [abiertas, setAbiertas] = useState<Record<string, boolean>>({});
  const [juegosAbiertos, setJuegosAbiertos] = useState(false);
  const [detalles, setDetalles] = useState<Record<string, DetalleSistema>>({});
  const [errorDetalle, setErrorDetalle] = useState<Record<string, string>>({});
  const [borradores, setBorradores] = useState<Record<string, BorradorSistema>>({});
  const [creacion, setCreacion] = useState<Creacion | null>(null);
  const [hecho, setHecho] = useState<string | null>(null);
  const busqueda = useBusquedaSistemas(consulta);
  // El editor se monta en UN solo lugar: a la derecha en escritorio o empujado en el teléfono
  // (dos copias tendrían cada una su estado y su vista previa).
  const escritorio = useEsEscritorio();

  // El detalle del sistema abierto: una vez, y otra si alguien lo cambió (la lista ya trae una
  // versión más nueva que la leída).
  const abierto = vista.tipo === "sistema" ? vista.id : null;
  const versionEnLista = sistemas.find((s) => s.id === abierto)?.version ?? 0;
  useEffect(() => {
    if (!abierto || (detalles[abierto]?.version ?? -1) >= versionEnLista) return;
    let vigente = true;
    void soloLeer(leerSistema, abierto)
      .catch(siFallaLaAccion(() => ({ ok: false as const, error: "No hubo conexión." })))
      .then((r) => {
        if (!vigente) return;
        if (r.ok) {
          setDetalles((d) => ({ ...d, [abierto]: r.valor }));
          // Lo que se estaba editando se conserva, con lo que se vio al empezar (tras un rechazo, junto con lo de
          // ahora); si no se cambió nada, se ve lo de ahora.
          setBorradores((b) => {
            const mio = b[abierto];
            if (!mio) return b;
            if (mio.mandado) return { ...b, [abierto]: sistemaTrasRechazo(mio, r.valor) };
            if (tieneCambios(mio)) return { ...b, [abierto]: { ...mio, version: r.valor.version } };
            const resto = { ...b };
            delete resto[abierto];
            return resto;
          });
        } else setErrorDetalle((e) => ({ ...e, [abierto]: r.error }));
      });
    return () => {
      vigente = false;
    };
  }, [abierto, detalles, versionEnLista]);

  function irA(v: Vista) {
    setVista(v);
    setHecho(null);
    // En escritorio, el editor arriba de la vista si quedó fuera.
    const editor = document.getElementById("editor-sistemas");
    if (editor && editor.getBoundingClientRect().top < 0)
      editor.scrollIntoView({
        block: "start",
        behavior: prefiereMenosMovimiento() ? "auto" : "smooth",
      });
    const url = new URL(window.location.href);
    if (v.tipo === "sistema") url.searchParams.set("sistema", v.id);
    else url.searchParams.delete("sistema");
    window.history.replaceState(window.history.state, "", url);
  }

  /** Se rechazó sin decir qué cambió: se relee siempre, aunque la lista todavía no traiga otra versión. */
  function releerTrasRechazo(id: string, mandado: BorradorSistema) {
    setBorradores((b) => ({ ...b, [id]: { ...(b[id] ?? mandado), mandado } }));
    setDetalles((d) => (d[id] ? { ...d, [id]: { ...d[id], version: 0 } } : d));
  }

  function descartar(id: string) {
    setBorradores((b) => {
      const resto = { ...b };
      delete resto[id];
      return resto;
    });
  }

  /** «Crear sistema» o «Duplicar y ajustar»; sin argumento, sigue el que quedó a medias. */
  function crear(nueva?: Creacion) {
    setCreacion((c) => nueva ?? c ?? { paso: 1, borrador: borradorVacio(), de: null });
    irA({ tipo: "crear" });
  }

  function guardado(d: DetalleSistema, mensaje: string) {
    setDetalles((x) => ({ ...x, [d.id]: d }));
    descartar(d.id);
    irA({ tipo: "sistema", id: d.id });
    setHecho(mensaje);
  }

  function juegoGuardado(j: JuegoMaterial, mensaje: string, volverA: Vista) {
    // Lo que incluye pudo cambiar: los sistemas abiertos se vuelven a leer.
    setDetalles({});
    // Si se creó desde un sistema, entra ya agregado a su borrador.
    const llave = volverA.tipo === "sistema" ? volverA.id : null;
    if (llave && borradores[llave])
      setBorradores((b) => ({ ...b, [llave]: agregarRenglon(b[llave], juegoComoRenglon(j)) }));
    irA(volverA.tipo === "nada" ? { tipo: "juego", id: j.id, volverA } : volverA);
    setHecho(mensaje);
  }

  const enBusqueda = normalizarConsulta(consulta) !== "";
  const grupos = agruparPorRegion(sistemas);
  const resultados = enBusqueda
    ? (busqueda.resultados ?? [])
        // Lo que se guardó después de buscar (nombre, activo) sale de la lista vigente.
        .map((r) => sistemas.find((s) => s.id === r.id) ?? r)
    : [];
  const sinGuardar = (id: string) => {
    const b = borradores[id];
    return !!b && tieneCambios(b);
  };
  const activos = sistemas.filter((s) => s.activo).length;

  const lista = (
    <div className="flex flex-col gap-3 pb-8">
      <Boton
        variante="primario"
        tamano="grande"
        ancho="completo"
        icono="mas"
        onClick={() => crear()}
      >
        {creacion ? "Seguir creando" : "Crear sistema"}
      </Boton>
      <CampoBusqueda
        valor={consulta}
        alCambiar={setConsulta}
        etiqueta="Buscar sistema"
        marcador="Buscar sistema o pieza"
      />
      <p className="px-1 text-pie text-texto-secundario" role="status">
        {plural(activos, "sistema", "sistemas")}, por región
        {quien.hay ? "" : " · sin contrato cargado"}
      </p>

      {enBusqueda ? (
        <section aria-label="Resultados" className="flex flex-col gap-1.5">
          {busqueda.error ? (
            <Aviso tono="error" titulo="No se pudo buscar" anunciar="urgente">
              {busqueda.error}
            </Aviso>
          ) : busqueda.resultados === null ? (
            <div className="px-1" role="status">
              <Esqueleto forma="linea" lineas={4} etiqueta="Buscando sistemas" />
            </div>
          ) : resultados.length === 0 ? (
            <EstadoVacio
              icono="lupa"
              titulo="Ningún sistema con eso"
              descripcion="Prueba con el hueso, la pieza o la clave."
            />
          ) : (
            <ul
              role="list"
              className="esquina-continua flex list-none flex-col overflow-hidden rounded-grupo bg-superficie pl-0 shadow-tarjeta"
            >
              {resultados.map((s) => (
                <FilaSistemaLista
                  key={s.id}
                  s={s}
                  conRegion
                  seleccionada={abierto === s.id}
                  sinGuardar={sinGuardar(s.id)}
                  alAbrir={() => irA({ tipo: "sistema", id: s.id })}
                />
              ))}
            </ul>
          )}
        </section>
      ) : (
        <ul
          role="list"
          aria-label="Sistemas por región"
          className="esquina-continua flex list-none flex-col overflow-hidden rounded-grupo bg-superficie pl-0 shadow-tarjeta"
        >
          {grupos.map((g) => (
            <GrupoRegion
              key={g.region}
              region={g.region}
              abierto={!!abiertas[g.region]}
              alAlternar={() => setAbiertas((a) => ({ ...a, [g.region]: !a[g.region] }))}
              cuantos={g.sistemas.length}
              porRevisar={g.sistemas.filter((s) => s.porRevisar).length}
            >
              {g.sistemas.map((s) => (
                <FilaSistemaLista
                  key={s.id}
                  s={s}
                  seleccionada={abierto === s.id}
                  sinGuardar={sinGuardar(s.id)}
                  alAbrir={() => irA({ tipo: "sistema", id: s.id })}
                />
              ))}
            </GrupoRegion>
          ))}
        </ul>
      )}

      <ul
        role="list"
        aria-label="Juegos completos"
        className="esquina-continua mt-2 flex list-none flex-col overflow-hidden rounded-grupo bg-superficie pl-0 shadow-tarjeta"
      >
        <GrupoRegion
          region="Juegos completos"
          icono="capas"
          abierto={juegosAbiertos}
          alAlternar={() => setJuegosAbiertos((v) => !v)}
          cuantos={juegos.length}
          porRevisar={0}
        >
          {juegos.map((j) => (
            <li key={j.id} className="border-t border-separador">
              <button
                type="button"
                onClick={() => irA({ tipo: "juego", id: j.id, volverA: { tipo: "nada" } })}
                aria-current={vista.tipo === "juego" && vista.id === j.id ? "true" : undefined}
                className="flex min-h-[3.25rem] w-full items-center gap-3 py-2 pr-3 pl-8 text-left focus-visible:outline-3 focus-visible:-outline-offset-3 focus-visible:outline-foco active:bg-resaltado aria-[current=true]:bg-acento-suave [@media(hover:hover)]:hover:bg-superficie-presionada/60"
              >
                <span className="flex min-w-0 flex-1 flex-col">
                  <span
                    className={
                      j.activo
                        ? "truncate text-subencabezado font-semibold text-texto"
                        : "truncate text-subencabezado font-semibold text-texto-secundario"
                    }
                  >
                    {j.nombre}
                  </span>
                  <span className="text-pie text-texto-secundario">
                    {j.claves.length} {j.claves.length === 1 ? "pieza" : "piezas"} · lo llevan{" "}
                    {j.sistemas}
                    {j.activo ? "" : " · desactivado"}
                  </span>
                </span>
                <Icono
                  nombre="chevron-derecha"
                  tamano={15}
                  grosor={2.6}
                  className="shrink-0 text-texto-cuaternario"
                />
              </button>
            </li>
          ))}
          <li className="border-t border-separador">
            <button
              type="button"
              onClick={() => irA({ tipo: "juego", id: null, volverA: { tipo: "nada" } })}
              className="flex min-h-[3.25rem] w-full items-center gap-2 pr-3 pl-8 text-left text-subencabezado font-semibold text-acento focus-visible:outline-3 focus-visible:-outline-offset-3 focus-visible:outline-foco active:bg-resaltado"
            >
              <Icono nombre="mas" tamano={16} grosor={2.6} />
              Crear juego completo
            </button>
          </li>
        </GrupoRegion>
      </ul>
    </div>
  );

  const avisoHecho = hecho ? (
    <Aviso tono="exito" anunciar="cortes">
      {hecho}
    </Aviso>
  ) : null;

  // ── Detalle ────────────────────────────────────────────────────────────────────────────────
  let detalle: ReactNode = null;
  let titulo = "";
  if (vista.tipo === "sistema") {
    const d = detalles[vista.id];
    titulo = d?.nombre ?? sistemas.find((s) => s.id === vista.id)?.nombre ?? "";
    detalle = d ? (
      <EditorSistema
        key={vista.id}
        borrador={borradores[vista.id] ?? borradorDe(d)}
        original={d}
        existentes={sistemas}
        regiones={regiones.map((r) => r.region)}
        juegos={juegos}
        alCambiar={(b) => setBorradores((x) => ({ ...x, [vista.id]: b }))}
        alGuardado={guardado}
        alDeshacer={() => descartar(vista.id)}
        alRechazo={(mandado) => releerTrasRechazo(vista.id, mandado)}
        alDuplicar={() => {
          const b = borradores[vista.id] ?? borradorDe(d);
          crear({
            paso: 1,
            borrador: copiaDe(b, juegos),
            de: { tipo: "copia", nombre: d.nombre },
          });
        }}
        alAbrirJuego={(id) => irA({ tipo: "juego", id, volverA: vista })}
        aviso={avisoHecho}
      />
    ) : errorDetalle[vista.id] ? (
      <Aviso tono="error" titulo="No se pudo abrir el sistema">
        {errorDetalle[vista.id]}
      </Aviso>
    ) : (
      <div className="flex flex-col gap-4" role="status">
        <Esqueleto forma="bloque" className="h-32 w-full" etiqueta="Abriendo el sistema" />
        <Esqueleto forma="linea" lineas={5} />
      </div>
    );
  } else if (vista.tipo === "crear" && creacion) {
    titulo = creacion.de?.tipo === "copia" ? "Duplicar sistema" : "Crear sistema";
    detalle = (
      <CrearSistema
        creacion={creacion}
        existentes={sistemas}
        regiones={regiones.map((r) => r.region)}
        juegos={juegos}
        alCambiar={setCreacion}
        alGuardado={(d, mensaje) => {
          setCreacion(null);
          guardado(d, mensaje);
        }}
        alCancelar={() => {
          setCreacion(null);
          irA({ tipo: "nada" });
        }}
      />
    );
  } else if (vista.tipo === "juego") {
    const j = vista.id ? (juegos.find((x) => x.id === vista.id) ?? null) : null;
    titulo = j?.nombre ?? "Juego completo nuevo";
    const volverA = vista.volverA;
    detalle = (
      <EditorJuego
        key={vista.id ?? "nuevo-juego"}
        juego={j}
        juegos={juegos}
        alGuardado={(nuevo, mensaje) => juegoGuardado(nuevo, mensaje, volverA)}
        alActivado={(mensaje) => {
          // Lo que se ofrece en los editores cambia: los sistemas abiertos se vuelven a leer.
          setDetalles({});
          setHecho(mensaje);
        }}
        alCancelar={() => irA(volverA)}
        aviso={avisoHecho}
      />
    );
  }

  return (
    <>
      <Pantalla
        titulo="Sistemas de osteosíntesis"
        ancho="amplio"
        encabezado={<PestanasMaterial actual="sistemas" />}
      >
        <div className="lg:grid lg:grid-cols-[minmax(18rem,22rem)_minmax(0,1fr)] lg:items-start lg:gap-6">
          <div className="min-w-0 lg:sticky lg:top-16 lg:-mx-1 lg:max-h-[calc(100dvh-5rem)] lg:overflow-y-auto lg:px-1 lg:pt-1">
            {lista}
          </div>
          <section
            id="editor-sistemas"
            aria-label="Editor"
            className="hidden min-w-0 scroll-mt-20 lg:block"
          >
            {(escritorio ? detalle : null) ?? (
              <EstadoVacio
                icono="lista"
                titulo="Elige un sistema o crea uno"
                descripcion="Lo que el médico elige al pedir: entra de golpe todo lo que viene puesto."
              />
            )}
          </section>
        </div>
      </Pantalla>
      <PantallaEmpujada
        abierto={!escritorio && vista.tipo !== "nada"}
        alVolver={() =>
          irA(
            vista.tipo === "juego" && vista.volverA.tipo !== "nada"
              ? vista.volverA
              : { tipo: "nada" },
          )
        }
        titulo={titulo}
        volverEtiqueta={
          vista.tipo === "juego" && vista.volverA.tipo !== "nada" ? "Sistema" : "Sistemas"
        }
      >
        <div className="mx-auto max-w-2xl px-4 pt-2">{escritorio ? null : detalle}</div>
      </PantallaEmpujada>
    </>
  );
}

function GrupoRegion({
  region,
  icono,
  abierto,
  alAlternar,
  cuantos,
  porRevisar,
  children,
}: {
  region: string;
  icono?: "capas";
  abierto: boolean;
  alAlternar: () => void;
  cuantos: number;
  porRevisar: number;
  children: ReactNode;
}) {
  const id = useId();
  return (
    <li className="[&+&]:border-t [&+&]:border-separador">
      <button
        type="button"
        aria-expanded={abierto}
        aria-controls={id}
        onClick={alAlternar}
        className="flex min-h-12 w-full items-center gap-2.5 px-4 text-left focus-visible:outline-3 focus-visible:-outline-offset-3 focus-visible:outline-foco active:bg-resaltado [@media(hover:hover)]:hover:bg-superficie-presionada/60"
      >
        <Icono
          nombre="chevron-derecha"
          tamano={15}
          grosor={2.6}
          className={clases(
            "shrink-0 text-texto-cuaternario transition-transform duration-(--duracion-media) ease-resorte motion-reduce:transition-none",
            abierto && "rotate-90",
          )}
        />
        {icono ? (
          <Icono nombre={icono} tamano={17} grosor={2.2} className="shrink-0 text-acento" />
        ) : null}
        <span className="min-w-0 flex-1 truncate text-subencabezado font-semibold text-texto">
          {nombreDeRegion(region)}
        </span>
        {porRevisar ? (
          <span className="text-pie text-naranja-texto tabular-nums" title="Por revisar">
            {porRevisar} por revisar
          </span>
        ) : null}
        <span className="min-w-6 text-right text-pie text-texto-secundario tabular-nums">
          {cuantos}
        </span>
      </button>
      <ul id={id} role="list" hidden={!abierto} className="flex list-none flex-col pl-0">
        {children}
      </ul>
    </li>
  );
}

function FilaSistemaLista({
  s,
  conRegion = false,
  seleccionada,
  sinGuardar,
  alAbrir,
}: {
  s: FilaSistema;
  conRegion?: boolean;
  seleccionada: boolean;
  sinGuardar: boolean;
  alAbrir: () => void;
}) {
  const quien = useQuienLoTrae();
  const detalle = [
    s.origen === "propio" ? "De la jefatura" : null,
    conRegion ? nombreDeRegion(s.region) : null,
    quien.hay ? loTraeCorto(quien.repartos[s.id]) : resumenRenglones(s.piezas, s.juegos),
  ]
    .filter(Boolean)
    .join(" · ");
  return (
    <li className="border-t border-separador first:border-t-0">
      <button
        type="button"
        onClick={alAbrir}
        aria-current={seleccionada ? "true" : undefined}
        aria-label={`${s.nombre}, ${detalle}${s.porRevisar ? ", por revisar" : ""}${s.activo ? "" : ", desactivado"}${sinGuardar ? ", sin guardar" : ""}`}
        className={clases(
          "flex min-h-[3.25rem] w-full items-center gap-2 py-2 pr-3 text-left focus-visible:outline-3 focus-visible:-outline-offset-3 focus-visible:outline-foco active:bg-resaltado aria-[current=true]:bg-acento-suave [@media(hover:hover)]:hover:bg-superficie-presionada/60",
          conRegion ? "pl-4" : "pl-8",
        )}
      >
        <span className="flex min-w-0 flex-1 flex-col">
          <span
            className={clases(
              "truncate text-subencabezado font-semibold",
              s.activo ? "text-texto" : "text-texto-secundario",
            )}
          >
            {s.nombre}
          </span>
          <span className="truncate text-pie text-texto-secundario">
            {detalle}
            {s.porRevisar ? <span className="text-naranja-texto"> · por revisar</span> : null}
          </span>
        </span>
        {sinGuardar ? <Insignia tono="naranja">Sin guardar</Insignia> : null}
        {!s.activo ? <Insignia tono="gris">Desactivado</Insignia> : null}
        <Icono
          nombre="chevron-derecha"
          tamano={15}
          grosor={2.6}
          className="shrink-0 text-texto-cuaternario"
        />
      </button>
    </li>
  );
}

const ESCRITORIO = "(min-width: 1024px)";
function suscribirAncho(avisar: () => void) {
  const m = window.matchMedia(ESCRITORIO);
  m.addEventListener("change", avisar);
  return () => m.removeEventListener("change", avisar);
}
/** ¿Pantalla de escritorio (lista y editor lado a lado)? En el servidor, no. */
function useEsEscritorio(): boolean {
  return useSyncExternalStore(
    suscribirAncho,
    () => window.matchMedia(ESCRITORIO).matches,
    () => false,
  );
}

/** Búsqueda en el servidor con espera breve al teclear; una respuesta vieja no pisa la nueva. */
function useBusquedaSistemas(texto: string): {
  resultados: FilaSistema[] | null;
  error: string | null;
} {
  const q = normalizarConsulta(texto);
  const [respuesta, setRespuesta] = useState<{
    q: string;
    resultados: FilaSistema[];
    error: string | null;
  } | null>(null);
  useEffect(() => {
    if (!q) return;
    let vigente = true;
    const id = window.setTimeout(() => {
      void soloLeer(buscarSistemas, q)
        .catch(siFallaLaAccion(() => ({ ok: false as const, error: "No hubo conexión." })))
        .then((r) => {
          if (!vigente) return;
          setRespuesta(
            r.ok ? { q, resultados: r.valor, error: null } : { q, resultados: [], error: r.error },
          );
        });
    }, ESPERA_BUSQUEDA_MS);
    return () => {
      vigente = false;
      window.clearTimeout(id);
    };
  }, [q]);
  const vigente = respuesta?.q === q ? respuesta : null;
  return { resultados: vigente?.resultados ?? null, error: vigente?.error ?? null };
}
