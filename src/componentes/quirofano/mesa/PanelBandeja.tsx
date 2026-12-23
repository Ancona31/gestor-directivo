"use client";

import { Boton, Icono } from "@/componentes/ui";
import { textoHoras } from "@/lib/dominio/quirofano/mesa/cadena";
import type { CirugiaMesa, PeticionMesa } from "@/lib/dominio/quirofano/mesa/tipos";
import {
  responderPeticionAccion,
  responderPropuestaAccion,
} from "@/lib/servidor/quirofano/mesa/mesa";
import { BandejaPorAutorizar } from "./autorizar/BandejaPorAutorizar";
import { ChipServicio } from "./ChipServicio";
import { useMesa, type ContextoMesa } from "./contexto";
import { pacienteCorto } from "./util";
import { puestasDeLaSemana } from "./VistaTodos";

/** Cuántas cosas esperan a quien mira (la cifra del riel). */
export function pendientesDeBandeja(m: ContextoMesa): number {
  if (m.moderador) return m.lectura.porAutorizar + m.lectura.peticiones.length;
  return (
    m.bandeja.mePiden.length +
    m.bandeja.propuestas.filter((c) => c.aceptacion === "pendiente").length
  );
}

function lugarDe(
  m: ContextoMesa,
  c: Pick<CirugiaMesa, "salaId" | "fecha" | "inicioMin" | "finMin">,
) {
  return `${m.salas.get(c.salaId)?.nombre ?? "Sala"} · ${c.fecha.slice(8)}/${c.fecha.slice(5, 7)} · ${textoHoras(c.inicioMin, c.finMin)}`;
}

/**
 * Panel derecho plegable. Jefe: «Me piden» (Aceptar / No aceptar con un toque) y lo que el
 * moderador le propone (Aceptar / Prefiero otro). Moderador: «Por autorizar» (P4) y las
 * solicitudes de lugar entre servicios de la semana.
 */
