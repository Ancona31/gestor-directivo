"use client";

import { useEffect, useId, useState, type ReactNode } from "react";
import { Aviso, Boton, Esqueleto, Icono, useVisto } from "@/componentes/ui";
import { comparable, limpiarTexto } from "@/lib/material/claves";
import {
  borradorDeGrupo,
  plural,
  quienTraeGrupo,
  type GrupoDisponible,
} from "@/lib/material/contratos";
import { medidaDeClave } from "@/lib/material/rangos";
import {
  agregarRenglon,
  avisoDeRepetido,
  cerrarMedida,
  encendidos,
  erroresDeBorrador,
  firmaBorrador,
  juegoComoRenglon,
  llaveRenglon,
  NOMBRE_SISTEMA_MAX,
  nombreDeRenglon,
  nombreOcupado,
  otraMedida,
  piezaComoRenglon,
  ponerMedida,
  ponerOpcional,
  renglonesParaGuardar,
  type BorradorSistema,
  type DetalleSistema,
  type JuegoMaterial,
  type RenglonBorrador,
} from "@/lib/material/sistemas";
import { esViejo } from "@/lib/material/guardado";
import { loQueSeManda } from "@/lib/material/repetir";
import { siFallaLaAccion } from "@/lib/navegacion/acciones";
import { useCambios } from "../../../jefatura/_componentes/useCambios";
import { useBusquedaClaves } from "../claves/useBusquedaClaves";
import { leerGruposDisponibles } from "../proveedores/acciones";
import { guardarSistema } from "./acciones";
import { CampoRegion } from "./CampoRegion";
import { useQuienLoTrae } from "./contratadas";
import {
  AccionDeRenglon,
  AvisoDeMedida,
  CampoMedida,
  NombreDeRenglon,
  PuestaUOpcional,
} from "./medidas";
import { BarraInferior, CampoBusqueda, textoContratada } from "./piezas";
import { soloLeer } from "@/lib/navegacion/fila";

/** Cuántos resultados se ven a la vez: la idea es buscar, no recorrer el catálogo. */
const RESULTADOS = 7;

export type PasoCrear = 1 | 2 | 3;

/** Lo que se está creando: sobrevive a mirar otro sistema y volver. */
export interface Creacion {
  paso: PasoCrear;
  borrador: BorradorSistema;
  /** «Copia de DHS» o «Con las piezas de Grupo 3»; null: en blanco. */
  de: { tipo: "copia" | "grupo"; nombre: string } | null;
}

export function Paso({ n }: { n: PasoCrear }) {
  return (
    <p className="inline-flex items-center gap-1.5 px-1 text-pie font-semibold text-texto-secundario">
      <span
        aria-hidden="true"
        className="inline-grid size-5 place-items-center rounded-full bg-acento-solido text-leyenda-2 text-sobre-acento"
      >
        {n}
      </span>
      <span>
        <span className="sr-only">Paso {n} </span>de 3
      </span>
    </p>
  );
}

const TARJETA =
  "esquina-continua flex list-none flex-col overflow-hidden rounded-grupo bg-superficie pl-0 shadow-tarjeta";

/**
 * «Crear sistema» y «Duplicar y ajustar» (maqueta material-completo.html, 2.ª vuelta), en tres
 * pasos: 1. nombre y región · 2. piezas y juegos (buscar y tocar; la medida, solo si define la
 * pieza) · 3. qué viene puesto y qué queda opcional, y guardar.
 */
