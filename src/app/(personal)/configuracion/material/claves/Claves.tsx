"use client";

import { useEffect, useId, useState } from "react";
import {
  Aviso,
  Boton,
  clases,
  EstadoVacio,
  Esqueleto,
  FilaLista,
  Icono,
  Lista,
  Pantalla,
  PantallaEmpujada,
} from "@/componentes/ui";
import { useDireccionPropia } from "@/componentes/navegacion/useDireccionPropia";
import { InsigniaPropia } from "@/componentes/material/InsigniaPropia";
import {
  CATEGORIA_PROPIA,
  claveDeMaterial,
  contarClaves,
  type CategoriaMaterial,
} from "@/lib/material/claves";
import type {
  CategoriaConConteo,
  FichaClave as Ficha,
  ResultadoClave,
} from "@/lib/material/lectura";
import { siFallaLaAccion } from "@/lib/navegacion/acciones";
import { useCambios } from "../../../jefatura/_componentes/useCambios";
import { agregarClavePropia, deshacerClavePropia, fichaDeClave } from "../acciones";
import { FichaClave } from "./FichaClave";
import { FichaPropia } from "./FichaPropia";
import { HojaClavePropia, type ClavePorAgregar } from "./HojaClavePropia";
import { useBusquedaClaves } from "./useBusquedaClaves";
import { PestanasMaterial } from "../_comun/PestanasMaterial";
import { soloLeer } from "@/lib/navegacion/fila";

const SIN_CONEXION = () => ({
  ok: false as const,
  error: "No hubo conexión. Vuelve a intentarlo.",
});

/** Cuántas claves se ven antes de «Ver más» (nunca una lista de cientos). */
export const POR_PAGINA = 25;

/**
 * Configuración › Material › Catálogo de claves (maqueta
 * material-configuracion.html): buscador grande en lenguaje ortopédico, categorías con su conteo y
 * la ficha de la clave. Escritorio: lista angosta a la izquierda y ficha ancha a la derecha.
 * Teléfono: la ficha entra empujando, con regreso. La clave abierta queda en la dirección
 * (?clave=…) para volver a ella.
 */
