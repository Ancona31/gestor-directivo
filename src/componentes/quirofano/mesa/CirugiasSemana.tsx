"use client";

import { Suspense, use, useState, type ReactNode } from "react";
import { Boton, Esqueleto, Icono, Modal, type NombreIcono } from "@/componentes/ui";
import { EnlaceTransicion } from "@/componentes/ui/navegacion-transicion";
import {
  ESTADOS_LISTA,
  filtrar,
  filtrosPuestos,
  opcionesDe,
  porDia,
  porServicio,
  procedenciaCorta,
  procedenciaLarga,
  resumenProcedencia,
  SIN_FILTROS,
  turnoCorto,
  turnoLargo,
  type CampoFiltro,
  type CirugiaLista,
  type EstadoLista,
  type Filtros,
  type LecturaCirugias,
} from "@/lib/dominio/quirofano/mesa/cirugias";
import type { LecturaMesa, ServicioMesa } from "@/lib/dominio/quirofano/mesa/tipos";
import { fallaDeAccionCallada } from "@/lib/navegacion/acciones";
import { BurbujaAlergias } from "../alergias/BurbujaAlergias";
import { leerCirugiasMesaAccion } from "@/lib/servidor/quirofano/mesa/mesa";
import { useLectura } from "./autorizar/usar-lectura";
import { ChipServicio } from "./ChipServicio";
import { estiloServicio } from "./Espacio";
import { diaCortoTitulo, duracionTexto, fechaTitulo, plural } from "./util";

/** De dónde se llegó, para regresar con un toque («Mi servicio»). */
export interface Regreso {
  texto: string;
  href: string;
}

export interface PropsCirugiasSemana {
  lectura: LecturaMesa;
  /** Las que se leyeron junto con `lectura`; sin ellas (otra semana en el teléfono), se piden. */
  conLaMesa?: Promise<LecturaCirugias | null> | null;
  hoy: string;
  regreso?: Regreso | null;
  /** «Ver en la mesa» (o en «Mi servicio», si es de su sala propia). */
  verEn(c: CirugiaLista): { texto: string; href?: string; alIr?: () => void };
}

/** Quién ve la lista (cortesía: lo decide la base, `app.mesa_cirugias`). */
export const veLasCirugias = (l: LecturaMesa) =>
  l.rol === "moderador" || (l.rol === "jefe" && !!l.miServicioHospitalId);

const CAMPOS: { campo: Exclude<CampoFiltro, "servicio">; nombre: string; todos: string }[] = [
  { campo: "fecha", nombre: "Fecha", todos: "Toda la semana" },
  { campo: "sala", nombre: "Sala", todos: "Todas" },
  { campo: "turno", nombre: "Turno", todos: "Todos" },
  { campo: "cirujano", nombre: "Cirujano", todos: "Todos" },
  { campo: "procedencia", nombre: "Procedencia", todos: "Todas" },
  { campo: "estado", nombre: "Estado", todos: "Todos" },
];
const ICONO: Record<EstadoLista, NombreIcono> = {
  apartada: "bandera",
  propuesta: "enviar",
  programada: "calendario",
  por_autorizar: "reloj",
  operada: "cheque",
  suspendida: "pausa",
};

/**
 * Todas las cirugías de la semana (maqueta «vista concentrada», aprobada). El moderador las ve
 * agrupadas por servicio, con iniciales (el nombre, al tocar); un jefe, solo las de su servicio, por
 * día y con nombres: así las manda la base. Filtros por servicio, fecha, sala, turno, cirujano,
 * procedencia y estado; en angosto se abren en una hoja. Lo que no cabe da vuelta, nunca se corta.
 */
export function CirugiasSemana(props: PropsCirugiasSemana) {
  return (
    <Suspense
      fallback={
        <section className="mesa-lista" aria-label="Cirugías de la semana" aria-busy>
          <h2>Cirugías</h2>
          <Cargando />
        </section>
      }
    >
      <Lista {...props} />
    </Suspense>
  );
}

