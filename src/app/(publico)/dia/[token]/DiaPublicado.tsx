import type { ReactNode } from "react";
import { Icono } from "@/componentes/ui/Icono";
import {
  camaPublica,
  cambiosPublicos,
  cirugiasDe,
  etiquetaDia,
  filtroPosible,
  lasQueVan,
  opcionesPublicas,
  rangoPublico,
  salasPublicas,
  SIN_FILTRO,
  type DiaPublico,
  type FilaPublica,
  type FiltroPublico,
  type ProgramacionPublicada,
  type SalaPublica,
} from "@/lib/dominio/quirofano/mesa/enlace-dia";
import { contar, diaLargo, momentoOficial } from "@/lib/dominio/quirofano/mesa/oficial";
import { RUTA_ADELANTO } from "./adelanto";

/** Lo que se eligió: el día y sus filtros. */
export interface Vista {
  /** null: el primero. */
  fecha: string | null;
  filtro: FiltroPublico;
}
export const INICIO: Vista = { fecha: null, filtro: SIN_FILTRO };

export const MARCA: Record<
  "nueva" | "cambio" | "quitada",
  { texto: string; icono: ReactNode; tono: string }
> = {
  cambio: {
    texto: "CAMBIÓ",
    icono: (
      <svg viewBox="0 0 24 24" width={13} height={13} aria-hidden="true">
        <path d="M12 3l9 9-9 9-9-9z" fill="none" stroke="currentColor" strokeWidth={2} />
      </svg>
    ),
    tono: "naranja",
  },
  nueva: { texto: "NUEVA", icono: <Icono nombre="mas" tamano={13} />, tono: "azul" },
  quitada: { texto: "YA NO VA", icono: <Icono nombre="cruz" tamano={13} />, tono: "rojo" },
};
/** Un nombre de sala largo va en letra más chica. */
export const esLarga = (sala: string) => (sala.length > 14 ? "" : undefined);

export const elDia = (datos: ProgramacionPublicada, fecha: string | null): DiaPublico | undefined =>
  datos.dias.find((d) => d.fecha === fecha) ?? datos.dias[0];

/** Con la misma dirección, el navegador no lo vuelve a pedir: ni al imprimir. */
export function Logo({ datos, token }: { datos: ProgramacionPublicada; token: string }) {
  if (!datos.logo) return null;
  return (
    // eslint-disable-next-line @next/next/no-img-element -- va con su token y sin caché: nada que optimizar
    <img
      className="dp-logo"
      src={`${RUTA_ADELANTO}${token}/logo`}
      alt="Logo del hospital"
      decoding="sync"
    />
  );
}

/**
 * La programación como en la maqueta: desde 768 de ancho, una tabla con la sala, el turno y su horario a la
 * izquierda; en el teléfono, una tarjeta por sala. Sin estado propio: la dibujan igual el servidor (el
 * adelanto) y la pantalla. Van las dos formas y los estilos enseñan una: el servidor no sabe el ancho.
 */
export function DiaPublicado({
  datos,
  token,
  vista,
  aviso,
  alCambiar = () => undefined,
  alImprimir,
}: {
  datos: ProgramacionPublicada;
  token: string;
  vista: Vista;
  /** Lo que acaba de salir mientras se miraba. */
  aviso?: ReactNode;
  alCambiar?: (vista: Vista) => void;
  alImprimir?: (fechas: string[]) => void;
}) {
  const { dias } = datos;
  const d = elDia(datos, vista.fecha);
  const fechas = dias.map((x) => x.fecha);
  return (
    <article data-programacion-del-dia="" data-logo={datos.logo ? "" : undefined}>
      <header className="dp-cab">
        <div className="dp-ancho">
          <div className="dp-tit">
            <Logo datos={datos} token={token} />
            <p className="dp-hos">{datos.hospital}</p>
            <h1>
              <span>Programación quirúrgica</span> <span>{rangoPublico(fechas)}</span>
            </h1>
            {d ? <Imprimir dia={d} fechas={fechas} alImprimir={alImprimir} /> : null}
          </div>
          {dias.length > 1 ? (
            <div className="dp-dias" role="group" aria-label="Día">
              {dias.map((x) => {
                const e = etiquetaDia(x.fecha, datos.hoy);
                return (
                  <button
                    key={x.fecha}
                    type="button"
                    data-fecha={x.fecha}
                    aria-pressed={x === d}
                    onClick={() => alCambiar({ fecha: x.fecha, filtro: SIN_FILTRO })}
                  >
                    <small>{e.cual}</small>
                    <b>{e.dia}</b>
                  </button>
                );
              })}
            </div>
          ) : null}
        </div>
      </header>
      {d ? (
        <UnDia
          d={d}
          datos={datos}
          filtro={filtroPosible(d, vista.filtro)}
          aviso={aviso}
          alFiltrar={(filtro) => alCambiar({ fecha: d.fecha, filtro })}
        />
      ) : (
        <div className="dp-ancho dp-cpo">
          <Nada titulo="Todavía no hay programación liberada">
            En cuanto se libere, aparece aquí sola. Guarda esta dirección: siempre es la misma.
          </Nada>
        </div>
      )}
    </article>
  );
}

