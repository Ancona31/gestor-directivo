"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Boton, clases, Hoja, Icono, Menu, type NombreIcono } from "@/componentes/ui";
import { compartir, descargar, puedeCompartir } from "@/componentes/impresion/entrega";
import { HojaImprimirPDF } from "@/componentes/impresion/HojaImprimirPDF";
import { abreMaterial, CICLO_DE_SOLICITUD, pasoDe } from "@/lib/dominio/censo";
import {
  lugarDelPaciente,
  textoPedido,
  type FiltroDeHoy,
  type PedidoDeHoy,
} from "@/lib/dominio/pendientes-de-hoy";
import { FICHA_FORMATO } from "@/lib/dominio/formatos";
import { RUTA_CENSO_IMPRESO } from "../../censo/imprimir";
import { contextoPendiente, usePiso } from "../../_piso/contexto";
import { useCambiosEnVivo } from "../../_piso/EnVivo";
import { useVista } from "./contexto-vista";
import { ImprimirTodas } from "./ImprimirTodas";

const RUTA_PENDIENTES_IMPRESO = "/api/pendientes-de-hoy/impreso";

const OPCIONES: readonly { etiqueta: string; icono: NombreIcono; datos: string }[] = [
  { etiqueta: "Imprimir solicitudes", icono: "imprimir", datos: "solicitudes" },
  { etiqueta: "Imprimir censo", icono: "documento", datos: "censo" },
  { etiqueta: "Compartir PDF", icono: "compartir", datos: "compartir" },
];

/**
 * Imprimir y compartir desde Pendientes (maqueta aprobada), con lo que ya existe:
 *  - «Imprimir solicitudes»: las que faltan por imprimir (primer tiempo de 0401), cada una con la
 *    hoja de su formato (HojaSolicitud del piso: vista previa, folio y, al imprimir, el pendiente
 *    pasa a «recabar»), y «Imprimir todas» (p9): un solo PDF con todas (`ImprimirTodas`).
 *  - «Imprimir censo»: el PDF del censo del servicio (`/api/censo/impreso`, como está en la
 *    jefatura) en la hoja de imprimir de siempre (`HojaImprimirPDF`).
 *  - «Compartir PDF»: la hoja de compartir del dispositivo con el PDF de los pendientes o del censo
 *    (`navigator.share` con el archivo); donde no se puede, se abre o se descarga. La hoja de
 *    pendientes en papel (la del jefe) también se imprime desde ahí.
 * En escritorio e iPad horizontal los tres van a la vista; en el celular y el iPad vertical, dentro
 * del botón de impresora.
 */
export function DocumentosPendientes({
  filtro,
  pedidos,
  aLaVista,
}: {
  filtro: FiltroDeHoy;
  /** Los pedidos de internados (para «Imprimir solicitudes»). */
  pedidos: readonly PedidoDeHoy[];
  aLaVista: boolean;
}) {
  const [solicitudes, setSolicitudes] = useState(false);
  const [compartirAbierto, setCompartirAbierto] = useState(false);
  const censo = useRef<HTMLButtonElement>(null);
  const pendientes = useRef<HTMLButtonElement>(null);
  const alDia = useCambiosEnVivo();
  const rutaPendientes = `${RUTA_PENDIENTES_IMPRESO}?filtro=${filtro}`;

  const elegir = (datos: string) => {
    if (datos === "solicitudes") setSolicitudes(true);
    else if (datos === "censo") censo.current?.click();
    else setCompartirAbierto(true);
  };

  return (
    <>
      {aLaVista ? (
        <div className="flex flex-wrap items-center gap-2">
          {OPCIONES.map((o) => (
            <button
              key={o.datos}
              type="button"
              onClick={() => elegir(o.datos)}
              data-documento={o.datos}
              className="boton-resorte inline-flex h-9 items-center gap-1.5 rounded-full bg-superficie px-3.5 text-subencabezado font-semibold whitespace-nowrap text-acento shadow-[0_0_0_0.5px_var(--color-separador)] hover:bg-superficie-hundida"
            >
              <Icono nombre={o.icono} tamano={18} grosor={1.9} />
              {o.etiqueta}
            </button>
          ))}
        </div>
      ) : (
        <Menu
          etiqueta="Imprimir y compartir"
          disparador={<Icono nombre="imprimir" tamano={20} grosor={1.9} />}
          opciones={OPCIONES.map((o) => ({
            etiqueta: o.etiqueta,
            icono: o.icono,
            alElegir: () => elegir(o.datos),
          }))}
        />
      )}

      <HojaSolicitudes
        abierto={solicitudes}
        alCerrar={() => setSolicitudes(false)}
        pedidos={pedidos}
      />

      <HojaImprimirPDF
        ruta={RUTA_CENSO_IMPRESO}
        alDia={alDia}
        titulo="Imprimir censo"
        descripcion="El censo del servicio, como sale desde el censo: cama, paciente, diagnóstico y pendientes."
        orientacion="horizontal"
        sujeto="El censo"
        tituloVista="Vista previa del censo"
        archivo="censo.pdf"
        errorGenerico="No se pudo generar el censo. Vuelve a intentarlo."
        disparador={<button ref={censo} type="button" hidden tabIndex={-1} />}
        datosBoton={{ "data-imprimir-censo": "" }}
      />
      <HojaImprimirPDF
        ruta={rutaPendientes}
        alDia={alDia}
        titulo="Imprimir pendientes"
        descripcion={`Carta vertical, en blanco y negro: la misma lista, con una casilla por pendiente.${
          filtro === "mios"
            ? " Solo lo tuyo."
            : filtro === "prioritarios"
              ? " Solo lo prioritario."
              : ""
        }`}
        orientacion="vertical"
        sujeto="La hoja"
        tituloVista="Vista previa de pendientes"
        archivo="pendientes-de-hoy.pdf"
        errorGenerico="No se pudo generar la hoja."
        disparador={<button ref={pendientes} type="button" hidden tabIndex={-1} />}
        datosBoton={{ "data-imprimir-modal": "" }}
        datosVista={{ "data-vista-previa": "" }}
      />

      <HojaCompartir
        abierto={compartirAbierto}
        alCerrar={() => setCompartirAbierto(false)}
        rutaPendientes={rutaPendientes}
        alDia={alDia}
        alImprimirPendientes={() => {
          setCompartirAbierto(false);
          pendientes.current?.click();
        }}
      />
    </>
  );
}

