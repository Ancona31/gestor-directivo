"use client";

import { useEffect, useState, useSyncExternalStore, type ReactNode } from "react";
import {
  Aviso,
  Boton,
  clases,
  EstadoVacio,
  Esqueleto,
  Icono,
  Pantalla,
  PantallaEmpujada,
  prefiereMenosMovimiento,
} from "@/componentes/ui";
import type { CambioProveedor } from "@/lib/material/cambios";
import { resumenEmpresa, type FichaEmpresa, type FilaEmpresa } from "@/lib/material/contratos";
import { siFallaLaAccion } from "@/lib/navegacion/acciones";
import { leerFichaEmpresa } from "./acciones";
import { AltaContrato, type ModoAlta } from "./AltaContrato";
import { AvisoCambios } from "./AvisoCambios";
import { FichaDeEmpresa } from "./FichaEmpresa";
import { GrupoDelContrato } from "./GrupoDelContrato";
import { SubirExcel, type ContratoParaExcel } from "./SubirExcel";
import { PestanasMaterial } from "../_comun/PestanasMaterial";

type Vista =
  | { tipo: "nada" }
  | { tipo: "ficha"; id: string }
  | { tipo: "grupo"; id: string; empresaId: string };

/**
 * Configuración › Material › Proveedores y contratos (maqueta
 * material-configuracion.html). Escritorio: lista angosta de proveedores y la ficha ancha a la
 * derecha. Teléfono: embudo, la ficha (y el grupo) entran empujando. «Agregar proveedor»,
 * «Agregar contrato» y «Agregar grupos a mano» abren el alta por pasos en lugar de la lista.
 */
