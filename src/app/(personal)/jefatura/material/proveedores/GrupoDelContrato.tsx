"use client";

import { useEffect, useState, useTransition } from "react";
import { Alerta, Aviso, Boton, Esqueleto, Hoja, Icono } from "@/componentes/ui";
import {
  fechaCorta,
  formatoPrecio,
  leerPesos,
  plural,
  type ClaveDeGrupo,
  type FichaEmpresa,
  type GrupoContrato,
} from "@/lib/material/contratos";
import { siFallaLaAccion } from "@/lib/navegacion/acciones";
import { useCambios } from "../../_componentes/useCambios";
import { BuscadorDePiezas, CampoBusqueda } from "../sistemas/piezas";
import { agregarClavesAGrupo, leerGrupo, moverClave, ponerPrecio, quitarGrupo } from "./acciones";
import { BotonIcono, Grupo } from "./piezas";

const SIN_CONEXION = () => ({
  ok: false as const,
  error: "No hubo conexión. Vuelve a intentarlo.",
});

/**
 * Un grupo del contrato (maqueta material-configuracion.html): sus claves con el precio unitario
 * sin IVA (se escribe y se guarda al salir del campo), «Mover a otro grupo», «Quitar grupo» y
 * «Agregar clave» (llega sin precio). Solo jefatura ve los precios.
 */
