"use client";

import { Fragment, useEffect, useRef, useState } from "react";
import {
  Avatar,
  Boton,
  EstadoVacio,
  FilaLista,
  Insignia,
  Lista,
  Menu,
  Pantalla,
  clases,
  useNavegar,
  useVisto,
} from "@/componentes/ui";
import {
  detalleResidente,
  guardiaPorAncla,
  ordenDesdeAncla,
  ordenQueEmpiezaEn,
  quienCubre,
  siguienteNombreGuardia,
  sumarDias,
} from "@/lib/dominio/guardias";
import { nombreBreve } from "@/lib/dominio/agenda-calendario";
import { pestanaPersonas, rutaFichaPersona } from "@/lib/navegacion/configuracion";
import {
  aLasSiete,
  fechaCorta,
  moverEnRol,
  ordenConLoDeOtros,
  periodo,
  textoAusencia,
  TIPOS_AUSENCIA,
} from "@/lib/dominio/plantilla";
import { congelar, vistoTrasChoque, type Visto } from "@/lib/dominio/guardado";
import type { ArranqueVisto } from "@/lib/datos/jefatura/operaciones";
import {
  crearGuardia,
  fijarRotacion,
  iniciarGuardias,
  ordenarRotacion,
  ponerGuardiaActiva,
  renombrarGuardia,
} from "../../../../jefatura/acciones";
import type {
  DiaDeGuardia,
  Guardias as DatosGuardias,
  PersonaFicha,
} from "../../../../jefatura/datos";
import { Pregunta, type DefinicionPregunta } from "../../../../jefatura/_componentes/Pregunta";
import { useCambios } from "../../../../jefatura/_componentes/useCambios";
import { useChoqueDeCambios } from "../../../../jefatura/_componentes/useChoqueDeCambios";

