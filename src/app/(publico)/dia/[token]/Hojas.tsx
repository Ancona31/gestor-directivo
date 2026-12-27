"use client";

import { useLayoutEffect, useRef, useState } from "react";
import {
  camaPublica,
  cambiosPublicos,
  lasQueVan,
  rangoPublico,
  salasPublicas,
  type DiaPublico,
  type FilaPublica,
  type ProgramacionPublicada,
} from "@/lib/dominio/quirofano/mesa/enlace-dia";
import { repartirEnHojas, type TrozoDeHoja } from "@/lib/dominio/quirofano/mesa/enlace-dia-hojas";
import { contar, diaLargo, momentoOficial } from "@/lib/dominio/quirofano/mesa/oficial";
import { claveLarga, esLarga, Logo, MARCA } from "./DiaPublicado";

const COLUMNAS = ["Hora", "Paciente", "Cama", "Cirugía", "Serv.", "Cirujano", "Anestesiólogo"];

/** Carta horizontal y sin los márgenes del navegador, solo mientras hay hojas. Los trae cada hoja. */
const PAGINA = "@page { size: letter landscape; margin: 0; }";

/**
 * Lo que sale al imprimir: hojas ya armadas, con su encabezado, la tabla por sala y «Hoja 1 de 5». Se miden
 * antes de repartirlas, así ninguna cirugía se parte y no depende de cómo corta cada navegador. Siempre
 * claras, también en oscuro y desde un teléfono. Completas: los filtros de la pantalla no cuentan.
 */
