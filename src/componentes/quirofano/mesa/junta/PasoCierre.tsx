"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Aviso, Boton, Esqueleto, Icono } from "@/componentes/ui";
import { porResponsable, resumenCierre } from "@/lib/dominio/quirofano/mesa/acta";
import type { ActaMesa, LecturaMesa } from "@/lib/dominio/quirofano/mesa/tipos";
import { fallaDeAccion, fallaDeAccionCallada } from "@/lib/navegacion/acciones";
import { cerrarJuntaMesaAccion } from "@/lib/servidor/quirofano/colegiada";
import { leerActaAccion } from "@/lib/servidor/quirofano/mesa/extemporanea";
import { useLectura } from "../autorizar/usar-lectura";
import { BotonOficial } from "../impresos/BotonOficial";
import { VistaPreviaActa } from "../impresos/VistaPreviaActa";
import "../impresos/impresos.css";

export interface PropsPasoCierre {
  lectura: LecturaMesa;
}

/**
 * Paso 5 del orden del día del moderador: «Cierre y acta» (mesa-decisiones §10 y §14). Resumen
 * (con espacio, compromisos, cesiones, quedan fuera) y los compromisos por servicio responsable;
 * «Ver acta y cerrar» abre el acta como quedará y «Cerrar y generar el acta» cierra la junta (lo
 * apartado y propuesto queda confirmado y el acta se congela). Cerrada: «Acta» (imprimir, se firma
 * en papel) y «Oficial». Solo moderadores.
 */
export function PasoCierre({ lectura }: PropsPasoCierre) {
  const router = useRouter();
  const [abierta, setAbierta] = useState(false);
  const [cerrando, setCerrando] = useState(false);
  const [mensaje, setMensaje] = useState<{ texto: string; error: boolean } | null>(null);
  const ciclo = lectura.ciclo;
  const moderador = lectura.rol === "moderador";
  const cerrada = lectura.fase === "cerrada" || !!ciclo?.cerradaEn;
  const [leida, cargar] = useLectura(
    () =>
      ciclo
        ? leerActaAccion({ cicloId: ciclo.id }).catch(fallaDeAccionCallada)
        : Promise.resolve(null),
    moderador,
    `${ciclo?.id}|${lectura.generadoEn}`,
  );
  const acta: ActaMesa | null | "sin_acta" = leida === undefined ? null : (leida ?? "sin_acta");

  if (!moderador) return null;
  const a = acta && acta !== "sin_acta" ? acta : null;
  const resumen = a ? resumenCierre(a) : null;
  const grupos = a ? porResponsable(a, a.compromisosNuevos) : [];
  const puedeCerrar = lectura.fase === "en_sesion" || lectura.fase === "congelada";

  async function cerrarJunta() {
    if (!ciclo) return;
    setCerrando(true);
    const r = await cerrarJuntaMesaAccion({ cicloId: ciclo.id, version: ciclo.version }).catch(
      fallaDeAccion,
    );
    setCerrando(false);
    if (!r) return;
    if (!r.ok) {
      setAbierta(false);
      return setMensaje({ texto: r.mensaje, error: true });
    }
    setMensaje({ texto: "Junta cerrada. El acta quedó lista para imprimir.", error: false });
    cargar();
    router.refresh();
  }

  return (
    <section className="flex min-w-0 flex-col gap-4" aria-label="Cierre y acta" data-paso-cierre="">
      <header className="flex flex-col">
        <h2 className="text-titulo-3">{cerrada ? "Junta cerrada" : "Cierre y acta"}</h2>
        <p className="text-subencabezado text-texto-secundario">
          {cerrada
            ? "El acta está lista para imprimir"
            : puedeCerrar
              ? "Revisa el acta y cierra la junta"
              : "La junta aún no empieza"}
        </p>
      </header>
      {mensaje ? (
        <Aviso tono={mensaje.error ? "error" : "exito"} anunciar="cortes">
          {mensaje.texto}
        </Aviso>
      ) : null}
      {acta === null ? (
        <Esqueleto forma="bloque" className="h-40 w-full" />
      ) : resumen ? (
        <>
          <div className="mesa-mosaicos" data-resumen-cierre="">
            <div>
              <b>{resumen.conEspacio}</b>
              <span className="text-pie text-texto-secundario">Con espacio</span>
            </div>
            <div>
              <b>{resumen.compromisos}</b>
              <span className="text-pie text-texto-secundario">Compromisos</span>
            </div>
            <div>
              <b>{resumen.cesiones}</b>
              <span className="text-pie text-texto-secundario">Cesiones</span>
            </div>
            <div>
              <b>{resumen.fuera}</b>
              <span className="text-pie text-texto-secundario">Quedan fuera</span>
            </div>
          </div>
          {grupos.length ? (
            <div className="flex flex-col gap-1">
              <h3 className="text-subencabezado font-semibold text-texto-secundario">
                Compromisos por servicio responsable
              </h3>
              <ul className="flex flex-col rounded-lg bg-superficie shadow-[0_0_0_1px_var(--color-separador)]">
                {grupos.map((g) => (
                  <li
                    key={g.servicioHospitalId}
                    className="flex min-h-11 items-center gap-2 border-b border-separador px-3 last:border-b-0"
                  >
                    <span className="min-w-0 flex-1 text-cuerpo [overflow-wrap:anywhere]">
                      {g.servicio}
                    </span>
                    <b className="tabular-nums">{g.compromisos.length}</b>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
          {a?.desacuerdos.length ? (
            <p className="flex items-start gap-2 text-subencabezado text-texto-secundario">
              <Icono nombre="atencion" tamano={18} className="mt-0.5 flex-none" />
              {a.desacuerdos.length} {a.desacuerdos.length === 1 ? "desacuerdo" : "desacuerdos"} en
              el acta
            </p>
          ) : null}
        </>
      ) : (
        <p className="text-subencabezado text-texto-secundario">
          No hay junta abierta esta semana.
        </p>
      )}
      {a ? (
        <div className="flex flex-wrap gap-2">
          {cerrada ? (
            <>
              <Boton
                variante="gris"
                icono="documento"
                onClick={() => setAbierta(true)}
                disabled={!a.actaId}
                data-ver-acta=""
              >
                Acta
              </Boton>
              <BotonOficial lunes={lectura.lunes} texto="Oficial" />
            </>
          ) : puedeCerrar ? (
            <Boton
              variante="relleno"
              icono="documento"
              ancho="movil"
              onClick={() => setAbierta(true)}
              data-ver-acta-y-cerrar=""
            >
              Ver acta y cerrar
            </Boton>
          ) : null}
        </div>
      ) : null}
      {a ? (
        <VistaPreviaActa
          acta={a}
          abierta={abierta}
          alCerrar={() => setAbierta(false)}
          alCerrarJunta={!cerrada && puedeCerrar ? () => void cerrarJunta() : undefined}
          cerrando={cerrando}
        />
      ) : null}
    </section>
  );
}
