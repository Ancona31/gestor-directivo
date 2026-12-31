"use client";

import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { Avatar, BarraBusqueda, Boton, Hoja, Icono, Insignia, useZona } from "@/componentes/ui";
import type { Directorio } from "@/lib/dominio/quirofano/colegiada-personas";
import {
  coincide,
  gruposPresentes,
  horaCorta,
  inicialesDe,
} from "@/lib/dominio/quirofano/mesa/junta";
import type { PresenteMesa } from "@/lib/dominio/quirofano/mesa/tipos";
import { fallaDeAccionCallada } from "@/lib/navegacion/acciones";
import { leerPresentesAccion, marcarPresenteAccion } from "@/lib/servidor/quirofano/mesa/junta";
import { leerDirectorioJuntaAccion } from "@/lib/servidor/quirofano/colegiada";
import { AltaEnJunta, type DatosHojaRegistro } from "./AltaEnJunta";
import { soloLeer } from "@/lib/navegacion/fila";

export interface PropsHojaPresentes {
  cicloId: string;
  abierta: boolean;
  alCerrar(): void;
}

type Panel = { directorio: Directorio; hoja: DatosHojaRegistro } | null;

const ORIGEN: Record<PresenteMesa["origen"], string> = {
  app: "En la app",
  moderador: "Agregado por el moderador",
  alta_en_junta: "Alta en la junta",
};

/**
 * Presentes de la junta (mesa-decisiones.md §11; maqueta v10, panel-presentes y modal-alta-*):
 * «En la app» (se marcan solos al abrir la mesa durante la junta, con su hora), «Agregados por el
 * moderador» (del directorio o con alta en la junta) y «Quitados» (con «Volver a agregar»). «Quitar»
 * en cada persona (queda en el registro y no vuelve sola). «Agregar del directorio» con buscador y
 * «Agregar persona nueva»: la alta de siempre de la colegiada, queda presente «Alta en la junta» y
 * después se ofrece su código de Acceso (QR) para que cree su cuenta. Solo el moderador.
 */
