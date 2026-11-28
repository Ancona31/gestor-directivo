"use client";

import { useMemo, useState } from "react";
import {
  Alerta,
  AlertaClinica,
  Avatar,
  Aviso,
  Boton,
  ControlSegmentado,
  BarraBusqueda,
  EstadoVacio,
  FilaLista,
  EnlaceTransicion,
  Hoja,
  Icono,
  Lista,
  Menu,
  Pantalla,
  Semaforo,
  Tabla,
  type ColumnaTabla,
} from "@/componentes/ui";
import { pacientesPrueba, type PacientePrueba } from "../datos";

type Filtro = "todos" | "operar" | "graves";
type Orden = "cama" | "dias" | "semaforo";
const pesoSemaforo = { rojo: 0, amarillo: 1, gris: 2, verde: 3 } as const;

function Alertas({ p, tamano = "chico" }: { p: PacientePrueba; tamano?: "chico" | "normal" }) {
  if (!p.alergia && !p.anticoagulante) return null;
  return (
    <span className="inline-flex shrink-0 gap-1.5 align-middle">
      {p.alergia ? <AlertaClinica tipo="alergia" detalle={p.alergia} tamano={tamano} /> : null}
      {p.anticoagulante ? (
        <AlertaClinica tipo="anticoagulante" detalle={p.anticoagulante} tamano={tamano} />
      ) : null}
    </span>
  );
}

const columnas: ColumnaTabla<PacientePrueba>[] = [
  {
    clave: "nombre",
    titulo: "Paciente",
    valor: (p) => p.nombre,
    ocultable: false,
    celda: (p) => (
      <span className="flex items-center gap-3">
        <Avatar texto={p.numero} semilla={p.id} tamano="chico" />
        <span className="font-semibold">{p.nombre}</span>
        <Alertas p={p} />
      </span>
    ),
  },
  { clave: "cama", titulo: "Cama", valor: (p) => p.cama, className: "tabular-nums" },
  {
    clave: "semaforo",
    titulo: "Operable",
    valor: (p) => pesoSemaforo[p.semaforo],
    celda: (p) => <Semaforo estado={p.semaforo} faltantes={p.faltantes} />,
  },
  { clave: "edad", titulo: "Edad", valor: (p) => p.edad, alinear: "fin" },
  { clave: "dias", titulo: "Días", valor: (p) => p.dias, alinear: "fin" },
  {
    clave: "hb",
    titulo: "Hb g/dL",
    valor: (p) => p.hb,
    alinear: "fin",
    celda: (p) =>
      p.hb === null ? (
        <span className="text-texto-secundario">—</span>
      ) : (
        <span className={p.hb < 10 ? "font-semibold text-rojo-texto" : ""}>{p.hb.toFixed(1)}</span>
      ),
  },
  {
    clave: "diagnostico",
    titulo: "Diagnóstico",
    valor: (p) => p.diagnostico,
    className: "text-texto-secundario",
  },
];