export function Hojas({
  datos,
  token,
  fechas,
}: {
  datos: ProgramacionPublicada;
  token: string;
  fechas: string[];
}) {
  const dias = datos.dias.filter((d) => fechas.includes(d.fecha));
  const [reparto, setReparto] = useState<{ de: unknown; hojas: TrozoDeHoja[][][] } | null>(null);
  const medida = useRef<HTMLDivElement>(null);
  const clave = `${datos.huella}|${fechas.join()}`;
  useLayoutEffect(() => {
    const alto = (e: Element) => e.getBoundingClientRect().height;
    const hojas = [...medida.current!.children].map((caja) => {
      const cuerpo = caja.querySelector(".dp-h-cu")!;
      const salas = [...caja.querySelectorAll("[data-sala]")].map((s) => ({
        nombre: alto(s.querySelector("[data-nombre]")!) + 3,
        turnos: [...s.querySelectorAll(".dp-h-t")].map((t) => ({
          celda: alto(t.children[0].children[0]) + 14,
          filas: [...t.children[1].children].map(alto),
        })),
      }));
      // Un respiro para lo que cada navegador redondea distinto.
      return repartirEnHojas(salas, alto(cuerpo) - alto(cuerpo.children[0]) - 4);
    });
    // Medir es para esto: se reparte antes de que nadie lo vea.
    setReparto({ de: clave, hojas });
  }, [clave]);

  const listas = reparto?.de === clave ? reparto.hojas : null;
  const total = listas?.reduce((n, h) => n + h.length, 0) ?? 0;
  let hoja = 0;
  const titulo = `Programación quirúrgica ${rangoPublico(dias.map((d) => d.fecha))}`;
  return (
    <div className="dp-hojas" data-hojas={total || undefined}>
      <style>{PAGINA}</style>
      {listas ? (
        dias.map((d, i) =>
          listas[i].map((trozos, n) => (
            <Hoja
              key={`${d.fecha}|${n}`}
              d={d}
              datos={datos}
              token={token}
              titulo={titulo}
              pie={`Hoja ${++hoja} de ${total}`}
            >
              {d.filas.length ? <Trozos d={d} trozos={trozos} /> : null}
            </Hoja>
          )),
        )
      ) : (
        <div ref={medida} aria-hidden="true">
          {dias.map((d) => (
            <div key={d.fecha}>
              <Hoja d={d} datos={datos} token={token} titulo={titulo} pie="Hoja 1 de 1">
                <Columnas />
              </Hoja>
              <Completa d={d} />
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function Hoja({
  d,
  datos,
  token,
  titulo,
  pie,
  children,
}: {
  d: DiaPublico;
  datos: ProgramacionPublicada;
  token: string;
  titulo: string;
  pie: string;
  children: React.ReactNode;
}) {
  const cambios = cambiosPublicos(d);
  const van = lasQueVan(d.filas).length;
  return (
    <section className="dp-h" data-hoja={d.fecha}>
      <header className="dp-h-cab">
        <Logo datos={datos} token={token} />
        <div>
          <p>{datos.hospital}</p>
          <h2>{titulo}</h2>
        </div>
        <p className="dp-h-vs">
          <b>Versión {d.version}</b>
          Liberada {momentoOficial(d.liberadaEn, datos.zona)}
        </p>
      </header>
      <p className="dp-h-dia">
        <b>
          {diaLargo(d.fecha)} de {d.fecha.slice(0, 4)}
        </b>
        {[d.festivo, van ? contar(van, "cirugía") : null, cambios?.titulo]
          .filter(Boolean)
          .join(" · ")}
      </p>
      <div className="dp-h-cu">
        {children ?? <p className="dp-h-nada">Sin cirugías programadas</p>}
      </div>
      <footer className="dp-h-pie">
        <span>
          {diaLargo(d.fecha)} · Versión {d.version}
        </span>
        <span>
          {cambios ? `Lo que lleva marco grueso cambió contra la versión ${d.version - 1}` : ""}
        </span>
        <b>{pie}</b>
      </footer>
    </section>
  );
}

const Columnas = () => (
  <div className="dp-h-col">
    <span>Sala y turno</span>
    <div>
      {COLUMNAS.map((c) => (
        <span key={c}>{c}</span>
      ))}
    </div>
  </div>
);

/** El día entero, para medirlo: con las mismas piezas que las hojas. */
function Completa({ d }: { d: DiaPublico }) {
  return salasPublicas(d).map((s) => (
    <div key={s.sala} data-sala="">
      <div className="dp-h-sala">
        <Nombre sala={s.sala} />
      </div>
      {s.turnos.map((t) => (
        <Turno key={t.titulo} t={t} filas={t.filas} />
      ))}
    </div>
  ));
}

function Trozos({ d, trozos }: { d: DiaPublico; trozos: TrozoDeHoja[] }) {
  const salas = salasPublicas(d);
  return (
    <>
      <Columnas />
      {trozos.map((x) => {
        const s = salas[x.sala];
        const t = s.turnos[x.turno];
        return (
          <Turno
            key={`${x.sala}|${x.turno}`}
            sala={x.nombra ? s.sala : undefined}
            sigue={x.sigue}
            t={t}
            filas={t.filas.slice(x.desde, x.hasta)}
          />
        );
      })}
    </>
  );
}

const Nombre = ({ sala, sigue }: { sala: string; sigue?: boolean }) => (
  <b data-nombre="" data-larga={esLarga(sala)}>
    {sala}
    {sigue ? (
      <>
        , <small>continúa</small>
      </>
    ) : null}
  </b>
);

function Turno({
  sala,
  sigue,
  t,
  filas,
}: {
  /** Solo en el primero de la sala en esa hoja. */
  sala?: string;
  sigue?: boolean;
  t: { titulo: string; horario: string | null };
  filas: FilaPublica[];
}) {
  return (
    <div className="dp-h-t" data-sala-nueva={sala ? "" : undefined}>
      <div className="dp-h-sala">
        <div>
          {sala ? <Nombre sala={sala} sigue={sigue} /> : null}
          <span>{t.titulo}</span>
          {t.horario}
        </div>
      </div>
      <div>
        {filas.map((f, i) => (
          <FilaDeHoja key={i} f={f} />
        ))}
      </div>
    </div>
  );
}

function FilaDeHoja({ f }: { f: FilaPublica }) {
  const m = f.marca ? MARCA[f.marca.tipo] : null;
  const cama = camaPublica(f.procedencia).texto;
  return (
    <div className="dp-h-f" data-marca={f.marca?.tipo}>
      {m ? (
        <p>
          <b>{m.texto}</b>
          {f.marca?.antes ? ` Antes: ${f.marca.antes}` : null}
        </p>
      ) : null}
      <div>
        <span>
          <b>{f.inicio}</b>
          <br />
          {f.fin}
        </span>
        <b>{f.paciente ?? "Sin nombre"}</b>
        <span data-larga={claveLarga(cama)}>{cama}</span>
        <span>{f.procedimiento ?? "Sin procedimiento"}</span>
        <span>{f.servicio}</span>
        <span>{f.cirujano}</span>
        <span>{f.anestesiologo}</span>
      </div>
    </div>
  );
}
