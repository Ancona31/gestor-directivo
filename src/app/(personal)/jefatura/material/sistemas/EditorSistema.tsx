"use client";

import { useId, useState, type ReactNode } from "react";
import {
  Boton,
  BurbujaIcono,
  clases,
  Icono,
  Insignia,
  Interruptor,
  Lista,
  FilaLista,
} from "@/componentes/ui";
import { limpiarTexto } from "@/lib/material/claves";
import { empresasDeRenglon, loTrae, plural, repartoDeRenglones } from "@/lib/material/contratos";
import {
  agregarPrefijoCie9,
  agregarRenglon,
  alternarComplemento,
  alternarPrincipal,
  alternarRenglon,
  encendidos,
  erroresDeBorrador,
  firmaBorrador,
  juegoComoRenglon,
  llaveRenglon,
  nombreDeRegion,
  nombreDeRenglon,
  NOMBRE_SISTEMA_MAX,
  nombreOcupado,
  ORDEN_REGIONES,
  PARA_MAX,
  piezaComoRenglon,
  quitarAgregado,
  renglonesParaGuardar,
  sinErrores,
  type BorradorSistema,
  type DetalleSistema,
  type JuegoMaterial,
  type RenglonBorrador,
} from "@/lib/material/sistemas";
import { siFallaLaAccion } from "@/lib/navegacion/acciones";
import { useCambios } from "../../_componentes/useCambios";
import { activarSistema, guardarSistema } from "./acciones";
import { useQuienLoTrae } from "./contratadas";
import { BotonPoner, BuscadorDePiezas, CampoBusqueda, FilaPieza, Plegable } from "./piezas";
import { VistasPrevias } from "./VistasPrevias";

const SIN_CONEXION = () => ({
  ok: false as const,
  error: "No hubo conexión. Vuelve a intentarlo.",
});
const OTRA_REGION = "__otra";

/**
 * Editor de un sistema de osteosíntesis (maqueta material-configuracion.html, «Sistemas de
 * osteosíntesis»): nombre corto, región y para qué se usa; renglones con interruptor (va o no va),
 * principal o complemento opcional; «Agregar pieza» con el buscador del catálogo y «Agregar juego»;
 * «Más» plegado con los prefijos CIE-9; las dos vistas previas; Desactivar o Reactivar; y la barra
 * de guardar. El borrador vive en la pantalla (sobrevive a cambiar de sistema y volver).
 */
