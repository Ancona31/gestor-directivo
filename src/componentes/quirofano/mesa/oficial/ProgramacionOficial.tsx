"use client";

import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useState, useTransition } from "react";
import { Boton, ControlSegmentado, Icono, Notificacion } from "@/componentes/ui";
import { EnlaceTransicion } from "@/componentes/ui/navegacion-transicion";
import {
  anestesiologoDeGrupo,
  contar,
  diaLargo,
  diaMes,
  faltantes,
  gruposOficial,
  momentoOficial,
  msHastaLiberar,
  rangoDias,
  semanaDe,
  situacionOficial,
  tiraOficial,
  turnoOficial,
  type DiaOficial,
  type FilaOficial,
  type GrupoOficial,
  type LecturaOficial,
} from "@/lib/dominio/quirofano/mesa/oficial";
import { sumarDias } from "@/lib/dominio/quirofano/dia";
import { noSabemosSi } from "@/lib/dominio/quirofano/mesa/textos";
import type { ResultadoMesa } from "@/lib/dominio/quirofano/mesa/tipos";
import { fallaDeAccionCallada } from "@/lib/navegacion/acciones";
import {
  liberarOficialAccion,
  ponerAnestesiologoAccion,
  ponerProcedenciaAccion,
  sacarVersionOficialAccion,
} from "@/lib/servidor/quirofano/mesa/oficial";
import {
  HojaAnestesiologo,
  HojaCambios,
  HojaFaltan,
  HojaFicha,
  HojaVersiones,
  type DestinoAnestesiologo,
} from "./Detalles";
import { HojaPapel, type PedidoPapel } from "./HojaPapel";
import { HojasEnPantalla } from "./HojasEnPantalla";
import "./oficial.css";

type Detalle =
  | { tipo: "cambios" }
  | { tipo: "versiones" }
  | { tipo: "faltan"; que: string }
  | { tipo: "ficha"; fecha: string; programacionId: string }
  | { tipo: "anestesiologo"; destino: DestinoAnestesiologo };

/**
 * Programación oficial (maqueta aprobada por Ángel el 22-dic): la tira de días con el paquete que se
 * libera hoy resaltado; el día elegido con lo que falta (se señala, no bloquea) y lo que cambió
 * desde que se liberó; las cirugías por sala y turno con su anestesiólogo; y al lado la hoja tal
 * como sale. Un solo botón, el que toca: «Imprimir borrador», «Liberar e imprimir», «Imprimir» o
 * «Sacar versión 2». Solo moderadores (la base manda).
 */
