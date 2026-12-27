"use client";

import { useEffect, useState, useSyncExternalStore, type ReactNode } from "react";
import {
  Aviso,
  Boton,
  ControlSegmentado,
  EstadoVacio,
  FilaLista,
  Hoja,
  Insignia,
  Lista,
  Pantalla,
  useVisto,
  useZona,
} from "@/componentes/ui";
import { diaYMes, horaDe } from "@/lib/acceso/cuando";
import {
  aQueViene,
  filtroDe,
  FILTROS,
  MOTIVOS,
  resumenDeTurnos,
  telefonoLegible,
  type Atencion as DatosDeAtencion,
  type Caso,
  type EnlaceDeLaTele,
  type Filtro,
  type PasoDelTurno,
  type EnlaceDelPaciente,
  type TurnoAfuera,
} from "@/lib/dominio/atencion";
import { useCambios } from "../../jefatura/_componentes/useCambios";
import { darPasoDelTurno, llamarTurno } from "./acciones";
import { AgregarTurno } from "./AgregarTurno";
import { Contestar } from "./Contestar";
import type { AnuncioAbierto } from "./EditarAnuncio";
import { HorarioDeTurnos } from "./HorarioDeTurnos";
import { ParteTele } from "./ParteTele";
import { ParteTextos } from "./ParteTextos";

const SIN_DATOS = {};
const PARTES = [
  { valor: "pacientes", etiqueta: "Pacientes" },
  { valor: "textos", etiqueta: "Textos" },
  { valor: "tele", etiqueta: "Tele" },
];