export function HojaPresentes({ cicloId, abierta, alCerrar }: PropsHojaPresentes) {
  const router = useRouter();
  const zona = useZona();
  const [presentes, setPresentes] = useState<PresenteMesa[] | null>(null);
  const [panel, setPanel] = useState<Panel | undefined>(undefined);
  const [q, setQ] = useState("");
  const [modo, setModo] = useState<"lista" | "nueva">("lista");
  const [ocupado, setOcupado] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const leer = useCallback(async () => {
    const [p, d] = await Promise.all([
      soloLeer(leerPresentesAccion, { cicloId }).catch(fallaDeAccionCallada),
      soloLeer(leerDirectorioJuntaAccion).catch(fallaDeAccionCallada),
    ]);
    setPresentes(p ?? []);
    setPanel(d ? { directorio: d.directorio, hoja: d.hoja } : null);
  }, [cicloId]);

  useEffect(() => {
    if (!abierta) return;
    const t = setTimeout(() => void leer(), 0);
    return () => clearTimeout(t);
  }, [abierta, leer]);

  const g = useMemo(() => gruposPresentes(presentes ?? []), [presentes]);
  const yaEstan = useMemo(() => new Set((presentes ?? []).map((p) => p.personalId)), [presentes]);
  const servicios = useMemo(
    () => new Map((panel?.directorio.servicios ?? []).map((s) => [s.id, s])),
    [panel],
  );
  const candidatos = (panel?.directorio.personas ?? [])
    .filter((p) => !yaEstan.has(p.personalId))
    .filter((p) =>
      coincide(
        q,
        p.nombre,
        p.cargo,
        p.servicioHospitalId ? servicios.get(p.servicioHospitalId)?.nombre : null,
      ),
    )
    .sort((a, b) => a.nombre.localeCompare(b.nombre, "es"));

  async function marcar(personalId: string, presente: boolean) {
    setError(null);
    setOcupado(personalId);
    const r = await marcarPresenteAccion({ cicloId, personalId, presente }).catch(
      fallaDeAccionCallada,
    );
    setOcupado(null);
    if (!r || !r.ok) {
      setError(r?.mensaje ?? "No se pudo. Vuelve a intentarlo.");
      return;
    }
    await leer();
    router.refresh();
  }

  const total = g.enApp.length + g.agregados.length;
  const sinPermiso = panel === null;

  if (modo === "nueva" && panel)
    return (
      <AltaEnJunta
        cicloId={cicloId}
        abierta={abierta}
        directorio={panel.directorio}
        hoja={panel.hoja}
        alVolver={() => {
          setModo("lista");
          void leer();
        }}
        alCerrar={() => {
          setModo("lista");
          alCerrar();
        }}
      />
    );

  return (
    <Hoja
      abierto={abierta}
      alCerrar={alCerrar}
      titulo={`Presentes · ${total}`}
      descripcion="Quién está en la sala en esta junta. Salen en el acta."
      tamano="mediano"
      acciones={
        sinPermiso ? undefined : (
          <div className="flex w-full flex-wrap items-center justify-end gap-x-3 gap-y-2">
            <span className="min-w-0 flex-1 text-pie text-texto-secundario max-sm:hidden">
              ¿No está en el directorio?
            </span>
            <Boton
              icono="persona-mas"
              onClick={() => setModo("nueva")}
              ancho="movil"
              disabled={!panel}
              data-agregar-persona-nueva=""
            >
              Agregar persona nueva
            </Boton>
          </div>
        )
      }
    >
      <div className="flex flex-col gap-5" data-hoja-presentes="">
        {error ? (
          <p role="alert" className="text-pie font-medium text-rojo-texto">
            {error}
          </p>
        ) : null}
        {presentes === null || panel === undefined ? (
          <p className="text-pie text-texto-terciario">Cargando…</p>
        ) : sinPermiso ? (
          <p className="text-pie text-texto-secundario">
            Solo el moderador ve y edita los presentes.
          </p>
        ) : (
          <>
            <Grupo
              icono="persona"
              titulo={`En la app · ${g.enApp.length}`}
              ayuda="Entraron durante la junta: se marcan solos, con hora."
              datos="en-app"
            >
              {g.enApp.length ? (
                g.enApp.map((p) => (
                  <FilaPersona
                    key={p.personalId}
                    p={p}
                    detalle={[p.cargo, p.servicio, horaCorta(p.hora, zona)]}
                    accion={
                      <Boton
                        variante="gris"
                        tamano="compacto"
                        cargando={ocupado === p.personalId}
                        onClick={() => void marcar(p.personalId, false)}
                        data-quitar={p.personalId}
                      >
                        Quitar
                      </Boton>
                    }
                  />
                ))
              ) : (
                <Vacio>Nadie ha entrado aún.</Vacio>
              )}
            </Grupo>

            <Grupo
              icono="persona-mas"
              titulo={`Agregados por el moderador · ${g.agregados.length}`}
              ayuda="Vinieron sin equipo: del directorio o con un alta nueva."
              datos="agregados"
            >
              {g.agregados.length ? (
                g.agregados.map((p) => (
                  <FilaPersona
                    key={p.personalId}
                    p={p}
                    etiqueta={
                      p.origen === "alta_en_junta" ? (
                        <Insignia tono="acento">{ORIGEN.alta_en_junta}</Insignia>
                      ) : null
                    }
                    detalle={[p.cargo, p.servicio, horaCorta(p.hora, zona)]}
                    accion={
                      <Boton
                        variante="gris"
                        tamano="compacto"
                        cargando={ocupado === p.personalId}
                        onClick={() => void marcar(p.personalId, false)}
                        data-quitar={p.personalId}
                      >
                        Quitar
                      </Boton>
                    }
                  />
                ))
              ) : (
                <Vacio>Nadie agregado.</Vacio>
              )}
            </Grupo>

            {g.quitados.length ? (
              <Grupo
                icono="cruz"
                titulo={`Quitados · ${g.quitados.length}`}
                ayuda="No vuelven solos aunque abran la mesa."
                datos="quitados"
              >
                {g.quitados.map((p) => (
                  <FilaPersona
                    key={p.personalId}
                    p={p}
                    detalle={[p.cargo, p.servicio]}
                    tenue
                    accion={
                      <Boton
                        variante="tintado"
                        tamano="compacto"
                        cargando={ocupado === p.personalId}
                        onClick={() => void marcar(p.personalId, true)}
                        data-volver-a-agregar={p.personalId}
                      >
                        Volver a agregar
                      </Boton>
                    }
                  />
                ))}
              </Grupo>
            ) : null}

            <Grupo
              icono="lista"
              titulo="Agregar del directorio"
              datos="directorio"
              arriba={
                <BarraBusqueda
                  valor={q}
                  alCambiar={setQ}
                  marcador="Buscar por nombre o servicio"
                  etiqueta="Buscar en el directorio"
                />
              }
            >
              {candidatos.length ? (
                candidatos.slice(0, 60).map((p) => {
                  const s = p.servicioHospitalId ? servicios.get(p.servicioHospitalId) : null;
                  return (
                    <FilaPersona
                      key={p.personalId}
                      p={{ personalId: p.personalId, nombre: p.nombre }}
                      detalle={[p.cargo, s?.nombre]}
                      accion={
                        <Boton
                          variante="gris"
                          tamano="compacto"
                          icono="mas"
                          cargando={ocupado === p.personalId}
                          onClick={() => void marcar(p.personalId, true)}
                          data-agregar={p.personalId}
                        >
                          Agregar
                        </Boton>
                      }
                    />
                  );
                })
              ) : (
                <Vacio>
                  {q ? "Nadie con ese nombre: agrégalo como persona nueva." : "Ya están todos."}
                </Vacio>
              )}
            </Grupo>
          </>
        )}
      </div>
    </Hoja>
  );
}

