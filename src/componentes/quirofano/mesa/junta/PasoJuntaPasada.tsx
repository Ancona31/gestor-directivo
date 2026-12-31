"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Icono, clases } from "@/componentes/ui";
import {
  agruparPorResponsable,
  revisados,
  type CompromisoJunta,
  type JuntaPasada,
} from "@/lib/dominio/quirofano/mesa/junta";
import { textosDeRevision } from "@/lib/dominio/quirofano/mesa/choque-compromiso";
import type { LecturaMesa } from "@/lib/dominio/quirofano/mesa/tipos";
import { congelar } from "@/lib/dominio/guardado";
import { toquesEnFila } from "@/lib/dominio/quirofano/toques-en-fila";
import { fallaDeAccionCallada } from "@/lib/navegacion/acciones";
import {
  leerJuntaPasadaAccion,
  revisarCompromisoAccion,
} from "@/lib/servidor/quirofano/mesa/junta";
import { useChoque } from "../../useChoque";
import { ChipServicio } from "../ChipServicio";
import { useCompromisosMesa } from "../compromisos/contexto";
import { FilaCompromiso, GrupoTarjeta, ServicioApoyo } from "../compromisos/piezas";
import { rangoSemana } from "../util";
import { soloLeer } from "@/lib/navegacion/fila";

export interface PropsPasoJuntaPasada {
  lectura: LecturaMesa;
  /** Para la hora de «quién y cuándo», si otra persona ya lo revisó. */
  zona: string;
}

type Estado = CompromisoJunta["estado"];

/**
 * Paso 1 del orden del día (maqueta v6, captura 03): los compromisos de la junta anterior,
 * agrupados por servicio responsable, cada uno con su cirugía y «Cumplido» / «No cumplido» de un
 * toque (solo el moderador; tocar otra vez lo regresa a «por revisar»), y lo que quedó fuera de esa
 * junta (sigue en la cola). Sin operadas ni suspendidas.
 */