export function ProgramacionOficial({
  lectura: l,
  rutaMesa,
}: {
  lectura: LecturaOficial;
  rutaMesa: string;
}) {
  const router = useRouter();
  const ruta = usePathname();
  const [yendo, iniciar] = useTransition();
  const [sel, setSel] = useState(l.dia);
  const [pedido, setPedido] = useState(l.dia);
  const [vista, setVista] = useState("lista");
  const [detalle, setDetalle] = useState<Detalle | null>(null);
  const [papel, setPapel] = useState<(PedidoPapel & { n: number }) | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [aviso, setAviso] = useState<{ texto: string; mal?: boolean; n: number } | null>(null);
  // Llegó otra semana: manda el día que se pidió.
  if (pedido !== l.dia) {
    setPedido(l.dia);
    setSel(l.dia);
  }

  const dia = l.dias.find((d) => d.fecha === sel) ?? l.dias[0];
  const f = dia.fecha;
  const s = situacionOficial(l, f);
  const faltan = faltantes(s.ambito);
  const total = s.ambito.reduce((n, d) => n + d.filas.length, 0);
  const huella = JSON.stringify([
    dia.versiones[0]?.version ?? 0,
    dia.filas.map((x) => (dia.versiones.length ? [x.anestesiologo, x.procedencia] : x)),
  ]);

  // A las 14:00 el botón cambia solo.
  const refrescar = useCallback(() => iniciar(() => router.refresh()), [router]);
  useEffect(() => {
    if (l.yaEsHora) return;
    const t = window.setTimeout(refrescar, msHastaLiberar(new Date(l.ahora), l.zona));
    return () => window.clearTimeout(t);
  }, [l.yaEsHora, l.ahora, l.zona, refrescar]);

  const avisar = (texto: string, mal = false) =>
    setAviso((a) => ({ texto, mal, n: (a?.n ?? 0) + 1 }));
  const abrirPapel = (p: PedidoPapel) => setPapel((a) => ({ ...p, n: (a?.n ?? 0) + 1 }));
  const irA = (fecha: string) => {
    setDetalle(null);
    // Lo que ya se leyó (la semana del día pedido y el paquete) cambia al toque.
    const leido =
      l.dias.some((d) => d.fecha === fecha) &&
      (semanaDe(l.dia).includes(fecha) || l.paquete.includes(fecha));
    if (leido) {
      setSel(fecha);
      window.history.replaceState(null, "", `${ruta}?dia=${fecha}`);
      return;
    }
    iniciar(() => router.push(`${ruta}?dia=${fecha}`));
  };

  async function correr(accion: () => Promise<ResultadoMesa<object>>): Promise<boolean> {
    if (ocupado) return false;
    setOcupado(true);
    const r = await accion().catch(fallaDeAccionCallada);
    setOcupado(false);
    if (r?.ok) {
      refrescar();
      return true;
    }
    avisar(r?.mensaje ?? noSabemosSi(), true);
    if (r?.codigo === "conflicto" || r?.codigo === "no_existe" || r?.codigo === "regla")
      refrescar();
    return false;
  }

  async function liberar() {
    const dias = s.porLiberar;
    if (!(await correr(() => liberarOficialAccion({ dias })))) return;
    avisar("Liberada");
    abrirPapel({
      titulo: dias.length > 1 ? "Jornada acumulada" : diaLargo(dias[0]),
      dias,
      solo: true,
    });
  }
  async function sacarVersion() {
    const dias = s.conCambios;
    for (const d of dias) {
      const v = d.versiones[0].version;
      if (!(await correr(() => sacarVersionOficialAccion({ dia: d.fecha, version: v })))) return;
    }
    setDetalle(null);
    const v = dias[0].versiones[0].version + 1;
    avisar(dias.length > 1 ? "Versiones nuevas liberadas" : `Versión ${v} liberada`);
    abrirPapel({
      titulo: dias.length > 1 ? "Versiones nuevas" : `${diaLargo(dias[0].fecha)} · Versión ${v}`,
      dias: dias.map((d) => d.fecha),
      solo: true,
    });
  }
  async function ponerNombre(d: DestinoAnestesiologo, nombre: string) {
    const listo = await correr(() =>
      ponerAnestesiologoAccion({
        fecha: d.fecha,
        salaId: d.salaId,
        turno: d.turno,
        programacionId: d.fila?.programacionId ?? null,
        nombre,
      }),
    );
    if (!listo) return;
    setDetalle(null);
    const liberado = l.dias.find((x) => x.fecha === d.fecha)?.versiones.length;
    avisar(liberado ? "Listo. Sale en la siguiente impresión" : "Listo");
  }

  const pedirNombre = (g: GrupoOficial, fila: FilaOficial | null = null, fecha = f) =>
    setDetalle({
      tipo: "anestesiologo",
      destino: {
        fecha,
        salaId: g.salaId,
        sala: g.sala,
        turno: g.turno,
        fila,
        actual: fila ? fila.anestesiologo : (g.filas[0]?.anestesiologo ?? null),
        cirugias: g.filas.length,
      },
    });

  const imprimir = () =>
    abrirPapel({
      titulo: "Imprimir",
      dias: [f],
      elegir: s.enPaquete && s.ambito.length > 1 ? "jornada" : "dia",
    });
  const primera = s.conCambios[0]?.versiones[0]?.version;
  const principal = s.porLiberar.length ? (
    <Boton icono="imprimir" onClick={() => void liberar()} cargando={ocupado} data-liberar="">
      Liberar e imprimir
    </Boton>
  ) : s.conCambios.length ? (
    <Boton
      icono="imprimir"
      onClick={() => void sacarVersion()}
      cargando={ocupado}
      data-sacar-version=""
    >
      {s.conCambios.length > 1 ? "Sacar versiones nuevas" : `Sacar versión ${(primera ?? 1) + 1}`}
    </Boton>
  ) : (
    <Boton
      icono="imprimir"
      variante={s.liberada ? "primario" : "gris"}
      onClick={imprimir}
      data-imprimir={s.liberada ? "liberada" : "borrador"}
    >
      {s.liberada ? "Imprimir" : "Imprimir borrador"}
    </Boton>
  );
  const acciones = (
    <>
      {s.espera ? (
        <span className="po-cuando">
          <Icono nombre="reloj" tamano={15} />
          Se libera hoy a las {l.horaDeLiberar}
        </span>
      ) : null}
      <span className="po-accs">
        {s.porLiberar.length || s.conCambios.length ? (
          <button
            type="button"
            className="po-otra"
            onClick={imprimir}
            aria-label="Imprimir otra cosa"
          >
            <Icono nombre="documento" tamano={20} />
          </button>
        ) : null}
        {principal}
      </span>
    </>
  );

  const ficha =
    detalle?.tipo === "ficha"
      ? l.dias
          .find((d) => d.fecha === detalle.fecha)
          ?.filas.find((x) => x.programacionId === detalle.programacionId)
      : undefined;

  return (
    <div className="po" data-programacion-oficial={f} aria-busy={yendo || undefined}>
      <header className="po-barra">
        <EnlaceTransicion href={rutaMesa} transicion="volver" className="po-atras">
          <Icono nombre="chevron-derecha" tamano={20} className="rotate-180" />
          Mesa
        </EnlaceTransicion>
        <h1>Programación oficial</h1>
        <div className="po-esc">{acciones}</div>
      </header>
      <div className="po-cuerpo">
        <TiraDeDias l={l} sel={f} alElegir={irA} />
        <Resumen
          l={l}
          dia={dia}
          ambito={s.ambito}
          total={total}
          liberada={s.liberada}
          faltan={faltan}
          alFaltan={(que, filas) =>
            setDetalle(
              filas.length === 1
                ? {
                    tipo: "ficha",
                    fecha: filas[0].fecha,
                    programacionId: filas[0].fila.programacionId,
                  }
                : { tipo: "faltan", que },
            )
          }
          alCambios={() => setDetalle({ tipo: "cambios" })}
          alVersiones={() => setDetalle({ tipo: "versiones" })}
        />
        {dia.filas.length ? (
          <div className="po-seg">
            <ControlSegmentado
              etiqueta="Vista"
              anchoCompleto
              valor={vista}
              alCambiar={setVista}
              opciones={[
                { valor: "lista", etiqueta: "Cirugías" },
                { valor: "hoja", etiqueta: "Hoja" },
              ]}
            />
          </div>
        ) : null}
        <div className="po-dos" data-v={dia.filas.length ? vista : "sola"}>
          {dia.filas.length ? (
            <div className="po-col-l">
              {gruposOficial(dia.filas).map((g) => (
                <Grupo
                  key={g.llave}
                  fecha={f}
                  g={g}
                  dia={dia}
                  alAnestesiologo={() => pedirNombre(g)}
                  alFicha={(x) =>
                    setDetalle({ tipo: "ficha", fecha: f, programacionId: x.programacionId })
                  }
                />
              ))}
            </div>
          ) : null}
          <div className="po-col-p">
            <HojasEnPantalla
              fecha={f}
              huella={huella}
              alAmpliar={() => abrirPapel({ titulo: diaLargo(f), dias: [f] })}
            />
          </div>
        </div>
      </div>
      <footer className="po-pie">{acciones}</footer>

      {detalle?.tipo === "cambios" && dia.cambios.length ? (
        <HojaCambios
          dia={dia}
          ocupado={ocupado}
          alSacar={() => void sacarVersion()}
          alCerrar={() => setDetalle(null)}
        />
      ) : null}
      {detalle?.tipo === "versiones" ? (
        <HojaVersiones
          versiones={dia.versiones}
          zona={l.zona}
          alVer={(version) => {
            setDetalle(null);
            abrirPapel({ titulo: `${diaLargo(f)} · Versión ${version}`, dias: [f], version });
          }}
          alCerrar={() => setDetalle(null)}
        />
      ) : null}
      {detalle?.tipo === "faltan" ? (
        <HojaFaltan
          que={detalle.que}
          filas={faltan.find((x) => x.que === detalle.que)?.filas ?? []}
          alVer={(fecha, x) =>
            setDetalle({ tipo: "ficha", fecha, programacionId: x.programacionId })
          }
          alCerrar={() => setDetalle(null)}
        />
      ) : null}
      {detalle?.tipo === "ficha" && ficha ? (
        <HojaFicha
          fecha={detalle.fecha}
          fila={ficha}
          cambio={
            l.dias
              .find((d) => d.fecha === detalle.fecha)
              ?.cambios.find((c) => c.clave === ficha.clave) ?? null
          }
          rutaMesa={rutaMesa}
          ocupado={ocupado}
          alAnestesiologo={() => {
            const g = gruposOficial(
              l.dias.find((d) => d.fecha === detalle.fecha)?.filas ?? [],
            ).find((x) => x.filas.includes(ficha));
            if (g) pedirNombre(g, ficha, detalle.fecha);
          }}
          // «c:» es cirugía de Argus: su cama la sabe Piso.
          alProcedencia={
            ficha.clave.startsWith("c:")
              ? null
              : (procedencia) =>
                  void correr(() =>
                    ponerProcedenciaAccion({ programacionId: ficha.programacionId, procedencia }),
                  )
          }
          alCerrar={() => setDetalle(null)}
        />
      ) : null}
      {detalle?.tipo === "anestesiologo" ? (
        <HojaAnestesiologo
          destino={detalle.destino}
          nombres={l.anestesiologos}
          ocupado={ocupado}
          alPoner={(nombre) => void ponerNombre(detalle.destino, nombre)}
          alCerrar={() => setDetalle(null)}
        />
      ) : null}
      {papel ? <HojaPapel key={`papel-${papel.n}`} pedido={papel} lectura={l} fecha={f} /> : null}
      {aviso ? (
        <Notificacion
          key={`aviso-${aviso.n}`}
          visible
          alCerrar={() => setAviso(null)}
          titulo={aviso.texto}
          icono={aviso.mal ? "atencion" : "exito"}
          tono={aviso.mal ? "naranja" : "verde"}
          duracion={aviso.mal ? 6000 : 3200}
        />
      ) : null}
    </div>
  );
}

