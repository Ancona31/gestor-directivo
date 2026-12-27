"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import {
  cambiarCirugiaDeDia,
  pasarCirugia,
  regresarCirugiaDeDia,
} from "@/app/(personal)/administrativo/acciones";
import { Boton, clases, clasesBoton, Icono } from "@/componentes/ui";
import {
  conDia,
  textoCirugias,
  textoMinuto,
  type CirugiaCalendario,
} from "@/lib/dominio/agenda-calendario";
import {
  ausenteEl,
  cirugiasPorOperar,
  entraEl,
  esHabil,
  esResidente,
  festivoDe,
  mesesDe,
  operaAEsaHora,
  type Leido,
  type ParaCapturar,
} from "@/lib/dominio/agenda-captura";
import { RUTA_QUIROFANO_COLEGIADA } from "@/lib/navegacion/bloques";
import { congelar } from "@/lib/dominio/guardado";
import { diaSemana, inicioDeMes, mayuscula, sumarDias } from "@/lib/dominio/quirofano/dia";
import { HojaCaptura, MesChico, Nota, notaDeAusencia, Opciones } from "./partes";
import type { PasoCaptura, Taller } from "./taller";
import { useLeido, useParaCapturar } from "./useLeido";

interface Abierta {
  id: string;
  modo: "otro" | "dia";
  mes: string;
}