export function CrearSistema({
  creacion,
  existentes,
  regiones,
  juegos,
  alCambiar,
  alGuardado,
  alCancelar,
}: {
  creacion: Creacion;
  existentes: readonly { id: string; nombre: string }[];
  regiones: readonly string[];
  juegos: readonly JuegoMaterial[];
  alCambiar: (c: Creacion) => void;
  alGuardado: (d: DetalleSistema, mensaje: string) => void;
  alCancelar: () => void;
}) {
  const [eligiendoGrupo, setEligiendoGrupo] = useState(false);
  const { paso, borrador } = creacion;
  const cambiar = (b: BorradorSistema) => alCambiar({ ...creacion, borrador: b });
  const ir = (p: PasoCrear) => alCambiar({ ...creacion, paso: p });
  if (eligiendoGrupo)
    return (
      <ElegirGrupo
        alVolver={() => setEligiendoGrupo(false)}
        alElegir={(g) => {
          const b = borradorDeGrupo(g, juegos);
          alCambiar({
            paso: 1,
            de: { tipo: "grupo", nombre: g.nombre },
            borrador: {
              ...b,
              nombre: limpiarTexto(borrador.nombre) ? borrador.nombre : b.nombre,
              region: borrador.region,
            },
          });
          setEligiendoGrupo(false);
        }}
      />
    );
  if (paso === 1)
    return (
      <NombreYRegion
        creacion={creacion}
        existentes={existentes}
        regiones={regiones}
        alCambiar={cambiar}
        alTomarGrupo={() => setEligiendoGrupo(true)}
        alSeguir={() => ir(2)}
        alCancelar={alCancelar}
      />
    );
  if (paso === 2)
    return (
      <PiezasYJuegos
        borrador={borrador}
        juegos={juegos}
        alCambiar={cambiar}
        alVolver={() => ir(1)}
        alSeguir={() => ir(3)}
      />
    );
  return (
    <PuestasYGuardar
      borrador={borrador}
      existentes={existentes}
      alCambiar={cambiar}
      alVolver={() => ir(2)}
      alGuardado={alGuardado}
    />
  );
}

function NombreYRegion({
  creacion,
  existentes,
  regiones,
  alCambiar,
  alTomarGrupo,
  alSeguir,
  alCancelar,
}: {
  creacion: Creacion;
  existentes: readonly { id: string; nombre: string }[];
  regiones: readonly string[];
  alCambiar: (b: BorradorSistema) => void;
  alTomarGrupo: () => void;
  alSeguir: () => void;
  alCancelar: () => void;
}) {
  const id = useId();
  const { borrador: b, de } = creacion;
  const choca = nombreOcupado(b.nombre, existentes, null);
  const errores = erroresDeBorrador(b, existentes);
  const listo = !errores.nombre && !errores.region;
  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        if (listo) alSeguir();
      }}
    >
      <Paso n={1} />
      <div className="esquina-continua flex flex-col gap-4 rounded-grupo bg-superficie px-4 pt-3.5 pb-4 shadow-tarjeta">
        <div className="flex flex-col gap-0.5">
          <h2 className="text-titulo-2 font-bold text-texto [overflow-wrap:anywhere]">
            {de?.tipo === "copia" ? `Copia de ${de.nombre}` : "Crear sistema"}
          </h2>
          <p className="text-subencabezado text-texto-secundario">
            {de?.tipo === "grupo"
              ? `Con las piezas de «${de.nombre}».`
              : "Lo que se usa junto en una cirugía, con un nombre que tus médicos reconozcan."}
          </p>
        </div>
        <div className="flex flex-col gap-1">
          <label htmlFor={`${id}-nombre`} className="text-pie font-semibold text-texto-secundario">
            Nombre
          </label>
          <input
            id={`${id}-nombre`}
            value={b.nombre}
            onChange={(e) => alCambiar({ ...b, nombre: e.currentTarget.value })}
            // Se acaba de tocar «Crear sistema» o «Duplicar y ajustar»: lo primero es el nombre.
            autoFocus
            maxLength={NOMBRE_SISTEMA_MAX}
            autoComplete="off"
            enterKeyHint="next"
            placeholder="p. ej. Obenque de olécranon"
            aria-invalid={choca ? true : undefined}
            aria-describedby={`${id}-choca`}
            className="min-h-11 w-full rounded-[10px] bg-relleno px-3 text-cuerpo text-texto outline-none placeholder:text-texto-terciario focus-visible:outline-3 focus-visible:outline-foco"
          />
          <p
            id={`${id}-choca`}
            role="status"
            className="text-pie font-semibold text-naranja-texto empty:hidden"
          >
            {choca ? `Ya hay un sistema que se llama «${choca}». Ponle otro.` : null}
          </p>
        </div>
        <CampoRegion
          valor={b.region}
          regiones={regiones}
          alCambiar={(region) => alCambiar({ ...b, region })}
        />
      </div>
      {de ? null : (
        <button
          type="button"
          onClick={alTomarGrupo}
          className="inline-flex min-h-11 w-fit items-center gap-2 rounded-[10px] px-1 text-left text-subencabezado font-semibold text-acento focus-visible:outline-3 focus-visible:outline-foco active:opacity-50"
        >
          <Icono nombre="documento" tamano={17} grosor={2.2} className="shrink-0" />O tomar las
          piezas de un grupo del contrato
        </button>
      )}
      <BarraInferior>
        <Boton variante="gris" onClick={alCancelar} className="flex-1 sm:ml-auto sm:flex-none">
          Cancelar
        </Boton>
        <Boton
          variante="primario"
          type="submit"
          disabled={!listo}
          className="min-w-32 flex-1 sm:flex-none"
        >
          Siguiente
        </Boton>
      </BarraInferior>
    </form>
  );
}