export function GrupoDelContrato({
  id,
  empresaId,
  empresa,
  escritorio,
  alVolver,
  alCambiarFicha,
}: {
  id: string;
  empresaId: string;
  empresa: string;
  escritorio: boolean;
  /** cambio: true o un mensaje si algo cambió en la ficha (se vuelve a leer). */
  alVolver: (cambio: boolean | string) => void;
  alCambiarFicha: (f: FichaEmpresa) => void;
}) {
  const [g, setG] = useState<GrupoContrato | null | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);
  const [cambio, setCambio] = useState(false);
  const [mover, setMover] = useState<ClaveDeGrupo | null>(null);
  const [quitando, setQuitando] = useState(false);
  const [agregando, setAgregando] = useState(false);
  const [texto, setTexto] = useState("");
  const { guardar, ocupado, avisos } = useCambios();

  useEffect(() => {
    let vigente = true;
    void leerGrupo(id)
      .catch(siFallaLaAccion(() => ({ ok: false as const, error: "No hubo conexión." })))
      .then((r) => {
        if (!vigente) return;
        if (r.ok) setG(r.valor);
        else setError(r.error);
      });
    return () => {
      vigente = false;
    };
  }, [id]);

  const volver = escritorio ? (
    <button
      type="button"
      onClick={() => alVolver(cambio)}
      className="inline-flex min-h-11 items-center gap-1 self-start rounded-[10px] pr-2 text-cuerpo text-acento focus-visible:outline-3 focus-visible:outline-foco active:opacity-50"
    >
      <Icono nombre="chevron-derecha" tamano={17} grosor={2.6} className="rotate-180" />
      {empresa || "Proveedor"}
    </button>
  ) : null;

  if (error)
    return (
      <div className="flex flex-col gap-3">
        {volver}
        <Aviso tono="error" titulo="No se pudo abrir el grupo">
          {error}
        </Aviso>
      </div>
    );
  if (g === undefined)
    return (
      <div className="flex flex-col gap-4" role="status">
        {volver}
        <Esqueleto forma="bloque" className="h-28 w-full" etiqueta="Abriendo el grupo" />
        <Esqueleto forma="linea" lineas={5} />
      </div>
    );
  if (g === null)
    return (
      <div className="flex flex-col gap-3">
        {volver}
        <Aviso tono="atencion">Ese grupo ya no está en el contrato.</Aviso>
      </div>
    );

  const grupo = g;
  const puestas = new Set(grupo.claves.map((k) => k.clave));

  function quitar() {
    setQuitando(false);
    guardar(
      () =>
        quitarGrupo(grupo.id, empresaId, grupo.contratoVersion).catch(
          siFallaLaAccion(SIN_CONEXION),
        ),
      (f) => {
        alCambiarFicha(f);
        alVolver(`«${grupo.nombre}» ya no está en el contrato.`);
        return null;
      },
    );
  }

  function moverA(destino: string) {
    const k = mover;
    setMover(null);
    if (!k) return;
    guardar(
      () =>
        moverClave(k.id, destino, grupo.id, grupo.contratoVersion).catch(
          siFallaLaAccion(SIN_CONEXION),
        ),
      (nuevo) => {
        setCambio(true);
        setG(nuevo);
        return { mensaje: `${k.nombreCorto} pasó a otro grupo del contrato.` };
      },
    );
  }

  function agregar(clave: string, nombre: string) {
    guardar(
      () => agregarClavesAGrupo(grupo.id, [clave]).catch(siFallaLaAccion(SIN_CONEXION)),
      (nuevo) => {
        setCambio(true);
        setG(nuevo);
        return { mensaje: `${nombre} quedó en el grupo, sin precio todavía.` };
      },
    );
  }

  return (
    <div className="flex flex-col gap-1 pb-6">
      {volver}
      <Grupo className="px-4 pt-3 pb-4">
        <p className="text-pie font-semibold text-texto-secundario">Grupo del contrato</p>
        <h2 className="pt-0.5 text-titulo-2 font-bold text-texto [overflow-wrap:anywhere]">
          {grupo.nombre}
        </h2>
        <p className="pt-1 text-subencabezado text-texto-secundario">
          Contrato {grupo.contratoAnio} · {grupo.contratoNumero}
          {grupo.pasaEn ? ` · pasó a otro proveedor el ${fechaCorta(grupo.pasaEn)}` : ""}
        </p>
        <div className="pt-3">
          <Boton
            variante="gris"
            icono="cruz"
            onClick={() => setQuitando(true)}
            disabled={ocupado}
            className="text-rojo-texto"
          >
            Quitar grupo
          </Boton>
        </div>
      </Grupo>

      <div className="flex items-center gap-2 px-4 pt-3 pb-1.5 text-pie font-semibold text-texto-secundario">
        <span className="flex-1">{plural(grupo.claves.length, "clave", "claves")}</span>
        <span>Precio sin IVA</span>
        <span className="w-11" aria-hidden="true" />
      </div>
      <Grupo>
        <ul role="list" className="flex list-none flex-col pl-0">
          {grupo.claves.map((k) => (
            <FilaPrecio
              key={k.id}
              k={k}
              alMover={grupo.otrosGrupos.length ? () => setMover(k) : null}
              alGuardado={(version, precio) => {
                setCambio(true);
                setG((x) =>
                  x
                    ? {
                        ...x,
                        claves: x.claves.map((y) =>
                          y.id === k.id ? { ...y, version, precio } : y,
                        ),
                      }
                    : x,
                );
              }}
            />
          ))}
          <li className="border-t border-separador first:border-t-0">
            {agregando ? (
              <div className="flex flex-col gap-1 px-3 py-3">
                <div className="flex items-center gap-2">
                  <CampoBusqueda
                    valor={texto}
                    alCambiar={setTexto}
                    etiqueta="Buscar una clave del catálogo"
                    marcador="Busca la pieza o su clave"
                    enfocar
                  />
                  <Boton
                    variante="plano"
                    onClick={() => {
                      setAgregando(false);
                      setTexto("");
                    }}
                  >
                    Listo
                  </Boton>
                </div>
                <BuscadorDePiezas
                  texto={texto}
                  puestas={puestas}
                  ocupado={ocupado}
                  alAlternar={(r, puesta) => {
                    if (!puesta) agregar(r.clave, r.nombreCorto);
                  }}
                />
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setAgregando(true)}
                className="flex min-h-[3.25rem] w-full items-center gap-2.5 px-4 text-left text-cuerpo font-semibold text-acento focus-visible:outline-3 focus-visible:-outline-offset-3 focus-visible:outline-foco active:bg-resaltado"
              >
                <Icono nombre="mas" tamano={18} grosor={2.4} />
                Agregar clave
              </button>
            )}
          </li>
        </ul>
      </Grupo>
      <p className="px-4 pt-1.5 text-pie text-texto-secundario">
        Solo jefatura ve los precios. Se pueden poner después. El médico no ve los grupos: escoge
        sistemas de osteosíntesis.
      </p>
      {avisos ? <div className="pt-2">{avisos}</div> : null}

      <Hoja
        abierto={mover !== null}
        alCerrar={() => setMover(null)}
        titulo="Mover a otro grupo"
        tamano="chico"
        accionIzquierda={
          <Boton variante="plano" onClick={() => setMover(null)}>
            Cancelar
          </Boton>
        }
      >
        <div className="flex flex-col gap-3">
          {mover ? (
            <p className="text-subencabezado text-texto-secundario">
              <b className="text-texto">{mover.nombreCorto}</b> · {mover.clave}
            </p>
          ) : null}
          <Grupo>
            <ul role="list" className="flex list-none flex-col pl-0">
              {grupo.otrosGrupos.map((o) => (
                <li key={o.id} className="border-t border-separador first:border-t-0">
                  <button
                    type="button"
                    onClick={() => moverA(o.id)}
                    className="flex min-h-[3.25rem] w-full items-center gap-2 px-4 text-left text-cuerpo font-semibold text-texto focus-visible:outline-3 focus-visible:-outline-offset-3 focus-visible:outline-foco active:bg-resaltado"
                  >
                    <span className="flex-1 [overflow-wrap:anywhere]">{o.nombre}</span>
                    <Icono
                      nombre="chevron-derecha"
                      tamano={15}
                      grosor={2.6}
                      className="shrink-0 text-texto-cuaternario"
                    />
                  </button>
                </li>
              ))}
            </ul>
          </Grupo>
          <p className="text-pie text-texto-secundario">
            Solo cambia dónde aparece en el contrato; sigue con el mismo proveedor.
          </p>
        </div>
      </Hoja>
      <Alerta
        abierto={quitando}
        alCerrar={() => setQuitando(false)}
        titulo={`¿Quitar «${grupo.nombre}»?`}
        mensaje={`Sus ${plural(grupo.claves.length, "clave", "claves")} dejan de estar en este contrato. Nada se borra: se puede volver a agregar con sus precios.`}
        acciones={[
          { etiqueta: "Cancelar", estilo: "cancelar", alElegir: () => setQuitando(false) },
          { etiqueta: "Quitar", estilo: "destructiva", alElegir: quitar },
        ]}
      />
    </div>
  );
}

