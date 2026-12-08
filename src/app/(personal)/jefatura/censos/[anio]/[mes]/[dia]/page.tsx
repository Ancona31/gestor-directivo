import type { Metadata } from "next";
import { notFound, unstable_rethrow } from "next/navigation";
import { Suspense } from "react";
import { clases, clasesBoton, EnlaceTransicion, Icono, Pantalla } from "@/componentes/ui";
import { leerCensoCongelado, type CensoCongelado } from "@/lib/datos/censo/historial";
import { ordenarPorCama, pacienteImpreso, textoGuardia } from "@/lib/datos/censo/impreso";
import { ETIQUETA_ESTADO } from "@/lib/dominio/censo/etiquetas";
import { formatoDiagnostico } from "@/lib/dominio/censo/diagnostico";
import { nombresCortosMedicos } from "@/lib/dominio/censo/medicos";
import {
  esFechaDeCenso,
  fechaDe,
  fechaEnPalabras,
  mesEnPalabras,
  partesDeFecha,
  RUTA_CENSOS_ANTERIORES,
  rutaDeDescarga,
  rutaDelDia,
  rutaDelMes,
  textoDeToma,
  vecinos,
} from "@/lib/dominio/historial-censos";
import type { PacienteCenso } from "@/lib/pdf/plantillas/censo-datos";
import { plural } from "../../../../../_piso/formato";
import { FallaLectura } from "../../../../_componentes/FallaLectura";
import {
  CargandoPantalla,
  EsperaDeRuta,
  MarcoJefatura,
} from "../../../../_componentes/MarcoJefatura";
import { jefeDeLaPeticion } from "../../../../datos";
import { leerHistorial } from "../../../datos";
import { ImprimirCopia } from "./ImprimirCopia";

export const metadata: Metadata = { title: "Censo anterior" };

/**
 * El censo de un día del historial (0680): la copia congelada que se tomó a las 7:00 de ese día,
 * en pantalla y de solo lectura, con su botón «Imprimir» (la misma hoja del censo impreso). Pasa al
 * día anterior o al siguiente con un toque. Solo el jefe del servicio; la RLS solo le deja leer las
 * copias de su servicio y del pedido solo llega la fecha.
 */
export default function PaginaCensoDelDia({
  params,
}: PageProps<"/jefatura/censos/[anio]/[mes]/[dia]">) {
  return (
    // Ruta con parámetros: el marco (que lee la ruta) espera dentro de un Suspense propio.
    <Suspense fallback={<EsperaDeRuta />}>
      <MarcoJefatura activo={RUTA_CENSOS_ANTERIORES}>
        <Suspense fallback={<CargandoPantalla titulo="Censo" />}>
          <Contenido params={params} />
        </Suspense>
      </MarcoJefatura>
    </Suspense>
  );
}

