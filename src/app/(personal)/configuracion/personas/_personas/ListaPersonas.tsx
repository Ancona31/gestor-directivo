"use client";

import { useRouter } from "next/navigation";
import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type MouseEvent,
  type ReactNode,
} from "react";
import {
  Avatar,
  BarraBusqueda,
  Boton,
  clases,
  EnlaceTransicion,
  EstadoVacio,
  FilaLista,
  Icono,
  Insignia,
  Lista,
  Notificacion,
  useZona,
} from "@/componentes/ui";
import {
  aunNoEntra,
  cuentaParaElPin,
  leFaltaSuPin,
  sinPin,
  textoDeSuCodigo,
} from "@/lib/acceso/accesos-jefatura";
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
import { gruposPorGuardia, quienCubre } from "@/lib/dominio/guardias";
import { pestanaPersonas, RUTA_GUARDIAS, rutaFichaPersona } from "@/lib/navegacion/configuracion";
import type { PersonaFicha } from "../../../jefatura/datos";
import { EnlaceDeRegistro } from "../../../jefatura/accesos/InvitarConEnlace";
import { ReactivarRotacion } from "../../../jefatura/accesos/ReactivarRotacion";
import { LetraDeGuardia, LetrasDeGuardia } from "../../../jefatura/_componentes/LetraDeGuardia";
import { useCambios } from "../../../jefatura/_componentes/useCambios";
import { useGuardadosDePersona } from "../../../jefatura/_componentes/useGuardadosDePersona";
import type { LecturaPersonas } from "./datos";
import { FichaPersona } from "./FichaPersona";

/** Ancho desde el que la lista y la ficha van lado a lado (como la pantalla de escritorio). */
const ESCRITORIO = "(min-width: 1024px)";

const ORDEN_GRADO: Record<string, number> = { R4: 0, R3: 1, R2: 2, R1: 3 };

function subtitulo(p: PersonaFicha, hoy: string): string {
  if (p.finRotacion && terminoRotacion(p, hoy))
    return `Terminó su rotación el ${fechaCorta(p.finRotacion, Number(hoy.slice(0, 4)))}`;
  if (p.tipo === "residente")
    return [p.grado ?? "Sin grado", entraA(p, hoy) ?? (p.rotante && "Rotante"), empiezaEl(p, hoy)]
      .filter(Boolean)
      .join(" · ");
  return p.turno ? TURNOS_LABORALES[p.turno as TurnoLaboral] : "Sin turno";
}

/**
 * Médicos de base o Residentes (Configuración › Personas y acceso, entrega 2A): arriba «N de M ya
 * crearon su PIN», con «Ver a los N que faltan», y el enlace con el que se registra quien falta; la
 * lista angosta y, en escritorio, la ficha ancha de quien se elige. En el teléfono, tocar a la
 * persona abre su ficha (su propia página, con «‹ Médicos de base» o «‹ Residentes»).
 *
 * `modo="ficha"`: la página de la ficha en el teléfono (solo la ficha). Si se abre en escritorio,
 * pasa a la pestaña con esa persona elegida.
 */