/** Siete días: el paquete de hoy resaltado y, abajo de cada uno, cómo va. */
function TiraDeDias({
  l,
  sel,
  alElegir,
}: {
  l: LecturaOficial;
  sel: string;
  alElegir: (fecha: string) => void;
}) {
  return (
    <nav className="po-tira" aria-label="Días">
      <button
        type="button"
        className="po-fl"
        onClick={() => alElegir(sumarDias(sel, -7))}
        aria-label="Semana anterior"
      >
        <Icono nombre="chevron-derecha" tamano={18} className="rotate-180" />
      </button>
      <div className="po-dias">
        {tiraOficial(l, sel).map((fecha) => {
          const d = l.dias.find((x) => x.fecha === fecha);
          const estado = d?.versiones.length
            ? d.cambios.length
              ? "cambios"
              : "liberada"
            : d?.filas.length
              ? "borrador"
              : "nada";
          const [nombre, numero] = diaMes(fecha).split(" ");
          return (
            <button
              key={fecha}
              type="button"
              data-dia={fecha}
              data-paquete={
                l.paquete.includes(fecha)
                  ? fecha === l.paquete[0]
                    ? l.paquete.length === 1
                      ? "solo"
                      : "ini"
                    : fecha === l.paquete.at(-1)
                      ? "fin"
                      : "medio"
                  : undefined
              }
              aria-current={fecha === sel ? "date" : undefined}
              aria-label={`${diaLargo(fecha)}, ${contar(d?.filas.length ?? 0, "cirugía")}, ${
                {
                  liberada: "liberada",
                  cambios: "con cambios",
                  borrador: "borrador",
                  nada: "sin liberar",
                }[estado]
              }${d?.festivo ? `, festivo: ${d.festivo}` : ""}`}
              onClick={() => alElegir(fecha)}
            >
              <small>{nombre}</small>
              <b>{numero}</b>
              <i data-estado={estado}>
                {estado === "liberada" ? (
                  <Icono nombre="cheque" tamano={14} grosor={2.6} />
                ) : estado === "cambios" ? (
                  <Icono nombre="lapiz" tamano={13} />
                ) : null}
              </i>
            </button>
          );
        })}
      </div>
      <button
        type="button"
        className="po-fl"
        onClick={() => alElegir(sumarDias(sel, 7))}
        aria-label="Semana siguiente"
      >
        <Icono nombre="chevron-derecha" tamano={18} />
      </button>
    </nav>
  );
}