/** Las cirugías por operar de un médico ausente, una por una: a su suplente, a otro cirujano o a otro día. */
export function HojaCirugias({
  t,
  persona,
  fechas,
  sinAcceso = false,
}: { t: Taller } & Omit<Extract<PasoCaptura, { tipo: "cirugias" }>, "tipo">) {
  const { guardarEnAgenda } = t;
  const { leido, pedir, estan, fallo, releer } = useLeido(t.calendario);
  const { para } = useParaCapturar();
  const revisar = mesesDe(fechas.desde > t.hoy ? fechas.desde : t.hoy, fechas.hasta);
  const [abierta, setAbierta] = useState<Abierta | null>(null);
  /** Las que ya se vieron aquí: la resuelta se queda a la vista, ya marcada. */
  const [vistas, setVistas] = useState<CirugiaCalendario[]>([]);
  const [hechas, setHechas] = useState<Record<string, string>>({});
  /** Se eligió un festivo: falta confirmarlo. */
  const [festivo, setFestivo] = useState<{ id: string; dia: string; nombre: string } | null>(null);
  const porLeer = [...revisar, ...(abierta ? [inicioDeMes(abierta.mes)] : [])].join();
  useEffect(() => {
    if (t.abierta) pedir(porLeer.split(","));
  }, [t.abierta, pedir, porLeer]);

  const ahora = cirugiasPorOperar(leido, persona.id, fechas, sinAcceso);
  const nuevas = ahora.filter((c) => !vistas.some((v) => v.id === c.id));
  if (nuevas.length)
    setVistas(
      [...vistas, ...nuevas].sort((a, b) => a.dia.localeCompare(b.dia) || a.inicio - b.inicio),
    );
  const faltan = ahora.filter((c) => !hechas[c.id]);
  const listo = estan(revisar);

  const marcar = (id: string, texto: string | null) =>
    setHechas((h) =>
      texto
        ? { ...h, [id]: texto }
        : Object.fromEntries(Object.entries(h).filter(([x]) => x !== id)),
    );
  /** Quedó resuelta: si era la última, se cierra. */
  const resuelta = (id: string, texto: string) => {
    marcar(id, texto);
    setAbierta(null);
    setFestivo(null);
    if (listo && !faltan.some((c) => c.id !== id)) t.cerrar();
  };
  const deshecha = (id: string) => {
    marcar(id, null);
    releer();
  };

  const pasar = (c: CirugiaCalendario, a: { id: string; nombre: string }) =>
    guardarEnAgenda({
      nombre: "Pasar la cirugía a otro cirujano",
      accion: pasarCirugia,
      args: (clave) => [
        c.id,
        a.id,
        { visto: congelar<{ cirujano: string | null }>({ cirujano: c.cirujanoId }), clave },
      ],
      alGuardar: () => {
        const mensaje = `Pasó a ${a.nombre}`;
        resuelta(c.id, mensaje);
        // A un suplente de fuera que ya no entra ese día no se le puede regresar.
        if (sinAcceso) return { mensaje };
        return {
          mensaje,
          deshacer: () =>
            guardarEnAgenda({
              nombre: "Deshacer el cambio de cirujano",
              accion: pasarCirugia,
              args: (clave) => [
                c.id,
                c.cirujanoId,
                { visto: congelar<{ cirujano: string | null }>({ cirujano: a.id }), clave },
              ],
              alGuardar: () => {
                deshecha(c.id);
                return { mensaje: `La cirugía volvió a ${persona.nombre}` };
              },
            }),
        };
      },
    });

  const mover = (c: CirugiaCalendario, dia: string, festivoOk = false) => {
    const nombre = festivoDe(leido, dia);
    if (nombre && !festivoOk) return setFestivo({ id: c.id, dia, nombre });
    guardarEnAgenda({
      nombre: "Cambiar la cirugía de día",
      accion: cambiarCirugiaDeDia,
      args: () => [c.id, dia, { dia: c.dia }, !!nombre],
      repetible: false,
      alGuardar: ({ hora, sala, version, antes, avisos }) => {
        const mensaje = [`Pasó al ${conDia(dia)}, ${hora}, ${sala}`, ...avisos].join(" · ");
        resuelta(c.id, mensaje);
        return {
          mensaje,
          deshacer: antes
            ? () =>
                guardarEnAgenda({
                  nombre: "Deshacer el cambio de día",
                  accion: regresarCirugiaDeDia,
                  args: () => [c.id, { version, antes }],
                  repetible: false,
                  alGuardar: (r) => {
                    deshecha(c.id);
                    // El material que volvió a «Solicitado» no se confirma solo al deshacer.
                    const dichos = new Set([...avisos, ...r.avisos]);
                    return {
                      mensaje: [`La cirugía volvió al ${conDia(c.dia)}`, ...dichos].join(" · "),
                    };
                  },
                })
            : undefined,
        };
      },
    });
  };

  return (
    <HojaCaptura
      t={t}
      titulo={persona.nombre}
      pie={
        <Boton variante="plano" ancho="completo" onClick={t.cerrar}>
          {faltan.length || !listo ? "Dejar para después" : "Listo"}
        </Boton>
      }
    >
      {vistas.length ? (
        <Nota
          tono={faltan.length ? "rojo" : undefined}
          icono={faltan.length ? "atencion" : "exito"}
        >
          {sinAcceso
            ? `Ya no tiene acceso y tiene ${textoCirugias(vistas.length)}`
            : `Tiene ${textoCirugias(vistas.length)} en esas fechas`}
          {faltan.length && faltan.length < vistas.length
            ? ` · ${faltan.length === 1 ? "falta" : "faltan"} ${faltan.length}`
            : ""}
        </Nota>
      ) : null}
      {vistas.map((c) => {
        const hecha =
          hechas[c.id] ?? (ahora.some((x) => x.id === c.id) ? null : "Ya no la opera esos días");
        if (hecha)
          return (
            <article key={c.id} className="ca-cx-c hecha" data-cirugia={c.id}>
              <Icono nombre="exito" tamano={22} className="flex-none text-verde-texto" />
              <div>
                <b>{hecha}</b>
                <small>{[c.procedimiento, c.referencia].filter(Boolean).join(" · ")}</small>
              </div>
            </article>
          );
        return (
          <Tarjeta
            key={c.id}
            c={c}
            leido={leido}
            para={para}
            ocupado={t.guardando}
            abierta={abierta?.id === c.id ? abierta : null}
            festivo={festivo?.id === c.id ? festivo : null}
            alAbrir={(modo) => {
              setFestivo(null);
              setAbierta((a) =>
                a?.id === c.id && a.modo === modo
                  ? null
                  : {
                      id: c.id,
                      modo,
                      // Se busca lugar desde que regresa.
                      mes: sumarDias(ausenteEl(leido, persona.id, c.dia)?.hasta ?? c.dia, 1),
                    },
              );
            }}
            alCambiarMes={(mes) => setAbierta((a) => a && { ...a, mes })}
            alPasar={(a) => pasar(c, a)}
            alMover={(dia, ok) => mover(c, dia, ok)}
          />
        );
      })}
      {fallo && !listo ? (
        <div className="grid gap-2">
          <Nota tono="naranja" icono="atencion">
            No se pudieron leer todas sus cirugías
          </Nota>
          <Boton variante="secundario" onClick={() => pedir(revisar)}>
            Reintentar
          </Boton>
        </div>
      ) : !listo ? (
        <p className="ca-leve">Revisando esas fechas…</p>
      ) : !vistas.length ? (
        <p className="ca-leve">Sin cirugías por operar en esas fechas</p>
      ) : null}
    </HojaCaptura>
  );
}