function PiezasYJuegos({
  borrador: b,
  juegos,
  alCambiar,
  alVolver,
  alSeguir,
}: {
  borrador: BorradorSistema;
  juegos: readonly JuegoMaterial[];
  alCambiar: (b: BorradorSistema) => void;
  alVolver: () => void;
  alSeguir: () => void;
}) {
  const [texto, setTexto] = useState("");
  /** El renglón cuya medida se acaba de pedir: ahí va el foco. */
  const [enfocar, setEnfocar] = useState<string | null>(null);
  const busqueda = useBusquedaClaves(texto);
  const quien = useQuienLoTrae();
  const renglones = encendidos(b);
  const repetido = avisoDeRepetido(b);
  const palabras = comparable(texto).split(" ").filter(Boolean);
  const juegosHallados = palabras.length
    ? juegos.filter(
        (j) =>
          j.activo &&
          !renglones.some((r) => r.tipo === "juego" && r.juegoId === j.id) &&
          palabras.every((p) => comparable(j.nombre).includes(p)),
      )
    : [];
  const piezas = (busqueda.resultados ?? []).slice(0, RESULTADOS);

  /** Tocar un resultado lo mete; si la pieza ya estaba, entra otra vez para ponerle otra medida. */
  function meter(r: Parameters<typeof agregarRenglon>[1]) {
    const ya = renglones.findLast((x) =>
      r.tipo === "pieza"
        ? x.tipo === "pieza" && x.clave === r.clave
        : llaveRenglon(x) === llaveRenglon(r),
    );
    if (ya && r.tipo === "pieza") {
      const otra = otraMedida(b, ya.uid);
      alCambiar(otra.borrador);
      setEnfocar(otra.uid);
    } else {
      const nuevo = agregarRenglon(b, r);
      alCambiar(nuevo);
      setEnfocar(nuevo.renglones.at(-1)?.uid ?? null);
    }
    setTexto("");
  }

  return (
    <div className="flex flex-col gap-3">
      <Paso n={2} />
      <div className="esquina-continua flex flex-col gap-3 rounded-grupo bg-superficie px-4 pt-3.5 pb-4 shadow-tarjeta">
        <div className="flex flex-col gap-0.5">
          <h2 className="text-titulo-2 font-bold text-texto [overflow-wrap:anywhere]">
            {limpiarTexto(b.nombre)}
          </h2>
          <p className="text-subencabezado text-texto-secundario">Busca y toca: entra.</p>
        </div>
        <CampoBusqueda
          valor={texto}
          alCambiar={setTexto}
          etiqueta="Buscar piezas y juegos"
          marcador="Clavo K, placa DCP…"
          grande
          enfocar={renglones.length === 0}
        />
      </div>

      {texto.trim() ? (
        busqueda.error ? (
          <Aviso tono="error" titulo="No se pudo buscar" anunciar="urgente">
            {busqueda.error}
          </Aviso>
        ) : (
          <ul role="list" aria-label="Resultados" className={TARJETA}>
            {juegosHallados.map((j) => (
              <Resultado
                key={j.id}
                nombre={j.nombre}
                detalle="Juego completo"
                alTocar={() => meter(juegoComoRenglon(j))}
              />
            ))}
            {piezas.map((p) => (
              <Resultado
                key={p.clave}
                nombre={p.nombreCorto}
                detalle={
                  <>
                    {[p.clave, medidaDeClave(p.descripcion)?.texto].filter(Boolean).join(" · ")}
                    {textoContratada(quien, p.clave)}
                  </>
                }
                alTocar={() => meter(piezaComoRenglon({ ...p, tipoClave: p.tipo }))}
              />
            ))}
            {piezas.length + juegosHallados.length === 0 ? (
              <li className="px-4 py-4 text-pie text-texto-secundario" role="status">
                {!busqueda.activa
                  ? "Escribe un poco más."
                  : busqueda.resultados === null
                    ? "Buscando…"
                    : "No está en el catálogo. Prueba con otra palabra."}
              </li>
            ) : null}
          </ul>
        )
      ) : null}

      <p className="px-4 pt-1 text-pie font-semibold text-texto-secundario" role="status">
        {renglones.length ? plural(renglones.length, "renglón", "renglones") : "Todavía sin piezas"}
      </p>
      {renglones.length ? (
        <ul role="list" aria-label="Lo que lleva" className={TARJETA}>
          {renglones.map((r) => (
            <RenglonElegido
              key={r.uid}
              r={r}
              enfocar={enfocar === r.uid}
              alMedir={(m) => alCambiar(ponerMedida(b, r.uid, m))}
              alCerrarMedida={() => alCambiar(cerrarMedida(b, r.uid))}
              alOtraMedida={() => {
                const otra = otraMedida(b, r.uid);
                alCambiar(otra.borrador);
                setEnfocar(otra.uid);
              }}
              alQuitar={() =>
                alCambiar({ ...b, renglones: b.renglones.filter((x) => x.uid !== r.uid) })
              }
            />
          ))}
        </ul>
      ) : null}
      <BarraInferior aviso={repetido}>
        <Boton variante="gris" onClick={alVolver} className="flex-1 sm:ml-auto sm:flex-none">
          Atrás
        </Boton>
        <Boton
          variante="primario"
          onClick={alSeguir}
          disabled={!renglones.length || !!repetido}
          className="min-w-32 flex-1 sm:flex-none"
        >
          Siguiente
        </Boton>
      </BarraInferior>
    </div>
  );
}

