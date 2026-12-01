"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Alerta,
  AlertaClinica,
  Avatar,
  Aviso,
  BarraBusqueda,
  BarraHerramientas,
  Boton,
  BotonHerramienta,
  Burbuja,
  ControlSegmentado,
  EnlaceTransicion,
  EstadoVacio,
  FilaLista,
  Icono,
  Indicador,
  Inspector,
  Lista,
  Menu,
  Modal,
  Notificacion,
  Pantalla,
  PantallaEmpujada,
  RelojFractura,
  Semaforo,
  TablaDatos,
  copiarTexto,
  useTeclaMando,
  type ColumnaDatos,
} from "@/componentes/ui";
import {
  ENCABEZADO_COPIA,
  pacientesPrueba,
  textoCopiaPaciente,
  type PacientePrueba,
} from "../datos";

type Filtro = "todos" | "operar" | "graves" | "alta";
const ANCHO_INSPECTOR = 384;

/** Alergia y anticoagulante en celda o fila: solo el símbolo, quieto (jerarquía 29-nov). */
function Alertas({ p }: { p: PacientePrueba }) {
  if (!p.alergia && !p.anticoagulante) return null;
  return (
    <span className="inline-flex shrink-0 gap-2 px-1 align-middle">
      {p.alergia ? (
        <AlertaClinica forma="icono" tipo="alergia" detalle={p.alergia} tamano="chico" />
      ) : null}
      {p.anticoagulante ? (
        <AlertaClinica
          forma="icono"
          tipo="anticoagulante"
          detalle={p.anticoagulante}
          tamano="chico"
        />
      ) : null}
    </span>
  );
}

/** Columnas de la tabla densa (§11 de la especificación del censo). */
// Solo la cama queda fija al desplazar a los lados; va primero, antes de la casilla.
const columnas: ColumnaDatos<PacientePrueba>[] = [
  {
    clave: "cama",
    titulo: "Cama",
    ancho: 74,
    fija: true,
    valor: (p) => p.cama,
    numerica: true,
    celda: (p) =>
      p.cama ?? (
        <Indicador
          icono="cama"
          tono="naranja"
          texto="Cama en espera de asignación"
          soloIcono
          punteado
        />
      ),
  },
  {
    clave: "numero",
    titulo: "#",
    ancho: 40,
    valor: (p) => p.numero,
    numerica: true,
    secundaria: true,
  },
  {
    clave: "nombre",
    titulo: "Nombre",
    ancho: 236,
    ocultable: false,
    copiable: true,
    valor: (p) => p.nombre,
    texto: (p) => p.nombre,
    celda: (p) => (
      <span className="flex items-center gap-2">
        <span className="font-semibold">{p.nombre}</span>
        <Alertas p={p} />
        {p.envioTercerNivel ? (
          <Indicador
            icono="enviar"
            tono="indigo"
            texto={`Traslado a otra unidad · ${p.envioTercerNivel}`}
            soloIcono
          />
        ) : null}
      </span>
    ),
  },
  {
    clave: "nss",
    titulo: "NSS",
    ancho: 132,
    ocultable: false,
    copiable: true,
    valor: (p) => p.nss,
    numerica: true,
  },
  { clave: "agregado", titulo: "Agregado", ancho: 92, valor: (p) => p.agregado, numerica: true },
  {
    clave: "edad",
    titulo: "Edad",
    ancho: 54,
    valor: (p) => p.edad,
    alinear: "fin",
    numerica: true,
  },
  { clave: "sexo", titulo: "Gén.", ancho: 46, valor: (p) => p.sexo, alinear: "centro" },
  {
    clave: "ingreso",
    titulo: "Ingreso",
    ancho: 66,
    valor: (p) => p.ingreso,
    numerica: true,
    secundaria: true,
  },
  {
    clave: "dias",
    titulo: "Días",
    ancho: 54,
    valor: (p) => p.dias,
    alinear: "fin",
    numerica: true,
    celda: (p) => (
      <span
        className={
          p.dias > 7
            ? "rounded-[5px] bg-naranja-suave px-1.5 py-0.5 font-semibold text-naranja-texto"
            : ""
        }
      >
        {p.dias}
      </span>
    ),
  },
  { clave: "diagnostico", titulo: "Diagnóstico", ancho: 196, valor: (p) => p.diagnostico },
  {
    clave: "medico",
    titulo: "Médico tratante",
    ancho: 150,
    valor: (p) => p.medico,
    secundaria: true,
  },
  {
    clave: "estado",
    titulo: "Estado",
    ancho: 166,
    valor: (p) => p.estado,
    celda: (p) => {
      const largo =
        (p.estado === "Listo para alta" && (p.diasEnEstado ?? 0) > 1) ||
        (p.estado === "En evolución" && (p.diasEnEstado ?? 0) > 3);
      return (
        <span className="inline-flex items-center gap-1.5">
          <Semaforo estado={p.semaforo} forma="punto" faltantes={p.faltantes} className="size-4!" />
          <span className={largo ? "font-semibold text-naranja-texto" : ""}>{p.estado}</span>
        </span>
      );
    },
  },
  {
    clave: "hb",
    titulo: "Hb",
    ancho: 58,
    valor: (p) => p.hb,
    alinear: "fin",
    numerica: true,
    celda: (p) =>
      p.hb === null ? (
        <span className="text-texto-secundario">—</span>
      ) : (
        <span className={p.hb < 10 ? "font-semibold text-rojo-texto" : ""}>{p.hb.toFixed(1)}</span>
      ),
  },
  {
    clave: "labs",
    titulo: "Laboratorios",
    ancho: 132,
    valor: (p) => p.laboratorioAlterado ?? "",
    celda: (p) =>
      p.laboratorioAlterado ? (
        <span className="font-semibold text-rojo-texto">{p.laboratorioAlterado}</span>
      ) : (
        <span className="text-texto-secundario">En rango</span>
      ),
  },
  {
    clave: "pendientes",
    titulo: "Pend.",
    ancho: 56,
    valor: (p) => p.pendientes,
    alinear: "centro",
    celda: (p) =>
      p.pendientes > 0 ? (
        <span className="inline-flex h-[1.125rem] min-w-[1.125rem] items-center justify-center rounded-full bg-relleno-fuerte px-1 text-leyenda-2 font-bold text-texto tabular-nums">
          {p.pendientes}
        </span>
      ) : (
        <span className="text-texto-secundario">—</span>
      ),
  },
  {
    clave: "valoraciones",
    titulo: "Valoraciones",
    ancho: 160,
    valor: (p) => p.valoraciones,
    secundaria: true,
  },
];