const Cargando = () => (
  <Esqueleto forma="bloque" className="h-64 w-full" etiqueta="Cargando las cirugías" />
);

/**
 * Las de esta lectura de la mesa: las que llegaron con ella o, si no (otra semana en el teléfono, o no
 * se pudieron leer), las que se piden aparte. Mientras llegan, siguen a la vista las últimas.
 */
function useCirugias(
  lectura: LecturaMesa,
  conLaMesa: PropsCirugiasSemana["conLaMesa"],
): [LecturaCirugias | null | undefined, () => void] {
  const dadas = conLaMesa ? use(conLaMesa) : null;
  const [pedidas, recargar] = useLectura(
    () => leerCirugiasMesaAccion({ lunes: lectura.lunes }).catch(fallaDeAccionCallada),
    !dadas,
    `${lectura.lunes}|${lectura.generadoEn}`,
  );
  const [ultimas, setUltimas] = useState(dadas);
  if (dadas && dadas !== ultimas) setUltimas(dadas);
  if (dadas) return [dadas, recargar];
  const masNuevas =
    pedidas === undefined || (pedidas && ultimas && ultimas.generadoEn > pedidas.generadoEn)
      ? (ultimas ?? undefined)
      : pedidas;
  return [masNuevas, recargar];
}

function Lista({ lectura, conLaMesa, hoy, regreso = null, verEn }: PropsCirugiasSemana) {
  const [leida, recargar] = useCirugias(lectura, conLaMesa);
  const [puestos, setPuestos] = useState<Filtros>(SIN_FILTROS);
  const [cerrados, setCerrados] = useState<ReadonlySet<string>>(new Set());
  const [hojaFiltros, setHojaFiltros] = useState(false);
  const [abierta, setAbierta] = useState<string | null>(null);

  // El día elegido es de otra semana: no filtra.
  const f = lectura.dias.includes(puestos.fecha) ? puestos : { ...puestos, fecha: "" };
  const poner = (campo: CampoFiltro, valor: string) => setPuestos({ ...f, [campo]: valor });
  const limpiar = () => setPuestos(SIN_FILTROS);

  const lista = leida && leida.lunes === lectura.lunes ? leida : null;
  const todas = lista?.cirugias ?? [];
  const mod = lista ? lista.alcance === "todos" : lectura.rol === "moderador";
  const visibles = filtrar(todas, f);
  const n = visibles.length;
  const servicios = new Map(lectura.servicios.map((s) => [s.id, s]));
  const mio = lectura.miServicioHospitalId ? servicios.get(lectura.miServicioHospitalId) : null;
  const sinServicio = filtrar(todas, f, "servicio");
  const conCirugias = lectura.servicios.filter((s) =>
    todas.some((c) => c.servicioHospitalId === s.id),
  );
  const activos = filtrosPuestos(f);
  const enHoja = activos.filter((k) => k !== "servicio").length;
  const etiqueta = (k: CampoFiltro) =>
    k === "servicio"
      ? (servicios.get(f.servicio)?.nombre ?? "Servicio")
      : (opcionesDe(todas, f, k, fechaTitulo).find((o) => o.valor === f[k])?.etiqueta ?? f[k]);
  const grupos = mod ? porServicio(visibles, lectura.servicios) : porDia(visibles);
  const detalle = todas.find((c) => c.programacionId === abierta) ?? null;
  const alternar = (k: string) =>
    setCerrados((x) => {
      const y = new Set(x);
      if (!y.delete(k)) y.add(k);
      return y;
    });

  const selectores = CAMPOS.map(({ campo, nombre, todos }) => (
    <label key={campo}>
      <span>{nombre}</span>
      <select
        value={f[campo]}
        onChange={(e) => poner(campo, e.currentTarget.value)}
        data-puesto={f[campo] ? "" : undefined}
        data-filtro={campo}
      >
        <option value="">{todos}</option>
        {opcionesDe(todas, f, campo, fechaTitulo).map((o) => (
          <option key={o.valor} value={o.valor}>
            {o.etiqueta}
            {o.cuantas ? ` (${o.cuantas})` : ""}
          </option>
        ))}
      </select>
    </label>
  ));

  return (
    <section
      className="mesa-lista"
      aria-label="Cirugías de la semana"
      data-lista-cirugias={mod ? "todos" : "servicio"}
      aria-busy={!lista || undefined}
    >
      {regreso || todas.length ? (
        <div className="mesa-lista-cab">
          {regreso ? (
            <EnlaceTransicion
              href={regreso.href}
              transicion="volver"
              className="mesa-lista-pil"
              data-lista-regreso=""
            >
              <Icono nombre="chevron-derecha" tamano={17} className="rotate-180" />
              {regreso.texto}
            </EnlaceTransicion>
          ) : null}
          {todas.length ? (
            <button
              type="button"
              className="mesa-lista-pil mesa-lista-bf"
              onClick={() => setHojaFiltros(true)}
              aria-haspopup="dialog"
              data-lista-filtros=""
            >
              <Icono nombre="filtro" tamano={18} />
              Filtros{enHoja ? ` · ${enHoja}` : ""}
            </button>
          ) : null}
        </div>
      ) : null}
      <h2>Cirugías</h2>
      {lista ? (
        <p className="mesa-lista-sub" aria-live="polite">
          {[
            mod ? null : mio?.nombre,
            todas.length
              ? `${n}${n < todas.length ? ` de ${todas.length}` : ""} ${plural(n, "cirugía", "cirugías")}`
              : null,
            resumenProcedencia(visibles),
          ]
            .filter(Boolean)
            .join(" · ")}
        </p>
      ) : null}

      {leida === undefined || (leida && !lista) ? (
        <Cargando />
      ) : !lista ? (
        <div className="mesa-lista-vacia" role="alert">
          <b>No se pudieron leer las cirugías</b>
          <Boton variante="gris" onClick={recargar}>
            Volver a intentar
          </Boton>
        </div>
      ) : !todas.length ? (
        <div className="mesa-lista-vacia">
          <b>Sin cirugías esta semana</b>
          Todavía no se programa nada.
        </div>
      ) : (
        <>
          {mod ? (
            <div className="mesa-lista-svs" role="group" aria-label="Servicio">
              <button
                type="button"
                aria-pressed={!f.servicio}
                data-todos=""
                onClick={() => poner("servicio", "")}
              >
                Todos <span>{sinServicio.length}</span>
              </button>
              {conCirugias.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  style={estiloServicio(s)}
                  aria-pressed={f.servicio === s.id}
                  aria-label={`${s.nombre}: ${sinServicio.filter((c) => c.servicioHospitalId === s.id).length}`}
                  onClick={() => poner("servicio", f.servicio === s.id ? "" : s.id)}
                  data-lista-servicio={s.abreviatura}
                >
                  <i aria-hidden="true" />
                  {s.abreviatura}{" "}
                  <span>{sinServicio.filter((c) => c.servicioHospitalId === s.id).length}</span>
                </button>
              ))}
            </div>
          ) : null}
          <div className="mesa-lista-fil">{selectores}</div>
          {activos.length ? (
            <div className="mesa-lista-act">
              {activos.map((k) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => poner(k, "")}
                  aria-label={`Quitar filtro: ${etiqueta(k)}`}
                >
                  {etiqueta(k)}
                  <Icono nombre="cruz" tamano={14} grosor={2.4} />
                </button>
              ))}
              {activos.length > 1 ? (
                <button type="button" data-todo="" onClick={limpiar}>
                  Quitar filtros
                </button>
              ) : null}
            </div>
          ) : null}
          {n ? (
            <div className="mesa-lista-cols" aria-hidden="true">
              <span>Cuándo</span>
              <span>Procedimiento y diagnóstico</span>
              <span>Paciente</span>
              <span>Cirujano</span>
              <span>Procedencia</span>
              <span>Estado</span>
            </div>
          ) : (
            <div className="mesa-lista-vacia">
              <b>Nada con esos filtros</b>
              Quita alguno para ver más.
              <Boton variante="gris" onClick={limpiar}>
                Quitar filtros
              </Boton>
            </div>
          )}
          {grupos.map((g) => {
            const s = mod ? servicios.get(g.clave) : undefined;
            const titulo = mod
              ? (s?.nombre ?? "Otro servicio")
              : g.clave === hoy
                ? `Hoy, ${fechaTitulo(g.clave).toLowerCase()}`
                : fechaTitulo(g.clave);
            const ver = !cerrados.has(g.clave);
            return (
              <section key={g.clave} className="mesa-lista-g" data-lista-grupo={g.clave}>
                <h3>
                  <button type="button" aria-expanded={ver} onClick={() => alternar(g.clave)}>
                    {s ? <ChipServicio servicio={s} tamano="semana" /> : null}
                    <b>{titulo}</b>
                    <span className="mesa-lista-n">
                      {g.cirugias.length}
                      {g.suspendidas
                        ? ` · ${g.suspendidas} ${plural(g.suspendidas, "suspendida", "suspendidas")}`
                        : ""}
                    </span>
                    <Icono nombre="chevron-abajo" tamano={18} />
                  </button>
                </h3>
                {ver ? (
                  <ul>
                    {g.cirugias.map((c) => (
                      <li key={c.programacionId}>
                        <Fila c={c} mod={mod} alAbrir={() => setAbierta(c.programacionId)} />
                      </li>
                    ))}
                  </ul>
                ) : null}
              </section>
            );
          })}
        </>
      )}

      <Modal
        abierto={hojaFiltros}
        alCerrar={() => setHojaFiltros(false)}
        titulo="Filtros"
        acciones={
          <>
            <Boton ancho="completo" onClick={() => setHojaFiltros(false)}>
              {n === 1 ? "Ver 1 cirugía" : `Ver ${n} cirugías`}
            </Boton>
            {enHoja ? (
              <Boton
                ancho="completo"
                variante="gris"
                onClick={() => setPuestos({ ...SIN_FILTROS, servicio: f.servicio })}
              >
                Quitar filtros
              </Boton>
            ) : null}
          </>
        }
      >
        <div className="mesa-lista-hf">{selectores}</div>
      </Modal>
      {detalle ? (
        <Detalle
          c={detalle}
          servicio={servicios.get(detalle.servicioHospitalId)}
          ver={verEn(detalle)}
          alCerrar={() => setAbierta(null)}
        />
      ) : null}
    </section>
  );
}