export function EditorSistema({
  borrador,
  original,
  existentes,
  regiones,
  juegos,
  alCambiar,
  alGuardado,
  alDeshacer,
  alAbrirJuego,
  alCancelar,
  aviso,
}: {
  /** Lo que se acaba de hacer (p. ej. «quedó guardado»), junto a la barra de guardar. */
  aviso?: ReactNode;
  borrador: BorradorSistema;
  /** Lo guardado (null: sistema nuevo). */
  original: DetalleSistema | null;
  /** Los sistemas del servicio (un nombre, un sistema). */
  existentes: readonly { id: string; nombre: string }[];
  regiones: readonly string[];
  juegos: readonly JuegoMaterial[];
  alCambiar: (b: BorradorSistema) => void;
  alGuardado: (d: DetalleSistema, mensaje: string) => void;
  /** Volver a lo guardado. */
  alDeshacer: () => void;
  /** Editar un juego (o crear uno: null). */
  alAbrirJuego: (id: string | null) => void;
  /** Solo en uno nuevo: no guardarlo. */
  alCancelar?: () => void;
}) {
  const id = useId();
  const { guardar, ocupado, avisos } = useCambios();
  const [mostrarErrores, setMostrarErrores] = useState(false);
  const [agregando, setAgregando] = useState<null | "pieza" | "juego">(null);
  const [textoPieza, setTextoPieza] = useState("");
  const [incluye, setIncluye] = useState<Record<string, boolean>>({});
  const [masAbierto, setMasAbierto] = useState(false);
  const [prefijo, setPrefijo] = useState("");
  const [errorPrefijo, setErrorPrefijo] = useState<string | null>(null);
  const [otraRegion, setOtraRegion] = useState(
    () => borrador.region !== "" && !regiones.includes(borrador.region),
  );

  const nuevo = original === null;
  const sucio = nuevo || firmaBorrador(borrador) !== firmaBorrador(deDetalle(original));
  const errores = erroresDeBorrador(borrador, existentes);
  const choca = nombreOcupado(borrador.nombre, existentes, borrador.id);
  const on = encendidos(borrador);
  const quien = useQuienLoTrae();
  const reparto = repartoDeRenglones(on, quien.mapa);
  const puestas = new Set(
    borrador.renglones
      .filter((r) => r.encendido && r.tipo === "pieza")
      .map((r) => (r.tipo === "pieza" ? r.clave : "")),
  );
  const juegosPuestos = new Set(
    borrador.renglones
      .filter((r) => r.encendido && r.tipo === "juego")
      .map((r) => (r.tipo === "juego" ? r.juegoId : "")),
  );
  const listaRegiones = [
    ...new Set([...ORDEN_REGIONES, ...regiones, ...(borrador.region ? [borrador.region] : [])]),
  ];
  const cambiar = (b: Partial<BorradorSistema>) => alCambiar({ ...borrador, ...b });

  function guardarlo() {
    if (!sinErrores(errores)) {
      setMostrarErrores(true);
      return;
    }
    const nombre = limpiarTexto(borrador.nombre);
    guardar(
      () =>
        guardarSistema(
          borrador.id,
          {
            nombre,
            region: limpiarTexto(borrador.region),
            para: limpiarTexto(borrador.para),
            cie9Prefijos: borrador.cie9,
            renglones: renglonesParaGuardar(borrador),
          },
          borrador.version,
        ).catch(siFallaLaAccion(SIN_CONEXION)),
      (d) => {
        setMostrarErrores(false);
        alGuardado(
          d,
          nuevo
            ? `«${d.nombre}» quedó guardado. Los médicos ya lo pueden pedir.`
            : `«${d.nombre}» quedó guardado.`,
        );
        return null;
      },
    );
  }

  function activar(activo: boolean) {
    if (!original) return;
    guardar(
      () =>
        activarSistema(original.id, activo, original.version).catch(siFallaLaAccion(SIN_CONEXION)),
      (d) => {
        alGuardado(
          d,
          activo
            ? `«${d.nombre}» está activo otra vez.`
            : `«${d.nombre}» quedó desactivado: los médicos ya no lo ven.`,
        );
        return null;
      },
    );
  }

  const idNombre = `${id}-nombre`;
  const idAyudaNombre = `${id}-ayuda`;
  const idMas = `${id}-mas`;
  const estado = nuevo ? "Aún no está guardado" : sucio ? "Cambios sin guardar" : "Sin cambios";

  return (
    <div className="flex flex-col gap-5">
      {/* Cabecera: nombre corto, estado, región y para qué se usa. */}
      <section
        aria-label="Datos del sistema"
        className="esquina-continua flex flex-col gap-3 rounded-grupo bg-superficie px-4 pt-3.5 pb-4 shadow-tarjeta"
      >
        <div className="flex flex-col gap-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className="text-pie font-semibold text-texto-secundario">
              {nuevo ? "Sistema nuevo" : original.origen === "sugerido" ? "Sugerido" : "Propio"}
            </span>
            {original?.porRevisar ? (
              <BurbujaIcono
                titulo="Por revisar"
                texto="Propuesta de fábrica que conviene revisar: las notas de sus piezas dicen por qué. Al guardarlo queda revisado."
              >
                <Insignia tono="naranja" icono="atencion">
                  Por revisar
                </Insignia>
              </BurbujaIcono>
            ) : null}
            {original && !original.activo ? <Insignia tono="gris">Desactivado</Insignia> : null}
            {quien.hay && reparto.sinContrato ? (
              <Insignia tono="naranja" icono="atencion">
                {plural(
                  reparto.sinContrato,
                  "pieza no contratada este año",
                  "piezas no contratadas este año",
                )}
              </Insignia>
            ) : null}
          </div>
          <label htmlFor={idNombre} className="sr-only">
            Nombre corto del sistema
          </label>
          <input
            id={idNombre}
            value={borrador.nombre}
            onChange={(e) => cambiar({ nombre: e.currentTarget.value })}
            maxLength={NOMBRE_SISTEMA_MAX}
            autoComplete="off"
            enterKeyHint="done"
            placeholder="Nombre corto, p. ej. DHS"
            title="Nombre corto: así lo escoge el médico"
            aria-describedby={idAyudaNombre}
            aria-invalid={(mostrarErrores && errores.nombre) || choca ? true : undefined}
            className="-mx-2 min-h-11 w-[calc(100%+1rem)] rounded-[10px] bg-transparent px-2 py-1 text-titulo-2 font-bold text-texto outline-none placeholder:font-semibold placeholder:text-texto-terciario focus-visible:bg-relleno-suave focus-visible:outline-3 focus-visible:outline-foco [@media(hover:hover)]:hover:bg-relleno-suave"
          />
          <p id={idAyudaNombre} className="text-pie text-texto-secundario" role="status">
            {choca ? (
              <span className="font-semibold text-naranja-texto">
                Ya hay un sistema que se llama «{choca}». Ponle otro.
              </span>
            ) : mostrarErrores && errores.nombre ? (
              <span className="font-semibold text-rojo-texto">{errores.nombre}</span>
            ) : quien.hay ? (
              loTrae(reparto).texto
            ) : (
              "Así lo escoge el médico al pedir. Sin contrato cargado: por ahora sale sin proveedor."
            )}
          </p>
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <label className="flex min-w-0 flex-col gap-1">
            <span className="text-pie font-semibold text-texto-secundario">Región</span>
            <span className="relative flex">
              <select
                value={otraRegion ? OTRA_REGION : borrador.region}
                onChange={(e) => {
                  const v = e.currentTarget.value;
                  if (v === OTRA_REGION) {
                    setOtraRegion(true);
                    cambiar({ region: "" });
                  } else {
                    setOtraRegion(false);
                    cambiar({ region: v });
                  }
                }}
                aria-invalid={mostrarErrores && errores.region && !otraRegion ? true : undefined}
                className="min-h-11 w-full appearance-none rounded-[10px] bg-relleno py-2 pr-10 pl-3 text-cuerpo text-texto outline-none focus-visible:outline-3 focus-visible:outline-foco aria-invalid:bg-rojo-suave"
              >
                <option value="">Elige la región</option>
                {listaRegiones.map((r) => (
                  <option key={r} value={r}>
                    {nombreDeRegion(r)}
                  </option>
                ))}
                <option value={OTRA_REGION}>Otra región…</option>
              </select>
              <Icono
                nombre="ordenar"
                tamano={18}
                className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-acento"
              />
            </span>
          </label>
          {otraRegion ? (
            <label className="flex min-w-0 flex-col gap-1">
              <span className="text-pie font-semibold text-texto-secundario">
                Nombre de la región
              </span>
              <input
                value={borrador.region}
                onChange={(e) => cambiar({ region: e.currentTarget.value })}
                maxLength={40}
                autoComplete="off"
                placeholder="p. ej. mano y muñeca"
                aria-invalid={mostrarErrores && errores.region ? true : undefined}
                className="min-h-11 w-full rounded-[10px] bg-relleno px-3 text-cuerpo text-texto outline-none placeholder:text-texto-terciario focus-visible:outline-3 focus-visible:outline-foco aria-invalid:bg-rojo-suave"
              />
            </label>
          ) : null}
          <label className="flex min-w-0 flex-col gap-1 sm:col-span-2">
            <span className="text-pie font-semibold text-texto-secundario">Para qué se usa</span>
            <input
              value={borrador.para}
              onChange={(e) => cambiar({ para: e.currentTarget.value })}
              maxLength={PARA_MAX}
              autoComplete="off"
              placeholder="p. ej. fractura de diáfisis de radio"
              className="min-h-11 w-full rounded-[10px] bg-relleno px-3 text-cuerpo text-texto outline-none placeholder:text-texto-terciario focus-visible:outline-3 focus-visible:outline-foco"
            />
          </label>
          {mostrarErrores && errores.region ? (
            <p className="text-pie font-semibold text-rojo-texto sm:col-span-2" role="alert">
              {errores.region}
            </p>
          ) : null}
        </div>
      </section>

      {/* Renglones. */}
      <section aria-labelledby={`${id}-renglones`} className="flex flex-col">
        <div className="flex items-end justify-between gap-3 px-4 pb-1.5">
          <h3
            id={`${id}-renglones`}
            className="text-pie font-semibold tracking-[0.02em] text-texto-secundario uppercase"
          >
            Piezas y juegos
          </h3>
          <span className="text-pie text-texto-secundario tabular-nums" role="status">
            {on.length} de {borrador.renglones.length} prendidos
          </span>
        </div>
        <ul
          role="list"
          className="esquina-continua flex list-none flex-col overflow-hidden rounded-grupo bg-superficie pl-0 shadow-tarjeta"
        >
          {borrador.renglones.length === 0 ? (
            <li className="px-4 py-6 text-center text-subencabezado text-texto-secundario">
              Sin piezas todavía. Agrega la primera.
            </li>
          ) : null}
          {borrador.renglones.map((r, i) => (
            <Renglon
              key={llaveRenglon(r)}
              r={r}
              abierto={!!incluye[llaveRenglon(r)]}
              yaEnJuego={
                r.tipo === "pieza" && !r.encendido
                  ? (borrador.renglones.find(
                      (x) =>
                        x.encendido &&
                        x.tipo === "juego" &&
                        x.claves.some((c) => c.clave === r.clave),
                    ) ?? null)
                  : null
              }
              alAlternar={() => alCambiar(alternarRenglon(borrador, i))}
              alPrincipal={() => alCambiar(alternarPrincipal(borrador, i))}
              alComplemento={() => alCambiar(alternarComplemento(borrador, i))}
              alQuitar={() => alCambiar(quitarAgregado(borrador, i))}
              alIncluye={() =>
                setIncluye((x) => ({ ...x, [llaveRenglon(r)]: !x[llaveRenglon(r)] }))
              }
              alEditarJuego={(juegoId) => alAbrirJuego(juegoId)}
            />
          ))}
          <li className="border-t border-separador">
            {agregando === "pieza" ? (
              <div className="flex flex-col gap-1 px-3 py-3">
                <div className="flex items-center gap-2">
                  <CampoBusqueda
                    valor={textoPieza}
                    alCambiar={setTextoPieza}
                    etiqueta="Buscar una pieza del catálogo"
                    marcador="Busca como la pides: cortical 4.5"
                    enfocar
                  />
                  <Boton
                    variante="plano"
                    onClick={() => {
                      setAgregando(null);
                      setTextoPieza("");
                    }}
                  >
                    Listo
                  </Boton>
                </div>
                <BuscadorDePiezas
                  texto={textoPieza}
                  puestas={puestas}
                  alAlternar={(p, puesta) => {
                    if (!puesta)
                      alCambiar(
                        agregarRenglon(
                          borrador,
                          piezaComoRenglon({
                            clave: p.clave,
                            nombreCorto: p.nombreCorto,
                            tipoClave: p.tipo,
                          }),
                        ),
                      );
                    else {
                      const i = borrador.renglones.findIndex(
                        (x) => x.tipo === "pieza" && x.clave === p.clave,
                      );
                      if (i >= 0) {
                        const sinElla = quitarAgregado(borrador, i);
                        alCambiar(
                          sinElla.renglones.length < borrador.renglones.length
                            ? sinElla
                            : alternarRenglon(borrador, i),
                        );
                      }
                    }
                  }}
                />
              </div>
            ) : agregando === "juego" ? (
              <div className="flex flex-col gap-1 px-3 py-3">
                <div className="flex items-center justify-between gap-2 pl-1">
                  <span className="text-subencabezado font-semibold text-texto">
                    Juegos completos
                  </span>
                  <Boton variante="plano" onClick={() => setAgregando(null)}>
                    Listo
                  </Boton>
                </div>
                <ul
                  role="list"
                  aria-label="Juegos completos"
                  className="flex list-none flex-col pl-0"
                >
                  {juegos
                    // Un juego desactivado ya no se ofrece; el que el sistema ya lleva, sí.
                    .filter((j) => j.activo || juegosPuestos.has(j.id))
                    .map((j) => {
                      const puesto = juegosPuestos.has(j.id);
                      return (
                        <FilaPieza
                          key={j.id}
                          nombre={j.nombre}
                          detalle={`${j.claves.length} ${j.claves.length === 1 ? "pieza" : "piezas"}`}
                          accion={
                            <BotonPoner
                              puesta={puesto}
                              nombre={j.nombre}
                              alTocar={() => {
                                const i = borrador.renglones.findIndex(
                                  (x) => x.tipo === "juego" && x.juegoId === j.id,
                                );
                                if (!puesto)
                                  alCambiar(agregarRenglon(borrador, juegoComoRenglon(j)));
                                else if (i >= 0) {
                                  const sinEl = quitarAgregado(borrador, i);
                                  alCambiar(
                                    sinEl.renglones.length < borrador.renglones.length
                                      ? sinEl
                                      : alternarRenglon(borrador, i),
                                  );
                                }
                              }}
                            />
                          }
                        />
                      );
                    })}
                </ul>
                <button
                  type="button"
                  onClick={() => alAbrirJuego(null)}
                  className="mt-1 inline-flex min-h-11 items-center gap-2 rounded-[10px] px-1 text-subencabezado font-semibold text-acento focus-visible:outline-3 focus-visible:outline-foco active:opacity-50"
                >
                  <Icono nombre="mas" tamano={16} grosor={2.6} />
                  Crear juego completo
                </button>
              </div>
            ) : (
              <div className="flex flex-col">
                <BotonAgregar icono="mas" alTocar={() => setAgregando("pieza")}>
                  Agregar pieza
                </BotonAgregar>
                <BotonAgregar icono="capas" alTocar={() => setAgregando("juego")} separada>
                  Agregar juego
                </BotonAgregar>
              </div>
            )}
          </li>
        </ul>
        <p
          className="px-4 pt-1.5 text-pie text-texto-secundario"
          role={mostrarErrores && errores.renglones ? "alert" : undefined}
        >
          {mostrarErrores && errores.renglones ? (
            <span className="font-semibold text-rojo-texto">{errores.renglones}</span>
          ) : (
            "Sin cantidades ni medidas: eso lo escribe quien pide. El instrumental lo trae el proveedor."
          )}
        </p>
      </section>

      {/* Más: prefijos CIE-9, plegado para no cargar la pantalla. */}
      <section className="esquina-continua overflow-hidden rounded-grupo bg-superficie shadow-tarjeta">
        <Plegable
          abierto={masAbierto}
          alAlternar={() => setMasAbierto((v) => !v)}
          titulo={
            <span className="flex items-center gap-2">
              Más
              {borrador.cie9.length ? (
                <span className="text-pie font-normal text-texto-secundario">
                  {borrador.cie9.length} {borrador.cie9.length === 1 ? "prefijo" : "prefijos"} CIE-9
                </span>
              ) : null}
            </span>
          }
          controla={idMas}
        />
        <div id={idMas} hidden={!masAbierto} className="flex flex-col gap-2 px-4 pb-4">
          <span className="text-subencabezado font-semibold text-texto">
            Operaciones para las que se sugiere (CIE-9)
          </span>
          <div className="flex flex-wrap items-center gap-2">
            <ul role="list" aria-label="Prefijos CIE-9" className="contents list-none pl-0">
              {borrador.cie9.map((p) => (
                <li
                  key={p}
                  className="inline-flex min-h-9 items-center gap-0.5 rounded-full bg-relleno py-0.5 pr-0.5 pl-3 text-subencabezado text-texto tabular-nums"
                >
                  {p}
                  <button
                    type="button"
                    onClick={() => cambiar({ cie9: borrador.cie9.filter((x) => x !== p) })}
                    aria-label={`Quitar ${p}`}
                    title={`Quitar ${p}`}
                    className="relative inline-flex size-8 items-center justify-center rounded-full text-texto-secundario after:absolute after:-inset-1.5 after:content-[''] focus-visible:outline-3 focus-visible:outline-foco active:bg-relleno-fuerte"
                  >
                    <Icono nombre="cruz" tamano={13} grosor={2.6} />
                  </button>
                </li>
              ))}
            </ul>
            <label className="flex min-w-[9rem] flex-1">
              <span className="sr-only">Agregar un prefijo CIE-9</span>
              <input
                value={prefijo}
                onChange={(e) => {
                  setPrefijo(e.currentTarget.value);
                  if (errorPrefijo) setErrorPrefijo(null);
                }}
                onKeyDown={(e) => {
                  if (e.key !== "Enter") return;
                  e.preventDefault();
                  if (!prefijo.trim()) return;
                  const r = agregarPrefijoCie9(borrador.cie9, prefijo);
                  if (!r.ok) setErrorPrefijo(r.error);
                  else {
                    cambiar({ cie9: r.lista });
                    setPrefijo("");
                  }
                }}
                inputMode="decimal"
                autoComplete="off"
                enterKeyHint="done"
                placeholder="79.3 y Enter"
                className="min-h-11 w-full rounded-[10px] bg-relleno-suave px-3 text-cuerpo text-texto outline-none placeholder:text-texto-terciario focus-visible:outline-3 focus-visible:outline-foco"
              />
            </label>
          </div>
          <p className="text-pie text-texto-secundario">
            {errorPrefijo ? (
              <span className="font-semibold text-rojo-texto" role="alert">
                {errorPrefijo}
              </span>
            ) : (
              "Con 79.3 se sugiere en todas las 79.3x."
            )}
          </p>
        </div>
      </section>

      <VistasPrevias nombre={borrador.nombre} renglones={on} />

      {original ? (
        <Lista
          pie={
            original.activo
              ? "Los médicos dejan de verlo al pedir. No se borra: se puede reactivar."
              : "Vuelve a aparecer para pedir."
          }
        >
          {original.activo ? (
            <FilaLista
              destructiva
              onClick={() => activar(false)}
              deshabilitada={ocupado || sucio}
              titulo="Desactivar sistema"
            />
          ) : (
            <FilaLista
              accion
              onClick={() => activar(true)}
              deshabilitada={ocupado || sucio}
              titulo="Reactivar sistema"
            />
          )}
        </Lista>
      ) : null}

      {/* Barra de guardar: siempre a la mano. */}
      <div className="sticky bottom-[calc(-7rem-env(safe-area-inset-bottom))] z-10 lg:bottom-0 -mx-4 flex flex-col gap-2 bg-[linear-gradient(to_bottom,transparent,var(--color-fondo)_1rem)] px-4 pt-4 pb-[max(env(safe-area-inset-bottom),0.75rem)] lg:mx-0 lg:px-0">
        {avisos ?? aviso}
        <div className="flex flex-wrap items-center gap-2">
          <span
            className="inline-flex w-full min-w-0 items-center gap-1.5 text-pie text-texto-secundario sm:mr-auto sm:w-auto"
            role="status"
          >
            <Icono nombre={sucio ? "info" : "cheque"} tamano={14} grosor={2.4} />
            {estado}
          </span>
          {nuevo && alCancelar ? (
            <Boton
              variante="gris"
              onClick={alCancelar}
              disabled={ocupado}
              className="flex-1 sm:flex-none"
            >
              Cancelar
            </Boton>
          ) : sucio ? (
            <Boton
              variante="gris"
              onClick={alDeshacer}
              disabled={ocupado}
              className="flex-1 sm:flex-none"
            >
              Deshacer cambios
            </Boton>
          ) : null}
          <Boton
            variante="primario"
            onClick={guardarlo}
            cargando={ocupado}
            textoCargando="Guardando…"
            disabled={!sucio}
            className="min-w-32 flex-1 sm:flex-none"
          >
            Guardar
          </Boton>
        </div>
      </div>
    </div>
  );
}

