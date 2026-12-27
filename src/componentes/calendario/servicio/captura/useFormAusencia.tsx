"use client";

import { useEffect, useState, type ReactNode } from "react";
import {
  cambiarAusencia,
  crearAusencia,
  deshacerAusenciaNueva,
} from "@/app/(personal)/administrativo/acciones";
import { BarraBusqueda, Boton, clases, Icono } from "@/componentes/ui";
import {
  PERIODOS_BASE_AL_ANIO,
  type AusenciaAgenda,
  type DatosAusenciaAgenda,
  type SuplentesDeGuardia,
} from "@/lib/dominio/agenda";
import { conDia, textoCirugias, textoCorta, textoDelAl } from "@/lib/dominio/agenda-calendario";
import {
  candidatosDeGuardia,
  cirugiasPorOperar,
  contarHabiles,
  datosDelBorrador,
  enPalabras,
  escribirAusencia,
  esResidente,
  finDePeriodo,
  guardiaCon,
  guardiasPegadas,
  guardiasSuyas,
  habilDesde,
  loTocado,
  losMismos,
  mesesDe,
  ordinal,
  periodoDelAnio,
  personasParaElegir,
  seEncima,
  suplentesQueSeSueltan,
  textoGuardias,
  type BorradorAusencia,
  type ParaCapturar,
  type PersonaCaptura,
} from "@/lib/dominio/agenda-captura";
import { congelar, vistoTrasChoque, type Choque, type Visto } from "@/lib/dominio/guardado";
import { TIPOS_AUSENCIA, type TipoAusencia } from "@/lib/dominio/plantilla";
import { inicioDeMes, mayuscula, sumarDias } from "@/lib/dominio/quirofano/dia";
import { Extremos, Grupo, MesChico, Nota, Opciones, opcionesDeSuplente } from "./partes";
import type { InicioAlta, Taller } from "./taller";
import type { Lecturas } from "./useLeido";

const TIPOS = (Object.keys(TIPOS_AUSENCIA) as TipoAusencia[]).map((valor) => ({
  valor,
  etiqueta: TIPOS_AUSENCIA[valor],
}));

export interface FormaCaptura {
  cuerpo: ReactNode;
  pie: ReactNode;
  escrito: boolean;
}

interface Fechas {
  desde: string;
  hasta: string;
  /** La que cambia al tocar un día. */
  activo: "desde" | "hasta";
  mes: string;
}

/** Los suplentes de guardia chocan por día, con el dato «residente»: la base no dice cuál. */
const chocoUnaGuardia = (c: Choque) =>
  c.tipo !== "egresado" && c.datos.some((d) => d.dato === "residente");

