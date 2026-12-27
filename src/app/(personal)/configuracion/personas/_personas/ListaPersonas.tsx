"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, type MouseEvent } from "react";
import {
  Avatar,
  BarraBusqueda,
  Boton,
  clases,
  EnlaceTransicion,
  EstadoVacio,
  Icono,
  Insignia,
} from "@/componentes/ui";
import {
  empiezaEl,
  entraA,
  fechaCorta,
  terminoRotacion,
  TIPOS_AUSENCIA,
  TURNOS_LABORALES,
  iniciales,
} from "@/lib/dominio/plantilla";
import type { TurnoLaboral } from "@/lib/dominio/plantilla";
import { pestanaPersonas, rutaFichaPersona } from "@/lib/navegacion/configuracion";
import type { PersonaFicha } from "../../../jefatura/datos";
import { AgregarPersonas } from "../../../jefatura/accesos/AgregarPersonas";
import { ReactivarRotacion } from "../../../jefatura/accesos/ReactivarRotacion";
import type { LecturaPersonas } from "./datos";
import { FichaPersona, sinPin } from "./FichaPersona";

/** Ancho desde el que la lista y la ficha van lado a lado (como la pantalla de escritorio). */
const ESCRITORIO = "(min-width: 1024px)";

const ORDEN_GRADO: Record<string, number> = { R4: 0, R3: 1, R2: 2, R1: 3 };

function subtitulo(p: PersonaFicha, hoy: string): string {
  if (p.finRotacion && terminoRotacion(p, hoy))
    return `Terminó su rotación el ${fechaCorta(p.finRotacion, Number(hoy.slice(0, 4)))}`;
  if (p.tipo === "residente")
    return [
      p.grado ?? "Sin grado",
      p.guardia ? `guardia ${p.guardia.nombre}` : entraA(p, hoy),
      empiezaEl(p, hoy),
    ]
      .filter(Boolean)
      .join(" · ");
  return p.turno ? TURNOS_LABORALES[p.turno as TurnoLaboral] : "Sin turno";
}

/**
 * Médicos de base o Residentes (Configuración › Personas y acceso, entrega 2A): arriba «N de M ya
 * crearon su PIN» y un solo «Agregar» (el alta de Accesos: pide lo mínimo y manda el código); la
 * lista angosta y, en escritorio, la ficha ancha de quien se elige. En el teléfono, tocar a la
 * persona abre su ficha (su propia página, con «‹ Médicos de base» o «‹ Residentes»).
 *
 * `modo="ficha"`: la página de la ficha en el teléfono (solo la ficha). Si se abre en escritorio,
 * pasa a la pestaña con esa persona elegida.
 */
