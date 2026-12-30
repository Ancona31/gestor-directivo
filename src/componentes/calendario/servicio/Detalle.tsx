"use client";

import type { ReactNode, RefObject } from "react";
import {
  Boton,
  clases,
  EnlaceTransicion,
  Hoja,
  Icono,
  Popover,
  type NombreIcono,
} from "@/componentes/ui";
import type { Calendario, Mirada } from "@/lib/dominio/agenda-calendario";
import {
  cirugiasDelAusente,
  conMedicoSinAcceso,
  conDia,
  cuentaDeGuardia,
  diaDelCalendario,
  diaYMes,
  entroALaGuardia,
  estadoCirugia,
  habilesDe,
  motivoAusencia,
  horarioEvento,
  nombreEvento,
  sinSuplente,
  textoCirugias,
  textoCorta,
  textoDelAl,
  textoMinuto,
  TODAS_LAS_CAPAS,
} from "@/lib/dominio/agenda-calendario";
import { OPCIONES_R1 } from "@/lib/dominio/agenda-avisos";
import { TIPOS_EVENTO_AGENDA, type ResidenteAgenda } from "@/lib/dominio/agenda";
import { rutaDiaQuirofano } from "@/lib/dominio/calendario-servicio/fuentes";
import { fechaLarga, mayuscula, sumarDias } from "@/lib/dominio/quirofano/dia";
import type { Captura } from "./captura/useCaptura";
import { useCalendario, useMinutoDe, type Elegido } from "./contexto";

interface Contenido {
  titulo: string;
  cuerpo: ReactNode;
  /** Lo que el jefe puede hacer con eso. */
  pie?: ReactNode;
}

/** El detalle de lo que se tocó: burbuja junto a la pastilla en computadora, hoja en el teléfono. */
export function Detalle({
  elegido,
  ancla,
  telefono,
  alCerrar,
}: {
  elegido: Elegido | null;
  ancla: RefObject<HTMLElement | null>;
  telefono: boolean;
  alCerrar: () => void;
}) {
  const { calendario, mirada, captura } = useCalendario();
  // Se arma con lo último que se leyó: si alguien lo quitó mientras estaba abierto, se cierra.
  const x = elegido && contenidoDe(elegido, calendario, mirada);
  const pie = x && captura ? <Pie elegido={elegido} captura={captura} alTocar={alCerrar} /> : null;
  if (telefono)
    return (
      <Hoja
        abierto={!!x}
        alCerrar={alCerrar}
        titulo={x?.titulo ?? ""}
        tamano="chico"
        detentes={["media", "completa"]}
        tituloLargo
      >
        {x ? (
          <div className="ca-det">
            {x.cuerpo}
            {pie}
          </div>
        ) : null}
      </Hoja>
    );
  return (
    <Popover
      abierto={!!x}
      alCerrar={alCerrar}
      ancla={ancla}
      ancho={320}
      velo="ninguno"
      aria-label={x?.titulo ?? "Detalle"}
      alAbrir={(panel) => {
        const h = panel.querySelector<HTMLElement>("h3");
        h?.focus({ preventScroll: true });
      }}
      className="max-h-[min(70dvh,32rem)] overflow-y-auto rounded-[1.25rem] p-3.5"
    >
      {x ? (
        <div className="ca-det" data-detalle={elegido?.tipo}>
          <h3 tabIndex={-1} className="outline-none">
            {x.titulo}
          </h3>
          {x.cuerpo}
          {pie}
        </div>
      ) : null}
    </Popover>
  );
}