function Imprimir({
  dia,
  fechas,
  alImprimir,
}: {
  dia: DiaPublico;
  fechas: string[];
  alImprimir?: (fechas: string[]) => void;
}) {
  const boton = (
    <>
      <Icono nombre="imprimir" tamano={20} />
      Imprimir
    </>
  );
  if (fechas.length === 1)
    return (
      <button
        type="button"
        className="dp-boton dp-imp"
        data-imprimir="dia"
        onClick={() => alImprimir?.(fechas)}
      >
        {boton}
      </button>
    );
  const elegir = (e: React.MouseEvent<HTMLElement>, cuales: string[]) => {
    e.currentTarget.closest("details")?.removeAttribute("open");
    alImprimir?.(cuales);
  };
  return (
    <details className="dp-imp">
      <summary className="dp-boton">{boton}</summary>
      <div>
        <button type="button" data-imprimir="dia" onClick={(e) => elegir(e, [dia.fecha])}>
          Solo este día
          <small>{diaLargo(dia.fecha)}</small>
        </button>
        <button type="button" data-imprimir="todo" onClick={(e) => elegir(e, fechas)}>
          Los {fechas.length} días
          <small>{rangoPublico(fechas).replace("del", "Del")}</small>
        </button>
      </div>
    </details>
  );
}

function UnDia({
  d,
  datos,
  filtro,
  aviso,
  alFiltrar,
}: {
  d: DiaPublico;
  datos: ProgramacionPublicada;
  filtro: FiltroPublico;
  aviso: ReactNode;
  alFiltrar: (f: FiltroPublico) => void;
}) {
  const salas = salasPublicas(d, filtro);
  const opciones = opcionesPublicas(d);
  const cambios = cambiosPublicos(d);
  const van = lasQueVan(d.filas).length;
  return (
    <section className="dp-ancho dp-cpo" data-dia-publico={d.fecha} aria-label={diaLargo(d.fecha)}>
      <div className="dp-nuevo" role="status">
        {aviso}
      </div>
      {d.porLiberar ? (
        <div className="dp-av" data-por-liberar="">
          <Icono nombre="reloj" tamano={22} />
          <p>
            <b>Hay cambios que aún no se liberan</b>
            Esta es la última versión liberada. Se actualiza sola cuando salga la siguiente.
          </p>
        </div>
      ) : null}
      {cambios ? (
        <div className="dp-av" data-cambios-version={d.version}>
          <Icono nombre="lapiz" tamano={22} />
          <p>
            <b>{cambios.titulo}</b>
            {cambios.detalle}
          </p>
          <button
            type="button"
            className="dp-boton"
            data-solo-cambios=""
            onClick={() => alFiltrar({ ...filtro, soloCambios: !filtro.soloCambios })}
          >
            {filtro.soloCambios ? "Ver todas" : "Ver solo los cambios"}
          </button>
        </div>
      ) : null}
      <div className="dp-dia">
        <div>
          <h2>{diaLargo(d.fecha)}</h2>
          <p>
            {[d.festivo, van ? contar(van, "cirugía") : null].map((x) => (x ? `${x} · ` : null))}
            <b>Versión {d.version}</b> · liberada {momentoOficial(d.liberadaEn, datos.zona)}
          </p>
        </div>
        {d.filas.length > 1 ? (
          <div className="dp-fil">
            <Elegir
              que="sala"
              titulo="Sala: todas"
              valor={filtro.sala}
              opciones={opciones.salas}
              alElegir={(sala) => alFiltrar({ ...filtro, sala })}
            />
            <Elegir
              que="servicio"
              titulo="Servicio: todos"
              valor={filtro.servicio}
              opciones={opciones.servicios}
              alElegir={(servicio) => alFiltrar({ ...filtro, servicio })}
            />
          </div>
        ) : null}
      </div>
      {salas.length ? (
        <>
          <Tabla d={d} salas={salas} />
          <Tarjetas salas={salas} />
        </>
      ) : d.filas.length ? (
        <Nada titulo="Nada con ese filtro" />
      ) : (
        <Nada titulo="Sin cirugías programadas">
          {diaLargo(d.fecha).replace(/^./, (x) => `El ${x.toLowerCase()}`)} ya está liberado y no
          tiene cirugías.
        </Nada>
      )}
      <p className="dp-fin">
        {datos.fijo
          ? "Solo lectura. Aquí siempre está lo último liberado."
          : "Solo lectura. Este enlace termina con estos días. Pide el nuevo a quien te lo compartió: ese ya no cambia."}
      </p>
    </section>
  );
}