export function Censo() {
  const [busqueda, setBusqueda] = useState("");
  const [filtro, setFiltro] = useState<Filtro>("todos");
  const [seleccion, setSeleccion] = useState<Set<string>>(() => new Set());
  const [activa, setActiva] = useState<string | null>(null);
  const [ocultas, setOcultas] = useState<string[]>(["ingreso", "valoraciones"]);
  const [densidad, setDensidad] = useState<"compacta" | "comoda">("compacta");
  const [aviso, setAviso] = useState<string | null>(null);
  const [confirmarAlta, setConfirmarAlta] = useState(false);
  const [nota, setNota] = useState(false);
  const buscador = useRef<HTMLInputElement>(null);
  // El inspector va debajo de la barra de herramientas unificada (que puede ocupar dos renglones).
  const [arribaInspector, setArribaInspector] = useState(68);
  const abrirEnEscritorio = (p: PacientePrueba) => {
    const barra = document.querySelector("header.vidrio-herramientas");
    if (barra) setArribaInspector(Math.round(barra.getBoundingClientRect().bottom + 6));
    setActiva(p.id);
  };
  const mando = useTeclaMando();

  const visibles = useMemo(() => {
    const q = busqueda.trim().toLowerCase();
    return pacientesPrueba.filter((p) => {
      if (filtro === "operar" && !p.cirugiaHoy) return false;
      if (filtro === "graves" && !p.grave) return false;
      if (filtro === "alta" && p.estado !== "Listo para alta" && p.estado !== "Alta demorada")
        return false;
      return (
        !q || `${p.nombre} ${p.nss} ${p.cama ?? ""} ${p.diagnostico}`.toLowerCase().includes(q)
      );
    });
  }, [busqueda, filtro]);
  const elegido = pacientesPrueba.find((p) => p.id === activa) ?? null;

  // ⌘F / Ctrl+F enfoca la búsqueda de la barra de herramientas (escritorio).
  useEffect(() => {
    const alTeclear = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "f" && window.innerWidth >= 1024) {
        e.preventDefault();
        buscador.current?.focus();
        buscador.current?.select();
      }
    };
    window.addEventListener("keydown", alTeclear);
    return () => window.removeEventListener("keydown", alTeclear);
  }, []);

  const copiar = useCallback(async (texto: string, mensaje: string) => {
    if (await copiarTexto(texto)) setAviso(mensaje);
  }, []);

  const hoy = pacientesPrueba.filter((p) => p.cirugiaHoy).length;
  const listos = pacientesPrueba.filter((p) => p.semaforo === "verde").length;
  const riesgo = pacientesPrueba.filter((p) => p.semaforo === "rojo").length;
  const prolongada = pacientesPrueba.filter((p) => p.dias > 7).length;

  const filtros = (
    <ControlSegmentado
      etiqueta="Filtrar pacientes"
      valor={filtro}
      alCambiar={(v) => setFiltro(v as Filtro)}
      opciones={[
        { valor: "todos", etiqueta: "Todos" },
        { valor: "operar", etiqueta: "Cirugía", etiquetaAccesible: "Cirugía hoy" },
        { valor: "graves", etiqueta: "Graves" },
        { valor: "alta", etiqueta: "Alta", etiquetaAccesible: "Listos para alta" },
      ]}
    />
  );

  return (
    <>
      {/* ───────── Teléfono y tableta vertical: lista; la ficha entra empujando ───────── */}
      <div className="lg:hidden">
        <Pantalla
          titulo="Censo"
          subtitulo={`Servicio de prueba · ${pacientesPrueba.length} pacientes ficticios`}
          acciones={
            <>
              <EnlaceTransicion
                href="/muestra/ingreso"
                transicion="presentar"
                aria-label="Nuevo ingreso"
                className="vidrio vidrio-barra boton-resorte texto-sobre-vidrio relative inline-flex size-10 items-center justify-center rounded-full text-acento after:absolute after:-inset-0.5 after:content-['']"
              >
                <Icono nombre="mas" tamano={20} grosor={2.4} />
              </EnlaceTransicion>
              <Menu
                etiqueta="Más opciones del censo"
                titulo="Censo"
                opciones={[
                  {
                    etiqueta: "Entrega de guardia",
                    icono: "documento",
                    alElegir: () => setAviso("Entrega de guardia de prueba generada."),
                  },
                  {
                    etiqueta: "Imprimir censo",
                    icono: "imprimir",
                    alElegir: () => setAviso("Impresión simulada: no se generó nada."),
                  },
                ]}
              />
            </>
          }
          encabezado={
            <div className="flex flex-col gap-3">
              <BarraBusqueda
                valor={busqueda}
                alCambiar={setBusqueda}
                marcador="Buscar nombre, NSS o cama"
              />
              <div className="[&>div]:w-full">{filtros}</div>
            </div>
          }
        >
          <div className="flex flex-col gap-6">
            <div className="grid grid-cols-3 gap-2.5">
              {[
                { n: hoy, t: "Cirugías hoy", c: "text-texto" },
                { n: listos, t: "Listos", c: "text-verde-texto" },
                { n: riesgo, t: "En riesgo", c: "text-rojo-texto" },
              ].map((x) => (
                <div
                  key={x.t}
                  className="esquina-continua flex flex-col rounded-grupo bg-superficie px-4 py-3"
                >
                  <span className={`text-titulo-1 tabular-nums ${x.c}`}>{x.n}</span>
                  <span className="text-pie text-texto-secundario">{x.t}</span>
                </div>
              ))}
            </div>
            {visibles.length === 0 ? (
              <EstadoVacio
                icono="lupa"
                titulo="Sin resultados"
                descripcion="Ningún paciente de prueba coincide con la búsqueda."
              />
            ) : (
              <Lista titulo="Pacientes">
                {visibles.map((p) => (
                  <FilaLista
                    key={p.id}
                    onClick={() => setActiva(p.id)}
                    inicio={
                      <Semaforo
                        estado={p.semaforo}
                        forma="punto"
                        faltantes={p.faltantes}
                        className="size-7!"
                      />
                    }
                    titulo={
                      <span className="flex items-center gap-2">
                        <span className="font-semibold">{p.nombre}</span>
                        <Alertas p={p} />
                        <Burbuja
                          cantidad={p.pendientes}
                          tono="neutro"
                          etiqueta={`${p.pendientes} pendientes`}
                        />
                      </span>
                    }
                    detalle={
                      <span className="line-clamp-1">
                        {p.cama ? `Cama ${p.cama}` : "Cama en espera"} · {p.edad} años ·{" "}
                        {p.diagnostico}
                      </span>
                    }
                    valor={
                      <span className="flex flex-col items-end leading-tight">
                        <span
                          className={
                            p.hb !== null && p.hb < 10
                              ? "font-semibold text-rojo-texto"
                              : "text-texto"
                          }
                        >
                          {p.hb === null ? "—" : p.hb.toFixed(1)}
                        </span>
                        <span className="text-leyenda text-texto-secundario">Hb</span>
                      </span>
                    }
                  />
                ))}
              </Lista>
            )}
          </div>
        </Pantalla>
      </div>

      <PantallaEmpujada
        abierto={elegido !== null}
        alVolver={() => setActiva(null)}
        titulo={elegido?.nombre ?? ""}
        volverEtiqueta="Censo"
        acciones={
          <Menu
            etiqueta="Acciones del paciente"
            opciones={[
              {
                etiqueta: "Copiar datos",
                icono: "copiar",
                alElegir: () =>
                  elegido &&
                  void copiar(textoCopiaPaciente(elegido), "Copiados los datos del paciente"),
              },
              { etiqueta: "Registrar nota", icono: "lapiz", alElegir: () => setNota(true) },
              "separador",
              {
                etiqueta: "Dar de alta",
                icono: "basura",
                destructiva: true,
                alElegir: () => setConfirmarAlta(true),
              },
            ]}
          />
        }
      >
        {elegido ? (
          <div className="mx-auto max-w-2xl px-4">
            <Ficha
              p={elegido}
              copiar={copiar}
              alNota={() => setNota(true)}
              alAlta={() => setConfirmarAlta(true)}
            />
          </div>
        ) : null}
      </PantallaEmpujada>

      {/* ───────── Escritorio: barra de herramientas + tabla densa + inspector ───────── */}
      <div className="hidden min-h-dvh flex-col gap-2 py-2 pr-2 lg:flex">
        <BarraHerramientas
          titulo="Censo"
          subtitulo={
            <>
              {pacientesPrueba.length} pacientes ficticios
              <span className="hidden 2xl:inline"> · bitácora 28/11 07:00</span>
            </>
          }
          acciones={
            <>
              <Menu
                etiqueta="Columnas visibles"
                titulo="Columnas"
                compacto
                disparador={
                  <span className="inline-flex items-center gap-1.5">
                    <Icono nombre="columnas" tamano={16} />
                    Columnas
                  </span>
                }
                claseDisparador="boton-resorte texto-sobre-vidrio relative inline-flex h-8 items-center rounded-[0.5rem] px-2 text-pie font-medium text-texto after:absolute after:-inset-1.5 after:content-[''] [@media(hover:hover)]:hover:bg-relleno"
                opciones={columnas
                  .filter((c) => !c.fija && c.ocultable !== false)
                  .map((c) => ({
                    etiqueta: c.titulo,
                    marcada: !ocultas.includes(c.clave),
                    alElegir: () =>
                      setOcultas((o) =>
                        o.includes(c.clave) ? o.filter((x) => x !== c.clave) : [...o, c.clave],
                      ),
                  }))}
              />
              <BotonHerramienta
                etiqueta={densidad === "compacta" ? "Densidad cómoda" : "Densidad compacta"}
                onClick={() => setDensidad((d) => (d === "compacta" ? "comoda" : "compacta"))}
                activo={densidad === "comoda"}
              >
                <Icono nombre="densidad" tamano={16} />
              </BotonHerramienta>
              <BotonHerramienta
                etiqueta="Imprimir censo"
                atajo={`${mando}P`}
                onClick={() => setAviso("Impresión simulada: no se generó nada.")}
              >
                <Icono nombre="imprimir" tamano={16} />
              </BotonHerramienta>
              <EnlaceTransicion
                href="/muestra/ingreso"
                transicion="presentar"
                className="boton-resorte ml-1 inline-flex h-8 items-center gap-1.5 rounded-[0.5rem] bg-acento-solido px-3 text-pie font-semibold text-sobre-acento"
              >
                <Icono nombre="mas" tamano={15} grosor={2.4} />
                Ingreso
              </EnlaceTransicion>
            </>
          }
        >
          <label className="relative flex h-8 w-[clamp(11rem,17vw,20rem)] items-center rounded-[0.5rem] bg-relleno">
            <span className="sr-only">Buscar en el censo</span>
            <Icono nombre="lupa" tamano={14} className="absolute left-2 text-texto-secundario" />
            <input
              ref={buscador}
              type="search"
              value={busqueda}
              onChange={(e) => setBusqueda(e.target.value)}
              placeholder="Buscar nombre, NSS o cama"
              className="h-full w-full bg-transparent pr-10 pl-7 text-pie text-texto outline-none placeholder:text-texto-secundario"
            />
            <kbd className="tecla absolute right-1.5">{mando}F</kbd>
          </label>
          {filtros}
        </BarraHerramientas>

        <div
          className="flex min-w-0 flex-col gap-2"
          data-reserva-inspector={elegido ? "si" : "no"}
          style={{ paddingRight: elegido ? ANCHO_INSPECTOR + 8 : undefined }}
        >
          <TablaDatos
            titulo="Pacientes del censo (datos ficticios)"
            columnas={columnas}
            filas={visibles}
            claveFila={(p) => p.id}
            ocultas={ocultas}
            densidad={densidad}
            seleccion={seleccion}
            alCambiarSeleccion={setSeleccion}
            activa={activa}
            alActivar={abrirEnEscritorio}
            textoFila={textoCopiaPaciente}
            encabezadoCopia={ENCABEZADO_COPIA}
            alCopiar={setAviso}
            etiquetaFila={(p) => `${p.nombre}, ${p.cama ? `cama ${p.cama}` : "cama en espera"}`}
            ordenInicial={{ clave: "numero", direccion: "asc" }}
            altoMaximo="calc(100dvh - 6.75rem)"
            vacio={
              <EstadoVacio
                icono="lupa"
                titulo="Sin resultados"
                descripcion="Ningún paciente de prueba coincide con la búsqueda."
              />
            }
          />

          <div className="flex h-5 items-center gap-x-4 overflow-hidden px-2 text-leyenda whitespace-nowrap text-texto-secundario">
            <ul className="flex list-none items-center gap-3 pl-0 text-leyenda text-texto-secundario xl:gap-4">
              {[
                ["Cirugías hoy", hoy, ""],
                ["Listos", listos, "text-verde-texto"],
                ["En riesgo", riesgo, "text-rojo-texto"],
                ["Estancia > 7 d", prolongada, "text-naranja-texto"],
              ].map(([t, n, c]) => (
                <li key={t as string} className="flex items-baseline gap-1 whitespace-nowrap">
                  <b className={`text-subencabezado font-bold tabular-nums ${c || "text-texto"}`}>
                    {n}
                  </b>
                  {t}
                </li>
              ))}
            </ul>
            <span aria-hidden="true" className="h-3 w-px bg-separador" />
            <span className="tabular-nums">
              {seleccion.size > 0
                ? `${seleccion.size} seleccionado${seleccion.size === 1 ? "" : "s"}`
                : `${visibles.length} pacientes`}
            </span>
            <span className="flex items-center gap-1">
              <kbd className="tecla">{mando}C</kbd> copia la selección como tabla
            </span>
            <span className="flex items-center gap-1">
              <kbd className="tecla">⇧</kbd> + clic para un rango
            </span>
            <span className="hidden items-center gap-1 2xl:flex">
              <kbd className="tecla">↑</kbd>
              <kbd className="tecla">↓</kbd> moverse · <kbd className="tecla">↵</kbd> abrir
            </span>
            <span className="hidden items-center gap-1 xl:flex">
              <kbd className="tecla">{mando}A</kbd> seleccionar todo
            </span>
          </div>
        </div>
      </div>

      <Inspector
        abierto={elegido !== null}
        alCerrar={() => setActiva(null)}
        ancho={ANCHO_INSPECTOR}
        arriba={arribaInspector}
        titulo={elegido?.nombre ?? ""}
        subtitulo={
          elegido
            ? `${elegido.cama ? `Cama ${elegido.cama}` : "Cama en espera"} · ${elegido.edad} años · ${elegido.medico}`
            : ""
        }
        acciones={
          elegido ? (
            <button
              type="button"
              onClick={() =>
                void copiar(textoCopiaPaciente(elegido), "Copiados los datos del paciente")
              }
              aria-label="Copiar datos del paciente"
              title="Copiar datos"
              className="boton-resorte relative inline-flex size-8 shrink-0 items-center justify-center rounded-full bg-relleno text-acento after:absolute after:-inset-1.5 after:content-['']"
            >
              <Icono nombre="copiar" tamano={15} grosor={2.2} />
            </button>
          ) : null
        }
      >
        {elegido ? (
          <Ficha
            p={elegido}
            copiar={copiar}
            alNota={() => setNota(true)}
            alAlta={() => setConfirmarAlta(true)}
            compacta
          />
        ) : null}
      </Inspector>

      <Notificacion
        visible={aviso !== null}
        alCerrar={() => setAviso(null)}
        titulo={aviso ?? ""}
        icono="copiar"
        tono="verde"
        duracion={2600}
      />

      <Modal
        abierto={nota}
        alCerrar={() => setNota(false)}
        titulo="Registrar nota"
        descripcion={elegido ? `${elegido.nombre} · demostración, no se guarda` : undefined}
        tamano="chico"
        acciones={
          <>
            <Boton
              onClick={() => {
                setNota(false);
                setAviso("Nota registrada (simulado).");
              }}
            >
              Registrar nota
            </Boton>
            <Boton variante="gris" onClick={() => setNota(false)}>
              Cancelar
            </Boton>
          </>
        }
      >
        {elegido ? (
          <Lista>
            <FilaLista titulo="Cama" valor={elegido.cama ?? "En espera"} />
            <FilaLista titulo="Diagnóstico" valor={elegido.diagnostico} />
            <FilaLista titulo="Médico" valor={elegido.medico} />
            <FilaLista titulo="Días en estado" valor={String(elegido.diasEnEstado ?? 0)} />
          </Lista>
        ) : null}
      </Modal>

      <Alerta
        abierto={confirmarAlta}
        alCerrar={() => setConfirmarAlta(false)}
        icono="basura"
        tonoIcono="rojo"
        titulo={`¿Dar de alta a ${elegido?.nombre ?? "este paciente"}?`}
        mensaje="Es una demostración: no se guarda nada. En la app real se puede deshacer hasta el corte de las 07:00."
        acciones={[
          { etiqueta: "Cancelar", estilo: "cancelar", alElegir: () => setConfirmarAlta(false) },
          {
            etiqueta: "Dar de alta",
            estilo: "destructiva",
            alElegir: () => {
              setConfirmarAlta(false);
              setAviso(`${elegido?.nombre ?? "Paciente"} dado de alta (simulado).`);
              setActiva(null);
            },
          },
        ]}
      />
    </>
  );
}