function FilaPrecio({
  k,
  alMover,
  alGuardado,
}: {
  k: ClaveDeGrupo;
  alMover: (() => void) | null;
  alGuardado: (version: number, precio: number | null) => void;
}) {
  const [texto, setTexto] = useState(() => formatoPrecio(k.precio));
  const [error, setError] = useState<string | null>(null);
  const [listo, setListo] = useState(false);
  const [ocupado, iniciar] = useTransition();

  function guardar() {
    const v = leerPesos(texto);
    if (!v.ok) {
      setError("Precio no válido");
      return;
    }
    setError(null);
    if (v.valor === k.precio) {
      setTexto(formatoPrecio(k.precio));
      return;
    }
    iniciar(async () => {
      const r = await ponerPrecio(k.id, v.valor, k.version).catch(siFallaLaAccion(SIN_CONEXION));
      if (r.ok) {
        setTexto(formatoPrecio(v.valor));
        setListo(true);
        alGuardado(r.valor, v.valor);
      } else setError(r.error);
    });
  }

  return (
    <li className="flex min-h-[3.75rem] items-center gap-2 py-1.5 pr-1 pl-4 [&+&]:border-t [&+&]:border-separador">
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="text-subencabezado font-semibold text-texto [overflow-wrap:anywhere]">
          {k.nombreCorto}
        </span>
        <span className="text-pie text-texto-secundario tabular-nums">
          {k.clave}
          {k.excluida ? <span className="text-rojo-texto"> · excluida</span> : null}
          {k.pasaEn ? ` · pasó a otro proveedor el ${fechaCorta(k.pasaEn)}` : ""}
        </span>
        {error ? (
          <span className="text-pie font-semibold text-rojo-texto" role="alert">
            {error}
          </span>
        ) : null}
      </span>
      <label className="flex shrink-0 items-center gap-1.5">
        <span className="sr-only">Precio de {k.nombreCorto}</span>
        <span aria-hidden="true" className="text-cuerpo text-texto-secundario">
          $
        </span>
        <input
          value={texto}
          onChange={(e) => {
            setTexto(e.currentTarget.value);
            setListo(false);
          }}
          onBlur={guardar}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              e.currentTarget.blur();
            }
          }}
          inputMode="decimal"
          autoComplete="off"
          placeholder="Precio"
          disabled={ocupado}
          aria-invalid={error ? true : undefined}
          className="min-h-11 w-[7.5rem] rounded-[10px] bg-relleno px-3 text-right text-cuerpo text-texto tabular-nums outline-none placeholder:text-texto-terciario focus-visible:outline-3 focus-visible:outline-foco aria-invalid:bg-rojo-suave sm:w-32"
        />
      </label>
      <span className="sr-only" role="status">
        {listo ? `Precio de ${k.nombreCorto} guardado` : ""}
      </span>
      {alMover ? (
        <BotonIcono
          icono="mover"
          etiqueta={`Mover ${k.nombreCorto} a otro grupo`}
          ayuda="Mover a otro grupo"
          alTocar={alMover}
        />
      ) : (
        <span className="w-11 shrink-0" aria-hidden="true" />
      )}
    </li>
  );
}