function Elegir({
  que,
  titulo,
  valor,
  opciones,
  alElegir,
}: {
  que: "sala" | "servicio";
  titulo: string;
  valor: string | null;
  opciones: string[];
  alElegir: (v: string | null) => void;
}) {
  return (
    <select
      aria-label={que === "sala" ? "Sala" : "Servicio"}
      data-filtro={que}
      value={valor ?? ""}
      onChange={(e) => alElegir(e.target.value || null)}
    >
      <option value="">{titulo}</option>
      {opciones.map((o) => (
        <option key={o}>{o}</option>
      ))}
    </select>
  );
}

export function Marca({ f }: { f: FilaPublica }) {
  if (!f.marca) return null;
  const m = MARCA[f.marca.tipo];
  return (
    <span className="dp-mk">
      <b data-tono={m.tono}>
        {m.icono}
        {m.texto}
      </b>
      {f.marca.antes ? <span>Antes: {f.marca.antes}</span> : null}
    </span>
  );
}

/** «AISLADO3»: más de lo que cabe en su columna con la letra de siempre. */
export const claveLarga = (cama: string) => (cama.length > 6 ? "" : undefined);
/** `conTitulo`: donde no hay columna que diga «Cama». */
export function Cama({ f, conTitulo }: { f: FilaPublica; conTitulo?: boolean }) {
  const { texto, voz } = camaPublica(f.procedencia);
  const visto = conTitulo && texto !== "EXT" ? `Cama ${texto}` : texto;
  if (!voz) return <span data-larga={claveLarga(texto)}>{visto}</span>;
  return (
    <>
      <span aria-hidden="true">{visto}</span>
      <span className="sr-only">{voz}</span>
    </>
  );
}

const quitada = (f: FilaPublica) => (f.marca?.tipo === "quitada" ? "" : undefined);
/** Para no mover lo que se lee al salir otra versión: la misma cirugía en la misma sala. */
const lugarDe = (f: FilaPublica) => [f.sala, f.paciente, f.procedimiento].join("|");
/** Lo que ya no va se tacha también para quien lo escucha. */
const Va = ({ f, children }: { f: FilaPublica; children: ReactNode }) =>
  f.marca?.tipo === "quitada" ? <del>{children}</del> : <>{children}</>;

function Tabla({ d, salas }: { d: DiaPublico; salas: SalaPublica[] }) {
  return (
    <div className="dp-tb">
      <table>
        <caption className="sr-only">{diaLargo(d.fecha)}, por sala y turno</caption>
        <thead>
          <tr>
            <th scope="col" className="dp-c-sala">
              Sala y turno
            </th>
            <th scope="col" className="dp-c-hora">
              Hora
            </th>
            <th scope="col" className="dp-c-pac">
              Paciente
            </th>
            <th scope="col" className="dp-c-cama">
              Cama
            </th>
            <th scope="col">Cirugía</th>
            <th scope="col" className="dp-c-srv dp-x">
              Serv.
            </th>
            <th scope="col" className="dp-c-cir">
              Cirujano<span className="dp-n"> y anestesiólogo</span>
            </th>
            <th scope="col" className="dp-c-ane dp-x">
              Anestesiólogo
            </th>
          </tr>
        </thead>
        {salas.map((s) =>
          s.turnos.map((t, i) => (
            <tbody key={`${s.sala}|${t.titulo}`} data-sala-nueva={i ? undefined : ""}>
              {t.filas.map((f, n) => (
                <Renglones key={n} f={f}>
                  {n ? null : (
                    <th
                      scope="rowgroup"
                      rowSpan={t.filas.length + t.filas.filter((x) => x.marca).length}
                      className="dp-sala"
                    >
                      <div>
                        {/* El nombre se ve una vez; sus demás turnos lo dicen a quien lo escucha. */}
                        <b className={i ? "sr-only" : undefined} data-larga={esLarga(s.sala)}>
                          {s.sala}
                        </b>
                        <span>{t.titulo}</span>
                        {t.horario ? <small>{t.horario}</small> : null}
                      </div>
                    </th>
                  )}
                </Renglones>
              ))}
            </tbody>
          )),
        )}
      </table>
    </div>
  );
}