function Resumen({
  l,
  dia,
  ambito,
  total,
  liberada,
  faltan,
  alFaltan,
  alCambios,
  alVersiones,
}: {
  l: LecturaOficial;
  dia: DiaOficial;
  ambito: DiaOficial[];
  total: number;
  liberada: boolean;
  faltan: ReturnType<typeof faltantes>;
  alFaltan: (que: string, filas: { fecha: string; fila: FilaOficial }[]) => void;
  alCambios: () => void;
  alVersiones: () => void;
}) {
  const v = dia.versiones[0];
  const festivo = ambito.find((d) => d.festivo);
  const salas = new Set(dia.filas.map((x) => x.salaId)).size;
  const cuando = v ? momentoOficial(v.en, l.zona) : "";
  const deHoy = v ? momentoOficial(l.ahora, l.zona).slice(0, -7) === cuando.slice(0, -7) : false;
  return (
    <section className="po-tarjeta po-res">
      <div className="po-tit">
        <div>
          <h2>{diaLargo(dia.fecha)}</h2>
          <p>
            {dia.festivo ? `Día festivo · ` : ""}
            {dia.filas.length
              ? `${contar(dia.filas.length, "cirugía")} · ${contar(salas, "sala")}`
              : "Sin cirugías"}
          </p>
        </div>
        {v ? (
          <button
            type="button"
            className="po-tag"
            data-tono="verde"
            onClick={alVersiones}
            aria-label={`Versión ${v.version}, liberada ${cuando} por ${v.por}. Ver versiones`}
            data-version-oficial={v.version}
          >
            <Icono nombre="cheque" tamano={13} grosor={2.6} />
            Versión {v.version} · {deHoy ? cuando.slice(-5) : cuando}
          </button>
        ) : (
          <span className="po-tag">Borrador</span>
        )}
      </div>
      {ambito.length > 1 ? (
        <p className="po-paq" data-jornada="">
          <b>Jornada acumulada</b> {rangoDias(ambito.map((d) => d.fecha))} ·{" "}
          {contar(total, "cirugía")}, {liberada ? "liberada" : "se libera junta"}
          {festivo ? `. El ${diaMes(festivo.fecha)} es festivo.` : ""}
        </p>
      ) : null}
      {dia.cambios.length ? (
        <button type="button" className="po-cambio" onClick={alCambios} data-ver-cambios="">
          <Icono nombre="lapiz" tamano={18} />
          <b>{contar(dia.cambios.length, "cambio")} desde que se liberó</b>
          <Icono nombre="chevron-derecha" tamano={16} />
        </button>
      ) : null}
      {total && (faltan.length || !liberada) ? (
        <div className="po-chips">
          {faltan.map((x) => (
            <button
              key={x.que}
              type="button"
              className="po-chip"
              data-tono="naranja"
              data-falta={x.que}
              onClick={() => alFaltan(x.que, x.filas)}
            >
              {x.filas.length} sin {x.que}
            </button>
          ))}
          {faltan.length ? null : (
            <span className="po-chip" data-tono="verde">
              <Icono nombre="cheque" tamano={14} grosor={2.6} />
              Completa
            </span>
          )}
        </div>
      ) : null}
    </section>
  );
}