export function PanelBandeja({ alPlegar }: { alPlegar(): void }) {
  const m = useMesa();
  const puestas = puestasDeLaSemana(m);
  const cirugiaDe = (id: string) => puestas.find((c) => c.programacionId === id);
  const responder = (p: PeticionMesa, acepta: boolean) =>
    void m.ejecutar(() => responderPeticionAccion({ peticionId: p.id, acepta }), {
      exito: acepta ? "Aceptaste: tu cirugía se movió" : "No aceptaste: tu cirugía se queda",
    });
  const propuestas = m.bandeja.propuestas.filter((c) => c.aceptacion === "pendiente");
  return (
    <div className="mesa-panel">
      <div className="mesa-ph" data-con-boton>
        <span>
          <h2>{m.moderador ? "Pendientes" : "Me piden"}</h2>
          <small>{m.moderador ? "Por autorizar y solicitudes de lugar" : "Con un toque"}</small>
        </span>
        <button
          type="button"
          className="mesa-ib"
          onClick={alPlegar}
          data-chico
          aria-label="Cerrar"
          data-mesa-pista="Cerrar"
        >
          <Icono nombre="cruz" tamano={17} />
        </button>
      </div>
      <div className="mesa-pb mesa-scroll">
        {m.moderador ? (
          <>
            <BandejaPorAutorizar
              lectura={m.lectura}
              alAbrirCirugia={(id) => m.abrir({ tipo: "ficha", programacionId: id })}
            />
            <h3 className="mesa-sub">Solicitudes de lugar</h3>
            {m.lectura.peticiones.length === 0 ? (
              <p className="mesa-calma">Nadie ha pedido un lugar esta semana.</p>
            ) : null}
            {m.lectura.peticiones.map((p) => {
              const pide = m.servicios.get(p.pideServicioHospitalId);
              const a = m.servicios.get(p.aServicioHospitalId);
              return (
                <div key={p.id} className="mesa-tarj">
                  <div className="mesa-tarj-l1">
                    {pide ? <ChipServicio servicio={pide} tamano="semana" /> : null}
                    <span>pide a</span>
                    {a ? <ChipServicio servicio={a} tamano="semana" /> : null}
                  </div>
                  <p className="mesa-tarj-l3">{p.cirugia.complemento}</p>
                  {p.destinoTexto ? (
                    <p className="mesa-tarj-mv">
                      La de {a?.abreviatura} pasaría a {p.destinoTexto}
                    </p>
                  ) : null}
                </div>
              );
            })}
          </>
        ) : (
          <>
            {m.bandeja.mePiden.length === 0 ? (
              <p className="mesa-calma">Nadie te ha pedido un lugar.</p>
            ) : null}
            {m.bandeja.mePiden.map((p) => {
              const pide = m.servicios.get(p.pideServicioHospitalId);
              const mia = cirugiaDe(p.programacionId);
              return (
                <div key={p.id} className="mesa-tarj" data-destacada>
                  <div className="mesa-tarj-l1">
                    {pide ? <ChipServicio servicio={pide} tamano="semana" /> : null}
                    <b>pide tu lugar</b>
                  </div>
                  {mia ? <p className="mesa-tarj-lug">{lugarDe(m, mia)}</p> : null}
                  <p className="mesa-tarj-l3">
                    Para: {p.cirugia.complemento} · {pacienteCorto(p.cirugia.paciente)}
                  </p>
                  <p className="mesa-tarj-mv">
                    <Icono nombre="flecha-derecha" tamano={14} />
                    <span>
                      {p.destinoTexto
                        ? `La tuya pasaría a ${p.destinoTexto}`
                        : "Se busca otro lugar para la tuya al aceptar"}
                    </span>
                  </p>
                  <div className="mesa-tarj-acs">
                    <Boton
                      variante="gris"
                      tamano="compacto"
                      disabled={m.ocupado}
                      onClick={() => responder(p, false)}
                    >
                      No aceptar
                    </Boton>
                    <Boton
                      tamano="compacto"
                      disabled={m.ocupado}
                      onClick={() => responder(p, true)}
                    >
                      Aceptar cambio
                    </Boton>
                  </div>
                </div>
              );
            })}
            {propuestas.length ? <h3 className="mesa-sub">Te propone el moderador</h3> : null}
            {propuestas.map((c) => (
              <div key={c.programacionId} className="mesa-tarj" data-destacada>
                <p className="mesa-tarj-lug">{lugarDe(m, c)}</p>
                <p className="mesa-tarj-l3">
                  {c.complemento} · {pacienteCorto(c.paciente)}
                </p>
                <div className="mesa-tarj-acs">
                  <Boton
                    variante="gris"
                    tamano="compacto"
                    disabled={m.ocupado}
                    onClick={() =>
                      void m.ejecutar(
                        () =>
                          responderPropuestaAccion({
                            programacionId: c.programacionId,
                            acepta: false,
                          }),
                        { exito: "Le avisamos al moderador" },
                      )
                    }
                  >
                    Prefiero otro
                  </Boton>
                  <Boton
                    tamano="compacto"
                    disabled={m.ocupado}
                    onClick={() =>
                      void m.ejecutar(
                        () =>
                          responderPropuestaAccion({
                            programacionId: c.programacionId,
                            acepta: true,
                          }),
                        { exito: "Aceptada" },
                      )
                    }
                  >
                    Aceptar
                  </Boton>
                </div>
              </div>
            ))}
            {m.lectura.peticiones.some(
              (p) => p.pideServicioHospitalId === m.lectura.miServicioHospitalId,
            ) ? (
              <h3 className="mesa-sub">Lo que pediste</h3>
            ) : null}
            {m.lectura.peticiones
              .filter((p) => p.pideServicioHospitalId === m.lectura.miServicioHospitalId)
              .map((p) => {
                const a = m.servicios.get(p.aServicioHospitalId);
                return (
                  <div key={p.id} className="mesa-tarj">
                    <div className="mesa-tarj-l1">
                      {a ? <ChipServicio servicio={a} tamano="semana" /> : null}
                      <span>{p.cirugia.complemento}</span>
                    </div>
                    <p className="mesa-tarj-mv">Esperando respuesta</p>
                  </div>
                );
              })}
          </>
        )}
      </div>
    </div>
  );
}