export function Censo() {
  const [busqueda, setBusqueda] = useState("");
  const [filtro, setFiltro] = useState<Filtro>("todos");
  const [orden, setOrden] = useState<Orden>("cama");
  const [elegido, setElegido] = useState<PacientePrueba | null>(null);
  const [abierta, setAbierta] = useState(false);
  const [confirmarAlta, setConfirmarAlta] = useState(false);
  const [aviso, setAviso] = useState<string | null>(null);

  const visibles = useMemo(() => {
    const q = busqueda.trim().toLowerCase();
    const lista = pacientesPrueba.filter((p) => {
      if (filtro === "operar" && !p.cirugiaHoy) return false;
      if (filtro === "graves" && !p.grave) return false;
      return !q || `${p.nombre} ${p.cama} ${p.diagnostico}`.toLowerCase().includes(q);
    });
    return [...lista].sort((a, b) =>
      orden === "dias"
        ? b.dias - a.dias
        : orden === "semaforo"
          ? pesoSemaforo[a.semaforo] - pesoSemaforo[b.semaforo]
          : a.cama.localeCompare(b.cama, "es", { numeric: true }),
    );
  }, [busqueda, filtro, orden]);

  const abrir = (p: PacientePrueba) => {
    setElegido(p);
    setAbierta(true);
  };

  const hoy = pacientesPrueba.filter((p) => p.cirugiaHoy).length;
  const listos = pacientesPrueba.filter((p) => p.semaforo === "verde").length;
  const riesgo = pacientesPrueba.filter((p) => p.semaforo === "rojo").length;

  return (
    <Pantalla
      titulo="Censo"
      subtitulo={`Servicio de prueba · ${pacientesPrueba.length} pacientes ficticios`}
      ancho="amplio"
      acciones={
        <>
          <EnlaceTransicion
            href="/muestra/ingreso"
            transicion="presentar"
            aria-label="Nuevo ingreso"
            className="vidrio relative inline-flex size-9 items-center justify-center rounded-full text-acento transition-transform duration-(--duracion-instante) active:scale-95 after:absolute after:-inset-1 after:content-['']"
          >
            <Icono nombre="mas" tamano={20} grosor={2.4} />
          </EnlaceTransicion>
          <Menu
            etiqueta="Más opciones del censo"
            titulo="Ordenar por"
            opciones={[
              { etiqueta: "Cama", marcada: orden === "cama", alElegir: () => setOrden("cama") },
              {
                etiqueta: "Días de estancia",
                marcada: orden === "dias",
                alElegir: () => setOrden("dias"),
              },
              {
                etiqueta: "Semáforo",
                marcada: orden === "semaforo",
                alElegir: () => setOrden("semaforo"),
              },
              "separador",
              {
                etiqueta: "Entrega de guardia",
                icono: "documento",
                alElegir: () => setAviso("Entrega de guardia de prueba generada."),
              },
              {
                etiqueta: "Imprimir censo",
                icono: "compartir",
                alElegir: () => setAviso("Impresión simulada: no se generó nada."),
              },
            ]}
          />
        </>
      }
      encabezado={
        <div className="flex flex-col gap-3">
          <BarraBusqueda
            className="lg:max-w-xl"
            valor={busqueda}
            alCambiar={setBusqueda}
            marcador="Buscar"
          />
          <ControlSegmentado
            etiqueta="Filtrar pacientes"
            anchoCompleto
            className="sm:max-w-md"
            valor={filtro}
            alCambiar={(v) => setFiltro(v as Filtro)}
            opciones={[
              { valor: "todos", etiqueta: "Todos" },
              { valor: "operar", etiqueta: "Cirugía hoy" },
              { valor: "graves", etiqueta: "Graves" },
            ]}
          />
        </div>
      }
    >
      <div className="flex flex-col gap-6">
        <div className="grid grid-cols-3 gap-2.5 sm:gap-3">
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

        {aviso ? (
          <Aviso
            tono="info"
            titulo={aviso}
            anunciar="cortes"
            accion={
              <Boton variante="plano" tamano="compacto" onClick={() => setAviso(null)}>
                Cerrar
              </Boton>
            }
          />
        ) : null}

        {/* Teléfono y tableta: lista agrupada */}
        <div className="lg:hidden">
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
                  onClick={() => abrir(p)}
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
                    </span>
                  }
                  detalle={
                    <span className="line-clamp-1">
                      Cama {p.cama} · {p.edad} años · {p.diagnostico}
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

        {/* Escritorio: tabla */}
        <div className="hidden lg:block">
          <Tabla
            titulo="Pacientes"
            columnas={columnas}
            filas={visibles}
            claveFila={(p) => p.id}
            alElegirFila={abrir}
            etiquetaFila={(p) => `Abrir ${p.nombre}, cama ${p.cama}`}
            altoMaximo="72dvh"
            vacio={
              <EstadoVacio
                icono="lupa"
                titulo="Sin resultados"
                descripcion="Ningún paciente de prueba coincide con la búsqueda."
              />
            }
          />
        </div>
      </div>

      <Hoja
        abierto={abierta}
        alCerrar={() => setAbierta(false)}
        titulo={elegido?.nombre ?? ""}
        detentes={["media", "completa"]}
        accionIzquierda={
          <Boton
            variante="plano"
            tamano="compacto"
            onClick={() => setAbierta(false)}
            className="-ml-2"
          >
            Cerrar
          </Boton>
        }
        accionDerecha={
          <Menu
            etiqueta="Acciones del paciente"
            opciones={[
              {
                etiqueta: "Marcar laboratorios",
                icono: "documento",
                alElegir: () => setAviso("Laboratorios marcados (simulado)."),
              },
              {
                etiqueta: "Programar cirugía",
                icono: "calendario",
                alElegir: () => setAviso("Cirugía programada (simulado)."),
              },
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
        {elegido ? <Detalle p={elegido} alDarDeAlta={() => setConfirmarAlta(true)} /> : null}
      </Hoja>

      <Alerta
        abierto={confirmarAlta}
        alCerrar={() => setConfirmarAlta(false)}
        titulo={`¿Dar de alta a ${elegido?.nombre ?? "este paciente"}?`}
        mensaje="Es una demostración: no se guarda nada. En la app real se puede deshacer hasta el corte de las 07:00."
        acciones={[
          { etiqueta: "Cancelar", estilo: "cancelar", alElegir: () => setConfirmarAlta(false) },
          {
            etiqueta: "Dar de alta",
            estilo: "destructiva",
            alElegir: () => {
              setConfirmarAlta(false);
              setAbierta(false);
              setAviso(`${elegido?.nombre ?? "Paciente"} dado de alta (simulado).`);
            },
          },
        ]}
      />
    </Pantalla>
  );
}

function Detalle({ p, alDarDeAlta }: { p: PacientePrueba; alDarDeAlta: () => void }) {
  return (
    <div className="flex flex-col gap-6 pb-4">
      <div className="flex items-center gap-4 px-1 pt-1">
        <Avatar texto={p.numero} semilla={p.id} tamano="grande" />
        <div className="flex min-w-0 flex-col gap-0.5">
          <p className="text-titulo-2 text-texto">{p.nombre}</p>
          <p className="text-subencabezado text-texto-secundario tabular-nums">
            Cama {p.cama} · {p.edad} años · {p.sexo === "F" ? "Femenino" : "Masculino"}
          </p>
        </div>
      </div>

      {p.alergia || p.anticoagulante ? (
        <div className="flex flex-wrap gap-2">
          {p.alergia ? <AlertaClinica tipo="alergia" forma="etiqueta" detalle={p.alergia} /> : null}
          {p.anticoagulante ? (
            <AlertaClinica tipo="anticoagulante" forma="etiqueta" detalle={p.anticoagulante} />
          ) : null}
        </div>
      ) : null}

      <div className="esquina-continua rounded-grupo bg-superficie p-4">
        <Semaforo estado={p.semaforo} forma="detalle" faltantes={p.faltantes} />
      </div>

      <Lista titulo="Datos de prueba">
        <FilaLista icono="documento" colorIcono="azul" titulo="Diagnóstico" valor={p.diagnostico} />
        <FilaLista
          icono="cama"
          colorIcono="indigo"
          titulo="Días de estancia"
          valor={String(p.dias)}
        />
        <FilaLista
          icono="gota"
          colorIcono="rojo"
          titulo="Hemoglobina"
          valor={p.hb === null ? "Sin dato" : `${p.hb.toFixed(1)} g/dL`}
        />
        <FilaLista
          icono="calendario"
          colorIcono="naranja"
          titulo="Cirugía hoy"
          valor={p.cirugiaHoy ? "Sí" : "No"}
        />
      </Lista>

      <Lista>
        <FilaLista accion titulo="Dar de alta" destructiva onClick={alDarDeAlta} />
      </Lista>
    </div>
  );
}