export function ListaPersonas({
  lectura,
  seleccion,
  guardia = null,
  modo = "lista",
}: {
  lectura: LecturaPersonas;
  /** La persona elegida (?persona= o la ruta de su ficha). */
  seleccion: string | null;
  /** La guardia que se tocó en «Guardias y rotación» (?guardia=): la lista llega a su grupo. */
  guardia?: string | null;
  modo?: "lista" | "ficha";
}) {
  const router = useRouter();
  const { clase, personas, accesos, fotos, hoy } = lectura;
  const pestana = pestanaPersonas(clase);
  const [busqueda, setBusqueda] = useState("");
  const [verFaltan, setVerFaltan] = useState(false);
  const [nota, setNota] = useState<{ texto: string; mal?: boolean } | null>(null);
  const zona = useZona();
  const leido = useMemo(() => new Date(lectura.generadoEn), [lectura.generadoEn]);
  const panel = useRef<HTMLDivElement>(null);

  const [reactivar, setReactivar] = useState<string | null>(null);

  // La letra se cambia aquí mismo: una persona abierta a la vez, con sus avisos y su «Deshacer».
  const idLetras = useId();
  const [letrasDe, setLetrasDe] = useState<string | null>(null);
  const { guardar, ocupado, avisos, limpiar } = useCambios();
  const protegidos = useGuardadosDePersona({
    cambios: { guardar, limpiar },
    guardias: lectura.guardias,
    hoy,
    cerrarPregunta: () => setLetrasDe(null),
  });
  // Al salir de la pantalla el aviso no se queda para la vuelta.
  const alSalir = useRef(limpiar);
  useEffect(() => {
    alSalir.current = limpiar;
  });
  useEffect(() => () => alSalir.current(), []);
  // Lo visto se congela al abrir las letras.
  const [cambiarGuardia, setCambiarGuardia] = useState<((id: string) => void) | null>(null);
  function alternarLetras(p: PersonaFicha) {
    if (letrasDe === p.id) return setLetrasDe(null);
    const cambiar = protegidos.guardia(p);
    setCambiarGuardia(() => cambiar);
    setLetrasDe(p.id);
  }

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
  const cuentan = activas.filter((p) => cuentaParaElPin(accesos[p.id]));
  const faltantes = cuentan.filter((p) => !accesos[p.id] || sinPin(accesos[p.id]));
  const conPin = cuentan.length - faltantes.length;
  // Al entrar la última, la lista vuelve sola a enseñar a todos.
  const soloFaltan = verFaltan && faltantes.length > 0;
  const porcentaje = cuentan.length ? Math.round((conPin / cuentan.length) * 100) : 0;

  // La ficha de una persona abierta en escritorio: a la pestaña, con ella elegida (lista y ficha).
  useEffect(() => {
    if (modo !== "ficha" || !seleccion) return;
    if (window.matchMedia(ESCRITORIO).matches)
      router.replace(`${pestana.href}?persona=${seleccion}`, { scroll: false });
  }, [modo, seleccion, pestana.href, router]);

  // Desde «Guardias y rotación»: al grupo de la guardia que se tocó.
  useEffect(() => {
    if (guardia) document.getElementById(`g-${guardia}`)?.scrollIntoView({ block: "start" });
  }, [guardia]);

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
      relevo={lectura.relevo}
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
    const conLetra = clase === "residentes" && p.activo && !termino;
    const pasaA = conLetra ? entraA(p, hoy) : null;
    return (
      <li
        key={p.id}
        className={clases(
          "relative flex flex-wrap items-center rounded-[12px]",
          actual && "lg:bg-acento-suave",
        )}
      >
        <EnlaceTransicion
          href={rutaFichaPersona(p.tipo === "residente" ? "residente" : "medico_base", p.id)}
          transicion="avanzar"
          onClick={(e) => abrir(e, p.id)}
          aria-current={actual ? "true" : undefined}
          data-persona={p.id}
          className={clases(
            "flex min-h-[3.75rem] min-w-0 flex-1 items-center gap-3 rounded-[12px] px-3 py-2 text-left active:bg-resaltado",
            !actual && "[@media(hover:hover)]:hover:bg-superficie-presionada/60",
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
            <span className={clases("text-pie", pasaA ? "text-acento" : "text-texto-secundario")}>
              {subtitulo(p, hoy)}
            </span>
            {p.activo && !termino && a && aunNoEntra(a) && leFaltaSuPin(a, hoy) ? (
              <span className="text-pie text-naranja-texto" data-aun-no-entra="">
                Aún no entra · {textoDeSuCodigo(a, leido, zona)}
              </span>
            ) : null}
          </span>
          <span className="flex shrink-0 flex-col items-end gap-1">
            {p.activo && !termino && leFaltaSuPin(a, hoy) && !aunNoEntra(a) ? (
              <Insignia tono="naranja">Sin PIN</Insignia>
            ) : null}
            {p.ausenteHoy ? (
              <Insignia tono="naranja" icono="calendario">
                {TIPOS_AUSENCIA[p.ausenteHoy.tipo]}
              </Insignia>
            ) : null}
          </span>
          {conLetra ? null : (
            <Icono
              nombre="chevron-derecha"
              tamano={15}
              grosor={2.6}
              className="shrink-0 text-texto-cuaternario lg:hidden"
            />
          )}
        </EnlaceTransicion>
        {conLetra ? (
          <span className="mr-2 shrink-0">
            <LetraDeGuardia
              persona={p}
              abierta={letrasDe === p.id}
              controla={idLetras}
              alAlternar={() => alternarLetras(p)}
            />
          </span>
        ) : null}
        {conLetra && letrasDe === p.id && cambiarGuardia ? (
          <div className="w-full">
            <LetrasDeGuardia
              id={idLetras}
              persona={p}
              guardias={lectura.guardias}
              relevo={lectura.relevo}
              hoy={hoy}
              ocupado={ocupado}
              alElegir={cambiarGuardia}
              alCerrar={() => setLetrasDe(null)}
            />
          </div>
        ) : null}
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

  const lista = (gente: PersonaFicha[]) => (
    <ul
      role="list"
      className="esquina-continua flex list-none flex-col rounded-grupo bg-superficie p-1"
    >
      {gente.map(renglon)}
    </ul>
  );

  return (
    <div className="flex min-w-0 flex-col gap-4">
      {hojaReactivar}
      {protegidos.tarjeta}
      <div className="esquina-continua flex flex-col gap-2 rounded-grupo bg-superficie px-4 py-3">
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
          <span className="text-cuerpo text-texto" data-contador-pin="">
            <b className="font-redondeada text-titulo-3 tabular-nums">
              {conPin} de {cuentan.length}
            </b>{" "}
            ya crearon su PIN
          </span>
          {faltantes.length ? (
            <Boton
              variante="tintado"
              tamano="compacto"
              aria-pressed={soloFaltan}
              onClick={() => setVerFaltan(!soloFaltan)}
              data-ver-faltan=""
            >
              {soloFaltan
                ? "Ver a todos"
                : faltantes.length === 1
                  ? "Ver a quien falta"
                  : `Ver a los ${faltantes.length} que faltan`}
            </Boton>
          ) : null}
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

      {lectura.invitacion ? (
        <EnlaceDeRegistro
          codigo={lectura.invitacion.codigo}
          recibe={lectura.invitacion.recibe}
          origen={lectura.datosHoja.origen}
          servicio={lectura.datosHoja.servicio}
          hospital={lectura.datosHoja.hospital}
          texto={
            clase === "residentes"
              ? "¿Falta un residente? Que se registre con este enlace. Te llega a Solicitudes y ahí le das su guardia."
              : "¿Falta un médico de base? Que se registre con este enlace. Te llega a Solicitudes y ahí lo autorizas."
          }
          alAviso={(texto) => setNota({ texto })}
          alError={(texto) => setNota({ texto, mal: true })}
        />
      ) : null}

      {clase === "residentes" ? (
        <Lista>
          <FilaLista
            href={RUTA_GUARDIAS}
            icono="reloj-arena"
            colorIcono="indigo"
            titulo="Guardias y rotación"
            detalle={
              lectura.guardias.length
                ? quienCubre(lectura.cubre?.nombre, lectura.sigue?.nombre, lectura.relevo === hoy)
                : "Sin configurar"
            }
          />
        </Lista>
      ) : null}

      <div
        className={clases(
          "grid min-w-0 gap-6 lg:items-start",
          clase === "residentes"
            ? "lg:grid-cols-[minmax(18rem,24rem)_minmax(0,1fr)]"
            : "lg:grid-cols-[minmax(15rem,19rem)_minmax(0,1fr)]",
        )}
      >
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
                descripcion="Que se registren con el enlace de arriba: te llegan a Solicitudes."
              />
            ) : soloFaltan ? (
              <Grupo id="g-faltan" titulo="Aún no entran" alerta nota="Entran con su código">
                {lista(faltantes.filter(coincide))}
              </Grupo>
            ) : visibles.length === 0 ? (
              <p className="px-4 py-3 text-cuerpo text-texto-secundario">Nadie con ese nombre.</p>
            ) : clase === "medicos" ? (
              lista(visibles)
            ) : (
              <div className="flex flex-col gap-4">
                {gruposPorGuardia(visibles, lectura.guardias, !q).map((g) => (
                  <Grupo
                    key={g.guardia?.id ?? "sin"}
                    id={g.guardia ? `g-${g.guardia.id}` : "g-sin"}
                    titulo={g.guardia ? `Guardia ${g.guardia.nombre}` : "Sin guardia"}
                    alerta={!g.guardia}
                    nota={`${g.guardia && g.guardia.id === lectura.cubre?.id ? "Hoy · " : ""}${g.cuenta} ${g.cuenta === 1 ? "residente" : "residentes"}`}
                  >
                    {g.personas.length ? (
                      lista(g.personas)
                    ) : (
                      <p className="esquina-continua rounded-grupo bg-superficie px-4 py-3 text-subencabezado text-texto-secundario">
                        Nadie en esta guardia.
                      </p>
                    )}
                  </Grupo>
                ))}
              </div>
            )}
          </nav>
          {clase === "medicos" && activas.length ? (
            <p className="px-4 text-pie text-texto-secundario">
              Los datos de un jefe los cambia solo el jefe titular.
            </p>
          ) : null}
          {terminados.length && !soloFaltan ? (
            <Grupo id="g-terminaron" titulo="Terminaron su rotación" nota="No se cuentan">
              {lista(terminados)}
            </Grupo>
          ) : null}
          {bajas.length && !soloFaltan ? (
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
              {lista(bajas)}
            </details>
          ) : null}
          {/* A la vista aunque la letra se cambie al fondo de la lista. */}
          {avisos ? (
            <div className="sticky bottom-24 z-20 rounded-[14px] bg-superficie shadow-tarjeta lg:bottom-4">
              {avisos}
            </div>
          ) : null}
        </div>

        <div ref={panel} className="hidden min-w-0 lg:block" data-panel-ficha="">
          {ficha}
        </div>
      </div>

      <Notificacion
        visible={nota !== null}
        alCerrar={() => setNota(null)}
        titulo={nota?.texto ?? ""}
        icono={nota?.mal ? "atencion" : "cheque"}
        tono={nota?.mal ? "naranja" : "verde"}
        duracion={2600}
      />
    </div>
  );
}

/** Un grupo de la lista: su título y, a la derecha, cuántos son. */
function Grupo({
  id,
  titulo,
  nota,
  alerta = false,
  children,
}: {
  id: string;
  titulo: string;
  nota: string;
  alerta?: boolean;
  children: ReactNode;
}) {
  return (
    <section id={id} aria-labelledby={`${id}-titulo`} data-grupo={id} className="scroll-mt-20">
      <div className="flex items-baseline justify-between gap-3 px-4 pb-1.5">
        <h2
          id={`${id}-titulo`}
          className={clases(
            "min-w-0 text-subencabezado font-semibold [overflow-wrap:anywhere]",
            alerta ? "text-naranja-texto" : "text-texto",
          )}
        >
          {titulo}
        </h2>
        <span className="shrink-0 text-pie text-texto-secundario">{nota}</span>
      </div>
      {children}
    </section>
  );
}