async function Contenido({
  params,
}: {
  params: Promise<{ anio: string; mes: string; dia: string }>;
}) {
  const p = await params;
  if (!/^\d{4}$/.test(p.anio) || !/^\d{2}$/.test(p.mes) || !/^\d{2}$/.test(p.dia)) notFound();
  const fecha = fechaDe(Number(p.anio), Number(p.mes), Number(p.dia));
  if (!esFechaDeCenso(fecha)) notFound();
  const { anio, mes } = partesDeFecha(fecha);
  const volver = { href: rutaDelMes(anio, mes), etiqueta: mesEnPalabras(anio, mes).split(" ")[0] };
  const titulo = `Censo del ${fechaEnPalabras(fecha)}`;
  let congelado: CensoCongelado | null | undefined;
  let copias: Awaited<ReturnType<typeof leerHistorial>> = [];
  try {
    const { cliente } = await jefeDeLaPeticion();
    [congelado, copias] = await Promise.all([leerCensoCongelado(cliente, fecha), leerHistorial()]);
    if (congelado) {
      // La consulta queda en la bitácora de lecturas (quién, cuándo, desde dónde), como el impreso.
      await cliente
        .schema("app")
        .rpc("registrar_lectura", {
          objeto_tipo: "censo_historico",
          objeto_id: congelado.copia.id,
          accion: "ver",
        })
        .then(
          () => undefined,
          () => undefined,
        );
    }
  } catch (e) {
    unstable_rethrow(e);
  }
  if (congelado === null) notFound();
  if (!congelado)
    return (
      <Pantalla titulo={titulo} volver={volver}>
        <FallaLectura que="la copia del censo" className="px-4" />
      </Pantalla>
    );
  const { copia, censo, guardia } = congelado;
  const ahora = new Date(copia.tomadoEn);
  const medicos = nombresCortosMedicos(censo.pacientes.map((x) => x.medico_tratante?.nombre));
  const pacientes = ordenarPorCama(censo.pacientes).map((x) => pacienteImpreso(x, ahora, medicos));
  const grupos = agrupar(pacientes);
  const c = censo.contadores;
  const { anterior, siguiente } = vecinos(copias, fecha);
  const relevo = textoGuardia(guardia);
  return (
    <Pantalla
      titulo={titulo}
      volver={volver}
      ancho="amplio"
      subtitulo={
        <span className="inline-flex flex-wrap items-center gap-x-1.5" data-copia-tomada="">
          <Icono nombre="candado" tamano={13} grosor={2.4} className="shrink-0" />
          {`${textoDeToma(copia).replace(/^t/, "T")} · Copia de solo lectura`}
        </span>
      }
    >
      <div className="flex flex-col gap-5 pb-8" data-censo-copia={fecha}>
        <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
          <p className="text-subencabezado text-texto-secundario md:max-w-[60ch]">
            Así estaba el censo de {copia.servicio} a esa hora. No cambia aunque los pacientes
            cambien después.
          </p>
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            {/* m1 (0691): «Exportar» baja el PDF de este día con un nombre claro (servicio y
                fecha) y queda registrado: es lo que después deja depurarlo. */}
            <a
              href={rutaDeDescarga(fecha)}
              download
              data-exportar-dia={fecha}
              className={clasesBoton({ variante: "tintado", ancho: "movil" })}
            >
              <Icono nombre="compartir" tamano={17} grosor={2.2} />
              Exportar
            </a>
            <ImprimirCopia fecha={fecha} />
          </div>
        </div>

        <section
          aria-label="Totales"
          className="esquina-continua grid grid-cols-2 gap-px overflow-hidden rounded-grupo bg-separador sm:grid-cols-4"
        >
          <Cifra etiqueta="A cargo" valor={c.hospitalizados} clave="a-cargo" />
          <Cifra etiqueta="Graves" valor={c.graves} clave="graves" alerta={c.graves > 0} />
          <Cifra etiqueta="Esperan cama" valor={c.enEsperaDeCama} clave="esperan-cama" />
          <Cifra etiqueta="En cama de otro servicio" valor={c.enCamaAjena} clave="cama-ajena" />
          <Cifra etiqueta="Ingresos (24 h previas)" valor={c.ingresos} clave="ingresos" />
          <Cifra etiqueta="Egresos" valor={c.egresos} clave="egresos" />
          <Cifra
            etiqueta="Estancia prolongada"
            valor={c.estanciaProlongada.numero}
            clave="estancia-prolongada"
          />
          <Cifra etiqueta="Cirugías del día previo" valor={c.cirugiasRealizadas} clave="cirugias" />
        </section>
        {relevo ? <p className="px-1 text-pie text-texto-secundario">Guardia: {relevo}</p> : null}

        {pacientes.length ? (
          grupos.map((g) => (
            <section key={g.titulo} aria-label={g.titulo} className="flex flex-col">
              <h2 className="flex items-baseline justify-between px-4 pb-1.5 text-pie font-semibold tracking-[0.02em] text-texto-secundario uppercase">
                {g.titulo}
                <span className="font-normal tracking-normal normal-case tabular-nums">
                  {plural(g.pacientes.length, "paciente", "pacientes")}
                </span>
              </h2>
              <ol
                role="list"
                className="esquina-continua list-none overflow-hidden rounded-grupo bg-superficie pl-0"
              >
                {g.pacientes.map((x) => (
                  <Renglon key={x.id} p={x} />
                ))}
              </ol>
            </section>
          ))
        ) : (
          <p className="esquina-continua rounded-grupo bg-superficie px-4 py-3 text-subencabezado text-texto-secundario">
            Ese día el servicio no tenía pacientes a cargo.
          </p>
        )}

        <nav aria-label="Otros días" className="flex items-center justify-between gap-3 px-1">
          {anterior ? (
            <EnlaceTransicion
              href={rutaDelDia(anterior.fecha)}
              transicion="volver"
              data-dia-anterior={anterior.fecha}
              className="inline-flex min-h-11 items-center gap-1 text-subencabezado font-semibold text-acento"
            >
              <Icono nombre="chevron-derecha" tamano={15} grosor={2.6} className="rotate-180" />
              {diaCorto(anterior.fecha)}
            </EnlaceTransicion>
          ) : (
            <span />
          )}
          {siguiente ? (
            <EnlaceTransicion
              href={rutaDelDia(siguiente.fecha)}
              transicion="avanzar"
              data-dia-siguiente={siguiente.fecha}
              className="inline-flex min-h-11 items-center gap-1 text-subencabezado font-semibold text-acento"
            >
              {diaCorto(siguiente.fecha)}
              <Icono nombre="chevron-derecha" tamano={15} grosor={2.6} />
            </EnlaceTransicion>
          ) : (
            <span />
          )}
        </nav>
      </div>
    </Pantalla>
  );
}

