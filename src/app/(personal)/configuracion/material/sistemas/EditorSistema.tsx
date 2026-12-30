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
  useVisto,
} from "@/componentes/ui";
import type { Choque } from "@/lib/dominio/guardado";
import { limpiarTexto } from "@/lib/material/claves";
import { medidaDeClave } from "@/lib/material/rangos";
import { empresasDeRenglon, loTrae, plural, repartoDeRenglones } from "@/lib/material/contratos";
import {
  agregarPrefijoCie9,
  agregarRenglon,
  alternarRenglon,
  avisoDeRepetido,
  cerrarMedida,
  dejarEnSistema,
  encendidos,
  erroresDeBorrador,
  juegoComoRenglon,
  nombreDeRenglon,
  NOMBRE_SISTEMA_MAX,
  nombreOcupado,
  otraMedida,
  PARA_MAX,
  piezaComoRenglon,
  ponerMedida,
  ponerOpcional,
  quitarAgregado,
  renglonesParaGuardar,
  sacarDelSistema,
  sinErrores,
  tieneCambios,
  vistoDeSistema,
  vistoTrasChoqueDeSistema,
  type BorradorSistema,
  type DetalleSistema,
  type JuegoMaterial,
  type RenglonBorrador,
  type VistoSistema,
} from "@/lib/material/sistemas";
import {
  apartarChoque,
  esViejo,
  textosDeChoqueDeSistema,
  type ConChoque,
} from "@/lib/material/guardado";
import { loQueSeManda } from "@/lib/material/repetir";
import { versionDeLoVisto } from "@/lib/material/tras-rechazo";
import { siFallaLaAccion } from "@/lib/navegacion/acciones";
import { useCambios } from "../../../jefatura/_componentes/useCambios";
import { TarjetaDeChoque } from "../proveedores/TarjetaDeChoque";
import { useDosValores } from "../proveedores/useDosValores";
import { activarSistema, guardarSistema } from "./acciones";
import { CampoRegion } from "./CampoRegion";
import { useQuienLoTrae } from "./contratadas";
import {
  AccionDeRenglon,
  AvisoDeMedida,
  CampoMedida,
  NombreDeRenglon,
  PuestaUOpcional,
} from "./medidas";
import { BotonPoner, BuscadorDePiezas, CampoBusqueda, FilaPieza, Plegable } from "./piezas";
import { VistasPrevias } from "./VistasPrevias";

const SIN_CONEXION = () => ({
  ok: false as const,
  error: "No hubo conexión. Vuelve a intentarlo.",
});

