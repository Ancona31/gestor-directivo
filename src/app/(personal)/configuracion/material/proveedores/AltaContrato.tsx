"use client";

import { useEffect, useId, useState, type ReactNode } from "react";
import {
  Aviso,
  Boton,
  Campo,
  clases,
  Esqueleto,
  Hoja,
  Icono,
  Insignia,
  Interruptor,
  useVisto,
} from "@/componentes/ui";
import { normalizarConsulta } from "@/lib/material/claves";
import {
  errorDeContrato,
  errorDeProveedor,
  fechaLarga,
  NOMBRE_GRUPO_MAX,
  plural,
  type ContratoDeEmpresa,
  type DatosContrato,
  type DatosProveedor,
  type FichaEmpresa,
  type GrupoDisponible,
} from "@/lib/material/contratos";
import { siFallaLaAccion } from "@/lib/navegacion/acciones";
import { useCambios } from "../../../jefatura/_componentes/useCambios";
import { BotonPoner, BuscadorDePiezas, CampoBusqueda } from "../sistemas/piezas";
import {
  agregarContrato,
  agregarGrupos,
  ensayarContrato,
  ensayarGrupos,
  leerGruposDisponibles,
} from "./acciones";
import { useAntesDeAplicar } from "./PedidosQueCambian";
import type { Resultado } from "@/lib/datos/material/comun";
import type { GrupoParaContrato } from "@/lib/datos/material/contratos";
import { esViejo } from "@/lib/material/guardado";
import type { ContratoParaGrupos } from "./FichaEmpresa";
import { FormContrato, FormProveedor, Grupo } from "./piezas";
import type { ContratoParaExcel } from "./SubirExcel";

const SIN_CONEXION = () => ({
  ok: false as const,
  error: "No hubo conexión. Vuelve a intentarlo.",
});

export type ModoAlta =
  | { tipo: "nuevo" }
  | { tipo: "contrato"; empresaId: string; empresa: string; contratos: ContratoDeEmpresa[] }
  | { tipo: "grupos"; empresaId: string; empresa: string; contrato: ContratoParaGrupos };

type Paso = "proveedor" | "contrato" | "camino" | "grupos";

interface GrupoNuevo {
  nombre: string;
  claves: { clave: string; nombreCorto: string }[];
  /** Alguna clave ya la trae otro y se pidió «Pasarlo a este proveedor». */
  pasar?: boolean;
}

function contratoPropuesto(modo: ModoAlta, hoy: string): DatosContrato {
  const ultimo = modo.tipo === "contrato" ? modo.contratos[0] : undefined;
  const anio = ultimo ? ultimo.anio + 1 : Number(hoy.slice(0, 4));
  return {
    numero: "",
    anio: String(anio),
    desde: ultimo ? `${anio}-01-01` : hoy,
    hasta: `${anio}-12-31`,
    partida: "",
    montoMinimo: "",
    montoMaximo: "",
  };
}

/**
 * El embudo del alta (maqueta material-configuracion.html): Agregar proveedor (¿Quién es?) →
 * el contrato (número, año, partida opcional, vigencia) → ¿Qué trae este contrato? («Subir su
 * Excel»: se guardan proveedor y contrato y sigue la carga del Excel; «Agregar grupos a mano»:
 * salen primero los grupos sin proveedor y los que ya trae otro, plegados; si se toca uno de
 * esos, la app pregunta «Pasarlo a este proveedor» o «Dejarlo donde está»). A mano, todo se
 * guarda junto al final, todo o nada.
 */