/** «5 dic 2026». */
function diaCorto(fecha: string): string {
  const [dia, , mes, , anio] = fechaEnPalabras(fecha).split(" ");
  return `${dia} ${mes.slice(0, 3)} ${anio}`;
}

/** Los grupos de la hoja del censo, en su orden: graves, en piso, cama de otro servicio, espera. */
function agrupar(pacientes: PacienteCenso[]): { titulo: string; pacientes: PacienteCenso[] }[] {
  const graves = pacientes.filter((p) => p.grave);
  const resto = pacientes.filter((p) => !p.grave);
  const espera = resto.filter((p) => !p.camaAjena && (p.espera || (!p.cama && !p.camaLiberada)));
  const ajena = resto.filter((p) => p.camaAjena);
  const piso = resto.filter((p) => !ajena.includes(p) && !espera.includes(p));
  return [
    { titulo: "Graves", pacientes: graves },
    { titulo: "En piso", pacientes: piso },
    { titulo: "En cama de otro servicio", pacientes: ajena },
    { titulo: "Esperando cama", pacientes: espera },
  ].filter((g) => g.pacientes.length > 0);
}

function Cifra({
  etiqueta,
  valor,
  clave,
  alerta = false,
}: {
  etiqueta: string;
  valor: number;
  clave: string;
  alerta?: boolean;
}) {
  return (
    <div className="flex flex-col gap-0.5 bg-superficie px-4 py-3" data-cifra-copia={clave}>
      <span
        className={clases(
          "text-titulo-2 font-bold tabular-nums",
          alerta ? "text-rojo-texto" : "text-texto",
        )}
      >
        {valor}
      </span>
      <span className="text-pie text-texto-secundario">{etiqueta}</span>
    </div>
  );
}

function Renglon({ p }: { p: PacienteCenso }) {
  const dx = formatoDiagnostico({
    cie10: p.diagnostico.cie10,
    texto: p.diagnostico.texto,
    lado: p.diagnostico.lado ?? null,
    descripcion: p.diagnostico.descripcion ?? null,
  });
  const cama = p.cama ?? (p.espera ? p.espera.lugar : "Sin cama");
  const estado = [
    ETIQUETA_ESTADO[p.estado],
    p.estadoMotivo,
    p.fechaCirugia && !p.cirugia ? `Qx ${p.fechaCirugia}` : null,
  ]
    .filter(Boolean)
    .join(" · ");
  return (
    <li
      data-paciente-copia={p.id}
      className="grid grid-cols-[3.25rem_minmax(0,1fr)] gap-x-3 border-separador px-4 py-3 not-first:border-t md:grid-cols-[4rem_minmax(0,1.2fr)_minmax(0,1fr)] md:gap-x-5"
    >
      <span className="pt-px text-encabezado font-bold text-texto tabular-nums">{cama}</span>
      <span className="flex min-w-0 flex-col gap-0.5">
        <span className="flex flex-wrap items-baseline gap-x-2">
          <b className="text-encabezado font-semibold text-texto">{p.nombre}</b>
          <span className="text-pie text-texto-secundario tabular-nums">
            {[p.edad !== null ? `${p.edad} años` : null, plural(p.diasEstancia, "día", "días")]
              .filter(Boolean)
              .join(" · ")}
          </span>
          {p.grave ? (
            <span className="text-pie font-semibold text-rojo-texto">
              Grave{p.graveMotivo ? `: ${p.graveMotivo}` : ""}
            </span>
          ) : null}
        </span>
        <span className="text-subencabezado text-texto">{dx}</span>
        <span className="text-pie text-texto-secundario">
          {[estado, p.medicoTratante, p.cirugia, p.fuera].filter(Boolean).join(" · ")}
        </span>
      </span>
      <span className="col-start-2 mt-1.5 flex min-w-0 flex-col gap-0.5 md:col-start-3 md:mt-0">
        {p.pendientes.length ? (
          <ul role="list" aria-label="Pendientes abiertos" className="list-none pl-0">
            {p.pendientes.map((t, i) => (
              <li
                key={`${i}-${t}`}
                className={clases(
                  "text-pie",
                  p.prioritarios?.includes(t) ? "font-semibold text-rojo-texto" : "text-texto",
                )}
              >
                · {t}
                {p.prioritarios?.includes(t) ? " (prioritario)" : ""}
              </li>
            ))}
          </ul>
        ) : (
          <span className="text-pie text-texto-secundario">Sin pendientes abiertos</span>
        )}
      </span>
    </li>
  );
}