function Renglones({ f, children }: { f: FilaPublica; children: ReactNode }) {
  return (
    <>
      <tr
        data-lugar={lugarDe(f)}
        data-quitada={quitada(f)}
        data-con-marca={f.marca ? "" : undefined}
      >
        {children}
        <td className="dp-hora">
          <Va f={f}>
            <time>{f.inicio}</time>
            <small>{f.fin}</small>
          </Va>
        </td>
        <td>
          <b className="dp-pac">
            <Va f={f}>{f.paciente ?? "Sin nombre"}</Va>
          </b>
        </td>
        <td className="dp-cama">
          <Cama f={f} />
        </td>
        <td>
          <span className="dp-px">
            <Va f={f}>{f.procedimiento ?? "Sin procedimiento"}</Va>
          </span>
          <span className="dp-n dp-2">{f.servicio}</span>
        </td>
        <td className="dp-x">{f.servicio}</td>
        <td>
          {f.cirujano}
          {f.anestesiologo ? <span className="dp-n dp-2">Anest.: {f.anestesiologo}</span> : null}
        </td>
        <td className="dp-x">{f.anestesiologo}</td>
      </tr>
      {f.marca ? (
        <tr className="dp-tr-mk">
          <td colSpan={5}>
            <Marca f={f} />
          </td>
          {/* Las dos columnas que solo hay en ancho: contadas de más, la tabla angosta se descuadra. */}
          <td colSpan={2} className="dp-x" />
        </tr>
      ) : null}
    </>
  );
}

function Tarjetas({ salas }: { salas: SalaPublica[] }) {
  const cuantas = (s: SalaPublica) => contar(lasQueVan(cirugiasDe(s)).length, "cirugía");
  return (
    <div className="dp-tj">
      {salas.length > 1 ? (
        <nav className="dp-idx" aria-label="Ir a la sala">
          {salas.map((s, i) => (
            <a key={s.sala} href={`#sala-${i + 1}`} data-larga={esLarga(s.sala)} onClick={irA}>
              {s.sala}
              <small>{cuantas(s)}</small>
            </a>
          ))}
        </nav>
      ) : null}
      {salas.map((s, i) => (
        <section key={s.sala} id={`sala-${i + 1}`} className="dp-tar" tabIndex={-1}>
          <header>
            <h3>{s.sala}</h3>
            <span>{cuantas(s)}</span>
          </header>
          {s.turnos.map((t) => (
            <div key={t.titulo}>
              <h4>
                {t.titulo}
                {t.horario ? <span> · {t.horario}</span> : null}
              </h4>
              <ul>
                {t.filas.map((f, n) => (
                  <li key={n} data-lugar={lugarDe(f)} data-quitada={quitada(f)}>
                    <div className="dp-hora">
                      <Va f={f}>
                        <time>{f.inicio}</time>
                        <small>{f.fin}</small>
                      </Va>
                    </div>
                    <div>
                      <Marca f={f} />
                      <b className="dp-pac">
                        <Va f={f}>{f.paciente ?? "Sin nombre"}</Va>
                      </b>
                      <span className="dp-px">
                        <Va f={f}>{f.procedimiento ?? "Sin procedimiento"}</Va>
                      </span>
                      <span className="dp-2">
                        {f.servicio} · <Cama f={f} conTitulo />
                        {f.cirujano ? ` · ${f.cirujano}` : null}
                      </span>
                      {f.anestesiologo ? (
                        <span className="dp-2">Anestesia: {f.anestesiologo}</span>
                      ) : null}
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </section>
      ))}
    </div>
  );
}

/** Sin dejar «#sala-2» en la dirección que la gente guarda. Antes de que cargue el programa, el enlace solo. */
function irA(e: React.MouseEvent<HTMLAnchorElement>) {
  e.preventDefault();
  const sala = document.getElementById(e.currentTarget.hash.slice(1));
  const quieto = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  sala?.scrollIntoView({ behavior: quieto ? "instant" : "smooth", block: "start" });
  sala?.focus({ preventScroll: true });
}

function Nada({ titulo, children }: { titulo: string; children?: ReactNode }) {
  return (
    <div className="dp-nada">
      <Icono nombre="calendario" tamano={44} />
      <h2>{titulo}</h2>
      {children ? <p>{children}</p> : null}
    </div>
  );
}