export function Proveedores({
  empresas,
  cambios,
  hoy,
  zona,
}: {
  empresas: FilaEmpresa[];
  /** El aviso «N claves cambian de proveedor» (1282), neto. */
  cambios: CambioProveedor[];
  hoy: string;
  /** La del hospital, para decir a qué hora cambió alguien un dato. */
  zona?: string | null;
}) {
  const escritorio = useEsEscritorio();
  const [vista, setVista] = useState<Vista>({ tipo: "nada" });
  const [alta, setAlta] = useState<ModoAlta | null>(null);
  const [subir, setSubir] = useState<{
    contrato: ContratoParaExcel;
    empresaId: string;
    empresa: string;
  } | null>(null);
  const [fichas, setFichas] = useState<Record<string, FichaEmpresa>>({});
  const [errorFicha, setErrorFicha] = useState<Record<string, string>>({});
  /** Lo que se acaba de hacer y, si cambió quién trae algo, qué cambió («Listo»). */
  const [hecho, setHecho] = useState<{ mensaje: string; cambios: CambioProveedor[] } | null>(null);

  // En escritorio, si no se eligió nada, se ve el primero (como en la maqueta).
  const efectiva: Vista =
    vista.tipo === "nada" && escritorio && empresas[0]
      ? { tipo: "ficha", id: empresas[0].id }
      : vista;
  const empresaAbierta =
    efectiva.tipo === "ficha" ? efectiva.id : efectiva.tipo === "grupo" ? efectiva.empresaId : null;

  useEffect(() => {
    if (!empresaAbierta || fichas[empresaAbierta]) return;
    let vigente = true;
    void leerFichaEmpresa(empresaAbierta)
      .catch(siFallaLaAccion(() => ({ ok: false as const, error: "No hubo conexión." })))
      .then((r) => {
        if (!vigente) return;
        if (r.ok) setFichas((f) => ({ ...f, [empresaAbierta]: r.valor }));
        else setErrorFicha((e) => ({ ...e, [empresaAbierta]: r.error }));
      });
    return () => {
      vigente = false;
    };
  }, [empresaAbierta, fichas]);

  function irA(v: Vista, mensaje: string | null = null, cambiosHechos: CambioProveedor[] = []) {
    setVista(v);
    setHecho(mensaje ? { mensaje, cambios: cambiosHechos } : null);
    const editor = document.getElementById("editor-proveedores");
    if (editor && editor.getBoundingClientRect().top < 0)
      editor.scrollIntoView({
        block: "start",
        behavior: prefiereMenosMovimiento() ? "auto" : "smooth",
      });
  }

  const fichaLista = (f: FichaEmpresa, mensaje?: string) => {
    setFichas((x) => ({ ...x, [f.id]: f }));
    if (mensaje) setHecho({ mensaje, cambios: f.cambios ?? [] });
  };

  if (subir)
    return (
      <Pantalla titulo="Subir su Excel" ancho="amplio">
        <SubirExcel
          contrato={subir.contrato}
          empresaId={subir.empresaId}
          empresa={subir.empresa}
          hoy={hoy}
          alSalir={(cambio, mensaje) => {
            const e = subir.empresaId;
            // Lo aplicado o deshecho cambia la ficha: se vuelve a leer.
            if (cambio)
              setFichas((x) => {
                const resto = { ...x };
                delete resto[e];
                return resto;
              });
            setSubir(null);
            irA({ tipo: "ficha", id: e }, mensaje ?? null);
          }}
        />
      </Pantalla>
    );

  if (alta)
    return (
      <Pantalla
        titulo={
          alta.tipo === "nuevo"
            ? "Agregar proveedor"
            : alta.tipo === "contrato"
              ? "Agregar contrato"
              : "Agregar grupos"
        }
        ancho="amplio"
      >
        <AltaContrato
          modo={alta}
          hoy={hoy}
          alSalir={() => setAlta(null)}
          alGuardado={(f, mensaje) => {
            fichaLista(f);
            setAlta(null);
            irA({ tipo: "ficha", id: f.id }, mensaje, f.cambios ?? []);
          }}
          alSubirExcel={(f, c) => {
            fichaLista(f);
            setAlta(null);
            setVista({ tipo: "ficha", id: f.id });
            setSubir({ contrato: c, empresaId: f.id, empresa: f.nombre });
            window.scrollTo({ top: 0 });
          }}
        />
      </Pantalla>
    );

  const lista = (
    <div className="flex flex-col gap-3 pb-8">
      <AvisoCambios cambios={cambios} hoy={hoy} />
      <Boton
        variante="primario"
        tamano="grande"
        ancho="completo"
        icono="mas"
        onClick={() => setAlta({ tipo: "nuevo" })}
      >
        Agregar proveedor
      </Boton>
      {empresas.length === 0 ? (
        <EstadoVacio
          icono="edificio"
          titulo="Sin proveedores todavía"
          descripcion="Agrega el primero con su contrato. Mientras, los sistemas se piden sin proveedor."
        />
      ) : (
        <ul
          role="list"
          aria-label="Proveedores"
          className="esquina-continua flex list-none flex-col overflow-hidden rounded-grupo bg-superficie pl-0 shadow-tarjeta"
        >
          {empresas.map((e) => {
            const actual = empresaAbierta === e.id;
            const apagada = !e.activo;
            return (
              <li key={e.id} className="border-t border-separador first:border-t-0">
                <button
                  type="button"
                  onClick={() => irA({ tipo: "ficha", id: e.id })}
                  aria-current={actual && escritorio ? "true" : undefined}
                  className="flex min-h-[3.5rem] w-full items-center gap-2 py-2 pr-3 pl-4 text-left focus-visible:outline-3 focus-visible:-outline-offset-3 focus-visible:outline-foco active:bg-resaltado aria-[current=true]:bg-acento-suave [@media(hover:hover)]:hover:bg-superficie-presionada/60"
                >
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span
                      className={clases(
                        "truncate text-subencabezado font-semibold",
                        apagada ? "text-texto-secundario" : "text-texto",
                      )}
                    >
                      {e.nombre}
                    </span>
                    <span className="truncate text-pie text-texto-secundario">
                      {resumenEmpresa(e)}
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
            );
          })}
        </ul>
      )}
    </div>
  );

  const avisoHecho = hecho ? (
    <div className="flex flex-col gap-2">
      <Aviso tono="exito" anunciar="cortes">
        {hecho.mensaje}
      </Aviso>
      <AvisoCambios cambios={hecho.cambios} hoy={hoy} />
    </div>
  ) : null;

  let detalle: ReactNode = null;
  let titulo = "";
  let volver = "Proveedores";
  if (efectiva.tipo === "ficha") {
    const f = fichas[efectiva.id];
    titulo = f?.nombre ?? empresas.find((e) => e.id === efectiva.id)?.nombre ?? "";
    detalle = f ? (
      <FichaDeEmpresa
        key={f.id}
        ficha={f}
        resumen={empresas.find((e) => e.id === f.id) ?? null}
        empresas={empresas}
        hoy={hoy}
        zona={zona}
        aviso={avisoHecho}
        alCambiar={fichaLista}
        alAbrirGrupo={(id) => irA({ tipo: "grupo", id, empresaId: f.id })}
        alAgregarContrato={() =>
          setAlta({ tipo: "contrato", empresaId: f.id, empresa: f.nombre, contratos: f.contratos })
        }
        alAgregarGrupos={(c) =>
          setAlta({ tipo: "grupos", empresaId: f.id, empresa: f.nombre, contrato: c })
        }
        alSubirExcel={(c) => {
          setSubir({ contrato: c, empresaId: f.id, empresa: f.nombre });
          window.scrollTo({ top: 0 });
        }}
      />
    ) : (
      <Cargando error={errorFicha[efectiva.id]} />
    );
  } else if (efectiva.tipo === "grupo") {
    const f = fichas[efectiva.empresaId];
    titulo = "Grupo del contrato";
    volver = f?.nombre ?? "Proveedor";
    detalle = (
      <GrupoDelContrato
        key={efectiva.id}
        id={efectiva.id}
        alVolver={(cambio) => {
          // Lo que se movió o quitó cambia la ficha: se vuelve a leer.
          if (cambio)
            setFichas((x) => {
              const resto = { ...x };
              delete resto[efectiva.empresaId];
              return resto;
            });
          irA(
            { tipo: "ficha", id: efectiva.empresaId },
            typeof cambio === "string" ? cambio : null,
          );
        }}
        alCambiarFicha={fichaLista}
        empresaId={efectiva.empresaId}
        empresa={f?.nombre ?? ""}
        escritorio={escritorio}
        hoy={hoy}
        zona={zona}
        soloLectura={Boolean(
          f?.contratos.find((c) => c.grupos.some((g) => g.id === efectiva.id))?.desactivadoEn,
        )}
      />
    );
  }

  return (
    <>
      <Pantalla
        titulo="Proveedores y contratos"
        ancho="amplio"
        encabezado={<PestanasMaterial actual="proveedores" />}
      >
        <div className="lg:grid lg:grid-cols-[minmax(18rem,22rem)_minmax(0,1fr)] lg:items-start lg:gap-6">
          <div className="min-w-0 lg:sticky lg:top-16 lg:-mx-1 lg:max-h-[calc(100dvh-5rem)] lg:overflow-y-auto lg:px-1 lg:pt-1">
            {lista}
          </div>
          <section
            id="editor-proveedores"
            aria-label="Detalle"
            className="hidden min-w-0 scroll-mt-20 lg:block"
          >
            {(escritorio ? detalle : null) ?? (
              <EstadoVacio
                icono="edificio"
                titulo="Agrega el primer proveedor"
                descripcion="Proveedor → contrato → grupos del contrato → claves con precio."
              />
            )}
          </section>
        </div>
      </Pantalla>
      <PantallaEmpujada
        abierto={!escritorio && efectiva.tipo !== "nada"}
        alVolver={() =>
          efectiva.tipo === "grupo"
            ? irA({ tipo: "ficha", id: efectiva.empresaId })
            : irA({ tipo: "nada" })
        }
        titulo={titulo}
        volverEtiqueta={volver}
      >
        <div className="mx-auto max-w-2xl px-4 pt-2">{escritorio ? null : detalle}</div>
      </PantallaEmpujada>
    </>
  );
}

function Cargando({ error }: { error?: string }) {
  if (error)
    return (
      <Aviso tono="error" titulo="No se pudo abrir">
        {error}
      </Aviso>
    );
  return (
    <div className="flex flex-col gap-4" role="status">
      <Esqueleto forma="bloque" className="h-24 w-full" etiqueta="Abriendo" />
      <Esqueleto forma="linea" lineas={5} />
    </div>
  );
}

const ESCRITORIO = "(min-width: 1024px)";
function suscribirAncho(avisar: () => void) {
  const m = window.matchMedia(ESCRITORIO);
  m.addEventListener("change", avisar);
  return () => m.removeEventListener("change", avisar);
}
/** ¿Lista y ficha lado a lado? En el servidor, no. */
export function useEsEscritorio(): boolean {
  return useSyncExternalStore(
    suscribirAncho,
    () => window.matchMedia(ESCRITORIO).matches,
    () => false,
  );
}