function deDetalle(d: DetalleSistema): BorradorSistema {
  return {
    id: d.id,
    version: d.version,
    nombre: d.nombre,
    region: d.region,
    para: d.para ?? "",
    cie9: d.cie9Prefijos,
    renglones: d.renglones.map((r) => ({ ...r, encendido: true })),
  };
}

function BotonAgregar({
  icono,
  alTocar,
  separada,
  children,
}: {
  icono: "mas" | "capas";
  alTocar: () => void;
  separada?: boolean;
  children: string;
}) {
  return (
    <button
      type="button"
      onClick={alTocar}
      className={clases(
        "flex min-h-[3.25rem] w-full items-center gap-2.5 px-4 text-left text-cuerpo font-semibold text-acento focus-visible:outline-3 focus-visible:-outline-offset-3 focus-visible:outline-foco active:bg-resaltado [@media(hover:hover)]:hover:bg-superficie-presionada/60",
        separada && "border-t border-separador",
      )}
    >
      <Icono nombre={icono} tamano={18} grosor={2.4} />
      {children}
    </button>
  );
}

/** Marca principal o complemento (excluyentes), como fichas que se prenden. */
function Marca({
  puesta,
  alTocar,
  children,
  ayuda,
}: {
  puesta: boolean;
  alTocar: () => void;
  children: string;
  ayuda: string;
}) {
  return (
    <button
      type="button"
      aria-pressed={puesta}
      onClick={alTocar}
      title={ayuda}
      className={clases(
        "relative inline-flex min-h-8 items-center gap-1 rounded-full px-2.5 text-pie font-semibold after:absolute after:-inset-y-1.5 after:inset-x-0 after:content-[''] focus-visible:outline-3 focus-visible:outline-foco",
        puesta
          ? "bg-acento-suave text-acento"
          : "bg-relleno-suave text-texto-secundario active:bg-relleno-fuerte",
      )}
    >
      {puesta ? <Icono nombre="cheque" tamano={12} grosor={3} /> : null}
      {children}
    </button>
  );
}

