"use client";

import { usePathname } from "next/navigation";
import { useCallback, useEffect, useRef, useState, useTransition, type ReactNode } from "react";
import { Alerta, Icono, Modal, Notificacion } from "@/componentes/ui";
import { paredEnZona } from "@/lib/dominio/fechas";
import { fallaDeAccionCallada, llamarAccion } from "@/lib/navegacion/acciones";
import { RUTA_QUIROFANO } from "@/lib/navegacion/bloques";
import { lugarTexto, diaCorto } from "@/lib/dominio/quirofano/mesa/textos";
import type {
  BandejaMesa,
  CirugiaMesa,
  EspacioMesa,
  ItemCola,
  LecturaMesa,
  PeticionMesa,
  TurnoMesa,
} from "@/lib/dominio/quirofano/mesa/tipos";
import {
  apartarAccion,
  cambiarDuracionAccion,
  leerBandejaMesaAccion,
  liberarAccion,
  llegueAccion,
  moverAccion,
  responderPeticionAccion,
  responderPropuestaAccion,
} from "@/lib/servidor/quirofano/mesa/mesa";
import { AvisosMesa } from "../autorizar/AvisosMesa";
import { BandejaPorAutorizar } from "../autorizar/BandejaPorAutorizar";
import { CapturaCodigo, faltaCodigoDe } from "../CapturaCodigo";
import { ChipServicio } from "../ChipServicio";
import { CirugiasSemana, veLasCirugias, type Regreso } from "../CirugiasSemana";
import { BotonOficial } from "../impresos/BotonOficial";
import { AvisoOficial } from "../oficial/AvisoOficial";
import { PasoCierre } from "../junta/PasoCierre";
import { EspaciosTelefono } from "./EspaciosTelefono";
import { FichaTelefono, type AccionFicha } from "./FichaTelefono";
import { HojaColaTelefono, type DestinoCola } from "./HojaColaTelefono";
import { cirugiaPorProgramacion, duracionDe, servicioDe } from "./logica";
import { LoMio } from "./LoMio";
import { MePiden } from "./MePiden";
import { useSemana } from "./useSemana";
import { enlaceMiServicio, rangoSemana } from "../util";
import "../lista.css";
import "../mesa.css";
import "./telefono.css";

export interface PropsMesaTelefono {
  lectura: LecturaMesa;
  cola: ItemCola[];
  /** Zona IANA de la unidad (para «hoy» y la hora de la junta); sin ella, la de fábrica. */
  zona?: string | null;
  /** Lo que va antes del título (p. ej. «‹» de vuelta). */
  inicio?: ReactNode;
  /** Pestaña con la que abre. */
  pestanaInicial?: Pestana;
  /** Abre con la lista de cirugías de la semana. */
  conCirugias?: boolean;
  regreso?: Regreso | null;
}

export type Pestana = "mio" | "piden" | "espacios" | "cirugias";

const PESTANAS: { clave: Pestana; texto: string }[] = [
  { clave: "mio", texto: "Lo mío" },
  { clave: "piden", texto: "Me piden" },
  { clave: "espacios", texto: "Espacios" },
  { clave: "cirugias", texto: "Cirugías" },
];
/** El moderador no tiene «Me piden»: en su lugar, «Por autorizar» (bandeja, avisos, acta, oficial). */
const PESTANAS_MODERADOR = PESTANAS.map((p) =>
  p.clave === "piden" ? { ...p, texto: "Por autorizar" } : p,
);

/** «Carga · junta jue 7 · 12:00», «En junta», «Junta cerrada»… */
export function textoMomento(lectura: LecturaMesa, zona?: string | null): string {
  const c = lectura.ciclo;
  switch (lectura.fase) {
    case "carga": {
      if (!c) return "Carga";
      const p = paredEnZona(new Date(c.juntaEn), zona);
      return `Carga · junta ${diaCorto(p.slice(0, 10))} · ${p.slice(11, 16)}`;
    }
    case "en_sesion":
      return "En junta";
    case "congelada":
      return "Junta por cerrar";
    case "cerrada":
      return "Junta cerrada";
    case "por_abrir":
      return "La carga aún no abre";
    case "pausada":
      return "Colegiada en pausa";
    default:
      return "Sin colegiada esta semana";
  }
}