/** Las solicitudes que faltan por imprimir, cada una con su hoja de formato. */
function HojaSolicitudes({
  abierto,
  alCerrar,
  pedidos,
}: {
  abierto: boolean;
  alCerrar: () => void;
  pedidos: readonly PedidoDeHoy[];
}) {
  const piso = usePiso();
  const v = useVista();
  const porPedir = useMemo(
    () =>
      pedidos
        .filter(
          (p) =>
            p.estado === "abierto" &&
            !piso.oculto(p.id) &&
            CICLO_DE_SOLICITUD[p.tipo] &&
            pasoDe(p) === "pedir" &&
            v.delCenso.has(p.id),
        )
        .map((p) => ({ p, vigente: v.delCenso.get(p.id)! })),
    [pedidos, piso, v],
  );
  // El material no se imprime de aquí: se elige, uno por paciente aunque tenga varios pendientes.
  const faltan = porPedir.filter((f) => !abreMaterial(f.p));
  const sinMaterial = [
    ...new Map(
      porPedir.filter((f) => abreMaterial(f.p)).map((f) => [f.p.estanciaId, f] as const),
    ).values(),
  ];
  const abrirSuHoja = ({ p, vigente }: (typeof porPedir)[number]) => {
    alCerrar();
    // También a quien asigna: aquí se vino a imprimir (Ángel, 25 dic) y, al salir la
    // hoja, el pendiente pasa a «recabar».
    piso.resolver(vigente.x.id, textoPedido(p), contextoPendiente(vigente.p, vigente.x));
  };
  return (
    <Hoja
      abierto={abierto}
      alCerrar={alCerrar}
      titulo="Imprimir solicitudes"
      descripcion="Las que faltan por imprimir: todas juntas en un PDF, o una por una con su vista previa. Al imprimirla, el pendiente pasa a «falta recabar»."
      tamano="mediano"
    >
      {/* Con «Falta revisar», al final cabe el aviso de las que salieron: no tapa nada, y al irse nada se mueve. */}
      <div className="has-data-falta-revisar:pb-44">
        <ImprimirTodas
          abierta={abierto}
          pendientes={faltan.map(({ p, vigente }) => {
            const paciente = v.pacienteDe(p.estanciaId);
            return {
              id: vigente.x.id,
              nombre: `${textoPedido(p)} · ${paciente?.nombre ?? "sin nombre"}`,
              corto: [
                paciente ? `${paciente.cama ? "cama " : ""}${lugarDelPaciente(paciente)}` : null,
                textoPedido(p),
              ]
                .filter(Boolean)
                .join(", "),
            };
          })}
          alTerminar={alCerrar}
          alRevisar={(id) => {
            const f = faltan.find((x) => x.vigente.x.id === id);
            if (f) abrirSuHoja(f);
          }}
        />
        {faltan.length ? (
          <ul role="list" className="flex list-none flex-col pl-0" data-solicitudes-por-imprimir="">
            {faltan.map((f) => {
              const { p, vigente } = f;
              const paciente = v.pacienteDe(p.estanciaId);
              const contexto = contextoPendiente(vigente.p, vigente.x);
              const formato = contexto.formato ?? CICLO_DE_SOLICITUD[p.tipo]!.formato;
              const texto = textoPedido(p);
              return (
                <li
                  key={p.id}
                  className="flex min-h-toque items-center gap-3 border-b-[0.5px] border-separador py-2 last:border-b-0"
                >
                  <span className="min-w-11 rounded-[8px] bg-acento-suave px-1.5 py-1 text-center font-[family-name:var(--font-redondeada)] text-subencabezado font-bold text-acento tabular-nums">
                    {paciente ? lugarDelPaciente(paciente) : "—"}
                  </span>
                  <span className="min-w-0 flex-1">
                    <b className="block text-subencabezado font-semibold text-texto">{texto}</b>
                    <span className="block truncate text-pie text-texto-secundario">
                      {paciente?.nombre} · {FICHA_FORMATO[formato].nombre}
                    </span>
                  </span>
                  <Boton
                    variante="gris"
                    tamano="compacto"
                    icono="imprimir"
                    onClick={() => abrirSuHoja(f)}
                  >
                    Imprimir
                  </Boton>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="py-8 text-center text-subencabezado text-texto-secundario">
            No hay solicitudes por imprimir.
          </p>
        )}
        {sinMaterial.length ? (
          <section className="mt-4" data-material-por-elegir={sinMaterial.length}>
            <h3 className="text-subencabezado font-semibold text-texto">
              {sinMaterial.length === 1
                ? "1 paciente sin elegir material"
                : `${sinMaterial.length} pacientes sin elegir material`}
            </h3>
            <p className="text-pie text-texto-secundario">
              No va con las solicitudes: primero se elige y, si quieres, se imprime.
            </p>
            <ul role="list" className="flex list-none flex-col pl-0">
              {sinMaterial.map(({ p, vigente }) => {
                const paciente = v.pacienteDe(p.estanciaId);
                return (
                  <li
                    key={p.estanciaId}
                    className="flex min-h-toque items-center gap-3 border-b-[0.5px] border-separador py-2 last:border-b-0"
                  >
                    <span className="min-w-11 rounded-[8px] bg-acento-suave px-1.5 py-1 text-center font-[family-name:var(--font-redondeada)] text-subencabezado font-bold text-acento tabular-nums">
                      {paciente ? lugarDelPaciente(paciente) : "—"}
                    </span>
                    <span className="min-w-0 flex-1 truncate text-subencabezado text-texto">
                      {paciente?.nombre}
                    </span>
                    <Boton
                      variante="gris"
                      tamano="compacto"
                      aria-label={`Elegir material: ${paciente?.nombre ?? ""}`}
                      onClick={() => {
                        alCerrar();
                        piso.elegirMaterial({
                          estanciaId: p.estanciaId,
                          paciente: paciente?.nombre,
                          escrito: vigente.x.descripcion,
                        });
                      }}
                    >
                      Elegir
                    </Boton>
                  </li>
                );
              })}
            </ul>
          </section>
        ) : null}
      </div>
      <div className="sticky bottom-0 z-10 -mx-4 h-0 sm:-mx-5" data-lugar-aviso="" />
    </Hoja>
  );
}

type Archivo = { estado: "cargando" } | { estado: "error"; mensaje: string } | Listo;
type Listo = { estado: "listo"; archivo: File; url: string };

/**
 * «Compartir PDF»: los dos PDF se piden al abrir (así el toque de «Compartir» llega directo a
 * `navigator.share`, que Safari exige sin esperas). Sin hoja de compartir, «Abrir» y «Descargar».
 */
function HojaCompartir({
  abierto,
  alCerrar,
  rutaPendientes,
  alDia,
  alImprimirPendientes,
}: {
  abierto: boolean;
  alCerrar: () => void;
  rutaPendientes: string;
  /** Cambia cuando alguien completa, deshace o captura algo: los PDF ya preparados se vuelven a pedir. */
  alDia: unknown;
  alImprimirPendientes: () => void;
}) {
  const [archivos, setArchivos] = useState<Record<string, Archivo>>({});
  const [aviso, setAviso] = useState<string | null>(null);
  const urls = useRef<string[]>([]);
  const documentos = useMemo(
    () => [
      {
        clave: "pendientes",
        titulo: "Pendientes de la guardia",
        ruta: rutaPendientes,
        archivo: "pendientes-de-hoy.pdf",
      },
      {
        clave: "censo",
        titulo: "Censo del servicio",
        ruta: RUTA_CENSO_IMPRESO,
        archivo: "censo.pdf",
      },
    ],
    [rutaPendientes],
  );

  const soltar = useCallback(() => {
    for (const u of urls.current) URL.revokeObjectURL(u);
    urls.current = [];
  }, []);
  useEffect(() => soltar, [soltar]);

  useEffect(() => {
    if (!abierto) return;
    const control = new AbortController();
    soltar();
    // eslint-disable-next-line react-hooks/set-state-in-effect -- se abre la hoja: se piden los PDF
    setAviso(null);
    setArchivos(Object.fromEntries(documentos.map((d) => [d.clave, { estado: "cargando" }])));
    for (const d of documentos) {
      fetch(d.ruta, { signal: control.signal, cache: "no-store" })
        .then(async (r) => {
          if (!r.ok) throw new Error((await r.text()) || "No se pudo generar el PDF.");
          const blob = await r.blob();
          const nombre =
            /filename="([^"]+)"/.exec(r.headers.get("Content-Disposition") ?? "")?.[1] ?? d.archivo;
          const url = URL.createObjectURL(blob);
          urls.current.push(url);
          setArchivos((a) => ({
            ...a,
            [d.clave]: {
              estado: "listo",
              archivo: new File([blob], nombre, { type: "application/pdf" }),
              url,
            },
          }));
        })
        .catch((e: unknown) => {
          if (control.signal.aborted) return;
          setArchivos((a) => ({
            ...a,
            [d.clave]: {
              estado: "error",
              mensaje:
                e instanceof TypeError
                  ? "Revisa la conexión y vuelve a intentarlo."
                  : e instanceof Error
                    ? e.message
                    : "No se pudo generar el PDF.",
            },
          }));
        });
    }
    return () => control.abort();
  }, [abierto, documentos, alDia, soltar]);

  const entregar = async (a: Listo) => {
    if (puedeCompartir(a.archivo)) {
      const r = await compartir(a.archivo, a.archivo.name);
      setAviso(
        r === "compartido" || r === "cancelado"
          ? null
          : "No se abrió la hoja de compartir. Ábrelo o descárgalo.",
      );
      return;
    }
    descargar(a.url, a.archivo.name);
    setAviso("Este navegador no comparte archivos: se descargó el PDF.");
  };

  return (
    <Hoja
      abierto={abierto}
      alCerrar={alCerrar}
      titulo="Compartir PDF"
      descripcion="Con la hoja de compartir del dispositivo (WhatsApp, correo, AirDrop, Imprimir)."
      tamano="mediano"
    >
      <ul role="list" className="flex list-none flex-col pl-0" data-compartir-pdf="">
        {documentos.map((d) => {
          const a = archivos[d.clave];
          return (
            <li
              key={d.clave}
              className="flex min-h-toque flex-wrap items-center gap-x-3 gap-y-2 border-b-[0.5px] border-separador py-3 last:border-b-0"
            >
              <Icono nombre="documento" tamano={22} grosor={1.8} className="text-acento" />
              <span className="min-w-0 flex-1">
                <b className="block text-cuerpo font-semibold text-texto">{d.titulo}</b>
                <span
                  className={clases(
                    "block text-pie",
                    a?.estado === "error" ? "text-rojo-texto" : "text-texto-secundario",
                  )}
                >
                  {!a || a.estado === "cargando"
                    ? "Preparando el PDF…"
                    : a.estado === "error"
                      ? a.mensaje
                      : a.archivo.name}
                </span>
              </span>
              <span className="flex items-center gap-2">
                {d.clave === "pendientes" ? (
                  <Boton
                    variante="gris"
                    tamano="compacto"
                    icono="imprimir"
                    onClick={alImprimirPendientes}
                    data-imprimir-hoy=""
                  >
                    Imprimir
                  </Boton>
                ) : null}
                {a?.estado === "listo" && !puedeCompartir(a.archivo) ? (
                  <a
                    href={a.url}
                    target="_blank"
                    rel="noopener"
                    className="boton-resorte inline-flex h-8 items-center rounded-full bg-relleno px-3 text-pie font-semibold text-acento"
                  >
                    Abrir
                  </a>
                ) : null}
                <Boton
                  variante="relleno"
                  tamano="compacto"
                  icono="compartir"
                  disabled={a?.estado !== "listo"}
                  onClick={() => (a?.estado === "listo" ? void entregar(a) : undefined)}
                  data-compartir={d.clave}
                >
                  {a?.estado === "listo" && !puedeCompartir(a.archivo) ? "Descargar" : "Compartir"}
                </Boton>
              </span>
            </li>
          );
        })}
      </ul>
      {aviso ? (
        <p role="status" className="pt-2 text-pie text-texto-secundario">
          {aviso}
        </p>
      ) : null}
    </Hoja>
  );
}