export function AltaContrato({
  modo,
  hoy,
  alSalir,
  alGuardado,
  alSubirExcel,
}: {
  modo: ModoAlta;
  hoy: string;
  alSalir: () => void;
  alGuardado: (f: FichaEmpresa, mensaje: string) => void;
  /** «Subir su Excel»: proveedor y contrato ya guardados (sin grupos); sigue la carga. */
  alSubirExcel: (f: FichaEmpresa, c: ContratoParaExcel) => void;
}) {
  const pasos: Paso[] =
    modo.tipo === "nuevo"
      ? ["proveedor", "contrato", "camino", "grupos"]
      : modo.tipo === "contrato"
        ? ["contrato", "camino", "grupos"]
        : ["grupos"];
  const [paso, setPaso] = useState<Paso>(pasos[0]);
  const [proveedor, setProveedor] = useState<DatosProveedor>({
    nombre: "",
    contacto: "",
    telefono: "",
    correo: "",
  });
  const [contrato, setContrato] = useState<DatosContrato>(() => contratoPropuesto(modo, hoy));
  const [mostrarError, setMostrarError] = useState(false);
  const [elegidos, setElegidos] = useState<Record<string, { pasar: boolean }>>({});
  const [nuevos, setNuevos] = useState<GrupoNuevo[]>([]);
  const { guardar, ocupado, avisos } = useCambios();
  // Agregar no pisa nada: solo la clave, para que repetirlo por mala señal no lo agregue dos veces.
  const { clave, guardado } = useVisto("alta", {});
  // Ya se había agregado y alguien lo quitó: agregarlo de nuevo es otro guardado.
  const conClaveNueva = <T,>(r: Resultado<T>) => {
    if (esViejo(r)) guardado({});
    return r;
  };
  const { antesDeAplicar, revisando, dialogo } = useAntesDeAplicar();

  const errorProveedor = errorDeProveedor(proveedor);
  const errorContrato = errorDeContrato(contrato);
  const nombreEmpresa =
    modo.tipo === "nuevo" ? proveedor.nombre.trim() || "Proveedor nuevo" : modo.empresa;
  const titulo =
    modo.tipo === "nuevo"
      ? "Agregar proveedor"
      : modo.tipo === "contrato"
        ? "Agregar contrato"
        : `Grupos del contrato ${modo.contrato.anio}`;
  const etiquetas: Record<Paso, string> = {
    proveedor: "Proveedor",
    contrato: "Contrato",
    camino: "Qué trae",
    grupos: "Qué trae",
  };
  const visibles = pasos.filter((p) => p !== "grupos" || pasos.length === 1);
  const indice = visibles.indexOf(paso === "grupos" && pasos.length > 1 ? "camino" : paso);
  const cuantos = Object.keys(elegidos).length + nuevos.length;

  function siguiente() {
    if ((paso === "proveedor" && errorProveedor) || (paso === "contrato" && errorContrato)) {
      setMostrarError(true);
      return;
    }
    setMostrarError(false);
    setPaso(pasos[pasos.indexOf(paso) + 1]);
    window.scrollTo({ top: 0 });
  }
  function atras() {
    const i = pasos.indexOf(paso);
    if (i === 0) alSalir();
    else setPaso(pasos[i - 1]);
  }

  function subirExcel() {
    if (modo.tipo === "grupos") return;
    const numero = contrato.numero.replace(/\s+/g, " ").trim();
    guardar(
      () =>
        agregarContrato(
          modo.tipo === "contrato" ? modo.empresaId : null,
          modo.tipo === "nuevo" ? proveedor : null,
          contrato,
          [],
          clave([proveedor, contrato]),
        )
          .then(conClaveNueva)
          .catch(siFallaLaAccion(SIN_CONEXION)),
      (f) => {
        const c = f.contratos.find((x) => x.numero === numero);
        if (c) alSubirExcel(f, { id: c.id, version: c.version, numero: c.numero, anio: c.anio });
        else alGuardado(f, "Contrato guardado");
        return null;
      },
    );
  }

  function guardarTodo(disponibles: GrupoDisponible[]) {
    const lista: GrupoParaContrato[] = [
      ...Object.entries(elegidos).map(([nombre, e]) => ({
        nombre,
        claves: disponibles.find((d) => d.nombre === nombre)?.completas ?? [],
        pasar: e.pasar,
      })),
      ...nuevos.map((n) => ({
        nombre: n.nombre,
        claves: n.claves.map((c) => c.clave),
        pasar: n.pasar === true,
      })),
    ];
    // «Pasarlo a este proveedor» y todo lo que se guarda aquí: primero, los pedidos que cambian.
    antesDeAplicar(
      () =>
        modo.tipo === "grupos"
          ? ensayarGrupos(modo.contrato.id, lista, modo.contrato.version)
          : ensayarContrato(
              modo.tipo === "contrato" ? modo.empresaId : null,
              modo.tipo === "nuevo" ? proveedor : null,
              contrato,
              lista,
            ),
      () => aplicar(lista),
    );
  }

  function aplicar(lista: GrupoParaContrato[]) {
    const grupos = plural(lista.length, "grupo", "grupos");
    guardar(
      () =>
        (modo.tipo === "grupos"
          ? agregarGrupos(
              modo.contrato.id,
              modo.empresaId,
              lista,
              modo.contrato.version,
              clave(lista),
            )
          : agregarContrato(
              modo.tipo === "contrato" ? modo.empresaId : null,
              modo.tipo === "nuevo" ? proveedor : null,
              contrato,
              lista,
              clave([proveedor, contrato, lista]),
            )
        )
          .then(conClaveNueva)
          .catch(siFallaLaAccion(SIN_CONEXION)),
      (f) => {
        alGuardado(
          f,
          modo.tipo === "nuevo"
            ? `Proveedor agregado · ${grupos}`
            : modo.tipo === "contrato"
              ? `Contrato guardado · ${grupos}`
              : `${grupos} en el contrato`,
        );
        return null;
      },
    );
  }

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-4 pb-4">
      <button
        type="button"
        onClick={alSalir}
        className="inline-flex min-h-11 items-center gap-1 self-start rounded-[10px] pr-2 text-cuerpo text-acento focus-visible:outline-3 focus-visible:outline-foco active:opacity-50"
      >
        <Icono nombre="chevron-derecha" tamano={17} grosor={2.6} className="rotate-180" />
        {modo.tipo === "nuevo" ? "Proveedores" : modo.empresa}
      </button>
      <h2 className="sr-only">{titulo}</h2>
      {dialogo}
      {visibles.length > 1 ? (
        <ol
          aria-label="Pasos"
          className="grid list-none gap-2 pl-0"
          style={{ gridTemplateColumns: `repeat(${visibles.length}, minmax(0, 1fr))` }}
        >
          {visibles.map((p, i) => (
            <li
              key={p}
              aria-current={i === indice ? "step" : undefined}
              className={clases(
                "border-t-4 pt-1.5 text-pie font-semibold",
                i < indice && "border-acento/45 text-texto-secundario",
                i === indice && "border-acento text-texto",
                i > indice && "border-relleno-fuerte text-texto-secundario",
              )}
            >
              {i + 1}. {etiquetas[p]}
            </li>
          ))}
        </ol>
      ) : null}

      {paso === "proveedor" ? (
        <>
          <h3 className="text-titulo-3 font-bold text-texto">¿Quién es?</h3>
          <Grupo className="p-4">
            <FormProveedor
              datos={proveedor}
              alCambiar={setProveedor}
              error={mostrarError ? errorProveedor : null}
            />
          </Grupo>
          <p className="px-1 text-pie text-texto-secundario">
            Las cuentas para que entre a la app se dan en Acceso.
          </p>
          <Barra>
            <Boton variante="gris" tamano="grande" onClick={atras}>
              Cancelar
            </Boton>
            <Boton variante="primario" tamano="grande" onClick={siguiente}>
              Siguiente
            </Boton>
          </Barra>
        </>
      ) : paso === "contrato" ? (
        <>
          <h3 className="text-titulo-3 font-bold text-texto [overflow-wrap:anywhere]">
            El contrato de {nombreEmpresa}
          </h3>
          <Grupo className="p-4">
            <FormContrato
              datos={contrato}
              alCambiar={setContrato}
              error={mostrarError ? errorContrato : null}
            />
          </Grupo>
          <p className="px-1 text-pie text-texto-secundario">
            Con la vigencia la app sabe a quién le toca cada clave en cada fecha.
          </p>
          <Barra>
            <Boton variante="gris" tamano="grande" onClick={atras}>
              {modo.tipo === "nuevo" ? "Atrás" : "Cancelar"}
            </Boton>
            <Boton variante="primario" tamano="grande" onClick={siguiente}>
              Siguiente
            </Boton>
          </Barra>
        </>
      ) : paso === "camino" ? (
        <>
          <h3 className="text-titulo-3 font-bold text-texto">¿Qué trae este contrato?</h3>
          <div className="flex flex-col gap-2.5">
            <button
              type="button"
              onClick={subirExcel}
              disabled={ocupado}
              aria-busy={ocupado}
              className="esquina-continua boton-resorte flex min-h-[4.5rem] items-center gap-3.5 rounded-grupo bg-superficie px-4 py-3 text-left shadow-tarjeta ring-2 ring-acento/35 focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-foco active:bg-superficie-presionada disabled:opacity-60 [@media(hover:hover)]:hover:bg-superficie-presionada/60"
            >
              <span
                aria-hidden="true"
                className="inline-flex size-11 shrink-0 items-center justify-center rounded-[12px] bg-acento-suave text-acento"
              >
                <Icono nombre="subir" tamano={22} grosor={2} />
              </span>
              <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-cuerpo font-semibold text-texto">
                  Subir su Excel
                  <Insignia tono="verde">Recomendado</Insignia>
                </span>
                <span className="text-subencabezado text-texto-secundario">
                  La app lee grupos, claves y precios, y los compara con el catálogo nacional.
                </span>
              </span>
              <Icono
                nombre="chevron-derecha"
                tamano={17}
                grosor={2.6}
                className="shrink-0 text-texto-cuaternario"
              />
            </button>
            <button
              type="button"
              onClick={() => setPaso("grupos")}
              className="esquina-continua boton-resorte flex min-h-[4.5rem] items-center gap-3.5 rounded-grupo bg-superficie px-4 py-3 text-left shadow-tarjeta focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-foco active:bg-superficie-presionada [@media(hover:hover)]:hover:bg-superficie-presionada/60"
            >
              <span
                aria-hidden="true"
                className="inline-flex size-11 shrink-0 items-center justify-center rounded-[12px] bg-acento-suave text-acento"
              >
                <Icono nombre="lista" tamano={22} grosor={2} />
              </span>
              <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className="text-cuerpo font-semibold text-texto">Agregar grupos a mano</span>
                <span className="text-subencabezado text-texto-secundario">
                  Eliges los grupos; los precios se ponen después.
                </span>
              </span>
              <Icono
                nombre="chevron-derecha"
                tamano={17}
                grosor={2.6}
                className="shrink-0 text-texto-cuaternario"
              />
            </button>
          </div>
          {avisos}
          <Barra>
            <Boton variante="gris" tamano="grande" onClick={atras} disabled={ocupado}>
              Atrás
            </Boton>
          </Barra>
        </>
      ) : (
        <ElegirGrupos
          modo={modo}
          contrato={contrato}
          elegidos={elegidos}
          alCambiarElegidos={setElegidos}
          nuevos={nuevos}
          alCambiarNuevos={setNuevos}
          alCambiarCamino={pasos.length > 1 ? () => setPaso("camino") : null}
          pie={(disponibles) => (
            <>
              {avisos}
              <Barra texto={plural(cuantos, "grupo", "grupos")}>
                <Boton
                  variante="gris"
                  tamano="grande"
                  onClick={pasos.length > 1 ? atras : alSalir}
                  disabled={ocupado}
                >
                  {pasos.length > 1 ? "Atrás" : "Cancelar"}
                </Boton>
                <Boton
                  variante="primario"
                  tamano="grande"
                  onClick={() => guardarTodo(disponibles)}
                  disabled={cuantos === 0}
                  cargando={ocupado || revisando}
                  textoCargando={revisando ? "Revisando pedidos…" : "Guardando…"}
                >
                  Guardar
                </Boton>
              </Barra>
            </>
          )}
        />
      )}
    </div>
  );
}

