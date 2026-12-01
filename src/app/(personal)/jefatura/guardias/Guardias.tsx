"use client";

import { useState } from "react";
import {
  Boton,
  EstadoVacio,
  FilaLista,
  Insignia,
  Lista,
  Menu,
  Pantalla,
  clases,
  useNavegar,
} from "@/componentes/ui";
import {
  detalleResidente,
  guardiaPorAncla,
  ordenDesdeAncla,
  ordenQueEmpiezaEn,
  siguienteNombreGuardia,
  sumarDias,
} from "@/lib/dominio/guardias";
import { fechaCorta, moverEnRol, periodo, TIPOS_AUSENCIA } from "@/lib/dominio/plantilla";
import {
  activarGuardia,
  crearGuardia,
  fijarRotacion,
  iniciarGuardias,
  ordenarRotacion,
  renombrarGuardia,
} from "../acciones";
import type { DiaDeGuardia, Guardias as DatosGuardias, PersonaFicha } from "../datos";
import { Pregunta, type DefinicionPregunta } from "../_componentes/Pregunta";
import { useCambios } from "../_componentes/useCambios";

const DIAS = ["Dom", "Lun", "Mar", "Mié", "Jue", "Vie", "Sáb"];
const diaSemana = (fecha: string) => new Date(`${fecha}T12:00:00Z`).getUTCDay();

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
 */