const RESIDENTES = pestanaPersonas("residentes").href;
const enMayuscula = (t: string) => t[0].toUpperCase() + t.slice(1);
const DIAS = ["Dom", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"];
const diaSemana = (fecha: string) => new Date(`${fecha}T12:00:00Z`).getUTCDay();

/**
 * La rotación que se ve, empezando por la elegida. Si esa ya salió, se manda con las demás y la base
 * contesta que solo entran guardias activas.
 */
function ordenConLa(id: string, vista: ArranqueVisto | null): string[] {
  const orden = vista?.orden ?? [];
  return orden.includes(id) ? ordenQueEmpiezaEn(orden, id) : [id, ...orden];
}

interface EdicionAbierta {
  titulo: string;
  descripcion?: string;
  definicion: DefinicionPregunta;
  guardar: (valor: string | number | null | string[]) => void;
}

/**
 * Guardias de residentes: rotación en orden fijo, una guardia por día (de 07:00 a 07:00) y sin
 * saltar. El arranque es un ancla (0186): «Las guardias en Argus arrancan el 1 dic con la
 * Guardia B» fija la fase del ciclo, que se calcula hacia adelante y hacia atrás. Sin ajustes a
 * mano por fecha (decisión del dueño, 30 nov); las ausencias sí cuentan: quien falta se ve.
 *
 * Cada cambio se guarda con lo que se vio: si otra persona cambió lo mismo, se enseñan los dos
 * (1325 y 1326); la guardia que alguien acaba de crear nunca queda fuera de la rotación.
 */
export function Guardias({
  datos,
  residentes,
  hoy,
  relevo,
}: {
  datos: DatosGuardias;
  residentes: PersonaFicha[];
  hoy: string;
  /** El día de las 07:00 siguientes: mañana o, antes de esa hora, hoy. */
  relevo: string;
}) {
  const navegar = useNavegar();
  const [edicion, setEdicion] = useState<EdicionAbierta | null>(null);
  const [orden, setOrden] = useState<string[] | null>(null);
  const anio = Number(hoy.slice(0, 4));
  const porId = new Map(datos.catalogo.map((g) => [g.id, g]));
  const activas = datos.catalogo.filter((g) => g.activa);
  // El orden guardado empieza en el ancla (orden[0] cubre ese día).
  const ordenActual = datos.rotacion?.orden ?? [];
  const ancla = datos.rotacion ? (datos.rotacion.ancla ?? datos.rotacion.desde) : null;
  const rotacion: ArranqueVisto | null = ancla ? { ancla, orden: ordenActual } : null;
  const hoyCubre = datos.calendario[0];
  const manana = datos.calendario[1];
  const nombre = (id: string | null | undefined) => (id ? (porId.get(id)?.nombre ?? "?") : "—");
  const enFila = (ids: readonly string[]) => ids.map(nombre).join(" → ");
  const { guardar, ocupado, avisos, error, limpiar } = useCambios();
  const { pedido, deshacer, tarjeta } = useChoqueDeCambios({
    ocupado,
    limpiar,
    escribir: (dato, valor) => {
      if (dato === "orden") return enFila(valor as string[]);
      if (dato === "guardias") return (valor as string[]).join(" → ");
      if (dato === "nombre") return `Guardia ${String(valor)}`;
      const r = valor as ArranqueVisto | null;
      return r ? `Arranca el ${fechaCorta(r.ancla, anio)}: ${enFila(r.orden)}` : "";
    },
  });
  // Al tocar la primera flecha se congela el orden que se veía.
  const { visto: vistoAlOrdenar } = useVisto(orden ? "orden" : null, { orden: ordenActual });
  // Un guardado termina con la pantalla ya refrescada: sus mensajes usan los nombres de ahora.
  const nombreAlDia = useRef(nombre);
  useEffect(() => {
    nombreAlDia.current = nombre;
  });
  /** «Hoy cubre la Guardia B; mañana a las 07:00 entrega a la Guardia C». */
  const resumenDelCiclo = (orden: readonly string[], dia: string) =>
    orden.length
      ? `Hoy cubre la Guardia ${nombreAlDia.current(guardiaPorAncla(orden, dia, datos.hoy))}; mañana a las 07:00 entrega a la Guardia ${nombreAlDia.current(guardiaPorAncla(orden, dia, sumarDias(datos.hoy, 1)))}`
      : "";
  const miembros = (id: string) => residentes.filter((r) => r.guardia?.id === id);
  const cuantos = (id: string) => {
    const n = miembros(id).length;
    return `${n} ${n === 1 ? "residente" : "residentes"}`;
  };
  /** «Mañana entran Elena Tun, Fabián Kú · El 5 ene entra Gloria May». */
  const entran = (id: string) => {
    const dias = new Map<string, string[]>();
    for (const r of residentes)
      if (r.proximaGuardia?.id === id)
        dias.set(r.proximaGuardia.desde, [
          ...(dias.get(r.proximaGuardia.desde) ?? []),
          nombreBreve(r.nombre),
        ]);
    return [...dias]
      .sort(([a], [b]) => (a < b ? -1 : 1))
      .map(
        ([dia, quienes]) =>
          `${enMayuscula(cuandoEs(dia))} ${quienes.length === 1 ? "entra" : "entran"} ${quienes.join(", ")}`,
      )
      .join(" · ");
  };
  const cuandoEs = (dia: string) => aLasSiete(dia, hoy).replace(/ a las 07:00$/, "");
  const ausencias = residentes
    .flatMap((r) => r.ausencias.map((a) => ({ ...a, persona: r })))
    .sort((a, b) => (a.desde < b.desde ? -1 : 1));

  // La misma en las dos pantallas de abajo: al llegar las guardias de otra persona, la tarjeta abierta no se rehace ni
  // pierde el foco.
  const tarjetaDeChoque = <Fragment key="choque">{tarjeta}</Fragment>;

  // ── Primera configuración: un toque ───────────────────────────────────────
  if (datos.catalogo.length === 0) {
    return (
      <Pantalla titulo="Guardias y rotación" subtitulo="Una por día, de 07:00 a 07:00">
        <div className="flex flex-col gap-6 pb-8">
          {avisos}
          <EstadoVacio
            icono="reloj-arena"
            titulo="Aún no hay guardias"
            descripcion="¿Cuántas guardias tiene el servicio? Se crean con letras (A, B, C…) y rotan una por día, de 07:00 a 07:00. Después dices con qué guardia arrancan en Argus, renombras o cambias el orden."
          />
          <div className="flex flex-wrap justify-center gap-2">
            {[3, 4, 5, 6].map((n) => (
              <Boton
                key={n}
                variante={n === 4 ? "relleno" : "gris"}
                cargando={ocupado}
                onClick={() => iniciar(n, congelar({ guardias: [] }))}
              >
                {`${n} guardias (A–${String.fromCharCode(64 + n)})`}
              </Boton>
            ))}
          </div>
        </div>
        {tarjetaDeChoque}
      </Pantalla>
    );
  }

  function iniciar(n: number, visto: Visto<{ guardias: string[] }>) {
    guardar(
      ...pedido({
        envio: { n, visto },
        accion: (clave) => iniciarGuardias(n, { visto, clave }),
        alChocar: (choque) => ({
          titulo: "Las guardias ya cambiaron",
          tuyo: Array.from({ length: n }, (_, i) => String.fromCharCode(65 + i)),
          textoDejar: "Dejar las de ahora",
          textoPoner: "Poner las mías",
          poner: () => iniciar(n, vistoTrasChoque(visto, choque)),
        }),
        alGuardar: () => ({
          mensaje: `Listas ${n} guardias; hoy cubre la A. Si el hospital ya va a media rotación, indica el arranque.`,
        }),
      }),
    );
  }

  /**
   * Fija la rotación. `armar` la calcula sobre la que se vio: si otra persona la cambió, se vuelve a
   * calcular sobre la suya, para que «hoy cubre la B» siga siendo la B con una guardia más.
   */
  function fijar(
    visto: Visto<{ rotacion: ArranqueVisto | null }>,
    armar: (vista: ArranqueVisto | null) => ArranqueVisto,
    mensaje: (nueva: ArranqueVisto) => string,
  ) {
    const nueva = armar(visto.rotacion);
    guardar(
      ...pedido({
        envio: { nueva, visto },
        accion: (clave) => fijarRotacion(nueva.ancla, nueva.orden, { visto, clave }),
        alChocar: (choque) => {
          const otra = vistoTrasChoque(visto, choque);
          return {
            titulo: "La rotación ya cambió",
            tuyo: armar(otra.rotacion),
            textoDejar: "Dejar la de ahora",
            textoPoner: "Poner la mía",
            poner: () => fijar(otra, armar, mensaje),
            dejar: () => setEdicion(null),
          };
        },
        alGuardar: () => ({ mensaje: mensaje(nueva) }),
        alTerminar: (ok) => ok && setEdicion(null),
      }),
    );
  }

  function hoyCubreLa() {
    const visto = congelar({ rotacion });
    setEdicion({
      titulo: "¿Qué guardia cubre hoy?",
      descripcion: "El orden se conserva; mañana sigue la siguiente.",
      definicion: {
        tipo: "opcion",
        valor: hoyCubre?.guardia?.id ?? null,
        opciones: ordenActual
          .filter((id) => porId.get(id)?.activa)
          .map((id) => ({ valor: id, etiqueta: `Guardia ${porId.get(id)?.nombre}` })),
      },
      guardar: (valor) => {
        if (typeof valor !== "string") return;
        // Mismo ancla (su fecha no cambia), con la fase que pone a la elegida hoy.
        fijar(
          visto,
          (vista) => {
            const fecha = vista?.ancla ?? datos.hoy;
            const suyo = ordenConLa(valor, vista);
            return { ancla: fecha, orden: ordenDesdeAncla(suyo, datos.hoy, fecha) };
          },
          (nueva) => `${resumenDelCiclo(nueva.orden, nueva.ancla)}.`,
        );
      },
    });
  }

  // «Las guardias en Argus arrancan el [fecha] con la [guardia]»: dos toques (la fecha, por
  // omisión hoy, y la guardia). La fecha es solo un ancla: el ciclo sigue hacia atrás y adelante.
  function arranque() {
    const visto = congelar({ rotacion });
    const activasEnOrden = ordenActual.filter((id) => porId.get(id)?.activa);
    setEdicion({
      titulo: "¿Qué día arrancan las guardias en Argus?",
      descripcion:
        "Cualquier día sirve (hoy, o uno pasado si el hospital ya va a media rotación): con ese día y su guardia se sabe quién cubre cada día, hacia adelante y hacia atrás.",
      definicion: { tipo: "fecha", valor: datos.hoy },
      guardar: (fecha) => {
        if (typeof fecha !== "string" || !fecha) return;
        // Por omisión, la que ya cubre ese día (al instalar, la primera).
        const actual =
          ancla && ordenActual.length ? guardiaPorAncla(ordenActual, ancla, fecha) : null;
        setEdicion({
          titulo: `¿Con qué guardia arrancan el ${fechaCorta(fecha, anio)}?`,
          descripcion:
            "Rige desde el relevo de hoy. Las entregas ya registradas no cambian: guardan sus guardias.",
          definicion: {
            tipo: "opcion",
            valor: actual && activasEnOrden.includes(actual) ? actual : (activasEnOrden[0] ?? null),
            opciones: activasEnOrden.map((id) => ({
              valor: id,
              etiqueta: `Guardia ${porId.get(id)?.nombre}`,
            })),
          },
          guardar: (valor) => {
            if (typeof valor !== "string") return;
            fijar(
              visto,
              (vista) => ({ ancla: fecha, orden: ordenConLa(valor, vista) }),
              (nueva) =>
                `Las guardias en Argus arrancan el ${fechaCorta(fecha, anio)} con la Guardia ${nombre(valor)}. ${resumenDelCiclo(nueva.orden, fecha)}.`,
            );
          },
        });
      },
    });
  }

  function guardarOrden(nuevo: string[], visto: Visto<{ orden: string[] }>) {
    // Hoy no cambia: la de hoy sigue cubriendo y desde mañana sigue el orden nuevo (0186).
    guardar(
      ...pedido({
        envio: { nuevo, visto },
        accion: (clave) => ordenarRotacion(nuevo, { visto, clave }),
        alChocar: (choque) => {
          const otro = vistoTrasChoque(visto, choque);
          const mio = ordenConLoDeOtros(visto.orden, otro.orden, nuevo);
          return {
            titulo: "El orden ya cambió",
            tuyo: mio,
            textoDejar: "Dejar el de ahora",
            textoPoner: "Poner el mío",
            poner: () => guardarOrden(mio, otro),
            dejar: () => setOrden(null),
          };
        },
        alGuardar: (r) => {
          const quedo = r.orden.map((id) => nombreAlDia.current(id));
          // Con una guardia que otra persona acaba de crear, su nombre puede no haber llegado aún.
          return {
            mensaje: quedo.includes("?")
              ? "Orden guardado."
              : `Orden guardado: ${quedo.join(" → ")}.`,
          };
        },
        alTerminar: (ok) => ok && setOrden(null),
      }),
    );
  }

  function ponerNombre(id: string, nuevo: string, visto: Visto<{ nombre: string }>) {
    guardar(
      ...pedido({
        envio: { id, nuevo, visto },
        accion: (clave) => renombrarGuardia(id, nuevo, { visto, clave }),
        alChocar: (choque) => {
          const otro = vistoTrasChoque(visto, choque);
          return {
            titulo: "El nombre ya cambió",
            tuyo: nuevo,
            textoDejar: `Dejar ${otro.nombre}`,
            textoPoner: `Poner ${nuevo}`,
            poner: () => ponerNombre(id, nuevo, otro),
            dejar: () => setEdicion(null),
          };
        },
        alGuardar: () => ({
          mensaje: `La guardia ${visto.nombre} ahora se llama ${nuevo}.`,
          deshacer: deshacer(
            (clave) =>
              renombrarGuardia(id, visto.nombre, { visto: congelar({ nombre: nuevo }), clave }),
            nuevo,
          ),
        }),
        alTerminar: (ok) => ok && setEdicion(null),
      }),
    );
  }

  function renombrar(id: string) {
    const g = porId.get(id);
    const visto = congelar({ nombre: g?.nombre ?? "" });
    setEdicion({
      titulo: "Nombre de la guardia",
      definicion: { tipo: "texto", valor: g?.nombre ?? "", marcador: "A", autocompletar: "off" },
      guardar: (valor) => ponerNombre(id, String(valor ?? "").trim(), visto),
    });
  }

  function alternar(id: string, activa: boolean) {
    const g = porId.get(id);
    const visto = congelar({ activa: !activa });
    guardar(
      ...pedido({
        envio: { id, activa },
        accion: (clave) => ponerGuardiaActiva(id, activa, { visto, clave }),
        alGuardar: (r) => ({
          mensaje: activa
            ? `La guardia ${g?.nombre} vuelve a la rotación desde mañana.`
            : `La guardia ${g?.nombre} sale de la rotación desde mañana. Sus residentes la conservan hasta que los cambies.`,
          // Si otra persona ya la había dejado así, no hay nada propio que deshacer.
          deshacer: r.cambio
            ? deshacer(
                (clave) =>
                  // Al deshacer «Desactivar» vuelve a su lugar; «Reactivar» la pone al final.
                  ponerGuardiaActiva(id, !activa, { visto: congelar({ activa }), clave }, !activa),
                activa,
              )
            : undefined,
        }),
      }),
    );
  }

  function agregar() {
    const nombre = siguienteNombreGuardia(datos.catalogo.map((g) => g.nombre));
    guardar(
      ...pedido({
        envio: { nombre },
        accion: (clave) => crearGuardia(nombre, clave),
        alGuardar: (r) => ({
          mensaje: `Guardia ${nombre} creada; entra al final de la rotación desde mañana.`,
          deshacer: deshacer(
            (clave) =>
              ponerGuardiaActiva(r.id, false, { visto: congelar({ activa: true }), clave }),
            true,
          ),
        }),
      }),
    );
  }

  function elegirResidenteAusente() {
    setEdicion({
      titulo: "¿Quién se ausenta?",
      definicion: {
        tipo: "opcion",
        valor: null,
        opciones: residentes.map((r) => ({
          valor: r.id,
          etiqueta: r.nombre,
          descripcion: detalleResidente(r.grado, r.guardia?.nombre ?? null) ?? undefined,
        })),
      },
      guardar: (valor) => {
        if (typeof valor !== "string") return;
        setEdicion(null);
        navegar(`/jefatura/plantilla/${valor}/ausencia?volver=guardias`, "presentar");
      },
    });
  }

  const ordenEditado = orden ?? ordenActual;

  return (
    <Pantalla titulo="Guardias y rotación" subtitulo="Una por día, de 07:00 a 07:00, en orden fijo">
      <div className="flex flex-col gap-8 pb-8">
        {avisos}

        {/* Hoy y mañana */}
        <Lista titulo="Hoy">
          <FilaLista
            icono="reloj-arena"
            colorIcono="indigo"
            titulo={
              hoyCubre?.guardia ? `Guardia de hoy: ${hoyCubre.guardia.nombre}` : "Sin rotación"
            }
            detalle={
              hoyCubre?.guardia
                ? hoyCubre.cubren.length
                  ? `Cubren: ${hoyCubre.cubren.map((c) => `${c.nombre}${c.grado ? ` (${c.grado})` : ""}`).join(", ")}`
                  : "Nadie la cubre hoy"
                : "Fija la fecha de arranque y el orden"
            }
            onClick={hoyCubreLa}
          />
          {hoyCubre?.faltan.length ? (
            <FilaLista
              icono="calendario"
              colorIcono="naranja"
              titulo={`Falta${hoyCubre.faltan.length === 1 ? "" : "n"}: ${hoyCubre.faltan.map((f) => f.nombre).join(", ")}`}
              detalle={hoyCubre.faltan
                .map((f) => `${textoAusencia(f.motivo)} hasta el ${fechaCorta(f.hasta, anio)}`)
                .join(" · ")}
            />
          ) : null}
          {manana?.guardia ? (
            <FilaLista
              icono="flecha-derecha"
              colorIcono="gris"
              titulo={`${relevo === hoy ? "Sigue" : "Mañana"}: Guardia ${manana.guardia.nombre}`}
              detalle={
                hoyCubre?.guardia
                  ? `${enMayuscula(aLasSiete(relevo, hoy))} la ${hoyCubre.guardia.nombre} entrega a la ${manana.guardia.nombre}.`
                  : undefined
              }
            />
          ) : null}
        </Lista>

        {/* Catálogo */}
        <Lista
          titulo="Guardias del servicio"
          pie="Toca una guardia para ver y cambiar a sus integrantes. Nada se borra: una guardia desactivada sale de la rotación y se puede reactivar."
        >
          {datos.catalogo.map((g) => (
            <FilaLista
              key={g.id}
              href={`${RESIDENTES}?guardia=${g.id}`}
              chevron={false}
              inicio={<Avatar texto={g.nombre.slice(0, 2)} semilla={g.id} tamano="chico" />}
              titulo={
                <span className="flex flex-wrap items-center gap-2">
                  <span>
                    Guardia {g.nombre} · {cuantos(g.id)}
                  </span>
                  {g.activa ? null : <Insignia tono="gris">Desactivada</Insignia>}
                </span>
              }
              detalle={
                <>
                  {miembros(g.id)
                    .map((r) => `${nombreBreve(r.nombre)}${r.grado ? ` (${r.grado})` : ""}`)
                    .join(", ") || "Nadie"}
                  {entran(g.id) ? <span className="block text-acento">{entran(g.id)}</span> : null}
                </>
              }
              extremo={
                <Menu
                  etiqueta={`Opciones de la guardia ${g.nombre}`}
                  claseDisparador="relative inline-flex size-9 items-center justify-center rounded-full text-acento active:bg-relleno after:absolute after:-inset-1 after:content-['']"
                  opciones={[
                    { etiqueta: "Renombrar", icono: "lapiz", alElegir: () => renombrar(g.id) },
                    g.activa
                      ? {
                          etiqueta: "Desactivar",
                          icono: "pausa",
                          destructiva: true,
                          alElegir: () => alternar(g.id, false),
                        }
                      : {
                          etiqueta: "Reactivar",
                          icono: "deshacer",
                          alElegir: () => alternar(g.id, true),
                        },
                  ]}
                />
              }
            />
          ))}
          <FilaLista
            accion
            titulo={`Agregar guardia ${siguienteNombreGuardia(datos.catalogo.map((g) => g.nombre))}`}
            deshabilitada={ocupado || activas.length >= 12}
            onClick={agregar}
          />
        </Lista>

        {/* Rotación */}
        <Lista
          titulo="Rotación"
          pie={`${hoyCubre?.guardia ? `Hoy sigue cubriendo la ${hoyCubre.guardia.nombre}. ` : ""}Las entregas ya registradas no cambian.`}
        >
          <FilaLista
            icono="calendario"
            colorIcono="indigo"
            titulo="Arranque en Argus"
            detalle={
              hoyCubre?.guardia && manana?.guardia
                ? quienCubre(hoyCubre.guardia.nombre, manana.guardia.nombre, relevo === hoy)
                : "Indica el día y la guardia con que arrancan"
            }
            valor={
              ancla && ordenActual.length
                ? `${fechaCorta(ancla, anio)} · Guardia ${nombre(ordenActual[0])}`
                : "Sin fecha"
            }
            onClick={arranque}
          />
          {ordenEditado.map((id, i) => {
            const g = porId.get(id);
            return (
              <FilaLista
                key={id}
                titulo={`${i + 1}. Guardia ${g?.nombre ?? "?"}`}
                accesorio={
                  <span className="flex items-center gap-1">
                    <Boton
                      variante="gris"
                      tamano="compacto"
                      icono="chevron-arriba"
                      aria-label={`Subir la guardia ${g?.nombre}`}
                      disabled={i === 0 || ocupado}
                      onClick={() => setOrden(moverEnRol(ordenEditado, id, -1))}
                    />
                    <Boton
                      variante="gris"
                      tamano="compacto"
                      icono="chevron-abajo"
                      aria-label={`Bajar la guardia ${g?.nombre}`}
                      disabled={i === ordenEditado.length - 1 || ocupado}
                      onClick={() => setOrden(moverEnRol(ordenEditado, id, 1))}
                    />
                  </span>
                }
              />
            );
          })}
          {orden ? (
            <FilaLista
              accion
              titulo={ocupado ? "Guardando…" : "Guardar este orden"}
              deshabilitada={ocupado}
              onClick={() => guardarOrden(orden, vistoAlOrdenar)}
            />
          ) : null}
        </Lista>

        {/* Calendario */}
        <section aria-label="Calendario de guardias" className="flex flex-col gap-2">
          <h2 className="mx-1.5 text-[0.75rem] font-semibold tracking-[0.04em] text-texto-secundario uppercase">
            Próximas 4 semanas
          </h2>
          <Calendario dias={datos.calendario} hoy={datos.hoy} anio={anio} />
        </section>

        {/* Ausencias */}
        <Lista
          titulo="Ausencias de residentes"
          pie="Quien está ausente no cubre su guardia esos días: aparece como falta. Las de los médicos de base están en su plantilla."
        >
          {ausencias.length === 0 ? (
            <FilaLista titulo="Sin ausencias por venir" />
          ) : (
            ausencias.map((a) => (
              <FilaLista
                key={a.id}
                icono="calendario"
                colorIcono={a.tipo === "vacaciones" ? "verde" : "naranja"}
                titulo={a.persona.nombre}
                detalle={`${TIPOS_AUSENCIA[a.tipo]} ${periodo(a.desde, a.hasta, anio)}${
                  a.persona.guardia ? ` · Guardia ${a.persona.guardia.nombre}` : ""
                }`}
                href={rutaFichaPersona("residente", a.persona.id)}
              />
            ))
          )}
          {residentes.length ? (
            <FilaLista accion titulo="Registrar ausencia…" onClick={elegirResidenteAusente} />
          ) : null}
        </Lista>
      </div>

      <Pregunta
        abierta={edicion !== null}
        titulo={edicion?.titulo ?? ""}
        descripcion={edicion?.descripcion}
        definicion={edicion?.definicion ?? null}
        alCerrar={() => setEdicion(null)}
        alGuardar={(v) => edicion?.guardar(v)}
        guardando={ocupado}
        error={error}
      />
      {tarjetaDeChoque}
    </Pantalla>
  );
}

/** Calendario simple: una celda por día de guardia (semanas de lunes a domingo en escritorio). */
function Calendario({ dias, hoy, anio }: { dias: DiaDeGuardia[]; hoy: string; anio: number }) {
  if (!dias.length) return null;
  const huecos = (diaSemana(dias[0].dia) + 6) % 7;
  return (
    <div className="grid grid-cols-1 gap-1.5 md:grid-cols-7" data-calendario-guardias>
      {["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"].map((d) => (
        <div
          key={d}
          className="hidden px-1 text-[0.6875rem] font-semibold text-texto-secundario uppercase md:block"
        >
          {d}
        </div>
      ))}
      {Array.from({ length: huecos }, (_, i) => (
        <div key={`h${i}`} aria-hidden className="hidden md:block" />
      ))}
      {dias.map((d) => {
        const esHoy = d.dia === hoy;
        return (
          <div
            key={d.dia}
            data-dia={d.dia}
            className={clases(
              "esquina-continua flex flex-col gap-0.5 rounded-[14px] bg-superficie px-2.5 py-2 shadow-tarjeta max-md:flex-row max-md:items-center max-md:gap-3 md:min-h-[4.5rem]",
              esHoy && "ring-2 ring-acento",
            )}
          >
            <div className="flex items-baseline justify-between gap-2 max-md:w-24 max-md:flex-col max-md:items-start max-md:gap-0">
              <span className="text-[0.75rem] text-texto-secundario">
                {DIAS[diaSemana(d.dia)]} {fechaCorta(d.dia, anio)}
              </span>
              <span className="text-[1.125rem] leading-none font-bold text-texto">
                {d.guardia ? d.guardia.nombre : "—"}
              </span>
            </div>
            <div
              className="min-w-0 flex-1 text-[0.75rem] leading-snug"
              title={[
                d.cubren.map((c) => c.nombre).join(", "),
                d.faltan.length ? `Falta: ${d.faltan.map((f) => f.nombre).join(", ")}` : "",
              ]
                .filter(Boolean)
                .join(" · ")}
            >
              {d.cubren.length ? (
                <>
                  {/* Teléfono: renglón ancho, con nombres. Escritorio: celda chica, con grados. */}
                  <p className="text-texto-secundario md:hidden">
                    {d.cubren.map((c) => c.nombre).join(", ")}
                  </p>
                  <p className="text-texto-secundario tabular-nums max-md:hidden">
                    {d.cubren.map((c) => c.grado ?? "R?").join(" · ")}
                  </p>
                </>
              ) : d.guardia ? (
                <p className="text-texto-terciario">Nadie</p>
              ) : null}
              {d.faltan.length ? (
                <p className="font-semibold text-naranja-texto">
                  <span className="md:hidden">
                    Falta: {d.faltan.map((f) => f.nombre).join(", ")}
                  </span>
                  <span className="max-md:hidden">
                    Falta {d.faltan.map((f) => f.grado ?? "R?").join(" · ")}
                  </span>
                </p>
              ) : null}
            </div>
          </div>
        );
      })}
    </div>
  );
}