/** Los botones del jefe. El detalle se cierra al tocarlos: lo que sigue es la hoja o el aviso. */
function Pie({
  elegido: e,
  captura,
  alTocar,
}: {
  elegido: Elegido;
  captura: Captura;
  alTocar: () => void;
}) {
  const { calendario, mirada } = useCalendario();
  const { agenda, quirofano } = calendario;
  const boton = (
    texto: string,
    variante: "primario" | "secundario" | "gris" | "peligro-tintado",
    hacer: () => void,
    toda = false,
  ) => (
    <Boton
      key={texto}
      variante={variante}
      disabled={captura.guardando}
      className={clases(toda && "toda")}
      onClick={() => {
        alTocar();
        hacer();
      }}
    >
      {texto}
    </Boton>
  );
  if (e.tipo === "r1") {
    const decision = agenda.r1?.[e.anio] ?? null;
    return (
      <div className="ca-opciones" role="group" aria-label="Qué hacer con las guardias">
        {OPCIONES_R1.map((o) => (
          <button
            key={o.valor}
            type="button"
            aria-pressed={decision === o.valor}
            disabled={captura.guardando}
            onClick={() => {
              alTocar();
              if (decision !== o.valor) captura.decidirR1(e.anio, o.valor, decision);
            }}
          >
            <span>{o.texto}</span>
            {decision === o.valor ? <Icono nombre="cheque" tamano={18} grosor={2.4} /> : null}
          </button>
        ))}
      </div>
    );
  }
  const botones: ReactNode[] = [];
  switch (e.tipo) {
    case "guardia": {
      const g = agenda.guardias.find((x) => x.dia === e.dia);
      // La de ayer sigue hasta las 07:00.
      if (!g?.faltan.length || e.dia < sumarDias(mirada.hoy, -1)) break;
      const poner = () => captura.ponerSuplenteDeGuardia([g.dia]);
      if (g.suplente)
        botones.push(
          boton("Cambiar suplente", "gris", poner),
          boton("Quitar suplente", "gris", () => captura.quitarSuplenteDeGuardia(g)),
        );
      else
        botones.push(
          boton("Poner suplente de guardia", g.corta ? "primario" : "secundario", poner, true),
        );
      break;
    }
    case "ausencia": {
      const a = agenda.ausencias.find((x) => x.id === e.id);
      if (!a) break;
      if (cirugiasDelAusente(calendario, a, mirada).length)
        botones.push(boton("Resolver sus cirugías", "primario", () => captura.resolver(a), true));
      if (sinSuplente(a, mirada))
        botones.push(
          boton(
            "Poner suplente",
            botones.length ? "secundario" : "primario",
            () => captura.ponerSuplente(a),
            true,
          ),
        );
      botones.push(
        boton("Cambiar", "gris", () => captura.cambiarAusencia(a)),
        boton("Quitar", "peligro-tintado", () => captura.quitarAusencia(a)),
      );
      break;
    }
    case "cirugia": {
      const x = quirofano?.cirugias.find((y) => y.id === e.id);
      const a =
        x && agenda.ausencias.find((y) => cirugiasDelAusente(calendario, y, mirada).includes(x));
      if (a) botones.push(boton("Resolver", "primario", () => captura.resolver(a), true));
      else if (x?.cirujanoId && conMedicoSinAcceso(x, calendario, mirada)) {
        const persona = { id: x.cirujanoId, nombre: x.cirujano ?? "Suplente de fuera" };
        const resolver = () => captura.resolver({ persona, desde: x.dia, hasta: x.dia }, true);
        botones.push(boton("Resolver", "primario", resolver, true));
      }
      break;
    }
    case "evento": {
      const ev = agenda.eventos.find((x) => x.id === e.id && x.dia === e.dia);
      if (!ev) break;
      botones.push(boton("Cambiar", "gris", () => captura.cambiarEvento(ev), ev.semanal));
      if (ev.semanal)
        botones.push(
          boton("Quitar este día", "gris", () => captura.quitarEvento(ev, true)),
          boton("Quitar todas", "peligro-tintado", () => captura.quitarEvento(ev, false)),
        );
      else botones.push(boton("Quitar", "peligro-tintado", () => captura.quitarEvento(ev, false)));
      break;
    }
    case "festivo": {
      const nombre = quirofano?.festivos[e.dia];
      if (nombre && captura.puedeFestivos)
        botones.push(
          boton("Quitar", "peligro-tintado", () => captura.quitarFestivo(e.dia, nombre)),
        );
      break;
    }
    case "sinVacaciones": {
      const f = agenda.sin_vacaciones.find((x) => x.id === e.id);
      if (f) botones.push(boton("Quitar", "peligro-tintado", () => captura.quitarSinVacaciones(f)));
      break;
    }
  }
  return botones.length ? <div className="ca-det-pie">{botones}</div> : null;
}