function Grupo({
  fecha,
  g,
  dia,
  alAnestesiologo,
  alFicha,
}: {
  fecha: string;
  g: GrupoOficial;
  dia: DiaOficial;
  alAnestesiologo: () => void;
  alFicha: (f: FilaOficial) => void;
}) {
  const nombre = anestesiologoDeGrupo(g);
  const parejo = g.filas.every((x) => x.anestesiologo === g.filas[0].anestesiologo);
  return (
    <section className="po-tarjeta po-gr" data-grupo={g.llave}>
      <header>
        <h3>
          {g.sala} · {turnoOficial(fecha, g.turno)}
          {g.propiaDe ? <small>Propia de {g.propiaDe}</small> : null}
        </h3>
        <button
          type="button"
          className="po-an"
          data-puesto={nombre ? "" : undefined}
          onClick={alAnestesiologo}
          aria-label={`Anestesiólogo de ${g.sala} ${turnoOficial(fecha, g.turno)}: ${nombre || "sin poner"}`}
          data-anestesiologo-turno=""
        >
          <Icono nombre={nombre ? "persona" : "mas"} tamano={15} />
          <span>{nombre || "Anestesiólogo"}</span>
        </button>
      </header>
      {g.filas.map((x) => {
        const c = dia.cambios.find((y) => y.clave === x.clave);
        return (
          <button
            key={x.programacionId}
            type="button"
            className="po-fila"
            onClick={() => alFicha(x)}
            data-fila-oficial={x.programacionId}
          >
            <span className="po-h">{x.inicio}</span>
            <span className="po-t">
              <b>{x.paciente ?? "Sin nombre"}</b>
              <small>{[x.servicio, x.procedencia, x.cirujano].filter(Boolean).join(" · ")}</small>
              {!parejo && x.anestesiologo ? (
                <small>
                  <Icono nombre="persona" tamano={12} className="inline align-[-1px]" />{" "}
                  {x.anestesiologo}
                </small>
              ) : null}
              {c || x.faltan?.length ? (
                <span className="po-mks">
                  {c ? <em className="po-mk">{c.tipo === "nueva" ? "Nueva" : "Cambió"}</em> : null}
                  {x.faltan?.map((q) => (
                    <em key={q} className="po-mk">
                      Sin {q}
                    </em>
                  ))}
                </span>
              ) : null}
            </span>
            <Icono nombre="chevron-derecha" tamano={15} />
          </button>
        );
      })}
    </section>
  );
}
