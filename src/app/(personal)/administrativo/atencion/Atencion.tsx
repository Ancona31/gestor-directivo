"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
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
import { horaDe } from "@/lib/acceso/cuando";
import {
  MOTIVOS,
  resumenDeTurnos,
  type Atencion as DatosDeAtencion,
  type EnlaceDeLaTele,
  type TurnoAfuera,
} from "@/lib/dominio/atencion";
import { useCambios } from "../../jefatura/_componentes/useCambios";
import { llamarTurno } from "./acciones";
import { AgregarTurno } from "./AgregarTurno";
import { HorarioDeTurnos } from "./HorarioDeTurnos";
import { ParteTele } from "./ParteTele";

const SIN_DATOS = {};
const PARTES = [
  { valor: "pacientes", etiqueta: "Pacientes" },
  { valor: "tele", etiqueta: "Tele" },
];

/** Los que están afuera, por orden de turno: el jefe llama al que sigue de un toque, o a otro desde su caso. */
export function Atencion({
  atencion,
  tele,
}: {
  atencion: DatosDeAtencion;
  tele: EnlaceDeLaTele | null;
}) {
  const [parte, setParte] = useState("pacientes");
  const [hoja, setHoja] = useState<"agregar" | "horario" | null>(null);
  const [elegido, setElegido] = useState<string | null>(null);
  const cambios = useCambios();
  const { guardar: guardarCambio, ocupado, avisos } = cambios;
  const { clave, soltarClave } = useVisto("pasar", SIN_DATOS);

  const ancha = usePantallaAncha();

  const { turnos } = atencion;
  const conUsted = turnos.find((t) => t.llamado) ?? null;
  const esperan = turnos.length - (conUsted ? 1 : 0);
  const afuera = conUsted ? [conUsted, ...turnos.filter((t) => t !== conUsted)] : turnos;
  const tocado = turnos.find((t) => t.id === elegido) ?? null;
  const caso = tocado ?? conUsted;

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
          <SiguesAqui key={conUsted.id} turno={conUsted} minutos={atencion.avisoMin} />
        ) : null}
        {parte === "tele" ? (
          <ParteTele atencion={atencion} tele={tele} cambios={cambios} />
        ) : turnos.length === 0 ? (
          <EstadoVacio
            icono="personas"
            titulo="Nadie por atender"
            descripcion="Quien tenga turno hoy sale aquí, por orden de llegada."
          />
        ) : (
          <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]">
            <div className="flex min-w-0 flex-col gap-4">
              <Boton
                tamano="grande"
                ancho="completo"
                iconoFinal={esperan ? "chevron-derecha" : undefined}
                cargando={ocupado}
                onClick={() => pasar(null)}
              >
                {esperan ? "Siguiente paciente" : "Terminar"}
              </Boton>
              <Lista titulo="Afuera, por turno">
                {afuera.map((t) => (
                  <Fila
                    key={t.id}
                    turno={t}
                    elegido={caso?.id === t.id}
                    alTocar={() => setElegido(t.id)}
                  />
                ))}
              </Lista>
            </div>
            {caso ? (
              <section
                aria-label={`Turno ${caso.numero}`}
                className="esquina-continua rounded-grupo bg-superficie p-5 max-lg:hidden"
              >
                <Caso turno={caso} ocupado={ocupado} alPasar={() => pasar(caso.id)} />
              </section>
            ) : null}
          </div>
        )}
      </div>

      {/* En el teléfono y la tableta, el caso sube desde abajo. */}
      <Hoja
        abierto={tocado !== null && !ancha}
        alCerrar={() => setElegido(null)}
        titulo={tocado ? `Turno ${tocado.numero}` : ""}
        justa
      >
        {tocado ? <Caso turno={tocado} ocupado={ocupado} alPasar={() => pasar(tocado.id)} /> : null}
      </Hoja>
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
      detalle={`${MOTIVOS[t.motivo]} · ${llego(t, zona)}${t.fueraDeCupo ? " · fuera de cupo" : ""}`}
      accesorio={t.llamado ? <Insignia tono="acento">Con usted</Insignia> : undefined}
      seleccionada={elegido}
      onClick={alTocar}
    />
  );
}

/** Lo de un turno. Que pase alguien aunque no siga se decide aquí. */
function Caso({
  turno: t,
  ocupado,
  alPasar,
}: {
  turno: TurnoAfuera;
  ocupado: boolean;
  alPasar: () => void;
}) {
  const zona = useZona();
  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center gap-4">
        <b className="text-[3rem] leading-none font-bold tracking-tight text-acento tabular-nums">
          {t.numero}
        </b>
        <h2 className="min-w-0 text-titulo-2 font-bold [overflow-wrap:anywhere]">{t.nombre}</h2>
      </div>
      <div className="flex flex-wrap gap-2">
        <Insignia tono="acento">{MOTIVOS[t.motivo]}</Insignia>
        <Insignia>{llego(t, zona).replace("ll", "Ll")}</Insignia>
        {t.fueraDeCupo ? <Insignia tono="naranja">Fuera de cupo</Insignia> : null}
      </div>
      {t.llamado ? null : (
        <Boton variante="tintado" ancho="completo" cargando={ocupado} onClick={alPasar}>
          Que pase
        </Boton>
      )}
    </div>
  );
}

/** Con el mismo paciente desde hace rato: lo pregunta sin sonido, y otra vez después del mismo rato. */
function SiguesAqui({ turno, minutos }: { turno: TurnoAfuera; minutos: number }) {
  const [desde, setDesde] = useState(() => Date.parse(turno.llamado ?? ""));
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
      {`${turno.nombre} pasó hace más de ${minutos} minutos.`}
    </Aviso>
  );
}