/** Una ausencia: quién, tipo, fechas y quién lo cubre. Con `edita`, la que se está cambiando. */
export function useFormAusencia({
  t,
  lecturas,
  para,
  inicio,
  edita,
  activa,
}: {
  t: Taller;
  lecturas: Lecturas;
  para: ParaCapturar | null;
  inicio: InicioAlta;
  edita: AusenciaAgenda | null;
  /** Es lo que se está capturando. */
  activa: boolean;
}): FormaCaptura {
  const { guardarEnAgenda } = t;
  const { leido, pedir, estan, fallo } = lecturas;
  const [personaId, setPersonaId] = useState(edita?.persona.id ?? null);
  const [texto, setTexto] = useState("");
  const [tipo, setTipo] = useState<TipoAusencia>(edita?.tipo ?? "vacaciones");
  const [fechas, setFechas] = useState<Fechas>({
    desde: edita?.desde ?? inicio.dia,
    hasta: edita?.hasta ?? inicio.dia,
    activo: inicio.puesto ? "hasta" : "desde",
    mes: edita?.desde ?? inicio.dia,
  });
  const [suplente, setSuplente] = useState(edita?.suplente?.id ?? null);
  const [cubre, setCubre] = useState<string[]>(edita?.cubre ?? []);
  const [guardias, setGuardias] = useState<SuplentesDeGuardia>({});
  /** Quién suplía cada día al elegir a otro. */
  const [habia, setHabia] = useState<SuplentesDeGuardia>({});
  const [eligeGuardia, setEligeGuardia] = useState<string | null>(null);
  const [alAbrir] = useState(
    () =>
      edita &&
      congelar<DatosAusenciaAgenda>({
        tipo: edita.tipo ?? "otro",
        desde: edita.desde,
        hasta: edita.hasta,
        suplente: edita.suplente?.id ?? null,
        cubre: edita.cubre ?? [],
      }),
  );

  const { desde, hasta } = fechas;
  // Con el día de antes y el de después: las guardias pegadas a las vacaciones.
  const revisar = mesesDe(sumarDias(desde, -1), sumarDias(hasta, 1));
  const mesALaVista = inicioDeMes(fechas.mes);
  const porLeer = [...new Set([...revisar, mesALaVista])].join();
  useEffect(() => {
    if (activa) pedir(porLeer.split(","));
  }, [activa, pedir, porLeer]);

  const personas = para?.personas ?? [];
  const persona: PersonaCaptura | null =
    personas.find((p) => p.id === personaId) ??
    (edita && ({ ...edita.persona, grado: null } satisfies PersonaCaptura | null));
  const vacacionesDeResidente = (p: PersonaCaptura | null, que: TipoAusencia) =>
    !!p && esResidente(p) && que === "vacaciones";
  const porHabiles = vacacionesDeResidente(persona, tipo);
  const periodoCompleto = (f: Fechas): Fechas => {
    const d = habilDesde(leido, f.desde);
    return {
      desde: d,
      hasta: finDePeriodo(leido, d, leido.reglas.dias_periodo),
      activo: "desde",
      mes: d,
    };
  };

  function elegirPersona(id: string | null) {
    setPersonaId(id);
    setTexto("");
    setSuplente(null);
    setCubre([]);
    setGuardias({});
    setHabia({});
    if (vacacionesDeResidente(personas.find((p) => p.id === id) ?? null, tipo))
      setFechas(periodoCompleto);
  }

  if (!persona || !personaId)
    return {
      escrito: false,
      pie: null,
      cuerpo: (
        <>
          <BarraBusqueda
            valor={texto}
            alCambiar={setTexto}
            marcador="¿Quién se ausenta?"
            etiqueta="Buscar persona"
          />
          {para ? (
            <ElegirPersona para={para} texto={texto} alElegir={elegirPersona} />
          ) : (
            <p className="ca-leve">Cargando…</p>
          )}
        </>
      ),
    };

  const residente = esResidente(persona);
  const b: BorradorAusencia = {
    edita: edita?.id ?? null,
    persona,
    tipo,
    desde,
    hasta,
    suplente,
    cubre,
    guardias,
  };
  const suyas = residente ? guardiasSuyas(leido, b) : [];
  const cirugias = residente ? [] : cirugiasPorOperar(leido, persona.id, b);
  const listo = estan(revisar);
  const habiles = contarHabiles(leido, desde, hasta);
  const encima = seEncima(leido, b);
  const periodo =
    para && !residente && tipo === "vacaciones"
      ? periodoDelAnio(para, persona.id, desde, edita?.id)
      : 0;
  const sinVacaciones = porHabiles
    ? leido.sinVacaciones.find((f) => f.desde <= hasta && f.hasta >= desde)
    : undefined;

  function tocarDia(d: string) {
    setFechas((f) => {
      if (porHabiles)
        return f.activo === "desde" || d < f.desde
          ? periodoCompleto({ ...f, desde: d })
          : { ...f, hasta: [f.desde, habilDesde(leido, d, -1)].sort()[1] };
      return f.activo === "desde" || d < f.desde
        ? { ...f, desde: d, hasta: d, activo: "hasta" }
        : { ...f, hasta: d, activo: "desde" };
    });
  }
  const moverFin = (paso: 1 | -1) =>
    setFechas((f) => ({ ...f, hasta: habilDesde(leido, sumarDias(f.hasta, paso), paso) }));

  function elegirSuplenteDeGuardia(dia: string, id: string) {
    setHabia((h) =>
      dia in h ? h : { ...h, [dia]: leido.guardias.get(dia)?.suplente?.id ?? null },
    );
    setGuardias((g) => ({ ...g, [dia]: id }));
    setEligeGuardia(null);
  }
  function alternarCubre(dia: string) {
    setCubre((c) => (c.includes(dia) ? c.filter((d) => d !== dia) : [...c, dia]));
    setGuardias((g) => Object.fromEntries(Object.entries(g).filter(([d]) => d !== dia)));
    if (eligeGuardia === dia) setEligeGuardia(null);
  }

  // ── Guardar ──
  const quien = persona;
  const escribir = escribirAusencia(personas);
  function guardar() {
    const { datos, guardias: puse } = datosDelBorrador(leido, personas, b);
    const antesG: SuplentesDeGuardia = losMismos(puse, habia) as SuplentesDeGuardia;
    const luego = () => {
      if (cirugias.length) t.abrir({ tipo: "cirugias", persona: quien, fechas: { desde, hasta } });
      else t.cerrar();
      t.irA(desde, "ausencias");
    };
    const alFallar = (_: string, choque?: Choque) => {
      if (!choque || !chocoUnaGuardia(choque)) return;
      setGuardias({});
      setHabia({});
      lecturas.releer();
    };
    if (!edita || !alAbrir)
      return guardarEnAgenda({
        nombre: "Guardar la ausencia",
        accion: crearAusencia,
        args: (clave) => [quien.id, datos, clave, puse, { guardias: antesG }],
        alFallar,
        alGuardar: ({ id }) => {
          luego();
          return {
            mensaje: "Ausencia guardada",
            deshacer: () =>
              guardarEnAgenda({
                nombre: "Deshacer la ausencia",
                accion: deshacerAusenciaNueva,
                args: (clave) => [
                  id,
                  quien.id,
                  { visto: congelar(datos), clave },
                  { puse, habia: antesG },
                ],
                alGuardar: () => {
                  t.cerrar();
                  return { mensaje: "Se quitó la ausencia" };
                },
              }),
          };
        },
      });

    const { id } = edita;
    const sueltos = suplentesQueSeSueltan(leido, personas, b, edita);
    const intentar = (visto: Visto<DatosAusenciaAgenda>) => {
      const nuevos = loTocado<DatosAusenciaAgenda>(visto, datos);
      if (!Object.keys(nuevos).length && !Object.keys(puse).length) return t.cerrar();
      guardarEnAgenda({
        nombre: "Cambiar la ausencia",
        accion: cambiarAusencia,
        args: (clave) => [
          id,
          quien.id,
          nuevos,
          { visto: congelar({ ...visto, guardias: antesG }), clave },
          puse,
        ],
        alFallar,
        alChocar: (choque) =>
          chocoUnaGuardia(choque)
            ? null
            : {
                modo: "elegir",
                titulo: "La ausencia ya cambió",
                descripcion: quien.nombre,
                escribir,
                tuyo: enPalabras(nuevos, escribir),
                textoDejar: "Dejar lo de ahora",
                textoPoner: "Poner lo mío",
                alDejar: t.cerrar,
                alPoner: () => intentar(vistoTrasChoque(visto, choque)),
              },
        alGuardar: () => {
          luego();
          const quedo = {
            ...puse,
            ...Object.fromEntries(Object.keys(sueltos).map((d) => [d, null])),
          };
          return {
            mensaje: "Ausencia cambiada",
            deshacer: () =>
              guardarEnAgenda({
                nombre: "Deshacer el cambio de la ausencia",
                accion: cambiarAusencia,
                args: (clave) => [
                  id,
                  quien.id,
                  losMismos<DatosAusenciaAgenda>(nuevos, visto),
                  { visto: congelar({ ...nuevos, guardias: quedo }), clave },
                  { ...antesG, ...sueltos },
                ],
                alGuardar: () => {
                  t.cerrar();
                  return { mensaje: "La ausencia volvió a como estaba" };
                },
              }),
          };
        },
      });
    };
    intentar(alAbrir);
  }

  const cortas = suyas.filter((d) => guardiaCon(leido, personas, d, b)?.corta).length;
  const enVivo = !listo
    ? { tono: "", icono: "reloj" as const, texto: "Revisando esas fechas…" }
    : residente
      ? cortas
        ? {
            tono: "naranja",
            icono: "atencion" as const,
            texto: `Falta gente en ${textoGuardias(cortas)}`,
          }
        : {
            tono: "",
            icono: "portapapeles" as const,
            texto: suyas.length
              ? `${textoGuardias(suyas.length)} con gente suficiente`
              : "Sin guardias en esas fechas",
          }
      : leido.sinQuirofano
        ? { tono: "naranja", icono: "atencion" as const, texto: "No se pudieron leer sus cirugías" }
        : cirugias.length
          ? {
              tono: "azul",
              icono: "bisturi" as const,
              texto: `Tiene ${textoCirugias(cirugias.length)} en esas fechas`,
            }
          : { tono: "", icono: "bisturi" as const, texto: "Sin cirugías en esas fechas" };

  return {
    escrito: true,
    pie: (
      <>
        {fallo && !listo ? (
          <button
            type="button"
            className="ca-pie-nota naranja"
            onClick={() => pedir(porLeer.split(","))}
          >
            <Icono nombre="atencion" tamano={15} />
            No se pudieron revisar esas fechas. Reintentar
          </button>
        ) : (
          <p className={clases("ca-pie-nota", enVivo.tono)} aria-live="polite">
            <Icono nombre={enVivo.icono} tamano={15} />
            {enVivo.texto}
          </p>
        )}
        <Boton
          ancho="completo"
          cargando={t.guardando}
          disabled={!!encima || (!listo && !fallo)}
          onClick={guardar}
        >
          Guardar
        </Boton>
      </>
    ),
    cuerpo: (
      <>
        <div className="ca-elegida">
          <b>
            {persona.nombre}
            <small>
              {residente
                ? ["Residente", persona.grado].filter(Boolean).join(" · ")
                : persona.tipo === "jefe"
                  ? "Jefe"
                  : "Médico de base"}
            </small>
          </b>
          {edita ? null : (
            <Boton variante="gris" tamano="compacto" onClick={() => elegirPersona(null)}>
              Cambiar
            </Boton>
          )}
        </div>
        <Opciones
          etiqueta="Tipo de ausencia"
          opciones={TIPOS}
          valor={tipo}
          alElegir={(v) => {
            if (v === tipo) return;
            setTipo(v as TipoAusencia);
            if (vacacionesDeResidente(persona, v as TipoAusencia)) setFechas(periodoCompleto);
          }}
        />
        <div className="ca-calc">
          <Extremos
            desde={desde}
            hasta={hasta}
            activo={fechas.activo}
            alActivar={(activo) => setFechas((f) => ({ ...f, activo }))}
          />
          <MesChico
            mes={fechas.mes}
            alCambiarMes={(mes) => setFechas((f) => ({ ...f, mes }))}
            leido={leido}
            desde={desde}
            hasta={hasta}
            conSinVacaciones={porHabiles}
            marca={(d) => {
              if (!residente)
                return cirugiasPorOperar(leido, persona.id, { desde: d, hasta: d }).length
                  ? "punto"
                  : null;
              const g = leido.guardias.get(d);
              return g && [...g.cubren, ...g.faltan].some((r) => r.id === persona.id)
                ? (g.guardia?.nombre ?? null)
                : null;
            }}
            alElegir={tocarDia}
          />
          {porHabiles ? (
            <div className="ca-pasos">
              <span aria-live="polite">
                {habiles} {habiles === 1 ? "día hábil" : "días hábiles"}
              </span>
              <div>
                <button
                  type="button"
                  aria-label="Un día menos"
                  disabled={habiles < 2}
                  onClick={() => moverFin(-1)}
                >
                  −
                </button>
                <button type="button" aria-label="Un día más" onClick={() => moverFin(1)}>
                  +
                </button>
              </div>
            </div>
          ) : null}
        </div>
        {encima ? (
          <Nota tono="naranja" icono="atencion">
            Ya está ausente {textoDelAl(encima.desde, encima.hasta)}
          </Nota>
        ) : null}
        {periodo > PERIODOS_BASE_AL_ANIO ? (
          <Nota tono="naranja" icono="atencion">
            Sería su {ordinal(periodo)} periodo de {desde.slice(0, 4)}; el máximo es{" "}
            {PERIODOS_BASE_AL_ANIO}
          </Nota>
        ) : null}
        {sinVacaciones ? (
          <Nota tono="naranja" icono="candado">
            Son fechas sin vacaciones{sinVacaciones.motivo ? `: ${sinVacaciones.motivo}` : ""}
          </Nota>
        ) : null}
        {residente ? (
          <Grupo
            titulo={
              suyas.length
                ? `${textoGuardias(suyas.length)} en esas fechas`
                : listo
                  ? "Sin guardias en esas fechas"
                  : "Guardias"
            }
          >
            {suyas.length ? (
              <ul role="list" className="ca-lista">
                {suyas.map((dia) => (
                  <GuardiaEnFechas
                    key={dia}
                    dia={dia}
                    b={b}
                    leido={lecturas.leido}
                    personas={personas}
                    eligiendo={eligeGuardia === dia}
                    alElegir={() => setEligeGuardia(dia)}
                    alCubrir={() => alternarCubre(dia)}
                    alPoner={(id) => elegirSuplenteDeGuardia(dia, id)}
                  />
                ))}
              </ul>
            ) : null}
            {porHabiles
              ? guardiasPegadas(leido, b).map((d) => (
                  <p key={d} className="ca-leve">
                    {mayuscula(conDia(d))} cubre su guardia
                  </p>
                ))
              : null}
          </Grupo>
        ) : para ? (
          <Grupo titulo="Suplente, consulta y quirófano">
            <Opciones
              etiqueta="Suplente"
              opciones={opcionesDeSuplente(para, leido, persona.id, b)}
              valor={suplente ?? ""}
              alElegir={(v) => setSuplente(v || null)}
            />
          </Grupo>
        ) : null}
      </>
    ),
  };
}