function Renglon({
  r,
  abierto,
  yaEnJuego,
  alAlternar,
  alPrincipal,
  alComplemento,
  alQuitar,
  alIncluye,
  alEditarJuego,
}: {
  r: RenglonBorrador;
  abierto: boolean;
  yaEnJuego: RenglonBorrador | null;
  alAlternar: () => void;
  alPrincipal: () => void;
  alComplemento: () => void;
  alQuitar: () => void;
  alIncluye: () => void;
  alEditarJuego: (id: string) => void;
}) {
  const id = useId();
  const nombre = nombreDeRenglon(r);
  return (
    <li
      className={clases(
        "relative grid grid-cols-[auto_minmax(0,1fr)] items-start gap-x-3 px-4 py-3 [&+&]:border-t [&+&]:border-separador",
        r.agregado && "bg-[color-mix(in_srgb,var(--color-acento-suave)_35%,transparent)]",
      )}
    >
      <div className="pt-0.5">
        <Interruptor
          etiquetaAccesible={`${nombre}: ${r.encendido ? "va en el sistema" : "no va"}`}
          checked={r.encendido}
          onChange={alAlternar}
          title={r.encendido ? "Apagar: no va en el sistema" : "Prender: sí va en el sistema"}
        />
      </div>
      <div className="flex min-w-0 flex-col gap-1">
        <span
          className={clases(
            "text-cuerpo [overflow-wrap:anywhere]",
            r.encendido ? "font-semibold text-texto" : "text-texto-secundario",
          )}
        >
          {nombre}
        </span>
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-pie text-texto-secundario">
          {r.tipo === "pieza" ? (
            <span className="tabular-nums">{r.clave}</span>
          ) : (
            <Insignia tono="gris" icono="capas">
              Juego completo
            </Insignia>
          )}
          {r.tipo === "pieza" && r.excluida ? <Insignia tono="rojo">Excluida</Insignia> : null}
          <EtiquetaContrato r={r} />
          {r.agregado ? <Insignia tono="acento">Agregada</Insignia> : null}
          {yaEnJuego ? <span>· ya va en {nombreDeRenglon(yaEnJuego)}</span> : null}
          {r.tipo === "juego" ? (
            <button
              type="button"
              aria-expanded={abierto}
              aria-controls={`${id}-incluye`}
              onClick={alIncluye}
              className="inline-flex min-h-8 items-center gap-1 rounded-[8px] px-1 font-semibold text-acento focus-visible:outline-3 focus-visible:outline-foco"
            >
              Qué incluye
              <Icono
                nombre="chevron-derecha"
                tamano={13}
                grosor={2.8}
                className={clases(
                  "transition-transform duration-(--duracion-media) ease-resorte motion-reduce:transition-none",
                  abierto && "rotate-90",
                )}
              />
            </button>
          ) : null}
        </div>
        {r.encendido ? (
          <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
            <Marca
              puesta={r.principal}
              alTocar={alPrincipal}
              ayuda="El implante que define el sistema"
            >
              Principal
            </Marca>
            <Marca
              puesta={r.complemento}
              alTocar={alComplemento}
              ayuda="Opcional: llega apagado al pedido y el médico lo prende si lo quiere"
            >
              Complemento
            </Marca>
            {r.agregado ? (
              <button
                type="button"
                onClick={alQuitar}
                aria-label={`Quitar ${nombre} del sistema`}
                title="Quitar del sistema"
                className="inline-flex min-h-8 items-center gap-1 rounded-[8px] px-1.5 text-pie font-semibold text-rojo-texto focus-visible:outline-3 focus-visible:outline-foco"
              >
                <Icono nombre="cruz" tamano={12} grosor={2.8} />
                Quitar
              </button>
            ) : null}
          </div>
        ) : null}
        {r.nota ? (
          <p className="flex items-start gap-1 text-pie text-texto-secundario">
            <Icono nombre="info" tamano={13} grosor={2.4} className="mt-0.5 shrink-0" />
            {r.nota}
          </p>
        ) : null}
        {r.tipo === "juego" ? (
          <div id={`${id}-incluye`} hidden={!abierto}>
            <ul role="list" className="flex list-none flex-col pl-0 text-subencabezado">
              {r.claves.map((c) => (
                <li
                  key={c.clave}
                  className="flex flex-wrap items-baseline gap-x-2 py-1.5 [&+&]:border-t [&+&]:border-separador"
                >
                  <span className="text-texto">{c.nombreCorto}</span>
                  <span className="text-pie text-texto-secundario tabular-nums">{c.clave}</span>
                </li>
              ))}
            </ul>
            <button
              type="button"
              onClick={() => alEditarJuego(r.juegoId)}
              className="mt-1 inline-flex min-h-11 items-center gap-1.5 rounded-[10px] px-1 text-subencabezado font-semibold text-acento focus-visible:outline-3 focus-visible:outline-foco active:opacity-50"
            >
              <Icono nombre="lapiz" tamano={15} grosor={2.4} />
              Editar este juego
            </button>
          </div>
        ) : null}
      </div>
    </li>
  );
}

/** «Contratada 2026 · Ortomédica» o «No contratada este año» (solo si hay contratos cargados). */
function EtiquetaContrato({ r }: { r: RenglonBorrador }) {
  const quien = useQuienLoTrae();
  if (!quien.hay) return null;
  if (r.tipo === "pieza") {
    const c = quien.mapa.get(r.clave);
    return c ? (
      <Insignia
        tono="verde"
        icono="cheque"
        className="h-auto! min-h-6 max-w-full py-0.5 whitespace-normal!"
      >
        Contratada {c.anio} · {c.empresa}
        {c.enExtension ? " (extensión)" : ""}
      </Insignia>
    ) : (
      <Insignia tono="naranja" icono="atencion">
        No contratada este año
      </Insignia>
    );
  }
  const faltan = r.claves.filter((c) => !quien.mapa.has(c.clave)).length;
  if (!faltan) {
    const { empresas } = empresasDeRenglon(r, quien.mapa);
    return empresas.length ? <span>· {empresas.join(" y ")}</span> : null;
  }
  return (
    <Insignia tono="naranja" icono="atencion">
      {faltan === r.claves.length
        ? "No contratado este año"
        : plural(faltan, "clave sin contrato", "claves sin contrato")}
    </Insignia>
  );
}