/**
 * Editor de un sistema de osteosíntesis (maqueta material-completo.html, 2.ª vuelta): nombre corto,
 * de dónde salió, «Duplicar y ajustar» y quién lo trae; renglones con interruptor (va o no va),
 * «Viene puesta» u «Opcional» y, si la medida define la pieza, su medida fija; «Agregar pieza» y
 * «Agregar juego»; «Más» plegado con región, uso y CIE-9; las dos vistas previas; Desactivar o
 * Reactivar; y la barra de guardar. El borrador vive en la pantalla (sobrevive a cambiar de sistema
 * y volver). Crear uno nuevo es otro recorrido: `CrearSistema`.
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
  alRechazo,
  alAbrirJuego,
  alDuplicar,
  aviso,
}: {
  /** Lo que se acaba de hacer (p. ej. «quedó guardado»), junto a la barra de guardar. */
  aviso?: ReactNode;
  borrador: BorradorSistema;
  /** Lo guardado. */
  original: DetalleSistema;
  /** Los sistemas del servicio (un nombre, un sistema). */
  existentes: readonly { id: string; nombre: string }[];
  regiones: readonly string[];
  juegos: readonly JuegoMaterial[];
  alCambiar: (b: BorradorSistema) => void;
  alGuardado: (d: DetalleSistema, mensaje: string) => void;
  /** Volver a lo guardado. */
  alDeshacer: () => void;
  /** Otra persona ya lo cambió y no se sabe qué: se vuelve a leer y se junta con lo escrito. */
  alRechazo?: (mandado: BorradorSistema) => void;
  /** Editar un juego (o crear uno: null). */
  alAbrirJuego: (id: string | null) => void;
  /** Uno nuevo con lo que se ve aquí. */
  alDuplicar: () => void;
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
  /** El renglón cuya medida se está escribiendo. */
  const [midiendo, setMidiendo] = useState<string | null>(null);

  // Lo visto viaja en el borrador: sobrevive a abrir otro sistema y volver.
  const { clave, guardado } = useVisto(original.id, {});
  const [choque, setChoque] = useState<Choque | null>(null);

  const sucio = tieneCambios(borrador);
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
  const cambiar = (b: Partial<BorradorSistema>) => alCambiar({ ...borrador, ...b });

  function guardarlo(b = borrador, tras: Choque | null = null) {
    if (!sinErrores(errores)) {
      setMostrarErrores(true);
      if (errores.region || errores.para) setMasAbierto(true);
      return;
    }
    const cambio = {
      nombre: limpiarTexto(b.nombre),
      region: limpiarTexto(b.region),
      para: limpiarTexto(b.para),
      cie9Prefijos: b.cie9,
      renglones: renglonesParaGuardar(b),
    };
    const visto = b.visto ?? null;
    const version = visto
      ? versionDeLoVisto<VistoSistema>(
          visto as VistoSistema,
          vistoDeSistema(original),
          original.version,
        )
      : b.version;
    guardar<ConChoque<DetalleSistema>>(
      () =>
        guardarSistema(b.id, cambio, version, {
          visto,
          clave: clave(loQueSeManda(cambio, visto, tras)),
        })
          .catch(siFallaLaAccion(SIN_CONEXION))
          .then((r) => {
            if (esViejo(r)) {
              // Guardar otra vez ya es otro guardado.
              guardado({});
              alRechazo?.(b);
            }
            return apartarChoque(r);
          }),
      (r) => {
        setChoque(r.choque);
        if (r.choque) return null;
        const d = r.valor;
        guardado({});
        setMostrarErrores(false);
        setMidiendo(null);
        alGuardado(d, `«${d.nombre}» quedó guardado.`);
        return null;
      },
      (ok) => {
        if (!ok) setChoque(null);
      },
    );
  }
  function dejarLoDeAhora() {
    if (!choque) return;
    const queda = dejarEnSistema(borrador, choque);
    setChoque(null);
    // Sin nada más cambiado, se ve el sistema como está.
    if (tieneCambios(queda)) alCambiar(queda);
    else alDeshacer();
  }
  function ponerLoMio() {
    if (!choque || !borrador.visto) return;
    const b = { ...borrador, visto: vistoTrasChoqueDeSistema(borrador.visto, choque) };
    alCambiar(b);
    guardarlo(b, choque);
  }

  // Al chocar se vuelve a leer la lista, y con ella el sistema.
  const dosValores = useDosValores("activo", { guardar, ocupado });
  function activar(activo: boolean) {
    dosValores.poner(
      original,
      activo,
      (g) =>
        activarSistema(original.id, activo, original.version, g).catch(
          siFallaLaAccion(SIN_CONEXION),
        ),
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
  const repetido = avisoDeRepetido(borrador);
  const estado = repetido ?? (sucio ? "Cambios sin guardar" : "Sin cambios");

  return (
    <div className="flex flex-col gap-5">
      <TarjetaDeChoque
        choque={choque}
        textos={(c) => textosDeChoqueDeSistema(c, borrador)}
        descripcion={original.nombre}
        guardando={ocupado}
        alCerrar={() => setChoque(null)}
        alDejar={dejarLoDeAhora}
        alPoner={ponerLoMio}
      />
      {dosValores.tarjeta}
      {/* Cabecera: nombre corto, de dónde salió y quién lo trae este año. */}
      <section
        aria-label="Datos del sistema"
        className="esquina-continua flex flex-col gap-2 rounded-grupo bg-superficie px-4 pt-3 pb-3.5 shadow-tarjeta"
      >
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
        <p
          id={idAyudaNombre}
          className="text-pie font-semibold text-naranja-texto empty:hidden"
          role="status"
        >
          {choca
            ? `Ya hay un sistema que se llama «${choca}». Ponle otro.`
            : mostrarErrores
              ? errores.nombre
              : null}
        </p>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
          <Insignia tono="gris">
            {original.origen === "sugerido" ? "De fábrica" : "De la jefatura"}
          </Insignia>
          {original.porRevisar ? (
            <BurbujaIcono
              titulo="Por revisar"
              texto="Propuesta de fábrica que conviene revisar: las notas de sus piezas dicen por qué. Al guardarlo queda revisado."
            >
              <Insignia tono="naranja" icono="atencion">
                Por revisar
              </Insignia>
            </BurbujaIcono>
          ) : null}
          {original.activo ? null : <Insignia tono="gris">Desactivado</Insignia>}
          <AccionDeRenglon icono="documento" alTocar={alDuplicar}>
            Duplicar y ajustar
          </AccionDeRenglon>
          <span className="text-subencabezado text-texto-secundario [overflow-wrap:anywhere]">
            {quien.hay ? loTrae(reparto).texto : "Sin contrato cargado"}
          </span>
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
          {borrador.renglones.map((r) => (
            <Renglon
              key={r.uid}
              r={r}
              abierto={!!incluye[r.uid]}
              midiendo={midiendo === r.uid}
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
              alAlternar={() => alCambiar(alternarRenglon(borrador, r.uid))}
              alOpcional={(o) => alCambiar(ponerOpcional(borrador, r.uid, o))}
              alMedir={(m) => alCambiar(ponerMedida(borrador, r.uid, m))}
              alAbrirMedida={() => setMidiendo(r.uid)}
              alCerrarMedida={() => {
                alCambiar(cerrarMedida(borrador, r.uid));
                setMidiendo((m) => (m === r.uid ? null : m));
              }}
              alOtraMedida={() => {
                const otra = otraMedida(borrador, r.uid);
                alCambiar(otra.borrador);
                setMidiendo(otra.uid);
              }}
              alQuitar={() => alCambiar(quitarAgregado(borrador, r.uid))}
              alIncluye={() => setIncluye((x) => ({ ...x, [r.uid]: !x[r.uid] }))}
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
                  conPropias
                  texto={textoPieza}
                  puestas={puestas}
                  alAlternar={(p, puesta) =>
                    alCambiar(
                      puesta
                        ? sacarDelSistema(
                            borrador,
                            (x) => x.tipo === "pieza" && x.clave === p.clave,
                          )
                        : agregarRenglon(borrador, piezaComoRenglon({ ...p, tipoClave: p.tipo })),
                    )
                  }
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
                              alTocar={() =>
                                alCambiar(
                                  puesto
                                    ? sacarDelSistema(
                                        borrador,
                                        (x) => x.tipo === "juego" && x.juegoId === j.id,
                                      )
                                    : agregarRenglon(borrador, juegoComoRenglon(j)),
                                )
                              }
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
            "Lo que «viene puesta» entra de golpe al elegir el sistema. Cuántas, lo dice quien pide."
          )}
        </p>
      </section>

      {/* Más: región, uso y operaciones, plegado para no cargar la pantalla. */}
      <section className="esquina-continua overflow-hidden rounded-grupo bg-superficie shadow-tarjeta">
        <Plegable
          abierto={masAbierto}
          alAlternar={() => setMasAbierto((v) => !v)}
          titulo={
            <span className="flex flex-wrap items-baseline gap-x-2">
              Más
              <span className="text-pie font-normal text-texto-secundario">
                región, uso y operaciones
              </span>
            </span>
          }
          controla={idMas}
        />
        <div id={idMas} hidden={!masAbierto} className="flex flex-col gap-3 px-4 pb-4">
          <CampoRegion
            valor={borrador.region}
            regiones={regiones}
            alCambiar={(region) => cambiar({ region })}
            invalida={mostrarErrores && !!errores.region}
          />
          {mostrarErrores && errores.region ? (
            <p className="text-pie font-semibold text-rojo-texto" role="alert">
              {errores.region}
            </p>
          ) : null}
          <label className="flex min-w-0 flex-col gap-1">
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
          <span className="text-pie font-semibold text-texto-secundario">
            Se sugiere para estas operaciones (CIE-9)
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

      {/* Barra de guardar: siempre a la mano. */}
      <div className="sticky bottom-[calc(-7rem-env(safe-area-inset-bottom))] z-10 lg:bottom-0 -mx-4 flex flex-col gap-2 bg-[linear-gradient(to_bottom,transparent,var(--color-fondo)_1rem)] px-4 pt-4 pb-[max(env(safe-area-inset-bottom),0.75rem)] lg:mx-0 lg:px-0">
        {avisos ?? aviso}
        <div className="flex flex-wrap items-center gap-2">
          <span
            className={clases(
              "inline-flex w-full min-w-0 items-center gap-1.5 text-pie sm:mr-auto sm:w-auto sm:flex-1",
              repetido ? "font-semibold text-naranja-texto" : "text-texto-secundario",
            )}
            role="status"
          >
            <Icono
              nombre={repetido ? "atencion" : sucio ? "info" : "cheque"}
              tamano={14}
              grosor={2.4}
              className="shrink-0"
            />
            {estado}
          </span>
          {sucio ? (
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
            onClick={() => guardarlo()}
            cargando={ocupado}
            textoCargando="Guardando…"
            disabled={!sucio || !!repetido}
            className="min-w-32 flex-1 sm:flex-none"
          >
            Guardar
          </Boton>
        </div>
      </div>
    </div>
  );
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

function Renglon({
  r,
  abierto,
  midiendo,
  yaEnJuego,
  alAlternar,
  alOpcional,
  alMedir,
  alAbrirMedida,
  alCerrarMedida,
  alOtraMedida,
  alQuitar,
  alIncluye,
  alEditarJuego,
}: {
  r: RenglonBorrador;
  abierto: boolean;
  midiendo: boolean;
  yaEnJuego: RenglonBorrador | null;
  alAlternar: () => void;
  alOpcional: (opcional: boolean) => void;
  alMedir: (medida: string) => void;
  alAbrirMedida: () => void;
  alCerrarMedida: () => void;
  alOtraMedida: () => void;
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
          <NombreDeRenglon r={r} />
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
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 pt-1">
            <PuestaUOpcional r={r} alCambiar={alOpcional} />
            {r.tipo === "pieza" ? (
              midiendo ? (
                <CampoMedida
                  id={id}
                  r={r}
                  enfocar
                  alCambiar={alMedir}
                  alTerminar={alCerrarMedida}
                />
              ) : (
                <>
                  <AccionDeRenglon
                    ayuda="Para cuando la medida define la pieza, como el clavo de 2.0 mm"
                    etiqueta={`${r.medida ? "Cambiar" : "Fijar"} la medida de ${r.nombreCorto}`}
                    alTocar={alAbrirMedida}
                  >
                    {r.medida ? "Cambiar medida" : "Fijar medida"}
                  </AccionDeRenglon>
                  {medidaDeClave(r.descripcion) ? (
                    <AccionDeRenglon
                      icono="mas"
                      ayuda="La misma pieza, en otra medida"
                      etiqueta={`Otra medida de ${r.nombreCorto}`}
                      alTocar={alOtraMedida}
                    >
                      Otra medida
                    </AccionDeRenglon>
                  ) : null}
                </>
              )
            ) : null}
            {r.agregado ? (
              <button
                type="button"
                onClick={alQuitar}
                aria-label={`Quitar ${nombre} del sistema`}
                title="Quitar del sistema"
                className="relative inline-flex min-h-8 items-center gap-1 rounded-[8px] px-1 text-subencabezado font-semibold text-rojo-texto after:absolute after:-inset-y-1.5 after:inset-x-0 after:content-[''] focus-visible:outline-3 focus-visible:outline-foco"
              >
                <Icono nombre="cruz" tamano={12} grosor={2.8} />
                Quitar
              </button>
            ) : null}
          </div>
        ) : null}
        {r.encendido ? <AvisoDeMedida id={id} r={r} /> : null}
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
      <span className="inline-flex min-w-0 items-start gap-1">
        <Icono
          nombre="cheque"
          tamano={13}
          grosor={2.8}
          className="mt-[3px] shrink-0 text-verde-texto"
        />
        <span className="min-w-0 [overflow-wrap:anywhere]">
          Contratada {c.anio} · {c.empresa}
          {c.enExtension ? " (extensión)" : ""}
        </span>
      </span>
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