export function Guardias({
  datos,
  residentes,
  hoy,
}: {
  datos: DatosGuardias;
  residentes: PersonaFicha[];
  hoy: string;
}) {
  const { guardar, ocupado, avisos, error } = useCambios();
  const navegar = useNavegar();
  const [edicion, setEdicion] = useState<EdicionAbierta | null>(null);
  const [orden, setOrden] = useState<string[] | null>(null);
  const anio = Number(hoy.slice(0, 4));
  const porId = new Map(datos.catalogo.map((g) => [g.id, g]));
  const activas = datos.catalogo.filter((g) => g.activa);
  // El orden guardado empieza en el ancla (orden[0] cubre ese día).
  const ordenActual = datos.rotacion?.orden ?? [];
  const ancla = datos.rotacion ? (datos.rotacion.ancla ?? datos.rotacion.desde) : null;
  const hoyCubre = datos.calendario[0];
  const manana = datos.calendario[1];
  const nombre = (id: string | null | undefined) => (id ? (porId.get(id)?.nombre ?? "?") : "—");
  /** «Hoy cubre la Guardia B; mañana a las 07:00 entrega a la Guardia C». */
  const resumenDelCiclo = (orden: readonly string[], dia: string) =>
    orden.length
      ? `Hoy cubre la Guardia ${nombre(guardiaPorAncla(orden, dia, datos.hoy))}; mañana a las 07:00 entrega a la Guardia ${nombre(guardiaPorAncla(orden, dia, sumarDias(datos.hoy, 1)))}`
      : "";
  const miembros = (id: string) => residentes.filter((r) => r.guardia?.id === id).length;
  const sinGuardia = residentes.filter((r) => !r.guardia);
  const ausencias = residentes
    .flatMap((r) => r.ausencias.map((a) => ({ ...a, persona: r })))
    .sort((a, b) => (a.desde < b.desde ? -1 : 1));

  // ── Primera configuración: un toque ───────────────────────────────────────
  if (datos.catalogo.length === 0) {
    return (
      <Pantalla titulo="Guardias" subtitulo="Rol de guardias de los residentes">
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
                onClick={() =>
                  guardar(
                    () => iniciarGuardias(n),
                    () => ({
                      mensaje: `Listas ${n} guardias; hoy cubre la A. Si el hospital ya va a media rotación, indica el arranque.`,
                    }),
                  )
                }
              >
                {`${n} guardias (A–${String.fromCharCode(64 + n)})`}
              </Boton>
            ))}
          </div>
        </div>
      </Pantalla>
    );
  }

  function hoyCubreLa() {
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
        const fecha = ancla ?? datos.hoy;
        const nuevo = ordenDesdeAncla(ordenQueEmpiezaEn(ordenActual, valor), datos.hoy, fecha);
        guardar(
          () => fijarRotacion(fecha, nuevo),
          () => ({ mensaje: `${resumenDelCiclo(nuevo, fecha)}.` }),
          (ok) => ok && setEdicion(null),
        );
      },
    });
  }

  // «Las guardias en Argus arrancan el [fecha] con la [guardia]»: dos toques (la fecha, por
  // omisión hoy, y la guardia). La fecha es solo un ancla: el ciclo sigue hacia atrás y adelante.
  function arranque() {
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
            const nuevo = ordenQueEmpiezaEn(activasEnOrden, valor);
            guardar(
              () => fijarRotacion(fecha, nuevo),
              () => ({
                mensaje: `Las guardias en Argus arrancan el ${fechaCorta(fecha, anio)} con la Guardia ${nombre(valor)}. ${resumenDelCiclo(nuevo, fecha)}.`,
              }),
              (ok) => ok && setEdicion(null),
            );
          },
        });
      },
    });
  }

  function guardarOrden(nuevo: string[]) {
    // Hoy no cambia: la de hoy sigue cubriendo y desde mañana sigue el orden nuevo (0186).
    guardar(
      () => ordenarRotacion(nuevo),
      () => ({
        mensaje: `Orden guardado: ${nuevo.map((id) => porId.get(id)?.nombre).join(" → ")}.`,
      }),
      (ok) => ok && setOrden(null),
    );
  }

  function renombrar(id: string) {
    const g = porId.get(id);
    setEdicion({
      titulo: "Nombre de la guardia",
      definicion: { tipo: "texto", valor: g?.nombre ?? "", marcador: "A", autocompletar: "off" },
      guardar: (valor) =>
        guardar(
          () => renombrarGuardia(id, String(valor ?? "")),
          () => ({
            mensaje: `La guardia ${g?.nombre} ahora se llama ${String(valor).trim()}.`,
            deshacer: () => renombrarGuardia(id, g?.nombre ?? ""),
          }),
          (ok) => ok && setEdicion(null),
        ),
    });
  }

  function alternar(id: string, activa: boolean) {
    const g = porId.get(id);
    guardar(
      () => activarGuardia(id, activa),
      () => ({
        mensaje: activa
          ? `La guardia ${g?.nombre} vuelve a la rotación desde mañana.`
          : `La guardia ${g?.nombre} sale de la rotación desde mañana. Sus residentes la conservan hasta que los cambies.`,
        deshacer: () => activarGuardia(id, !activa),
      }),
    );
  }

  function agregar() {
    const nombre = siguienteNombreGuardia(datos.catalogo.map((g) => g.nombre));
    guardar(
      () => crearGuardia(nombre),
      (r) => ({
        mensaje: `Guardia ${nombre} creada; entra al final de la rotación desde mañana.`,
        deshacer: () => activarGuardia(r.id, false),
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
    <Pantalla titulo="Guardias" subtitulo="Una por día, de 07:00 a 07:00, en orden fijo">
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
                .map(
                  (f) =>
                    `${TIPOS_AUSENCIA[f.motivo as keyof typeof TIPOS_AUSENCIA] ?? f.motivo} hasta el ${fechaCorta(f.hasta, anio)}`,
                )
                .join(" · ")}
            />
          ) : null}
          {manana?.guardia ? (
            <FilaLista
              icono="flecha-derecha"
              colorIcono="gris"
              titulo={`Mañana: Guardia ${manana.guardia.nombre}`}
              detalle={`Hoy a las 07:00 la ${hoyCubre?.guardia?.nombre ?? "—"} recibió; mañana entrega a la ${manana.guardia.nombre}.`}
            />
          ) : null}
        </Lista>

        {sinGuardia.length ? (
          <Lista titulo="Sin guardia asignada">
            {sinGuardia.map((r) => (
              <FilaLista
                key={r.id}
                icono="atencion"
                colorIcono="naranja"
                titulo={r.nombre}
                detalle="Asígnale una guardia en su ficha"
                href={`/jefatura/residentes?persona=${r.id}`}
              />
            ))}
          </Lista>
        ) : null}

        {/* Rotación */}
        <Lista
          titulo="Rotación"
          pie="Lo que ajustes rige desde la guardia que está cubriendo hoy en adelante; las entregas ya registradas no cambian."
        >
          <FilaLista
            icono="calendario"
            colorIcono="indigo"
            titulo="Arranque en Argus"
            detalle={
              hoyCubre?.guardia && manana?.guardia
                ? `Hoy cubre la Guardia ${hoyCubre.guardia.nombre}; mañana a las 07:00 entrega a la Guardia ${manana.guardia.nombre}`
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
                detalle={`${miembros(id)} ${miembros(id) === 1 ? "residente" : "residentes"}`}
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
              onClick={() => guardarOrden(orden)}
            />
          ) : null}
        </Lista>

        {/* Catálogo */}
        <Lista
          titulo="Guardias del servicio"
          pie="Nada se borra: una guardia desactivada sale de la rotación y se puede reactivar."
        >
          {datos.catalogo.map((g) => (
            <FilaLista
              key={g.id}
              titulo={
                <span className="flex items-center gap-2">
                  <span className="font-semibold">Guardia {g.nombre}</span>
                  {g.activa ? null : <Insignia tono="gris">Desactivada</Insignia>}
                </span>
              }
              detalle={`${miembros(g.id)} ${miembros(g.id) === 1 ? "residente" : "residentes"}`}
              accesorio={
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
                href={`/jefatura/residentes?persona=${a.persona.id}`}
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