const edadTexto = (edad: number | null) => (edad === null ? "" : `${edad} a`);

function Codigo({ children }: { children: ReactNode }) {
  return children ? <span className="mesa-lista-cod">{children}</span> : null;
}

function Estado({ e }: { e: EstadoLista }) {
  return (
    <span className="mesa-lista-est" data-estado={e}>
      <Icono nombre={ICONO[e]} tamano={16} />
      {ESTADOS_LISTA[e]}
    </span>
  );
}

function Fila({ c, mod, alAbrir }: { c: CirugiaLista; mod: boolean; alAbrir(): void }) {
  const quien = mod ? c.paciente.iniciales : (c.paciente.nombre ?? c.paciente.iniciales);
  return (
    <button
      type="button"
      className="mesa-lista-f"
      onClick={alAbrir}
      data-lista-fila={c.programacionId}
    >
      <span data-c="q">
        <b>
          {diaCortoTitulo(c.fecha)} · {c.inicio}
          <BurbujaAlergias alergias={c.alergias} lugar="hora" />
        </b>{" "}
        <small>
          {c.sala} · {turnoCorto(c)}
        </small>
      </span>
      <span data-c="c">
        <span>
          <Codigo>{c.codigo}</Codigo>
          {c.complemento || (c.codigo ? "" : "Sin procedimiento")}
        </span>
        <small>
          <Codigo>{c.diagnostico.codigo}</Codigo>
          {c.diagnostico.texto || (c.diagnostico.codigo ? "" : "Sin diagnóstico")}
        </small>
      </span>
      <span data-c="p">
        <b>{quien || "—"}</b>
        {c.paciente.edad === null ? "" : ` · ${edadTexto(c.paciente.edad)}`}
        <BurbujaAlergias alergias={c.alergias} lugar="nombre" />
      </span>
      <span data-c="m">{c.cirujano ?? "Sin asignar"}</span>
      <span data-c="o">{procedenciaCorta(c)}</span>
      <span data-c="e">
        <Estado e={c.estado} />
      </span>
    </button>
  );
}