function Chip({
  color,
  icono,
  children,
}: {
  color?: "amarillo" | "naranja" | "rojo" | "verde" | "azul" | "turquesa" | "indigo" | "morado";
  icono?: NombreIcono;
  children: ReactNode;
}) {
  return (
    <span className={clases("ca-chip", color)}>
      {icono ? <Icono nombre={icono} tamano={13} grosor={2.4} /> : null}
      {children}
    </span>
  );
}

const Dos = ({ children }: { children: ReactNode }) => <span className="dos">{children}</span>;

function contenidoDe(e: Elegido, c: Calendario, mirada: Mirada): Contenido | null {
  const { agenda, quirofano } = c;
  switch (e.tipo) {
    case "guardia": {
      const g = agenda.guardias.find((x) => x.dia === e.dia);
      return g?.guardia
        ? { titulo: `Guardia ${g.guardia.nombre}`, cuerpo: <CuerpoGuardia dia={e.dia} /> }
        : null;
    }
    case "r1": {
      const decision = agenda.r1?.[e.anio];
      return {
        titulo: "Entran los R1 el 1 mar",
        cuerpo: (
          <>
            <div className="ca-chips">
              {decision ? (
                <Chip color="verde" icono="exito">
                  Resuelto
                </Chip>
              ) : (
                <Chip color="amarillo" icono="campana">
                  Decide las guardias
                </Chip>
              )}
            </div>
            {decision === "rearmar" ? <p className="dos">Se rearman en Guardias.</p> : null}
          </>
        ),
      };
    }
    case "festivo": {
      const nombre = quirofano?.festivos[e.dia];
      return nombre
        ? {
            titulo: nombre,
            cuerpo: (
              <>
                <div className="ca-chips">
                  <Chip icono="bandera">Festivo</Chip>
                </div>
                <p>
                  {mayuscula(fechaLarga(e.dia))} <Dos>· todo el hospital</Dos>
                </p>
              </>
            ),
          }
        : null;
    }
    case "sinVacaciones": {
      const f = agenda.sin_vacaciones.find((x) => x.id === e.id);
      return f
        ? {
            titulo: "Sin vacaciones de residentes",
            cuerpo: (
              <>
                <p>{mayuscula(textoDelAl(f.desde, f.hasta))}</p>
                {f.motivo ? <p className="dos">{f.motivo}</p> : null}
              </>
            ),
          }
        : null;
    }
    case "evento": {
      const ev = agenda.eventos.find((x) => x.id === e.id && x.dia === e.dia);
      return ev
        ? {
            titulo: nombreEvento(ev),
            cuerpo: (
              <>
                <div className="ca-chips">
                  <Chip color="morado" icono="personas">
                    {TIPOS_EVENTO_AGENDA[ev.tipo]}
                  </Chip>
                </div>
                <p>
                  {mayuscula(fechaLarga(ev.dia))}, de {horarioEvento(ev)}
                  {ev.semanal ? <Dos> · cada semana</Dos> : null}
                </p>
              </>
            ),
          }
        : null;
    }
    case "ausencia": {
      const a = agenda.ausencias.find((x) => x.id === e.id);
      return a ? { titulo: a.persona.nombre, cuerpo: <CuerpoAusencia id={a.id} /> } : null;
    }
    case "cirugia": {
      const x = quirofano?.cirugias.find((y) => y.id === e.id);
      return x
        ? {
            titulo: x.procedimiento || "Procedimiento sin anotar",
            cuerpo: <CuerpoCirugia id={x.id} />,
          }
        : null;
    }
    case "cirugias": {
      const lista = diaDelCalendario(c, TODAS_LAS_CAPAS, mirada, e.dia).cirugias;
      return lista.length
        ? {
            titulo: textoCirugias(lista.length),
            cuerpo: (
              <>
                <p className="dos">{mayuscula(fechaLarga(e.dia))}</p>
                <ul role="list" className="ca-lista">
                  {lista.map((x) => {
                    const estado = estadoCirugia(x, mirada);
                    return (
                      <li key={x.id}>
                        <div className="ca-ren">
                          <time>{textoMinuto(x.inicio)}</time>
                          <span className="ca-ren-t">
                            <b>{x.cirujano || "Sin cirujano"}</b>
                            <small>
                              {[x.procedimiento, x.sala, x.referencia].filter(Boolean).join(" · ")}
                            </small>
                            {estado.clase === "sin-cerrar" || estado.clase === "tentativa" ? (
                              <small>{estado.texto}</small>
                            ) : null}
                          </span>
                        </div>
                      </li>
                    );
                  })}
                </ul>
                <AbrirEnQuirofano dia={e.dia} />
              </>
            ),
          }
        : null;
    }
  }
}