export function PasoJuntaPasada({ lectura, zona }: PropsPasoJuntaPasada) {
  const router = useRouter();
  const compromisos = useCompromisosMesa(lectura);
  const choque = useChoque(zona);
  const mod = lectura.rol === "moderador";
  const [pasada, setPasada] = useState<JuntaPasada | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Lo que el moderador acaba de tocar, mientras la base responde (sin esperar para pintarlo).
  const [optimista, setOptimista] = useState<Record<string, Estado>>({});
  const [enFila] = useState(toquesEnFila);
  const porId = useMemo(
    () => new Map(lectura.servicios.map((s) => [s.id, s])),
    [lectura.servicios],
  );

  useEffect(() => {
    if (!mod) return;
    let vivo = true;
    void soloLeer(leerJuntaPasadaAccion, {})
      .catch(fallaDeAccionCallada)
      .then((r) => {
        if (vivo) setPasada(r);
      });
    return () => {
      vivo = false;
    };
  }, [mod, lectura.generadoEn]);

  const lista = compromisos.pasados.map((k) =>
    optimista[k.id] ? { ...k, estado: optimista[k.id] } : k,
  );
  const grupos = agruparPorResponsable(lista, lectura.servicios);
  const { hechos, total } = revisados(lista);

  function marcar(k: CompromisoJunta, estado: Estado) {
    const nuevo: Estado = k.estado === estado ? "pendiente" : estado;
    setError(null);
    setOptimista((o) => ({ ...o, [k.id]: nuevo }));
    void enFila(k.id, () => guardar(k, nuevo));
  }

  /** Contesta si quedó lo que tocó; si no, los toques de después en ese compromiso ya no valen y los demás se guardan. */
  async function guardar(k: CompromisoJunta, nuevo: Estado): Promise<boolean> {
    const r = await choque.guardar({
      envio: [k.id, nuevo],
      visto: congelar({ estado: k.estado }),
      lanzar: (visto, clave) =>
        revisarCompromisoAccion({ id: k.id, estado: nuevo, visto, clave }).catch(
          fallaDeAccionCallada,
        ),
      textos: (c, visto) => textosDeRevision(c, nuevo, visto.estado, k.texto),
    });
    // Si se dejó lo de la otra persona, no hay error que decir: se enseña lo suyo.
    if (!r?.ok && !r?.choque) setError(r?.mensaje ?? "No se pudo. Vuelve a intentarlo.");
    await compromisos.recargar();
    setOptimista((o) => {
      // Ya se tocó otra vez: ese toque sigue en la fila.
      if (r?.ok && o[k.id] !== nuevo) return o;
      const { [k.id]: _, ...resto } = o;
      void _;
      return resto;
    });
    router.refresh();
    return !!r?.ok;
  }

  return (
    <div className="flex flex-col gap-4" data-paso-junta-pasada="">
      <header className="flex flex-col gap-0.5">
        <h2 className="text-titulo-3">Junta pasada</h2>
        <p className="text-pie text-texto-secundario">
          {pasada?.anterior
            ? `Compromisos de la semana ${rangoSemana(pasada.anterior.desde, pasada.anterior.hasta)}`
            : "Compromisos de la junta anterior"}
          {total ? ` · ${hechos} de ${total} revisados` : ""}
        </p>
      </header>

      {error ? (
        <p role="alert" className="text-pie font-medium text-rojo-texto">
          {error}
        </p>
      ) : null}

      {!compromisos.cargado ? (
        <p className="text-pie text-texto-terciario">Cargando…</p>
      ) : !lista.length ? (
        <p className="flex items-center gap-2 text-pie text-texto-secundario">
          <Icono nombre="cheque" tamano={16} className="text-verde" />
          No quedaron compromisos de la junta anterior.
        </p>
      ) : (
        grupos.map((g) => (
          <section key={g.servicioId} className="flex flex-col gap-1.5">
            <h3 className="px-1 text-pie font-semibold text-texto-secundario">
              <ServicioApoyo servicio={g.servicio} tamano={15} />
            </h3>
            <GrupoTarjeta>
              {g.compromisos.map((k) => (
                <FilaCompromiso
                  key={k.id}
                  k={k}
                  servicios={porId}
                  derecha={
                    mod ? (
                      <span
                        className="flex gap-1.5"
                        role="group"
                        aria-label={`${k.texto}: revisión`}
                      >
                        <BotonRevision
                          activo={k.estado === "cumplido"}
                          tono="si"
                          alTocar={() => marcar(k, "cumplido")}
                        />
                        <BotonRevision
                          activo={k.estado === "no_cumplido"}
                          tono="no"
                          alTocar={() => marcar(k, "no_cumplido")}
                        />
                      </span>
                    ) : undefined
                  }
                />
              ))}
            </GrupoTarjeta>
          </section>
        ))
      )}

      {mod ? (
        <section className="flex flex-col gap-1.5" data-quedaron-fuera="">
          <h3 className="px-1 text-pie font-semibold text-texto-secundario">
            Quedaron fuera{" "}
            <span className="font-normal text-texto-terciario">· siguen en su cola</span>
          </h3>
          {pasada === null ? (
            <p className="px-1 text-pie text-texto-terciario">Cargando…</p>
          ) : !pasada.fuera.length ? (
            <p className="px-1 text-pie text-texto-terciario">Nada.</p>
          ) : (
            <GrupoTarjeta>
              {pasada.fuera.map((c) => {
                const s = porId.get(c.servicioHospitalId);
                return (
                  <div
                    key={`${c.ref.tipo}-${c.ref.id}`}
                    className="flex flex-col gap-1 px-4 py-2.5 [&+&]:shadow-[inset_0_0.5px_0_var(--color-separador)]"
                    data-fuera={c.ref.id}
                  >
                    <span className="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-pie">
                      {s ? (
                        <span className="shrink-0">
                          <ChipServicio servicio={s} tamano="semana" />
                        </span>
                      ) : null}
                      <b className="font-semibold">
                        {c.paciente.iniciales}
                        {c.paciente.edad !== null ? ` · ${c.paciente.edad} a` : ""}
                      </b>
                      <span className="min-w-0 text-texto-secundario break-words">
                        {c.codigo ? <b className="mr-1 font-semibold">{c.codigo}</b> : null}
                        {c.complemento}
                      </span>
                    </span>
                    <span className="text-leyenda text-texto-terciario">
                      {c.esperaDias === 1 ? "1 día" : `${c.esperaDias} días`} en espera
                    </span>
                  </div>
                );
              })}
            </GrupoTarjeta>
          )}
        </section>
      ) : null}
      {choque.tarjeta}
    </div>
  );
}

function BotonRevision({
  activo,
  tono,
  alTocar,
}: {
  activo: boolean;
  tono: "si" | "no";
  alTocar: () => void;
}) {
  const texto = tono === "si" ? "Cumplido" : "No cumplido";
  return (
    <button
      type="button"
      aria-pressed={activo}
      aria-label={texto}
      data-pista={texto}
      data-revision={tono}
      onClick={alTocar}
      className={clases(
        "grid size-10 place-items-center rounded-[12px] transition-[transform,background-color] duration-150 active:scale-[0.94]",
        activo
          ? tono === "si"
            ? "bg-verde text-sobre-verde"
            : "bg-rojo text-sobre-rojo"
          : "bg-relleno text-texto-secundario",
      )}
    >
      <Icono nombre={tono === "si" ? "cheque" : "cruz"} tamano={18} grosor={2.4} />
    </button>
  );
}