/** Un resultado que se toca entero para meterlo. */
function Resultado({
  nombre,
  detalle,
  alTocar,
}: {
  nombre: string;
  detalle: ReactNode;
  alTocar: () => void;
}) {
  return (
    <li className="[&+&]:border-t [&+&]:border-separador">
      <button
        type="button"
        onClick={alTocar}
        className="flex min-h-[3.5rem] w-full items-center gap-3 px-4 py-2 text-left focus-visible:outline-3 focus-visible:-outline-offset-3 focus-visible:outline-foco active:bg-resaltado [@media(hover:hover)]:hover:bg-superficie-presionada/60"
      >
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="text-subencabezado font-semibold text-texto [overflow-wrap:anywhere]">
            {nombre}
          </span>
          <span className="text-pie text-texto-secundario tabular-nums">{detalle}</span>
        </span>
        <Icono nombre="mas" tamano={18} grosor={2.4} className="shrink-0 text-acento" />
      </button>
    </li>
  );
}

function RenglonElegido({
  r,
  enfocar,
  alMedir,
  alCerrarMedida,
  alOtraMedida,
  alQuitar,
}: {
  r: RenglonBorrador;
  enfocar: boolean;
  alMedir: (medida: string) => void;
  alCerrarMedida: () => void;
  alOtraMedida: () => void;
  alQuitar: () => void;
}) {
  const id = useId();
  const rango = r.tipo === "pieza" ? medidaDeClave(r.descripcion) : null;
  const nombre = nombreDeRenglon(r);
  return (
    <li className="flex flex-col gap-1.5 py-2 pr-2 pl-4 [&+&]:border-t [&+&]:border-separador">
      <div className="flex items-center gap-2">
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="text-subencabezado font-semibold text-texto [overflow-wrap:anywhere]">
            {r.tipo === "pieza" ? r.nombreCorto : r.nombre}
          </span>
          <span className="text-pie text-texto-secundario tabular-nums">
            {r.tipo === "pieza" ? r.clave : "Juego completo"}
          </span>
        </span>
        <button
          type="button"
          onClick={alQuitar}
          aria-label={`Quitar ${nombre}`}
          title="Quitar"
          className="inline-flex size-11 shrink-0 items-center justify-center rounded-full text-texto-secundario focus-visible:outline-3 focus-visible:outline-foco active:bg-relleno"
        >
          <Icono nombre="cruz" tamano={16} grosor={2.4} />
        </button>
      </div>
      {r.tipo === "pieza" && (rango || r.medida) ? (
        <div className="flex flex-col gap-1 pr-2 pb-1">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
            <CampoMedida
              id={id}
              r={r}
              enfocar={enfocar}
              alCambiar={alMedir}
              alTerminar={alCerrarMedida}
            />
            {rango ? (
              <span className="text-pie text-texto-secundario tabular-nums">
                opcional, {rango.texto}
              </span>
            ) : null}
            <AccionDeRenglon
              icono="mas"
              ayuda="La misma pieza, en otra medida"
              etiqueta={`Otra medida de ${r.nombreCorto}`}
              alTocar={alOtraMedida}
            >
              Otra medida
            </AccionDeRenglon>
          </div>
          <AvisoDeMedida id={id} r={r} />
        </div>
      ) : null}
    </li>
  );
}