function AbrirEnQuirofano({ dia }: { dia: string }) {
  return (
    <EnlaceTransicion
      href={rutaDiaQuirofano(dia)}
      transicion="avanzar"
      className="inline-flex min-h-[30px] items-center gap-0.5 justify-self-end text-[0.875rem] font-semibold text-acento max-md:min-h-toque"
    >
      Abrir en Quirófano
      <Icono nombre="chevron-derecha" tamano={13} grosor={2.6} />
    </EnlaceTransicion>
  );
}

function Residente({
  r,
  detalle,
  tono,
}: {
  r: ResidenteAgenda;
  detalle?: string;
  tono?: "naranja" | "azul";
}) {
  return (
    <li>
      <div className="ca-ren">
        <span className="w-7 flex-none text-[0.75rem] font-semibold text-texto-secundario">
          {r.grado ?? "—"}
        </span>
        <span className="ca-ren-t">
          <b>{r.nombre}</b>
          {detalle ? <small className={tono}>{detalle}</small> : null}
        </span>
      </div>
    </li>
  );
}

function CuerpoGuardia({ dia }: { dia: string }) {
  const { calendario, mirada } = useCalendario();
  const minuto = useMinutoDe(dia);
  const g = calendario.agenda.guardias.find((x) => x.dia === dia);
  if (!g) return null;
  const n = cuentaDeGuardia(g);
  const corta = mirada.esJefe ? textoCorta(g, calendario.agenda.reglas) : "";
  const motivoDe = (id: string) => {
    const a = calendario.agenda.ausencias.find(
      (x) => x.persona.id === id && x.desde <= dia && x.hasta >= dia,
    );
    return a?.tipo ? `Falta · ${motivoAusencia(a).toLowerCase()}` : "Ausente";
  };
  return (
    <>
      <p className="dos">
        {mayuscula(fechaLarga(dia))}, 07:00, a {conDia(sumarDias(dia, 1))}, 07:00
      </p>
      <div className="ca-chips">
        <Chip color={corta ? "naranja" : "indigo"} icono={corta ? "atencion" : "personas"}>
          {n.estan} de {n.total}
        </Chip>
        {corta ? <Chip color="naranja">{corta}</Chip> : null}
        {/* De 07:00 a 07:00 del día siguiente. */}
        {minuto !== null && minuto >= 420 && minuto < 1860 ? (
          <Chip color="azul">En curso</Chip>
        ) : null}
      </div>
      <ul role="list" className="ca-lista">
        {g.cubren.map((r) => (
          <Residente key={r.id} r={r} />
        ))}
        {g.suplente ? <Residente r={g.suplente} detalle="Suplente" /> : null}
        {g.faltan.map((r) => (
          <Residente key={r.id} r={r} detalle={motivoDe(r.id)} tono="naranja" />
        ))}
        {g.entraron?.map((r) => (
          <Residente key={r.id} r={r} detalle={entroALaGuardia(r.desde)} tono="azul" />
        ))}
      </ul>
    </>
  );
}