export function Claves({ total, categorias }: { total: number; categorias: CategoriaConConteo[] }) {
  const { poner: ponerDireccion, consulta: parametros } = useDireccionPropia();
  const [consulta, setConsulta] = useState("");
  const [categoria, setCategoria] = useState<CategoriaMaterial | null>(null);
  const [verMas, setVerMas] = useState(0);
  const [recarga, setRecarga] = useState(0);
  const [abierta, setAbierta] = useState<string | null>(() =>
    claveDeMaterial(parametros.get("clave")),
  );
  const [ficha, setFicha] = useState<{ clave: string; ficha: Ficha | null; error: string | null }>({
    clave: "",
    ficha: null,
    error: null,
  });
  /** La hoja «Clave personalizada», con lo que ya se había escrito en el buscador. */
  const [hoja, setHoja] = useState<{ clave: string; descripcion: string } | null>(null);
  const [rechazos, setRechazos] = useState(0);
  const [nota, setNota] = useState<string | null>(null);
  const altas = useCambios();
  const busqueda = useBusquedaClaves(consulta, consulta.trim() ? null : categoria, recarga);

  // La ficha de la clave abierta (y de nuevo si se pide otra).
  useEffect(() => {
    if (!abierta) return;
    let vigente = true;
    void soloLeer(fichaDeClave, abierta)
      .catch(siFallaLaAccion(() => ({ ok: false as const, error: "No hubo conexión." })))
      .then((r) => {
        if (!vigente) return;
        setFicha(
          r.ok
            ? { clave: abierta, ficha: r.valor, error: null }
            : { clave: abierta, ficha: null, error: r.error },
        );
      });
    return () => {
      vigente = false;
    };
  }, [abierta]);

  /** Lo que toca la persona: lo que se decía de la anterior ya no va. */
  function abrir(clave: string | null) {
    altas.limpiar();
    setNota(null);
    poner(clave);
  }

  function agregarDesde(texto: string) {
    altas.limpiar();
    setNota(null);
    const t = texto.trim();
    const pareceClave = /\d{3}/.test(t) && !/\s/.test(t);
    setHoja(pareceClave ? { clave: t, descripcion: "" } : { clave: "", descripcion: t });
  }

  function agregar(c: ClavePorAgregar) {
    altas.guardar(
      () =>
        agregarClavePropia(c.clave, c.descripcion, c.vistas, c.guardado).catch(
          siFallaLaAccion(SIN_CONEXION),
        ),
      ({ clave }) => {
        setHoja(null);
        setConsulta("");
        setCategoria(CATEGORIA_PROPIA);
        setVerMas(0);
        setRecarga((n) => n + 1);
        poner(clave);
        return {
          mensaje: `Agregada: ${clave}. Ya la pueden pedir.`,
          deshacer: async () => {
            const r = await deshacerClavePropia(clave).catch(siFallaLaAccion(SIN_CONEXION));
            if (r.ok) {
              poner(null);
              setRecarga((n) => n + 1);
            }
            return r;
          },
        };
      },
      (ok) => {
        if (!ok) setRechazos((n) => n + 1);
      },
    );
  }

  function poner(clave: string | null) {
    setAbierta(clave);
    const url = new URL(window.location.href);
    if (clave) url.searchParams.set("clave", clave);
    else url.searchParams.delete("clave");
    ponerDireccion(url);
  }

  function cambio(nueva: Ficha) {
    // «Agregada… ya la pueden pedir» deja de valer con el cambio que sigue.
    altas.limpiar();
    setNota(null);
    // Si llega tarde y ya se abrió otra, no la reemplaza.
    setFicha((f) =>
      f.clave === nueva.clave ? { clave: nueva.clave, ficha: nueva, error: null } : f,
    );
    // El nombre pudo cambiar: la lista vuelve a preguntar.
    setRecarga((n) => n + 1);
  }

  const fichaVigente = ficha.clave === abierta ? ficha : null;
  const textoActivo = consulta.trim() !== "";
  const resultados = busqueda.resultados;
  const visibles = resultados?.slice(0, POR_PAGINA * (verMas + 1)) ?? [];
  const regreso = textoActivo ? "Resultados" : (categoria ?? "Catálogo");

  const lista = (
    <div className="flex flex-col gap-4">
      <BuscadorGrande
        valor={consulta}
        alCambiar={(v) => {
          setConsulta(v);
          setVerMas(0);
        }}
      />
      {busqueda.error ? (
        <Aviso tono="error" titulo="No se pudo buscar" anunciar="urgente">
          {busqueda.error}
        </Aviso>
      ) : null}
      {textoActivo || categoria ? (
        <section
          aria-label={textoActivo ? "Resultados" : categoria!}
          className="flex flex-col gap-2"
        >
          {!textoActivo && categoria ? (
            <div className="flex flex-col gap-0.5 px-1">
              <button
                type="button"
                onClick={() => {
                  setCategoria(null);
                  setVerMas(0);
                }}
                className="-ml-1 inline-flex min-h-11 w-fit items-center gap-1 rounded-[10px] px-1 text-cuerpo text-acento focus-visible:outline-3 focus-visible:outline-foco active:opacity-50"
              >
                <Icono nombre="chevron-derecha" tamano={17} grosor={2.6} className="rotate-180" />
                Categorías
              </button>
              <h2 className="text-titulo-3 font-bold text-texto">{categoria}</h2>
            </div>
          ) : null}
          {busqueda.activa && resultados === null ? (
            <div className="px-1" role="status">
              <Esqueleto forma="linea" lineas={4} etiqueta="Buscando claves" />
            </div>
          ) : resultados?.length === 0 && !textoActivo && categoria === CATEGORIA_PROPIA ? (
            <p className="px-1 text-subencabezado text-texto-secundario">Todavía no hay ninguna.</p>
          ) : resultados && resultados.length === 0 ? (
            <EstadoVacio
              icono="lupa"
              titulo="Sin resultados"
              descripcion="Prueba con otra palabra, la medida o la clave."
              accion={
                <Boton variante="tintado" onClick={() => agregarDesde(consulta)}>
                  Agregar clave personalizada
                </Boton>
              }
            />
          ) : resultados ? (
            <Lista
              titulo={
                <span role="status" aria-live="polite">
                  {contarClaves(resultados.length)}
                  {textoActivo && resultados.length >= 50 ? " o más: afina la búsqueda" : ""}
                </span>
              }
            >
              {visibles.map((r) => (
                <FilaResultado
                  key={r.clave}
                  r={r}
                  abierta={r.clave === abierta}
                  alAbrir={() => abrir(r.clave)}
                />
              ))}
              {resultados.length > visibles.length ? (
                <FilaLista
                  accion
                  onClick={() => setVerMas((n) => n + 1)}
                  titulo={`Ver más (${resultados.length - visibles.length})`}
                />
              ) : null}
            </Lista>
          ) : null}
        </section>
      ) : (
        <section aria-labelledby="titulo-categorias" className="flex flex-col gap-2">
          <h2 id="titulo-categorias" className="px-1 text-pie font-semibold text-texto-secundario">
            {contarClaves(total)} de trauma, ortopedia y columna
          </h2>
          <ul role="list" className="grid list-none grid-cols-2 gap-2 pl-0">
            {categorias.map((c) => (
              <li key={c.categoria} className="flex">
                <button
                  type="button"
                  onClick={() => {
                    setCategoria(c.categoria);
                    setVerMas(0);
                  }}
                  aria-label={`${c.categoria}: ${contarClaves(c.claves)}`}
                  className="esquina-continua boton-resorte flex min-h-[4.5rem] w-full flex-col items-start justify-between gap-2 rounded-[14px] bg-superficie px-3.5 py-3 text-left shadow-tarjeta focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-foco active:bg-superficie-presionada [@media(hover:hover)]:hover:bg-superficie-presionada/60"
                >
                  <span className="text-subencabezado font-semibold text-texto">{c.categoria}</span>
                  <span className="text-pie text-texto-secundario tabular-nums">{c.claves}</span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );

  const avisos = hoja ? null : nota ? (
    <Aviso tono="info" anunciar="cortes">
      {nota}
    </Aviso>
  ) : (
    altas.avisos
  );

  const detalle = !abierta ? null : fichaVigente?.ficha ? (
    fichaVigente.ficha.categoria === CATEGORIA_PROPIA ? (
      <FichaPropia key={abierta} ficha={fichaVigente.ficha} alCambiar={cambio} />
    ) : (
      <FichaClave ficha={fichaVigente.ficha} alCambiar={cambio} alAbrir={abrir} />
    )
  ) : fichaVigente?.error ? (
    <Aviso tono="error" titulo="No se pudo abrir la clave">
      {fichaVigente.error}
    </Aviso>
  ) : (
    <div className="flex flex-col gap-4" role="status">
      <Esqueleto forma="bloque" className="h-28 w-full" etiqueta="Abriendo la clave" />
      <Esqueleto forma="linea" lineas={3} />
    </div>
  );

  return (
    <>
      <Pantalla
        titulo="Catálogo de claves"
        ancho="amplio"
        acciones={<Boton onClick={() => agregarDesde("")}>Agregar clave personalizada</Boton>}
        encabezado={<PestanasMaterial actual="claves" />}
      >
        <div className="lg:grid lg:grid-cols-[minmax(18rem,22rem)_minmax(0,1fr)] lg:items-start lg:gap-6">
          <div className="min-w-0 pb-8">{lista}</div>
          <section
            aria-label="Ficha de la clave"
            className="hidden min-w-0 lg:flex lg:flex-col lg:gap-4"
          >
            {avisos}
            {detalle ?? (
              <EstadoVacio
                icono="etiqueta"
                titulo="Busca una pieza o elige una categoría"
                descripcion="Como la dices en quirófano: «cortical 4.5», «DHS», «placa volar» o su clave."
              />
            )}
          </section>
        </div>
      </Pantalla>

      <PantallaEmpujada
        abierto={abierta !== null}
        alVolver={() => abrir(null)}
        titulo={fichaVigente?.ficha?.nombreCorto ?? ""}
        volverEtiqueta={regreso}
      >
        <div className="mx-auto flex max-w-2xl flex-col gap-4 px-4 pt-2">
          {avisos}
          {detalle}
        </div>
      </PantallaEmpujada>

      {hoja ? (
        <HojaClavePropia
          inicial={hoja}
          alCerrar={() => {
            altas.limpiar();
            setHoja(null);
          }}
          alAgregar={agregar}
          alUsar={(clave) => {
            setHoja(null);
            setConsulta("");
            setCategoria(null);
            abrir(clave);
            setNota("No se agregó nada: es la que ya existe.");
          }}
          ocupado={altas.ocupado}
          error={altas.error}
          recarga={rechazos}
        />
      ) : null}
    </>
  );
}

function FilaResultado({
  r,
  abierta,
  alAbrir,
}: {
  r: ResultadoClave;
  abierta: boolean;
  alAbrir: () => void;
}) {
  return (
    <FilaLista
      onClick={alAbrir}
      seleccionada={abierta}
      etiqueta={`${r.nombreCorto}, clave ${r.clave}${r.porRevisar ? ", por revisar" : ""}${r.categoria === CATEGORIA_PROPIA ? ", propia del servicio" : ""}`}
      titulo={<span className="line-clamp-2">{r.nombreCorto}</span>}
      detalle={
        <span className="tabular-nums">
          {r.clave}
          {r.porRevisar ? <span className="text-naranja-texto"> · por revisar</span> : null}
          {r.excluida ? <span className="text-rojo-texto"> · excluida</span> : null}
          {r.oculta ? " · oculta" : null}
          {r.categoria === CATEGORIA_PROPIA ? (
            <span className="mt-1 flex">
              <InsigniaPropia />
            </span>
          ) : null}
        </span>
      }
    />
  );
}

function BuscadorGrande({ valor, alCambiar }: { valor: string; alCambiar: (v: string) => void }) {
  const id = useId();
  return (
    <div role="search" className="flex">
      <label
        htmlFor={id}
        className="relative flex h-[3.25rem] min-w-0 flex-1 items-center rounded-[14px] bg-relleno focus-within:outline-3 focus-within:outline-foco"
      >
        <span className="sr-only">Buscar una clave como la dices</span>
        <Icono
          nombre="lupa"
          tamano={20}
          grosor={2.3}
          className="pointer-events-none absolute left-4 text-texto-secundario"
        />
        <input
          id={id}
          type="search"
          enterKeyHint="search"
          autoComplete="off"
          spellCheck={false}
          value={valor}
          onChange={(e) => alCambiar(e.currentTarget.value)}
          onKeyDown={(e) => {
            if (e.key === "Escape") alCambiar("");
          }}
          placeholder="Cortical 4.5, DHS…"
          className={clases(
            "h-full min-w-0 flex-1 appearance-none bg-transparent pr-12 pl-12 text-titulo-3 text-texto outline-none placeholder:text-texto-secundario [&::-webkit-search-cancel-button]:appearance-none",
          )}
        />
        {valor ? (
          <button
            type="button"
            aria-label="Borrar búsqueda"
            title="Borrar búsqueda"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => alCambiar("")}
            className="absolute right-1 flex size-11 items-center justify-center rounded-full text-texto-cuaternario focus-visible:outline-3 focus-visible:outline-foco"
          >
            <Icono nombre="borrar-circulo" tamano={19} />
          </button>
        ) : null}
      </label>
    </div>
  );
}