function Tarjeta({
  c,
  leido,
  para,
  ocupado,
  abierta,
  festivo,
  alAbrir,
  alCambiarMes,
  alPasar,
  alMover,
}: {
  c: CirugiaCalendario;
  leido: Leido;
  para: ParaCapturar | null;
  ocupado: boolean;
  abierta: Abierta | null;
  festivo: { dia: string; nombre: string } | null;
  alAbrir: (modo: Abierta["modo"]) => void;
  alCambiarMes: (mes: string) => void;
  alPasar: (a: { id: string; nombre: string }) => void;
  alMover: (dia: string, festivoOk?: boolean) => void;
}) {
  const medico = c.cirujanoId ?? "";
  const cirujano = para?.personas.find((p) => p.id === medico);
  const noPuede = (dia: string) =>
    !!ausenteEl(leido, medico, dia) || (!!cirujano && !entraEl(leido, cirujano, dia));
  const suplente = ausenteEl(leido, medico, c.dia)?.suplente;
  const puede = suplente && !ausenteEl(leido, suplente.id, c.dia) ? suplente : null;
  const deQuirofano = para?.quirofano[medico] ?? [];
  return (
    <article className="ca-cx-c" data-cirugia={c.id}>
      <div>
        <b>
          {mayuscula(conDia(c.dia))}, {textoMinuto(c.inicio)} · {c.sala}
        </b>
        <small>{[c.procedimiento, c.referencia].filter(Boolean).join(" · ")}</small>
      </div>
      {c.salaPropia ? (
        <div className="acc">
          {puede ? (
            <Boton
              variante="secundario"
              className="toda"
              disabled={ocupado}
              onClick={() => alPasar(puede)}
            >
              <span>
                Pasar a {puede.nombre} (suplente)
                {operaAEsaHora(leido, puede.id, c) ? <small>Opera a esa hora</small> : null}
              </span>
            </Boton>
          ) : null}
          <Boton
            variante="gris"
            aria-expanded={abierta?.modo === "otro"}
            onClick={() => alAbrir("otro")}
          >
            Otro cirujano
          </Boton>
          <Boton
            variante="gris"
            aria-expanded={abierta?.modo === "dia"}
            onClick={() => alAbrir("dia")}
          >
            Cambiar de día
          </Boton>
        </div>
      ) : (
        <>
          <p className="ca-leve">Está en la colegiada: se cambia en la mesa.</p>
          <Link
            href={`${RUTA_QUIROFANO_COLEGIADA}?vista=dia&dia=${c.dia}`}
            className={clasesBoton({ variante: "secundario" })}
          >
            Abrir la mesa
          </Link>
        </>
      )}
      {abierta?.modo === "otro" && para ? (
        <Opciones
          etiqueta="Otro cirujano"
          ocupado={ocupado}
          opciones={para.personas
            .filter(
              (p) =>
                !esResidente(p) &&
                p.id !== medico &&
                p.id !== puede?.id &&
                entraEl(leido, p, c.dia),
            )
            .map((p) => {
              const ausente = notaDeAusencia(leido, p.id, c.dia);
              return {
                valor: p.id,
                etiqueta: p.nombre,
                nota: ausente ?? (operaAEsaHora(leido, p.id, c) ? "Opera a esa hora" : null),
                deshabilitada: !!ausente,
              };
            })}
          alElegir={(id) => {
            const p = para.personas.find((x) => x.id === id);
            if (p) alPasar(p);
          }}
        />
      ) : null}
      {abierta?.modo === "dia" ? (
        <>
          <div className={clases("ca-calc", ocupado && "opacity-60")}>
            <MesChico
              mes={abierta.mes}
              alCambiarMes={alCambiarMes}
              leido={leido}
              desde={festivo?.dia}
              hasta={festivo?.dia}
              // 1 = lunes … 7 = domingo.
              marca={(d) =>
                d > leido.hoy &&
                deQuirofano.includes(diaSemana(d) || 7) &&
                esHabil(leido, d) &&
                !noPuede(d)
                  ? "punto"
                  : null
              }
              deshabilitado={(d) => ocupado || d < leido.hoy || d === c.dia || noPuede(d)}
              alElegir={(d) => alMover(d)}
            />
          </div>
          {festivo ? (
            <>
              <Nota tono="naranja" icono="bandera">
                {mayuscula(conDia(festivo.dia))} es festivo: {festivo.nombre}
              </Nota>
              <Boton
                variante="secundario"
                cargando={ocupado}
                onClick={() => alMover(festivo.dia, true)}
              >
                Cambiarla a ese día
              </Boton>
            </>
          ) : deQuirofano.length ? (
            <p className="ca-leve">Con punto: su día de quirófano</p>
          ) : null}
        </>
      ) : null}
    </article>
  );
}