/** Ficha del paciente: la misma en la pantalla empujada (teléfono) y en el inspector (escritorio). */
function Ficha({
  p,
  copiar,
  alNota,
  alAlta,
  compacta = false,
}: {
  p: PacientePrueba;
  copiar: (texto: string, mensaje: string) => void;
  alNota: () => void;
  alAlta: () => void;
  compacta?: boolean;
}) {
  return (
    <div className={compacta ? "flex flex-col gap-3" : "flex flex-col gap-5 pb-4"}>
      {!compacta ? (
        <div className="flex items-center gap-4 px-1 pt-2">
          <Avatar texto={p.numero} semilla={p.id} tamano="grande" />
          <div className="flex min-w-0 flex-col gap-0.5">
            <h2 className="text-titulo-1 text-texto select-text">{p.nombre}</h2>
            <p className="text-subencabezado text-texto-secundario tabular-nums">
              {p.cama ? `Cama ${p.cama}` : "Cama en espera"} · {p.edad} años ·{" "}
              {p.sexo === "F" ? "Femenino" : "Masculino"}
            </p>
          </div>
        </div>
      ) : null}

      {p.alergia || p.anticoagulante ? (
        // Jerarquía visual (29-nov): alergia y anticoagulante en una línea, quietas; el bloque
        // llamativo queda para el momento de riesgo dentro del embudo.
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 px-1">
          {p.alergia ? <AlertaClinica tipo="alergia" detalle={p.alergia} /> : null}
          {p.anticoagulante ? (
            <AlertaClinica tipo="anticoagulante" detalle={p.anticoagulante} />
          ) : null}
        </div>
      ) : null}
      {p.hb !== null && p.hb < 8 ? (
        <Aviso tono="error" titulo="Valorar transfusión" anunciar="urgente">
          Hb {p.hb.toFixed(1)} g/dL, menor de 8 (dato ficticio).
        </Aviso>
      ) : p.hb !== null && p.hb < 10 ? (
        <Aviso tono="atencion" titulo="La última hemoglobina es menor de 10">
          {p.hb.toFixed(1)} g/dL. Actualice el dato; riesgo de suspensión. No bloquea.
        </Aviso>
      ) : null}

      <div className="esquina-continua rounded-grupo bg-superficie p-4">
        <Semaforo estado={p.semaforo} forma="detalle" faltantes={p.faltantes} />
      </div>

      {p.horasCadera !== undefined ? (
        <div className="esquina-continua flex items-center gap-4 rounded-grupo bg-superficie p-4">
          <RelojFractura horas={p.horasCadera} tamano={64} />
          <div>
            <p className="text-encabezado text-texto">Fractura de cadera</p>
            <p className="text-pie text-texto-secundario">
              Desde el ingreso a piso · meta: cirugía antes de 48 h
            </p>
          </div>
        </div>
      ) : null}

      <div className="flex flex-wrap gap-2">
        {p.pendientes > 0 ? (
          <Indicador icono="lista" tono="gris" texto={`${p.pendientes} pendientes`} />
        ) : null}
        {p.sinActualizarHoy ? (
          <Indicador icono="reloj" tono="naranja" texto="Sin actualizar hoy" />
        ) : null}
        {(p.estado === "Listo para alta" && (p.diasEnEstado ?? 0) > 1) ||
        (p.estado === "En evolución" && (p.diasEnEstado ?? 0) > 3) ? (
          <Indicador icono="reloj" tono="naranja" texto={`${p.estado} · ${p.diasEnEstado} días`} />
        ) : null}
        {p.envioTercerNivel ? (
          <Indicador
            icono="enviar"
            tono="indigo"
            texto={`Traslado a otra unidad · ${p.envioTercerNivel}`}
          />
        ) : null}
        {!p.cama ? (
          <Indicador icono="cama" tono="naranja" texto="En espera de asignación" punteado />
        ) : null}
      </div>

      <Lista titulo="Datos de prueba">
        <FilaLista
          titulo="NSS"
          valor={<span className="tabular-nums select-text">{p.nss}</span>}
          accesorio={
            <button
              type="button"
              aria-label={`Copiar NSS ${p.nss}`}
              onClick={() => copiar(p.nss, `Copiado: ${p.nss}`)}
              className="boton-resorte relative -mr-1 inline-flex size-8 items-center justify-center rounded-full text-acento after:absolute after:-inset-1.5 after:content-[''] hover:bg-relleno"
            >
              <Icono nombre="copiar" tamano={16} />
            </button>
          }
        />
        <FilaLista
          titulo="Agregado"
          valor={<span className="tabular-nums select-text">{p.agregado}</span>}
        />
        <FilaLista titulo="Diagnóstico" valor={p.diagnostico} />
        <FilaLista titulo="Médico tratante" valor={p.medico} />
        <FilaLista titulo="Estado" valor={p.estado} />
        <FilaLista titulo="Ingreso" valor={`${p.ingreso} · ${p.dias} días`} />
        <FilaLista
          titulo="Hemoglobina"
          valor={p.hb === null ? "Sin dato" : `${p.hb.toFixed(1)} g/dL`}
        />
        <FilaLista titulo="Valoraciones" valor={p.valoraciones} />
      </Lista>

      <div className="flex flex-col gap-2.5">
        <Boton
          icono="copiar"
          variante="tintado"
          ancho="completo"
          onClick={() => copiar(textoCopiaPaciente(p), "Copiados los datos del paciente")}
        >
          Copiar datos
        </Boton>
        <Boton icono="lapiz" variante="gris" ancho="completo" onClick={alNota}>
          Registrar nota
        </Boton>
        <Boton icono="basura" variante="peligro-tintado" ancho="completo" onClick={alAlta}>
          Dar de alta
        </Boton>
      </div>
    </div>
  );
}