type Notif = { titulo: string; mensaje?: string; tono: "verde" | "naranja" | "rojo" };
type Confirmar = {
  titulo: string;
  mensaje: string;
  etiqueta: string;
  destructiva?: boolean;
  hacer: () => void;
};

/**
 * El jefe en el teléfono (mesa-decisiones §16): pestañas «Lo mío», «Me piden» y «Espacios» (días →
 * salas → «+» → su cola, en un paso). El moderador lo ve igual con la cola de todos; el servicio de
 * apoyo y el médico de base, solo los espacios, en lectura.
 */
export function MesaTelefono({
  lectura: inicial,
  cola,
  zona,
  inicio,
  pestanaInicial,
  conCirugias = false,
  regreso = null,
}: PropsMesaTelefono) {
  const semana = useSemana(inicial, zona);
  const lectura = semana.lectura;
  const rol = inicial.rol;
  const escribe = rol === "jefe" || rol === "moderador";
  const veLista = veLasCirugias(inicial);
  const [pestana, setPestana] = useState<Pestana>(
    conCirugias && veLista ? "cirugias" : escribe ? (pestanaInicial ?? "mio") : "espacios",
  );
  const [diaVer, setDiaVer] = useState<string | null>(null);
  const [destino, setDestino] = useState<DestinoCola | null>(null);
  const [fichaId, setFichaId] = useState<string | null>(null);
  const [tomada, setTomada] = useState<ItemCola | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notif, setNotif] = useState<Notif | null>(null);
  const [confirmar, setConfirmar] = useState<Confirmar | null>(null);
  const [bandeja, setBandeja] = useState<BandejaMesa | null>(null);
  // 1185: el código que le falta a la elegida, antes de apartarla.
  const [codigoPara, setCodigoPara] = useState<{
    item: ItemCola;
    t: TurnoMesa;
    e: EspacioMesa;
    completo: boolean;
  } | null>(null);
  const conCodigo = useRef(new Set<string>());
  const [ocupado, iniciar] = useTransition();
  const cuerpo = useRef<HTMLDivElement>(null);
  const conMiServicio = (usePathname() ?? "").startsWith(RUTA_QUIROFANO);

  // Lo que le piden y lo que le proponen (de todas las semanas), al abrir y en cada refresco.
  useEffect(() => {
    if (!escribe) return;
    let vivo = true;
    void leerBandejaMesaAccion()
      .catch(fallaDeAccionCallada)
      .then((b) => {
        if (vivo && b) setBandeja(b);
      });
    return () => {
      vivo = false;
    };
  }, [escribe, inicial.generadoEn]);

  // Presente solo al entrar durante la junta (la base no lo repite si el moderador lo quitó).
  const cicloId = inicial.ciclo?.id ?? null;
  const enJunta = inicial.fase === "en_sesion";
  useEffect(() => {
    if (enJunta && cicloId) void llegueAccion({ cicloId }).catch(fallaDeAccionCallada);
  }, [enJunta, cicloId]);

  const cambiarPestana = (p: Pestana) => {
    setPestana(p);
    // En la dirección: al desplegar el teléfono, la mesa de pantalla grande abre en lo mismo.
    const url = new URL(window.location.href);
    if (p === "cirugias") url.searchParams.set("vista", "todos");
    else if (url.searchParams.get("vista") === "todos") url.searchParams.delete("vista");
    window.history.replaceState(null, "", url);
    cuerpo.current?.scrollTo({ top: 0 });
  };

  const avisar = useCallback((n: Notif) => setNotif(n), []);

  function apartar(
    item: ItemCola,
    t: TurnoMesa,
    e: EspacioMesa,
    completo: boolean,
    forzar = false,
  ) {
    setError(null);
    if (!forzar && !conCodigo.current.has(item.ref.id) && faltaCodigoDe(item)) {
      setCodigoPara({ item, t, e, completo });
      return;
    }
    iniciar(async () => {
      const r = await llamarAccion(
        apartarAccion({
          ref: item.ref,
          lugar: {
            salaId: t.salaId,
            fecha: t.fecha,
            turno: t.turno,
            espacio: completo ? 1 : e.espacio,
            completo,
          },
          duracionMin: duracionDe(item),
          forzar,
          clave: crypto.randomUUID(),
        }),
      );
      if (!r) return;
      const sala = lectura.salas.find((s) => s.id === t.salaId)?.nombre ?? "Sala";
      if (r.ok) {
        setDestino(null);
        setTomada(null);
        avisar({
          titulo: r.colocada.porAutorizar ? "Queda por autorizar" : "Apartado",
          mensaje: lugarTexto(
            sala,
            t.fecha,
            t.turno,
            t.jornada,
            completo ? null : e.espacio,
            e.extra,
            completo,
          ),
          tono: r.colocada.porAutorizar ? "naranja" : "verde",
        });
        semana.refrescar();
        return;
      }
      if (r.codigo === "confirmar_forzar") {
        setConfirmar({
          titulo: "Se pasa del turno",
          mensaje: `${r.mensaje}. ¿La pones de todos modos?`,
          etiqueta: "Poner",
          hacer: () => apartar(item, t, e, completo, true),
        });
        return;
      }
      if (r.codigo === "ocupado") semana.refrescar();
      if (destino) setError(r.mensaje);
      else avisar({ titulo: "No se pudo", mensaje: r.mensaje, tono: "rojo" });
    });
  }

  const ficha = fichaId
    ? (cirugiaPorProgramacion(lectura, fichaId) ??
      bandeja?.propuestas.find((c) => c.programacionId === fichaId) ??
      null)
    : null;

  const accionFicha = (c: CirugiaMesa, a: AccionFicha, forzar = false) => {
    setError(null);
    if (a.tipo === "liberar" && !forzar) {
      setConfirmar({
        titulo: "¿Liberar el lugar?",
        mensaje: "La cirugía vuelve a tu cola.",
        etiqueta: "Liberar",
        destructiva: true,
        hacer: () => accionFicha(c, a, true),
      });
      return;
    }
    iniciar(async () => {
      if (a.tipo === "aceptar") {
        const r = await llamarAccion(
          responderPropuestaAccion({ programacionId: c.programacionId, acepta: a.acepta }),
        );
        if (!r) return;
        if (!r.ok) return setError(r.mensaje);
        setFichaId(null);
        avisar({
          titulo: a.acepta ? "Aceptaste el lugar" : "Le avisamos al moderador",
          tono: "verde",
        });
      } else if (a.tipo === "liberar") {
        const r = await llamarAccion(
          liberarAccion({ programacionId: c.programacionId, version: c.version }),
        );
        if (!r) return;
        if (!r.ok) return setError(r.mensaje);
        setFichaId(null);
        avisar({
          titulo: r.porAutorizar ? "Liberación por autorizar" : "Lugar liberado",
          tono: r.porAutorizar ? "naranja" : "verde",
        });
      } else if (a.tipo === "completo") {
        if (!c.turno) return;
        const r = await llamarAccion(
          moverAccion({
            programacionId: c.programacionId,
            version: c.version,
            lugar: {
              salaId: c.salaId,
              fecha: c.fecha,
              turno: c.turno,
              espacio: 1,
              completo: a.completo,
            },
            forzar,
          }),
        );
        if (!r) return;
        if (!r.ok) {
          if (r.codigo === "confirmar_forzar")
            return setConfirmar({
              titulo: "Se pasa del turno",
              mensaje: `${r.mensaje}. ¿Lo dejas así?`,
              etiqueta: "Dejar",
              hacer: () => accionFicha(c, a, true),
            });
          return setError(r.mensaje);
        }
        setFichaId(null);
        avisar({
          titulo: a.completo ? "Ocupa el turno completo" : "Vuelve a un espacio",
          tono: "verde",
        });
      } else {
        const r = await llamarAccion(
          cambiarDuracionAccion({
            programacionId: c.programacionId,
            version: c.version,
            duracionMin: a.duracionMin,
            forzar,
          }),
        );
        if (!r) return;
        if (!r.ok) {
          if (r.codigo === "confirmar_forzar")
            return setConfirmar({
              titulo: "Se pasa del turno",
              mensaje: `${r.mensaje}. ¿Lo dejas así?`,
              etiqueta: "Dejar",
              hacer: () => accionFicha(c, a, true),
            });
          return setError(r.mensaje);
        }
        avisar({ titulo: "Tiempo de sala guardado", tono: "verde" });
      }
      semana.refrescar();
    });
  };

  const responderPropuesta = (c: CirugiaMesa, acepta: boolean) =>
    accionFicha(c, { tipo: "aceptar", acepta });

  const responderPeticion = (p: PeticionMesa, acepta: boolean) =>
    iniciar(async () => {
      const r = await llamarAccion(responderPeticionAccion({ peticionId: p.id, acepta }));
      if (!r) return;
      if (!r.ok) {
        avisar({ titulo: "No se pudo", mensaje: r.mensaje, tono: "rojo" });
        return;
      }
      avisar({
        titulo: acepta
          ? r.estado === "aceptada"
            ? "Cediste el lugar"
            : "No se pudo ceder"
          : "No aceptaste",
        mensaje: r.aviso ?? undefined,
        tono: acepta && r.estado === "aceptada" ? "verde" : "naranja",
      });
      semana.refrescar();
    });

  const mi = servicioDe(lectura, lectura.miServicioHospitalId);
  const moderador = rol === "moderador";
  const pestanas = (moderador ? PESTANAS_MODERADOR : PESTANAS).filter(
    (p) => p.clave !== "cirugias" || veLista,
  );
  const mePiden = (
    bandeja?.mePiden ??
    lectura.peticiones.filter((p) => p.aServicioHospitalId === lectura.miServicioHospitalId)
  ).filter((p) => p.estado === "pendiente");

  return (
    <div className="mt" data-mesa-telefono="" data-rol={rol}>
      <header className="mt-cab">
        {inicio}
        {mi ? <ChipServicio servicio={mi} tamano="dia" /> : null}
        <span className="mt-cab-t">
          <b>{mi?.nombre ?? (rol === "moderador" ? "Moderador" : "Mesa de la colegiada")}</b>
          <small data-momento="">{textoMomento(inicial, zona)}</small>
        </span>
      </header>
      {escribe ? (
        <nav className="mt-pestanas" data-n={pestanas.length} role="tablist" aria-label="Secciones">
          {pestanas.map((p) => {
            const n = p.clave === "piden" ? (moderador ? lectura.porAutorizar : mePiden.length) : 0;
            return (
              <button
                key={p.clave}
                type="button"
                role="tab"
                className="mt-pestana"
                aria-selected={pestana === p.clave}
                aria-label={n ? `${p.texto}: ${n}` : p.texto}
                onClick={() => cambiarPestana(p.clave)}
                data-pestana={p.clave}
              >
                <span aria-hidden="true">{p.texto}</span>
                {n ? (
                  <span className="mt-pestana-bd" aria-hidden="true">
                    {n}
                  </span>
                ) : null}
              </button>
            );
          })}
        </nav>
      ) : null}
      {moderador ? <AvisoOficial clave={lectura.generadoEn} zona={zona ?? null} /> : null}
      <div
        ref={cuerpo}
        className="mt-cuerpo"
        role={escribe ? "tabpanel" : undefined}
        aria-label={pestanas.find((p) => p.clave === pestana)?.texto}
      >
        {pestana === "cirugias" ? (
          <CirugiasSemana
            lectura={lectura}
            hoy={semana.hoy}
            regreso={regreso}
            semana={<SemanaLista semana={semana} />}
            verEn={(c) => {
              const mio = lectura.miServicioHospitalId;
              const t = lectura.turnos.find(
                (x) => x.salaId === c.salaId && x.fecha === c.fecha && x.turno === c.turno,
              );
              return conMiServicio && mio && t?.propiaDe === mio && c.servicioHospitalId === mio
                ? { texto: "Ver en Mi servicio", href: enlaceMiServicio(c.fecha) }
                : {
                    texto: "Ver en la mesa",
                    alIr: () => {
                      setDiaVer(c.fecha);
                      cambiarPestana("espacios");
                    },
                  };
            }}
          />
        ) : pestana === "mio" ? (
          <LoMio
            lectura={lectura}
            cola={cola}
            propuestas={bandeja?.propuestas ?? []}
            ocupado={ocupado}
            alVer={(c) => setFichaId(c.programacionId)}
            alTomar={(i) => {
              setTomada(i);
              cambiarPestana("espacios");
            }}
            alResponder={responderPropuesta}
          />
        ) : pestana === "piden" && moderador ? (
          <div className="mt-moderador" data-mt-moderador="">
            <AvisosMesa lectura={lectura} />
            <BandejaPorAutorizar lectura={lectura} alAbrirCirugia={(id) => setFichaId(id)} />
            <PasoCierre lectura={lectura} />
            <BotonOficial lunes={lectura.lunes} variante="tarjeta" />
          </div>
        ) : pestana === "piden" ? (
          <MePiden
            lectura={lectura}
            mePiden={mePiden}
            ocupado={ocupado}
            alResponder={responderPeticion}
          />
        ) : (
          <EspaciosTelefono
            semana={semana}
            diaInicial={diaVer}
            tomada={tomada}
            alSoltar={() => setTomada(null)}
            alTocarChip={(c) => setFichaId(c.programacionId)}
            alTocarMas={
              escribe
                ? (t, e) => {
                    if (tomada) apartar(tomada, t, e, false);
                    else {
                      setError(null);
                      setDestino({
                        t,
                        e,
                        salaNombre: lectura.salas.find((s) => s.id === t.salaId)?.nombre ?? "Sala",
                      });
                    }
                  }
                : undefined
            }
          />
        )}
      </div>
      <HojaColaTelefono
        lectura={lectura}
        cola={cola}
        destino={destino}
        error={destino ? error : null}
        ocupado={ocupado}
        alElegir={(i, completo) => destino && apartar(i, destino.t, destino.e, completo)}
        alCerrar={() => setDestino(null)}
      />
      <FichaTelefono
        cirugia={ficha}
        lectura={lectura}
        ocupado={ocupado}
        error={fichaId ? error : null}
        alAccion={(c, a) => accionFicha(c, a)}
        alCerrar={() => {
          setFichaId(null);
          setError(null);
        }}
      />
      {codigoPara ? (
        <Modal
          abierto
          alCerrar={() => setCodigoPara(null)}
          titulo="Falta el código"
          descripcion={codigoPara.item.complemento || "Cirugía"}
        >
          <CapturaCodigo
            item={codigoPara.item}
            falta={faltaCodigoDe(codigoPara.item) ?? { operacion: true, diagnostico: false }}
            alCancelar={() => setCodigoPara(null)}
            alListo={() => {
              const x = codigoPara;
              conCodigo.current.add(x.item.ref.id);
              setCodigoPara(null);
              apartar(x.item, x.t, x.e, x.completo);
            }}
          />
        </Modal>
      ) : null}
      <Alerta
        abierto={!!confirmar}
        alCerrar={() => setConfirmar(null)}
        titulo={confirmar?.titulo ?? ""}
        mensaje={confirmar?.mensaje}
        acciones={[
          { etiqueta: "Cancelar", estilo: "cancelar", alElegir: () => setConfirmar(null) },
          {
            etiqueta: confirmar?.etiqueta ?? "Aceptar",
            estilo: confirmar?.destructiva ? "destructiva" : "normal",
            alElegir: () => {
              const c = confirmar;
              setConfirmar(null);
              c?.hacer();
            },
          },
        ]}
      />
      <Notificacion
        visible={!!notif}
        alCerrar={() => setNotif(null)}
        titulo={notif?.titulo ?? ""}
        mensaje={notif?.mensaje}
        icono={notif?.tono === "rojo" ? "error" : notif?.tono === "naranja" ? "atencion" : "exito"}
        tono={notif?.tono ?? "verde"}
        duracion={3500}
      />
    </div>
  );
}

/** ‹ 11–17 ene ›, encima de la lista de cirugías. */
function SemanaLista({ semana }: { semana: ReturnType<typeof useSemana> }) {
  const { lectura, cargando, error } = semana;
  const flecha = (texto: string, alIr: () => void, atras: boolean) => (
    <button type="button" className="mt-ib" onClick={alIr} disabled={cargando} aria-label={texto}>
      <Icono nombre="chevron-derecha" tamano={19} className={atras ? "rotate-180" : undefined} />
    </button>
  );
  return (
    <div className="mesa-lista-sem">
      {flecha("Semana anterior", semana.anterior, true)}
      <span role={error ? "alert" : undefined}>
        {error ?? rangoSemana(lectura.lunes, lectura.dias[6] ?? lectura.lunes)}
      </span>
      {flecha("Semana siguiente", semana.siguiente, false)}
    </div>
  );
}