function PuestasYGuardar({
  borrador: b,
  existentes,
  alCambiar,
  alVolver,
  alGuardado,
}: {
  borrador: BorradorSistema;
  existentes: readonly { id: string; nombre: string }[];
  alCambiar: (b: BorradorSistema) => void;
  alVolver: () => void;
  alGuardado: (d: DetalleSistema, mensaje: string) => void;
}) {
  const { guardar, ocupado, avisos } = useCambios();
  // Repetir «Guardar» por mala señal no crea otro.
  const { clave, guardado } = useVisto("nuevo", {});
  const errores = erroresDeBorrador(b, existentes);
  const impide = errores.nombre ?? errores.region ?? errores.renglones ?? null;
  return (
    <div className="flex flex-col gap-3">
      <Paso n={3} />
      <div className="esquina-continua flex flex-col gap-0.5 rounded-grupo bg-superficie px-4 pt-3.5 pb-4 shadow-tarjeta">
        <h2 className="text-titulo-2 font-bold text-texto [overflow-wrap:anywhere]">
          {limpiarTexto(b.nombre)}
        </h2>
        <p className="text-subencabezado text-texto-secundario">
          Lo que «viene puesta» entra de golpe al elegirlo. Lo «opcional» queda a un toque.
        </p>
      </div>
      <ul role="list" aria-label="Qué viene puesto" className={TARJETA}>
        {encendidos(b).map((r) => (
          <li
            key={r.uid}
            className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-2.5 [&+&]:border-t [&+&]:border-separador"
          >
            <span className="flex min-w-[12rem] flex-1 flex-col">
              <span className="text-subencabezado font-semibold text-texto [overflow-wrap:anywhere]">
                <NombreDeRenglon r={r} />
              </span>
              <span className="text-pie text-texto-secundario tabular-nums">
                {r.tipo === "pieza" ? r.clave : "Juego completo"}
              </span>
            </span>
            <PuestaUOpcional r={r} alCambiar={(o) => alCambiar(ponerOpcional(b, r.uid, o))} />
          </li>
        ))}
      </ul>
      <BarraInferior aviso={impide} arriba={avisos}>
        <Boton
          variante="gris"
          onClick={alVolver}
          disabled={ocupado}
          className="flex-1 sm:ml-auto sm:flex-none"
        >
          Atrás
        </Boton>
        <Boton
          variante="primario"
          cargando={ocupado}
          textoCargando="Guardando…"
          disabled={!!impide}
          className="min-w-32 flex-1 sm:flex-none"
          onClick={() =>
            guardar<DetalleSistema>(
              () =>
                guardarSistema(
                  null,
                  {
                    nombre: limpiarTexto(b.nombre),
                    region: limpiarTexto(b.region),
                    para: limpiarTexto(b.para),
                    cie9Prefijos: b.cie9,
                    renglones: renglonesParaGuardar(b),
                  },
                  0,
                  { visto: null, clave: clave(loQueSeManda(firmaBorrador(b), null)) },
                )
                  .catch(
                    siFallaLaAccion(() => ({
                      ok: false as const,
                      error: "No hubo conexión. Vuelve a intentarlo.",
                    })),
                  )
                  .then((r) => {
                    // Ya existía y otra persona lo cambió: crear otra vez ya es otro guardado.
                    if (esViejo(r)) guardado({});
                    return r;
                  }),
              (d) => {
                alGuardado(d, `«${d.nombre}» guardado: tus médicos ya lo ven.`);
                return null;
              },
            )
          }
        >
          Guardar sistema
        </Boton>
      </BarraInferior>
    </div>
  );
}