/** Los que están afuera, por orden de turno: el jefe llama al que sigue de un toque, o a otro desde su caso. */
export function Atencion({
  atencion,
  tele,
  paciente,
}: {
  atencion: DatosDeAtencion;
  tele: EnlaceDeLaTele | null;
  paciente: EnlaceDelPaciente | null;
}) {
  const [parte, setParte] = useState("pacientes");
  const [hoja, setHoja] = useState<"agregar" | "horario" | null>(null);
  const [elegido, setElegido] = useState<string | null>(null);
  const [filtro, setFiltro] = useState<Filtro>("todos");
  const [contesta, setContesta] = useState<Caso | null>(null);
  const [anuncio, setAnuncio] = useState<AnuncioAbierto | null>(null);
  const cambios = useCambios();
  const { guardar: guardarCambio, ocupado, avisos } = cambios;
  const { clave, soltarClave } = useVisto("pasar", SIN_DATOS);

  const ancha = usePantallaAncha();
  const zona = useZona();

  const { turnos, casa } = atencion;
  const conUsted = turnos.find((t) => t.llamado) ?? null;
  const esperan = turnos.length - (conUsted ? 1 : 0);
  const afuera = conUsted ? [conUsted, ...turnos.filter((t) => t !== conUsted)] : turnos;
  const pasa = (x: { motivo: Caso["motivo"] }) =>
    filtro === "todos" || filtroDe(x.motivo) === filtro;
  const [afueraVisibles, casaVisibles] = [afuera.filter(pasa), casa.filter(pasa)];
  // Lo que se tocó: alguien de afuera, o quien escribió desde su casa. Sin tocar nada, quien está con el jefe.
  const deTurno = (t: TurnoAfuera): Abierto => ({ id: t.id, turno: t, caso: t.caso });
  const abiertos = [
    ...turnos.map(deTurno),
    ...casa.map((c) => ({ id: c.id, turno: null, caso: c })),
  ];
  const tocado = abiertos.find((a) => a.id === elegido) ?? null;
  const abierto = tocado ?? (conUsted ? deTurno(conUsted) : null);
  const ficha = (a: Abierto) => (
    <Ficha
      abierto={a}
      ocupado={ocupado}
      alPasar={() => pasar(a.id)}
      alContestar={() => setContesta(a.caso)}
    />
  );

  function pasar(turno: string | null) {
    const visto = conUsted?.id ?? null;
    guardarCambio(
      async () => {
        const r = await llamarTurno(turno, visto, clave([turno, visto]));
        // Contestó: volver a tocar es otro paso, aunque se mande lo mismo.
        soltarClave();
        return r;
      },
      () => (setElegido(null), null),
    );
  }

  function dar(turno: string, paso: PasoDelTurno) {
    guardarCambio(
      async () => {
        const r = await darPasoDelTurno(turno, paso, clave([turno, paso]));
        soltarClave();
        return r;
      },
      () => (paso === "termino" && setElegido(null), null),
    );
  }

  return (
    <Pantalla titulo="Atención a pacientes" ancho="amplio" compactoEscritorio>
      <div className="flex flex-col gap-4 pb-8">
        <div className="flex flex-wrap items-center gap-2">
          {parte === "pacientes" ? (
            <>
              <Boton
                variante="gris"
                tamano="compacto"
                icono="engrane"
                onClick={() => setHoja("horario")}
              >
                {resumenDeTurnos(atencion)}
              </Boton>
              <Boton
                variante="tintado"
                tamano="compacto"
                icono="mas"
                onClick={() => setHoja("agregar")}
              >
                Agregar turno
              </Boton>
            </>
          ) : parte === "tele" ? (
            <Boton
              variante="tintado"
              tamano="compacto"
              icono="mas"
              onClick={() => setAnuncio({ id: crypto.randomUUID(), era: null })}
            >
              Nuevo anuncio
            </Boton>
          ) : null}
          <ControlSegmentado
            etiqueta="Parte"
            opciones={PARTES}
            valor={parte}
            alCambiar={setParte}
          />
        </div>
        {avisos}
        {conUsted ? (
          <SiguesAqui
            key={conUsted.entro ?? conUsted.id}
            turno={conUsted}
            minutos={atencion.avisoMin}
          />
        ) : null}
        {parte === "tele" ? (
          <ParteTele
            atencion={atencion}
            tele={tele}
            paciente={paciente}
            cambios={cambios}
            anuncio={anuncio}
            setAnuncio={setAnuncio}
          />
        ) : parte === "textos" ? (
          <ParteTextos guardados={atencion.textos} cambios={cambios} />
        ) : abiertos.length === 0 ? (
          <EstadoVacio
            icono="personas"
            titulo="Nadie por atender"
            descripcion="Quien tenga turno hoy sale aquí, por orden de llegada."
          />
        ) : (
          <>
            <Filtros casos={[...turnos, ...casa]} valor={filtro} alCambiar={setFiltro} />
            <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]">
              <div className="flex min-w-0 flex-col gap-4">
                {turnos.length ? (
                  <Mando
                    llamado={conUsted}
                    hayQuienEspere={esperan > 0}
                    ocupado={ocupado}
                    alLlamar={() => pasar(null)}
                    alDar={(paso) => dar(conUsted!.id, paso)}
                  />
                ) : null}
                {afueraVisibles.length ? (
                  <Lista titulo="Afuera, por turno">
                    {afueraVisibles.map((t) => (
                      <Fila
                        key={t.id}
                        turno={t}
                        elegido={abierto?.id === t.id}
                        alTocar={() => setElegido(t.id)}
                      />
                    ))}
                  </Lista>
                ) : null}
                {casaVisibles.length ? (
                  <Lista titulo="Escribieron desde su casa">
                    {casaVisibles.map((c) => (
                      <FilaLista
                        key={c.id}
                        titulo={c.nombre}
                        detalle={`${aQueViene(c.motivo, c)} · ${diaYMes(c.escrito, zona)}`}
                        seleccionada={abierto?.id === c.id}
                        onClick={() => setElegido(c.id)}
                      />
                    ))}
                  </Lista>
                ) : null}
                {afueraVisibles.length + casaVisibles.length === 0 ? (
                  <p className="py-6 text-center text-cuerpo text-texto-secundario">
                    Nadie por atender
                  </p>
                ) : null}
              </div>
              {abierto ? (
                <section
                  aria-label={tituloDe(abierto)}
                  className="esquina-continua rounded-grupo bg-superficie p-5 max-lg:hidden"
                >
                  {ficha(abierto)}
                </section>
              ) : null}
            </div>
          </>
        )}
      </div>

      {/* En el teléfono y la tableta, el caso sube desde abajo. */}
      <Hoja
        abierto={tocado !== null && !ancha}
        alCerrar={() => setElegido(null)}
        titulo={tocado ? tituloDe(tocado) : ""}
        justa
      >
        {tocado && !ancha ? ficha(tocado) : null}
      </Hoja>
      <Contestar
        caso={contesta}
        alCerrar={() => setContesta(null)}
        guardadas={atencion.respuestas}
        cambios={cambios}
      />
      <AgregarTurno abierto={hoja === "agregar"} alCerrar={() => setHoja(null)} cambios={cambios} />
      <HorarioDeTurnos
        abierto={hoja === "horario"}
        alCerrar={() => setHoja(null)}
        atencion={atencion}
        cambios={cambios}
      />
    </Pantalla>
  );
}