const SEXO = { F: "mujer", M: "hombre" } as const;

function Detalle({
  c,
  servicio,
  ver,
  alCerrar,
}: {
  c: CirugiaLista;
  servicio?: ServicioMesa;
  ver: ReturnType<PropsCirugiasSemana["verEn"]>;
  alCerrar(): void;
}) {
  const p = c.paciente;
  const persona = [
    p.edad === null ? null : `${p.edad} ${plural(p.edad, "año", "años")}`,
    p.sexo ? SEXO[p.sexo] : null,
  ]
    .filter(Boolean)
    .join(", ");
  const datos: [string, ReactNode][] = [
    [
      "Procedimiento",
      <>
        {c.codigo ? <Codigo>CIE-9 {c.codigo}</Codigo> : null}
        {c.complemento || (c.codigo ? "" : "Sin procedimiento")}
      </>,
    ],
    [
      "Diagnóstico",
      <>
        {c.diagnostico.codigo ? <Codigo>CIE-10 {c.diagnostico.codigo}</Codigo> : null}
        {c.diagnostico.texto || (c.diagnostico.codigo ? "" : "Sin diagnóstico")}
      </>,
    ],
    [
      "Cuándo y dónde",
      <>
        {fechaTitulo(c.fecha)}, {c.inicio} a {c.fin} ({duracionTexto(c.duracionMin)} de sala)
        <br />
        {c.sala}, {turnoLargo(c)}
        {c.turnoCompleto ? ", turno completo" : ""}
      </>,
    ],
    ["Cirujano", c.cirujano ?? "Sin asignar"],
    ["Servicio", servicio?.nombre ?? "Otro servicio"],
    ["Procedencia", procedenciaLarga(c)],
    ["Edad y sexo", persona || "Sin dato"],
    ["Afiliación y agregado", [p.nss, p.agregado].filter(Boolean).join(" · ") || "Sin dato"],
  ];
  const suspendida = c.estado === "suspendida";
  return (
    <Modal
      abierto
      alCerrar={alCerrar}
      titulo={
        <>
          {p.nombre ?? p.iniciales}
          <BurbujaAlergias alergias={c.alergias} lugar="titulo" />
        </>
      }
      acciones={
        suspendida ? undefined : ver.href ? (
          <EnlaceTransicion href={ver.href} className="mesa-lista-ir" data-lista-ver="">
            <Icono nombre="cuadricula" tamano={18} />
            {ver.texto}
          </EnlaceTransicion>
        ) : (
          <Boton
            ancho="completo"
            icono="cuadricula"
            onClick={() => {
              alCerrar();
              ver.alIr?.();
            }}
            data-lista-ver=""
          >
            {ver.texto}
          </Boton>
        )
      }
    >
      <div className="mesa-lista-det" data-lista-detalle="">
        <p className="mesa-lista-nota" data-estado={c.estado}>
          <Estado e={c.estado} />
          {c.nota ? <span>{c.nota}</span> : null}
        </p>
        <dl>
          {datos.map(([t, d]) => (
            <div key={t}>
              <dt>{t}</dt>
              <dd>{d}</dd>
            </div>
          ))}
        </dl>
      </div>
    </Modal>
  );
}