function Barra({ texto, children }: { texto?: string; children: ReactNode }) {
  return (
    <div className="sticky bottom-[calc(-7rem-env(safe-area-inset-bottom))] z-10 -mx-4 flex flex-wrap items-center justify-end gap-2 bg-[linear-gradient(to_bottom,transparent,var(--color-fondo)_1rem)] px-4 pt-4 pb-[max(env(safe-area-inset-bottom),0.75rem)] lg:bottom-0 lg:mx-0 lg:px-0">
      {texto ? (
        <span className="mr-auto text-pie text-texto-secundario tabular-nums" role="status">
          {texto}
        </span>
      ) : null}
      {children}
    </div>
  );
}

function ElegirGrupos({
  modo,
  contrato,
  elegidos,
  alCambiarElegidos,
  nuevos,
  alCambiarNuevos,
  alCambiarCamino,
  pie,
}: {
  modo: ModoAlta;
  contrato: DatosContrato;
  elegidos: Record<string, { pasar: boolean }>;
  alCambiarElegidos: (e: Record<string, { pasar: boolean }>) => void;
  nuevos: GrupoNuevo[];
  alCambiarNuevos: (n: GrupoNuevo[]) => void;
  alCambiarCamino: (() => void) | null;
  pie: (disponibles: GrupoDisponible[]) => ReactNode;
}) {
  const [disponibles, setDisponibles] = useState<GrupoDisponible[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [verClaves, setVerClaves] = useState<Record<string, boolean>>({});
  const [otros, setOtros] = useState(false);
  const [choque, setChoque] = useState<GrupoDisponible | null>(null);
  // Un grupo creado a mano cuyas claves ya trae otro: se pregunta igual que con los de la lista.
  const [choqueNuevo, setChoqueNuevo] = useState<{
    nuevo: GrupoNuevo;
    grupo: GrupoDisponible;
  } | null>(null);
  const [creando, setCreando] = useState(false);

  const desde = modo.tipo === "grupos" ? null : contrato.desde;
  const hasta = modo.tipo === "grupos" ? null : contrato.hasta;
  const contratoId = modo.tipo === "grupos" ? modo.contrato.id : null;
  useEffect(() => {
    let vigente = true;
    void leerGruposDisponibles(desde, hasta, contratoId)
      .catch(siFallaLaAccion(() => ({ ok: false as const, error: "No hubo conexión." })))
      .then((r) => {
        if (!vigente) return;
        if (r.ok) setDisponibles(r.valor);
        else setError(r.error);
      });
    return () => {
      vigente = false;
    };
  }, [desde, hasta, contratoId]);

  const consulta = normalizarConsulta(q).toLowerCase();
  const sinAcentos = (t: string) => t.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
  const coincide = (g: GrupoDisponible) =>
    !consulta ||
    sinAcentos(
      `${g.nombre} ${g.claves.map((c) => `${c.nombreCorto} ${c.clave}`).join(" ")}`,
    ).includes(sinAcentos(consulta));
  const lista = (disponibles ?? []).filter(coincide);
  const ya = lista.filter((g) => g.enContrato);
  const libres = lista
    .filter((g) => !g.enContrato && (elegidos[g.nombre] || g.duenos.length === 0))
    .sort((a, b) => Number(!elegidos[a.nombre]) - Number(!elegidos[b.nombre]));
  const ocupados = lista.filter((g) => !g.enContrato && !elegidos[g.nombre] && g.duenos.length > 0);

  function alternar(g: GrupoDisponible) {
    if (elegidos[g.nombre]) {
      const resto = { ...elegidos };
      delete resto[g.nombre];
      alCambiarElegidos(resto);
    } else if (g.duenos.length) setChoque(g);
    else alCambiarElegidos({ ...elegidos, [g.nombre]: { pasar: false } });
  }

  const fila = (g: GrupoDisponible) => {
    const on = !!elegidos[g.nombre] || g.enContrato;
    const dueno = g.duenos[0];
    const quien = g.enContrato
      ? "ya está en este contrato"
      : elegidos[g.nombre]?.pasar && dueno
        ? `pasa de ${dueno.empresa}`
        : dueno
          ? `lo trae ${dueno.empresa}`
          : on
            ? "en este contrato"
            : "sin proveedor en esas fechas";
    const abiertas = !!verClaves[g.nombre];
    return (
      <li
        key={g.nombre}
        className="grid grid-cols-[auto_minmax(0,1fr)] items-start gap-x-3 px-4 py-3 [&+&]:border-t [&+&]:border-separador"
      >
        <div className="pt-0.5">
          <Interruptor
            etiquetaAccesible={`${g.nombre} en este contrato`}
            checked={on}
            disabled={g.enContrato}
            onChange={() => alternar(g)}
            title={
              g.enContrato
                ? "Ya está en este contrato"
                : on
                  ? "Quitar de este contrato"
                  : "Agregar a este contrato"
            }
          />
        </div>
        <div className="flex min-w-0 flex-col gap-0.5">
          <span
            className={clases(
              "text-cuerpo [overflow-wrap:anywhere]",
              on ? "font-semibold text-texto" : "text-texto-secundario",
            )}
          >
            {g.nombre}
          </span>
          <span className="flex flex-wrap items-center gap-x-2 text-pie text-texto-secundario">
            <span>
              {plural(g.claves.length, "clave", "claves")} · {quien}
            </span>
            <button
              type="button"
              aria-expanded={abiertas}
              onClick={() => setVerClaves((v) => ({ ...v, [g.nombre]: !v[g.nombre] }))}
              className="inline-flex min-h-8 items-center gap-1 rounded-[8px] px-1 font-semibold text-acento focus-visible:outline-3 focus-visible:outline-foco"
            >
              Ver claves
              <Icono
                nombre="chevron-derecha"
                tamano={13}
                grosor={2.8}
                className={clases(
                  "transition-transform duration-(--duracion-media) ease-resorte motion-reduce:transition-none",
                  abiertas && "rotate-90",
                )}
              />
            </button>
          </span>
          {abiertas ? (
            <ul role="list" className="flex list-none flex-col pl-0 text-subencabezado">
              {g.claves.map((c) => (
                <li
                  key={c.clave}
                  className="flex flex-wrap items-baseline gap-x-2 py-1.5 [&+&]:border-t [&+&]:border-separador"
                >
                  <span className="text-texto">{c.nombreCorto}</span>
                  <span className="text-pie text-texto-secundario tabular-nums">{c.clave}</span>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      </li>
    );
  };

  return (
    <>
      <div className="flex items-center gap-2">
        <h3 className="flex-1 text-titulo-3 font-bold text-texto">¿Qué grupos trae?</h3>
        {alCambiarCamino ? (
          <Boton variante="plano" onClick={alCambiarCamino}>
            Cambiar camino
          </Boton>
        ) : null}
      </div>
      <CampoBusqueda
        valor={q}
        alCambiar={setQ}
        etiqueta="Buscar grupo o pieza"
        marcador="Buscar grupo o pieza"
      />
      {error ? (
        <Aviso tono="error" titulo="No se pudieron leer los grupos">
          {error}
        </Aviso>
      ) : disponibles === null ? (
        <div role="status">
          <Esqueleto forma="linea" lineas={4} etiqueta="Buscando grupos" />
        </div>
      ) : (
        <>
          {ya.length + libres.length > 0 ? (
            <Grupo>
              <ul role="list" className="flex list-none flex-col pl-0">
                {ya.map(fila)}
                {libres.map(fila)}
              </ul>
            </Grupo>
          ) : disponibles.length === 0 ? (
            <p className="px-1 text-subencabezado text-texto-secundario">
              Todavía no hay grupos en ningún contrato. Crea el primero.
            </p>
          ) : (
            <p className="px-1 text-subencabezado text-texto-secundario">
              Ningún grupo libre con ese nombre.
            </p>
          )}
          {ocupados.length ? (
            <Grupo>
              <button
                type="button"
                aria-expanded={otros}
                onClick={() => setOtros((v) => !v)}
                className="flex min-h-[3.25rem] w-full items-center gap-2 px-4 text-left focus-visible:outline-3 focus-visible:-outline-offset-3 focus-visible:outline-foco active:bg-resaltado"
              >
                <span className="flex-1 text-cuerpo font-semibold text-texto">
                  Ya los trae otro proveedor{" "}
                  <span className="font-normal text-texto-secundario">· {ocupados.length}</span>
                </span>
                <Icono
                  nombre="chevron-derecha"
                  tamano={16}
                  grosor={2.6}
                  className={clases(
                    "text-texto-cuaternario transition-transform duration-(--duracion-media) ease-resorte motion-reduce:transition-none",
                    otros && "rotate-90",
                  )}
                />
              </button>
              {otros ? (
                <ul role="list" className="flex list-none flex-col border-t border-separador pl-0">
                  {ocupados.map(fila)}
                </ul>
              ) : null}
            </Grupo>
          ) : null}
        </>
      )}

      {nuevos.length ? (
        <Grupo>
          <ul role="list" className="flex list-none flex-col pl-0">
            {nuevos.map((n, i) => (
              <li
                key={n.nombre}
                className="flex items-center gap-3 px-4 py-2.5 [&+&]:border-t [&+&]:border-separador"
              >
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="text-cuerpo font-semibold text-texto [overflow-wrap:anywhere]">
                    {n.nombre}
                  </span>
                  <span className="text-pie text-texto-secundario">
                    {plural(n.claves.length, "clave", "claves")} · grupo nuevo
                    {n.pasar ? " · pasa a este proveedor" : ""}
                  </span>
                </span>
                <button
                  type="button"
                  onClick={() => alCambiarNuevos(nuevos.filter((_, j) => j !== i))}
                  aria-label={`Quitar ${n.nombre}`}
                  title="Quitar este grupo nuevo"
                  className="inline-flex size-11 shrink-0 items-center justify-center rounded-full text-texto-secundario focus-visible:outline-3 focus-visible:outline-foco active:bg-relleno"
                >
                  <Icono nombre="cruz" tamano={16} grosor={2.6} />
                </button>
              </li>
            ))}
          </ul>
        </Grupo>
      ) : null}
      <Boton variante="gris" icono="mas" onClick={() => setCreando(true)} className="self-start">
        Crear un grupo
      </Boton>
      <p className="px-1 text-pie text-texto-secundario">
        Un grupo, y cada una de sus claves con todas sus terminaciones, solo puede estar con un
        proveedor a la vez.
      </p>
      {pie(disponibles ?? [])}

      <Choque
        grupo={choque}
        alCerrar={() => setChoque(null)}
        alPasar={(g) => {
          alCambiarElegidos({ ...elegidos, [g.nombre]: { pasar: true } });
          setChoque(null);
        }}
      />
      <CrearGrupo
        abierto={creando}
        ocupados={[...(disponibles ?? []).map((d) => d.nombre), ...nuevos.map((n) => n.nombre)]}
        alCerrar={() => setCreando(false)}
        alCrear={(n) => {
          setCreando(false);
          // Quién trae ya esas claves en estas fechas (lo dicen los grupos de la lista).
          const duenos = (disponibles ?? [])
            .flatMap((d) => d.duenos)
            .filter((d) => d.tipo === "clave" && n.claves.some((c) => c.clave === d.clave))
            .filter((d, i, a) => a.findIndex((x) => x.clave === d.clave) === i);
          if (duenos.length)
            setChoqueNuevo({
              nuevo: n,
              grupo: {
                nombre: n.nombre,
                claves: n.claves.map((c) => ({ ...c, tipoClave: null })),
                completas: n.claves.map((c) => c.clave),
                deEmpresa: "",
                enContrato: false,
                duenos,
              },
            });
          else alCambiarNuevos([...nuevos, n]);
        }}
      />
      <Choque
        grupo={choqueNuevo?.grupo ?? null}
        alCerrar={() => setChoqueNuevo(null)}
        alPasar={() => {
          if (choqueNuevo) alCambiarNuevos([...nuevos, { ...choqueNuevo.nuevo, pasar: true }]);
          setChoqueNuevo(null);
        }}
      />
    </>
  );
}

/** «Ese grupo ya tiene proveedor»: Pasarlo a este proveedor · Dejarlo donde está. */
function Choque({
  grupo,
  alCerrar,
  alPasar,
}: {
  grupo: GrupoDisponible | null;
  alCerrar: () => void;
  alPasar: (g: GrupoDisponible) => void;
}) {
  const porGrupo = grupo?.duenos.find((d) => d.tipo === "grupo") ?? null;
  const d = porGrupo ?? grupo?.duenos[0] ?? null;
  const empresas = [...new Set(grupo?.duenos.map((x) => x.empresa) ?? [])];
  const claves = grupo?.duenos.filter((x) => x.tipo === "clave").length ?? 0;
  // El grupo es de uno y alguna de sus claves de otro: también pasan, y se dice.
  const deOtros = porGrupo
    ? (grupo?.duenos ?? []).filter((x) => x.tipo === "clave" && x.empresa !== porGrupo.empresa)
    : [];
  return (
    <Hoja
      abierto={grupo !== null}
      alCerrar={alCerrar}
      titulo={porGrupo ? "Ese grupo ya tiene proveedor" : "Esas claves ya tienen proveedor"}
      tamano="chico"
      accionIzquierda={
        <Boton variante="plano" onClick={alCerrar}>
          Cancelar
        </Boton>
      }
    >
      {grupo && d ? (
        <div className="flex flex-col gap-3">
          <Grupo>
            <div className="flex items-start gap-3 px-4 py-3">
              <Icono
                nombre="atencion"
                tamano={18}
                grosor={2.3}
                className="mt-0.5 shrink-0 text-naranja-texto"
              />
              <span className="flex min-w-0 flex-col">
                <b className="text-cuerpo text-texto">
                  {porGrupo
                    ? `Este grupo ya lo trae ${d.empresa}`
                    : `${plural(claves, "clave", "claves")} de este grupo ${claves === 1 ? "la trae" : "las trae"} ${empresas.join(" y ")}`}
                </b>
                <span className="text-pie text-texto-secundario [overflow-wrap:anywhere]">
                  {grupo.nombre} · contrato {d.anio} · {d.numero}
                </span>
              </span>
            </div>
          </Grupo>
          <p className="text-pie text-texto-secundario">
            Un grupo, y cada una de sus claves con todas sus terminaciones, solo puede estar con un
            proveedor a la vez.
            {deOtros.length
              ? ` ${plural(deOtros.length, "clave", "claves")} de este grupo ${deOtros.length === 1 ? "la trae" : "las trae"} ${[...new Set(deOtros.map((x) => x.empresa))].join(" y ")}: también ${deOtros.length === 1 ? "pasa" : "pasan"}.`
              : null}
          </p>
          <Grupo>
            <button
              type="button"
              onClick={() => alPasar(grupo)}
              className="flex min-h-[3.5rem] w-full items-center gap-2 px-4 py-2 text-left focus-visible:outline-3 focus-visible:-outline-offset-3 focus-visible:outline-foco active:bg-resaltado"
            >
              <span className="flex min-w-0 flex-1 flex-col">
                <b className="text-cuerpo text-acento">Pasarlo a este proveedor</b>
                <span className="text-pie text-texto-secundario">Al guardar el contrato</span>
              </span>
              <Icono
                nombre="chevron-derecha"
                tamano={15}
                grosor={2.6}
                className="text-texto-cuaternario"
              />
            </button>
            <button
              type="button"
              onClick={alCerrar}
              className="flex min-h-[3.5rem] w-full items-center gap-2 border-t border-separador px-4 py-2 text-left focus-visible:outline-3 focus-visible:-outline-offset-3 focus-visible:outline-foco active:bg-resaltado"
            >
              <span className="flex min-w-0 flex-1 flex-col">
                <b className="text-cuerpo text-texto">Dejarlo donde está</b>
                <span className="text-pie text-texto-secundario">
                  Se queda con {empresas.join(" y ")}
                </span>
              </span>
              <Icono
                nombre="chevron-derecha"
                tamano={15}
                grosor={2.6}
                className="text-texto-cuaternario"
              />
            </button>
          </Grupo>
          <p className="flex items-start gap-1.5 text-pie text-texto-secundario">
            <Icono nombre="reloj" tamano={14} grosor={2.4} className="mt-0.5 shrink-0" />
            <span>
              Si lo pasas, el cambio surte efecto desde el {fechaLarga(d.desdeCambio)}, fecha de
              inicio del contrato nuevo.
            </span>
          </p>
        </div>
      ) : null}
    </Hoja>
  );
}

/** Un grupo que no viene en ningún contrato anterior: su nombre y sus claves del catálogo. */
function CrearGrupo({
  abierto,
  ocupados,
  alCerrar,
  alCrear,
}: {
  abierto: boolean;
  ocupados: string[];
  alCerrar: () => void;
  alCrear: (g: GrupoNuevo) => void;
}) {
  const id = useId();
  const [nombre, setNombre] = useState("");
  const [texto, setTexto] = useState("");
  const [claves, setClaves] = useState<GrupoNuevo["claves"]>([]);
  const [error, setError] = useState<string | null>(null);
  const [abiertoAntes, setAbiertoAntes] = useState(abierto);
  if (abierto !== abiertoAntes) {
    setAbiertoAntes(abierto);
    if (abierto) {
      setNombre("");
      setTexto("");
      setClaves([]);
      setError(null);
    }
  }
  const comparable = (t: string) =>
    t
      .normalize("NFD")
      .replace(/\p{M}/gu, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, " ")
      .trim();
  function crear() {
    const n = nombre.replace(/\s+/g, " ").trim();
    if (n.length < 2 || n.length > NOMBRE_GRUPO_MAX)
      return setError(`El nombre del grupo lleva de 2 a ${NOMBRE_GRUPO_MAX} letras.`);
    if (ocupados.some((o) => comparable(o) === comparable(n)))
      return setError("Ya hay un grupo con ese nombre: elígelo de la lista.");
    if (claves.length === 0) return setError("Agrégale al menos una clave.");
    alCrear({ nombre: n, claves });
  }
  return (
    <Hoja
      abierto={abierto}
      alCerrar={alCerrar}
      titulo="Crear un grupo"
      accionIzquierda={
        <Boton variante="plano" onClick={alCerrar}>
          Cancelar
        </Boton>
      }
      accionDerecha={
        <Boton variante="plano" onClick={crear} className="font-semibold">
          Agregar
        </Boton>
      }
    >
      <div className="flex flex-col gap-3">
        <Campo
          etiqueta="Nombre del grupo, como viene en el contrato"
          value={nombre}
          onChange={(e) => setNombre(e.currentTarget.value)}
          maxLength={NOMBRE_GRUPO_MAX}
          placeholder="p. ej. Grupo 3 · Placas y tornillos para pequeños fragmentos"
          autoComplete="off"
        />
        {claves.length ? (
          <ul
            role="list"
            aria-label="Claves del grupo"
            className="flex list-none flex-wrap gap-1.5 pl-0"
          >
            {claves.map((c) => (
              <li
                key={c.clave}
                className="inline-flex min-h-9 items-center gap-0.5 rounded-full bg-relleno py-0.5 pr-0.5 pl-3 text-subencabezado text-texto"
              >
                {c.nombreCorto}
                <BotonPoner
                  puesta
                  nombre={c.nombreCorto}
                  alTocar={() => setClaves(claves.filter((x) => x.clave !== c.clave))}
                />
              </li>
            ))}
          </ul>
        ) : null}
        <div id={id} className="flex flex-col gap-1">
          <CampoBusqueda
            valor={texto}
            alCambiar={setTexto}
            etiqueta="Buscar claves del catálogo"
            marcador="Busca la pieza o su clave"
          />
          <BuscadorDePiezas
            texto={texto}
            puestas={new Set(claves.map((c) => c.clave))}
            alAlternar={(r, puesta) =>
              setClaves(
                puesta
                  ? claves.filter((x) => x.clave !== r.clave)
                  : [...claves, { clave: r.clave, nombreCorto: r.nombreCorto }],
              )
            }
          />
        </div>
        <p className="text-pie text-texto-secundario">
          Las claves llegan sin precio: se lo pones después en el grupo.
        </p>
        {error ? (
          <p className="text-pie font-semibold text-rojo-texto" role="alert">
            {error}
          </p>
        ) : null}
      </div>
    </Hoja>
  );
}