/** ¿De qué grupo del contrato? (los grupos de los contratos de Proveedores y contratos). */
function ElegirGrupo({
  alVolver,
  alElegir,
}: {
  alVolver: () => void;
  alElegir: (g: GrupoDisponible) => void;
}) {
  const quien = useQuienLoTrae();
  const [grupos, setGrupos] = useState<GrupoDisponible[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [texto, setTexto] = useState("");
  useEffect(() => {
    let vigente = true;
    void soloLeer(leerGruposDisponibles, null, null, null)
      .catch(siFallaLaAccion(() => ({ ok: false as const, error: "No hubo conexión." })))
      .then((r) => {
        if (!vigente) return;
        if (r.ok) setGrupos(r.valor);
        else setError(r.error);
      });
    return () => {
      vigente = false;
    };
  }, []);
  const sinAcentos = (t: string) => t.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
  const q = sinAcentos(texto.trim());
  const visibles = (grupos ?? []).filter(
    (g) =>
      !q ||
      sinAcentos(
        `${g.nombre} ${g.claves.map((c) => `${c.nombreCorto} ${c.clave}`).join(" ")}`,
      ).includes(q),
  );
  return (
    <div className="flex flex-col gap-4">
      <div className="esquina-continua flex flex-col gap-3 rounded-grupo bg-superficie px-4 pt-3.5 pb-4 shadow-tarjeta">
        <h2 className="text-titulo-2 font-bold text-texto">¿De qué grupo del contrato?</h2>
        <CampoBusqueda
          valor={texto}
          alCambiar={setTexto}
          etiqueta="Buscar grupo o pieza"
          marcador="Buscar grupo o pieza"
        />
      </div>
      {error ? (
        <Aviso tono="error" titulo="No se pudieron leer los grupos">
          {error}
        </Aviso>
      ) : grupos === null ? (
        <div role="status">
          <Esqueleto forma="linea" lineas={4} etiqueta="Buscando grupos" />
        </div>
      ) : (
        <ul
          role="list"
          aria-label="Grupos del contrato"
          className="esquina-continua flex list-none flex-col overflow-hidden rounded-grupo bg-superficie pl-0 shadow-tarjeta"
        >
          {visibles.length === 0 ? (
            <li className="px-4 py-6 text-center text-subencabezado text-texto-secundario">
              {grupos.length === 0
                ? "Todavía no hay grupos: se agregan en Proveedores y contratos."
                : "Ningún grupo con ese nombre."}
            </li>
          ) : (
            visibles.map((g) => (
              <li key={g.nombre} className="border-t border-separador first:border-t-0">
                <button
                  type="button"
                  onClick={() => alElegir(g)}
                  className="flex min-h-[3.5rem] w-full items-center gap-2 py-2 pr-3 pl-4 text-left focus-visible:outline-3 focus-visible:-outline-offset-3 focus-visible:outline-foco active:bg-resaltado [@media(hover:hover)]:hover:bg-superficie-presionada/60"
                >
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="text-subencabezado font-semibold text-texto [overflow-wrap:anywhere]">
                      {g.nombre}
                    </span>
                    <span className="text-pie text-texto-secundario">
                      {plural(g.claves.length, "pieza", "piezas")} · {quienTraeGrupo(g, quien.mapa)}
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
            ))
          )}
        </ul>
      )}
      <BarraInferior>
        <Boton variante="gris" onClick={alVolver} className="flex-1 sm:ml-auto sm:flex-none">
          Atrás
        </Boton>
      </BarraInferior>
    </div>
  );
}