function CuerpoAusencia({ id }: { id: string }) {
  const { calendario, mirada } = useCalendario();
  const a = calendario.agenda.ausencias.find((x) => x.id === id);
  if (!a) return null;
  const habiles = habilesDe(calendario, a);
  const pendientes = cirugiasDelAusente(calendario, a, mirada);
  // Solo se leyó este mes: puede haber más en los días que no están a la vista.
  const masAlla = a.hasta > calendario.agenda.hasta;
  return (
    <>
      <div className="ca-chips">
        <Chip color="turquesa" icono="calendario">
          {motivoAusencia(a)}
        </Chip>
        {sinSuplente(a, mirada) ? (
          <Chip color="naranja" icono="atencion">
            Sin suplente
          </Chip>
        ) : null}
      </div>
      <p>
        {mayuscula(textoDelAl(a.desde, a.hasta))}
        {habiles ? (
          <Dos>
            {" "}
            · {habiles} {habiles === 1 ? "día hábil" : "días hábiles"}
          </Dos>
        ) : null}
      </p>
      {a.suplente ? (
        <p>
          Suplente: <b className="font-semibold">{a.suplente.nombre}</b>
          {calendario.deFuera?.includes(a.suplente.id) ? (
            <Dos> · de fuera, acceso hasta el {diaYMes(a.hasta)}</Dos>
          ) : null}
        </p>
      ) : null}
      {pendientes.length ? (
        <>
          <p className="flex items-center gap-2 rounded-[13px] bg-rojo-suave px-3 py-2 font-medium text-rojo-texto">
            <Icono nombre="atencion" tamano={17} className="flex-none" />
            <span>
              Tiene {textoCirugias(pendientes.length)}
              {masAlla ? ` hasta el ${diaYMes(calendario.agenda.hasta)}` : ""}.
            </span>
          </p>
          <AbrirEnQuirofano dia={pendientes[0].dia} />
        </>
      ) : null}
      {mirada.esJefe && a.tipo && a.tipo !== "vacaciones" ? (
        <p className="dos">El motivo solo lo ves tú.</p>
      ) : null}
    </>
  );
}

function CuerpoCirugia({ id }: { id: string }) {
  const { calendario, mirada } = useCalendario();
  const x = calendario.quirofano?.cirugias.find((y) => y.id === id);
  if (!x) return null;
  const alerta = diaDelCalendario(calendario, TODAS_LAS_CAPAS, mirada, x.dia).alertas.includes(x);
  const estado = estadoCirugia(x, mirada);
  return (
    <>
      <div className="ca-chips">
        {alerta ? (
          <Chip color="rojo" icono="atencion">
            {conMedicoSinAcceso(x, calendario, mirada) ? "Ya no tiene acceso" : "Médico ausente"}
          </Chip>
        ) : (
          <Chip
            color={
              estado.clase === "realizada"
                ? "verde"
                : estado.clase === "sin-cerrar"
                  ? undefined
                  : "azul"
            }
            icono={estado.clase === "realizada" ? "exito" : "bisturi"}
          >
            {estado.texto}
          </Chip>
        )}
      </div>
      <p>
        {mayuscula(fechaLarga(x.dia))}, {textoMinuto(x.inicio)} · {x.sala}
      </p>
      <p>
        {x.cirujano || "Sin cirujano"} <Dos>· {x.referencia}</Dos>
      </p>
      <AbrirEnQuirofano dia={x.dia} />
    </>
  );
}