function Grupo({
  icono,
  titulo,
  ayuda,
  datos,
  arriba,
  children,
}: {
  icono: "persona" | "persona-mas" | "cruz" | "lista";
  titulo: string;
  ayuda?: string;
  datos: string;
  /** Va entre el título y la tarjeta (el buscador). */
  arriba?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="flex flex-col gap-2" data-grupo-presentes={datos}>
      <header className="flex flex-col gap-0.5">
        <h3 className="flex items-center gap-1.5 text-subencabezado font-semibold text-texto-secundario">
          <Icono nombre={icono} tamano={16} />
          {titulo}
        </h3>
        {ayuda ? <p className="text-pie text-texto-secundario">{ayuda}</p> : null}
      </header>
      {arriba}
      <div className="flex flex-col overflow-hidden rounded-[14px] bg-relleno-suave">
        {children}
      </div>
    </section>
  );
}

function Vacio({ children }: { children: ReactNode }) {
  return <p className="px-3 py-3 text-pie text-texto-terciario">{children}</p>;
}

function FilaPersona({
  p,
  detalle,
  etiqueta,
  accion,
  tenue,
}: {
  p: { personalId: string; nombre: string };
  detalle: (string | null | undefined)[];
  etiqueta?: ReactNode;
  accion: ReactNode;
  tenue?: boolean;
}) {
  const linea = detalle.filter(Boolean).join(" · ");
  return (
    <div
      className="flex items-center gap-3 px-3 py-2.5 [&+&]:shadow-[inset_0_0.5px_0_var(--color-separador)]"
      data-persona={p.personalId}
    >
      <Avatar texto={inicialesDe(p.nombre)} semilla={p.personalId} />
      <span className={`flex min-w-0 flex-1 flex-col gap-0.5 ${tenue ? "opacity-60" : ""}`}>
        <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <b className="min-w-0 text-subencabezado font-semibold break-words">{p.nombre}</b>
          {etiqueta}
        </span>
        {linea ? (
          <small className="text-pie text-texto-secundario break-words">{linea}</small>
        ) : null}
      </span>
      <span className="shrink-0">{accion}</span>
    </div>
  );
}