/** Lo que sigue: llamar, «Ya entró» y «Terminó». Si quien se llamó no llega, se llama al siguiente. */
function Mando({
  llamado,
  hayQuienEspere,
  ocupado,
  alLlamar,
  alDar,
}: {
  llamado: TurnoAfuera | null;
  hayQuienEspere: boolean;
  ocupado: boolean;
  alLlamar: () => void;
  alDar: (paso: PasoDelTurno) => void;
}) {
  const siguiente = (variante: "primario" | "gris") => (
    <Boton
      variante={variante}
      tamano="grande"
      ancho="completo"
      iconoFinal="chevron-derecha"
      cargando={ocupado}
      disabled={!hayQuienEspere}
      onClick={alLlamar}
    >
      Siguiente paciente
    </Boton>
  );
  if (!llamado) return siguiente("primario");
  return (
    <div className="flex flex-col gap-2">
      <Boton
        tamano="grande"
        ancho="completo"
        cargando={ocupado}
        onClick={() => alDar(llamado.entro ? "termino" : "entro")}
      >
        {llamado.entro ? "Terminó" : "Ya entró"}
      </Boton>
      {llamado.entro ? null : siguiente("gris")}
      <p className="px-1 text-pie text-texto-secundario">
        {llamado.entro
          ? "Al terminar, la tele queda libre hasta que llames al siguiente."
          : hayQuienEspere
            ? "Si no llega, llama al siguiente: este turno queda como «No llegó»."
            : "No hay nadie más en espera."}
      </p>
    </div>
  );
}

const ANCHA = "(min-width: 1024px)";
const alCambiarAncho = (avisar: () => void) => {
  const mq = window.matchMedia(ANCHA);
  mq.addEventListener("change", avisar);
  return () => mq.removeEventListener("change", avisar);
};
/** ¿Caben la lista y el caso lado a lado? En el servidor, sí: así ninguna hoja sale antes de tiempo. */
const usePantallaAncha = () =>
  useSyncExternalStore(
    alCambiarAncho,
    () => window.matchMedia(ANCHA).matches,
    () => true,
  );

/** A qué vienen, con cuántos hay de cada cosa. */
function Filtros({
  casos,
  valor,
  alCambiar,
}: {
  casos: { motivo: Caso["motivo"] }[];
  valor: Filtro;
  alCambiar: (f: Filtro) => void;
}) {
  const cuantos = (f: Filtro) =>
    f === "todos" ? casos.length : casos.filter((c) => filtroDe(c.motivo) === f).length;
  return (
    <div
      role="group"
      aria-label="Motivo"
      className="flex gap-2 overflow-x-auto [scrollbar-width:none] max-sm:-mr-4 max-sm:pr-4"
    >
      {[{ valor: "todos" as const, etiqueta: "Todos" }, ...FILTROS].map((f) => (
        <Boton
          key={f.valor}
          variante={valor === f.valor ? "primario" : "gris"}
          tamano="compacto"
          className="shrink-0"
          aria-pressed={valor === f.valor}
          onClick={() => alCambiar(f.valor)}
        >
          {`${f.etiqueta} ${cuantos(f.valor)}`}
        </Boton>
      ))}
    </div>
  );
}

const llego = (t: TurnoAfuera, zona: string) => `llegó ${horaDe(t.tomado, zona)}`;

function Fila({
  turno: t,
  elegido,
  alTocar,
}: {
  turno: TurnoAfuera;
  elegido: boolean;
  alTocar: () => void;
}) {
  const zona = useZona();
  return (
    <FilaLista
      inicio={
        <b className="min-w-8 text-center text-titulo-3 font-semibold tabular-nums">{t.numero}</b>
      }
      titulo={t.nombre}
      detalle={`${aQueViene(t.motivo, t.caso)} · ${llego(t, zona)}${t.fueraDeCupo ? " · fuera de cupo" : ""}`}
      accesorio={
        t.llamado ? (
          <Insignia tono="acento">{t.entro ? "En atención" : "Lo llamaste"}</Insignia>
        ) : undefined
      }
      seleccionada={elegido}
      onClick={alTocar}
    />
  );
}

/** Lo que se está viendo. Sin turno, escribió desde su casa; sin caso, el turno se lo dio el jefe. */
interface Abierto {
  id: string;
  turno: TurnoAfuera | null;
  caso: Caso | null;
}
const tituloDe = ({ turno }: Abierto) =>
  turno ? `Turno ${turno.numero}` : "Escribió desde su casa";