export function ListaPersonas({
  lectura,
  seleccion,
  modo = "lista",
}: {
  lectura: LecturaPersonas;
  /** La persona elegida (?persona= o la ruta de su ficha). */
  seleccion: string | null;
  modo?: "lista" | "ficha";
}) {
  const router = useRouter();
  const { clase, personas, accesos, fotos, hoy } = lectura;
  const pestana = pestanaPersonas(clase);
  const [busqueda, setBusqueda] = useState("");
  const [agregar, setAgregar] = useState(false);
  const panel = useRef<HTMLDivElement>(null);

  const [reactivar, setReactivar] = useState<string | null>(null);

  const activas = useMemo(
    () =>
      personas
        .filter((p) => p.activo && !terminoRotacion(p, hoy))
        .sort(
          (a, b) =>
            (ORDEN_GRADO[a.grado ?? ""] ?? 9) - (ORDEN_GRADO[b.grado ?? ""] ?? 9) ||
            a.nombre.localeCompare(b.nombre, "es"),
        ),
    [personas, hoy],
  );
  // Quien terminó su rotación sale solo de aquí: no se cuenta y se le puede reactivar.
  const terminaron = useMemo(
    () => personas.filter((p) => p.activo && terminoRotacion(p, hoy)),
    [personas, hoy],
  );
  const bajas = useMemo(() => personas.filter((p) => !p.activo), [personas]);
  const [elegida, setElegida] = useState<string | null>(() => seleccion ?? activas[0]?.id ?? null);
  const persona = personas.find((p) => p.id === elegida) ?? activas[0] ?? null;

  const q = busqueda.trim().toLowerCase();
  const coincide = (p: PersonaFicha) =>
    !q || `${p.nombre} ${p.matricula ?? ""}`.toLowerCase().includes(q);
  const visibles = activas.filter(coincide);
  const terminados = terminaron.filter(coincide);
  const conPin = activas.filter((p) => accesos[p.id] && !sinPin(accesos[p.id])).length;
  const porcentaje = activas.length ? Math.round((conPin / activas.length) * 100) : 0;

  // La ficha de una persona abierta en escritorio: a la pestaña, con ella elegida (lista y ficha).
  useEffect(() => {
    if (modo !== "ficha" || !seleccion) return;
    if (window.matchMedia(ESCRITORIO).matches)
      router.replace(`${pestana.href}?persona=${seleccion}`, { scroll: false });
  }, [modo, seleccion, pestana.href, router]);

  // Con lado a lado (escritorio) se elige en el lugar; si no, se abre su página.
  function abrir(e: MouseEvent<HTMLAnchorElement>, id: string) {
    if (!panel.current || panel.current.offsetParent === null) return;
    e.preventDefault();
    setElegida(id);
    window.history.replaceState(null, "", `${pestana.href}?persona=${id}`);
  }

  const ficha = persona ? (
    <FichaPersona
      key={persona.id}
      persona={persona}
      acceso={accesos[persona.id] ?? null}
      foto={fotos[persona.id] ?? null}
      guardias={lectura.guardias}
      esModerador={lectura.moderadores ? lectura.moderadores.includes(persona.id) : null}
      titular={lectura.titular}
      telegram={lectura.telegram}
      datosHoja={lectura.datosHoja}
      hoy={lectura.hoy}
      conNombre={modo === "lista"}
      alReactivarRotacion={() => setReactivar(persona.id)}
    />
  ) : null;
  const hojaReactivar =
    clase === "residentes" ? (
      <ReactivarRotacion
        persona={terminaron.find((p) => p.id === reactivar) ?? null}
        foto={reactivar ? (fotos[reactivar] ?? null) : null}
        guardias={lectura.guardias}
        hoy={hoy}
        alCerrar={() => setReactivar(null)}
      />
    ) : null;

  if (modo === "ficha")
    return (
      <div className="flex flex-col gap-3 pb-8">
        {hojaReactivar}
        {ficha}
      </div>
    );

  const renglon = (p: PersonaFicha) => {
    const a = accesos[p.id];
    const actual = persona?.id === p.id;
    const termino = terminoRotacion(p, hoy);
    return (
      <li key={p.id} className={clases("relative", p.activo && termino && "flex items-center")}>
        <EnlaceTransicion
          href={rutaFichaPersona(p.tipo === "residente" ? "residente" : "medico_base", p.id)}
          transicion="avanzar"
          onClick={(e) => abrir(e, p.id)}
          aria-current={actual ? "true" : undefined}
          data-persona={p.id}
          className={clases(
            "flex min-h-[3.75rem] w-full min-w-0 items-center gap-3 rounded-[12px] px-3 py-2 text-left active:bg-resaltado [@media(hover:hover)]:hover:bg-superficie-presionada/60",
            actual && "lg:bg-acento-suave",
          )}
        >
          <Avatar
            texto={iniciales(p.nombre)}
            semilla={p.id}
            tamano="chico"
            foto={fotos[p.id] ?? null}
          />
          <span className="flex min-w-0 flex-1 flex-col">
            <span className="text-cuerpo font-medium text-texto [overflow-wrap:anywhere]">
              {p.nombre}
            </span>
            <span
              className={clases(
                "text-pie",
                p.tipo === "residente" && !p.guardia && !p.proximaGuardia && !termino
                  ? "font-semibold text-naranja-texto"
                  : "text-texto-secundario",
              )}
            >
              {subtitulo(p, hoy)}
            </span>
          </span>
          <span className="flex shrink-0 flex-col items-end gap-1">
            {p.activo && !termino && sinPin(a) ? <Insignia tono="naranja">Sin PIN</Insignia> : null}
            {p.ausenteHoy ? (
              <Insignia tono="naranja" icono="calendario">
                {TIPOS_AUSENCIA[p.ausenteHoy.tipo]}
              </Insignia>
            ) : null}
          </span>
          <Icono
            nombre="chevron-derecha"
            tamano={15}
            grosor={2.6}
            className="shrink-0 text-texto-cuaternario lg:hidden"
          />
        </EnlaceTransicion>
        {p.activo && termino ? (
          <Boton
            variante="tintado"
            tamano="compacto"
            onClick={() => setReactivar(p.id)}
            aria-label={`Reactivar rotación de ${p.nombre}`}
            className="mx-2 shrink-0"
          >
            Reactivar
          </Boton>
        ) : null}
      </li>
    );
  };

  return (
    <div className="flex min-w-0 flex-col gap-4">
      {hojaReactivar}
      <div className="esquina-continua flex flex-col gap-2 rounded-grupo bg-superficie px-4 py-3">
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
          <span className="text-cuerpo text-texto" data-contador-pin="">
            <b className="font-redondeada text-titulo-3 tabular-nums">
              {conPin} de {activas.length}
            </b>{" "}
            ya crearon su PIN
          </span>
          <Boton
            icono="mas"
            tamano="compacto"
            onClick={() => setAgregar(true)}
            data-agregar-personas=""
          >
            Agregar
          </Boton>
        </div>
        <span
          className="h-2 overflow-hidden rounded-full bg-relleno-fuerte"
          role="progressbar"
          aria-valuenow={porcentaje}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label="Ya crearon su PIN"
        >
          <span
            className="block h-full rounded-full bg-verde transition-[width] duration-(--duracion-media) motion-reduce:transition-none"
            style={{ width: `${porcentaje}%` }}
          />
        </span>
      </div>

      <div className="grid min-w-0 gap-6 lg:grid-cols-[minmax(15rem,19rem)_minmax(0,1fr)] lg:items-start">
        <div className="flex min-w-0 flex-col gap-3">
          {activas.length > 8 ? (
            <BarraBusqueda
              valor={busqueda}
              alCambiar={setBusqueda}
              marcador="Buscar nombre o matrícula"
              etiqueta="Buscar nombre o matrícula"
            />
          ) : null}
          <nav aria-label={pestana.etiqueta}>
            {activas.length === 0 ? (
              <EstadoVacio
                icono={clase === "medicos" ? "estetoscopio" : "personas"}
                titulo={
                  clase === "medicos" ? "Aún no hay médicos de base" : "Aún no hay residentes"
                }
                descripcion="Agrégalos con «Agregar»: les llega su código para entrar."
              />
            ) : visibles.length === 0 ? (
              <p className="px-4 py-3 text-cuerpo text-texto-secundario">Nadie con ese nombre.</p>
            ) : (
              <ul
                role="list"
                className="esquina-continua flex list-none flex-col rounded-grupo bg-superficie p-1"
              >
                {visibles.map(renglon)}
              </ul>
            )}
          </nav>
          {terminados.length ? (
            <section aria-labelledby="terminaron-rotacion" data-terminaron="">
              <div className="flex items-baseline justify-between gap-3 px-4 pb-1.5">
                <h2
                  id="terminaron-rotacion"
                  className="text-subencabezado font-semibold text-texto"
                >
                  Terminaron su rotación
                </h2>
                <span className="shrink-0 text-pie text-texto-secundario">No se cuentan</span>
              </div>
              <ul
                role="list"
                className="esquina-continua flex list-none flex-col rounded-grupo bg-superficie p-1"
              >
                {terminados.map(renglon)}
              </ul>
            </section>
          ) : null}
          {bajas.length ? (
            <details className="group">
              <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 px-4 text-subencabezado text-texto-secundario [&::-webkit-details-marker]:hidden">
                <span className="flex-1">Dados de baja ({bajas.length})</span>
                <Icono
                  nombre="chevron-derecha"
                  tamano={14}
                  grosor={2.6}
                  className="text-texto-terciario transition-transform group-open:rotate-90 motion-reduce:transition-none"
                />
              </summary>
              <ul
                role="list"
                className="esquina-continua flex list-none flex-col rounded-grupo bg-superficie p-1"
              >
                {bajas.map(renglon)}
              </ul>
            </details>
          ) : null}
        </div>

        <div ref={panel} className="hidden min-w-0 lg:block" data-panel-ficha="">
          {ficha}
        </div>
      </div>

      <AgregarPersonas
        abierta={agregar}
        alCerrar={() => setAgregar(false)}
        existentes={lectura.existentes}
        telegram={lectura.telegram}
        datosHoja={lectura.datosHoja}
        grupoInicial={clase === "medicos" ? "medico_base" : "residente"}
      />
    </div>
  );
}