function ElegirPersona({
  para,
  texto,
  alElegir,
}: {
  para: ParaCapturar;
  texto: string;
  alElegir: (id: string) => void;
}) {
  const grupos = personasParaElegir(para, texto);
  if (!grupos.some((g) => g.personas.length))
    return <p className="ca-leve">Nadie con ese nombre</p>;
  return grupos.map((g) => {
    const opciones = (
      <Opciones
        etiqueta={g.titulo ?? "Personas"}
        opciones={g.personas.map((p) => ({ valor: p.id, etiqueta: p.nombre }))}
        alElegir={alElegir}
      />
    );
    return g.titulo ? (
      <Grupo key={g.titulo} titulo={g.titulo}>
        {opciones}
      </Grupo>
    ) : (
      <div key="todos">{opciones}</div>
    );
  });
}

/** Una de sus guardias en esas fechas: «La cubre», o poner quien lo supla si falta gente. */
function GuardiaEnFechas({
  dia,
  b,
  leido,
  personas,
  eligiendo,
  alElegir,
  alCubrir,
  alPoner,
}: {
  dia: string;
  b: BorradorAusencia;
  leido: Lecturas["leido"];
  personas: readonly PersonaCaptura[];
  eligiendo: boolean;
  alElegir: () => void;
  alCubrir: () => void;
  alPoner: (residente: string) => void;
}) {
  const g = guardiaCon(leido, personas, dia, b);
  if (!g) return null;
  const estan = g.cubren.length + (g.suplente ? 1 : 0);
  return (
    <li>
      <div className="ca-g-ren">
        <span>
          <b>
            {mayuscula(conDia(dia))} · guardia {g.guardia.nombre}
          </b>
          <small className={g.corta ? "naranja" : undefined}>
            {textoCorta(g, leido.reglas) || `Quedan ${estan}`}
            {g.suplente ? ` · suple ${g.suplente.nombre}` : ""}
          </small>
        </span>
        <button
          type="button"
          className="ca-tog"
          aria-pressed={b.cubre.includes(dia)}
          onClick={alCubrir}
        >
          La cubre
        </button>
        {eligiendo ? (
          <div className="ancho">
            <Opciones
              etiqueta={`Suplente de guardia, ${conDia(dia)}`}
              opciones={candidatosDeGuardia(leido, personas, dia, b).map((p) => ({
                valor: p.id,
                etiqueta: p.nombre,
                nota: p.nota,
              }))}
              alElegir={alPoner}
            />
          </div>
        ) : g.corta || g.suplente ? (
          <div className="ancho">
            <Boton variante="secundario" tamano="compacto" onClick={alElegir}>
              {g.suplente ? "Cambiar" : "Poner"} suplente de guardia
            </Boton>
          </div>
        ) : null}
      </div>
    </li>
  );
}