/** Quién es, a qué viene y cómo localizarlo. Que pase alguien aunque no siga se decide aquí. */
function Ficha({
  abierto: { turno: t, caso: c },
  ocupado,
  alPasar,
  alContestar,
}: {
  abierto: Abierto;
  ocupado: boolean;
  alPasar: () => void;
  alContestar: () => void;
}) {
  const zona = useZona();
  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center gap-4">
        {t ? (
          <b className="text-[3rem] leading-none font-bold tracking-tight text-acento tabular-nums">
            {t.numero}
          </b>
        ) : null}
        <div className="min-w-0">
          <h2 className="text-titulo-2 font-bold [overflow-wrap:anywhere]">
            {t?.nombre ?? c?.nombre}
          </h2>
          {c ? (
            <p className="text-subencabezado text-texto-secundario tabular-nums">{c.afiliacion}</p>
          ) : null}
        </div>
      </div>
      <div className="flex flex-wrap gap-2">
        <Insignia tono="acento">{aQueViene((t ?? c)!.motivo, c)}</Insignia>
        {t ? <Insignia>{llego(t, zona).replace("ll", "Ll")}</Insignia> : null}
        {t?.fueraDeCupo ? <Insignia tono="naranja">Fuera de cupo</Insignia> : null}
      </div>
      {c ? <Detalle caso={c} /> : null}
      {t?.llamado && !c ? null : (
        <div className="grid grid-cols-[repeat(auto-fit,minmax(9rem,1fr))] gap-2">
          {t && !t.llamado ? (
            <Boton variante="tintado" cargando={ocupado} onClick={alPasar}>
              Que pase
            </Boton>
          ) : null}
          {c ? (
            <Boton variante={t ? "gris" : "tintado"} onClick={alContestar}>
              Contestar
            </Boton>
          ) : null}
        </div>
      )}
    </div>
  );
}

/** Lo que escribió, su contacto y lo que ya se había acordado. */
function Detalle({ caso: c }: { caso: Caso }) {
  const zona = useZona();
  return (
    <>
      {c.texto ? (
        <blockquote className="rounded-md bg-relleno px-3.5 py-3 text-subencabezado whitespace-pre-line [overflow-wrap:anywhere]">
          {c.texto}
        </blockquote>
      ) : null}
      <dl className="grid gap-2">
        {c.medico ? <Dato nombre="Su médico">{c.medico}</Dato> : null}
        <Dato nombre="Teléfono">
          {c.telefono ? (
            <a href={`tel:${c.telefono}`} className="text-acento">
              {telefonoLegible(c.telefono)}
            </a>
          ) : (
            "No lo ha dejado"
          )}
          {c.telefonoAntes ? (
            <small className="block text-pie font-normal text-texto-secundario">
              {`Cambió su teléfono. Antes: ${telefonoLegible(c.telefonoAntes)}`}
            </small>
          ) : null}
        </Dato>
        {c.correo ? <Dato nombre="Correo">{c.correo}</Dato> : null}
      </dl>
      {c.antes.length ? (
        <section>
          <h3 className="text-encabezado font-semibold">Antes</h3>
          <ul className="divide-y divide-separador">
            {c.antes.map((a) => (
              <li key={a.en} className="py-2 text-subencabezado [overflow-wrap:anywhere]">
                <small className="block text-pie text-texto-secundario">
                  {`${diaYMes(a.en, zona)} · ${MOTIVOS[a.motivo]}`}
                </small>
                {a.acuerdo ?? "Habló con usted."}
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </>
  );
}

const Dato = ({ nombre, children }: { nombre: string; children: ReactNode }) => (
  <div className="rounded-md bg-relleno px-3.5 py-2.5">
    <dt className="text-pie text-texto-secundario">{nombre}</dt>
    <dd className="text-cuerpo font-semibold tabular-nums [overflow-wrap:anywhere]">{children}</dd>
  </div>
);

/** Con el mismo paciente desde hace rato: lo pregunta sin sonido, y otra vez después del mismo rato. */
function SiguesAqui({ turno, minutos }: { turno: TurnoAfuera; minutos: number }) {
  const [desde, setDesde] = useState(() => Date.parse(turno.entro ?? turno.llamado ?? ""));
  const [toca, setToca] = useState(false);
  useEffect(() => {
    const reloj = window.setTimeout(
      () => setToca(true),
      Math.max(0, desde + minutos * 60_000 - Date.now()),
    );
    return () => window.clearTimeout(reloj);
  }, [desde, minutos]);
  if (!toca) return null;
  return (
    <Aviso
      tono="atencion"
      titulo="¿Sigues aquí?"
      anunciar="cortes"
      accion={
        <Boton
          variante="tintado"
          tamano="compacto"
          onClick={() => {
            setToca(false);
            setDesde(Date.now());
          }}
        >
          Sigo aquí
        </Boton>
      }
    >
      {turno.entro
        ? `${turno.nombre} pasó hace más de ${minutos} minutos.`
        : `Llamaste a ${turno.nombre} hace más de ${minutos} minutos.`}
    </Aviso>
  );
}
