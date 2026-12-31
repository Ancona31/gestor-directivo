"use client";

import { useState } from "react";
import { Alerta, Boton, Hoja, Icono, Insignia, useZona } from "@/componentes/ui";
import { fechaHoraEn } from "@/lib/dominio/fechas";
import { formatoPesos, plural, type FichaEmpresa } from "@/lib/material/contratos";
import {
  corta,
  ETIQUETA_DECISION,
  ETIQUETA_TIPO,
  type CargaExcel,
  type DecisionResuelta,
} from "@/lib/material/cotejo";
import { siFallaLaAccion } from "@/lib/navegacion/acciones";
import { useCambios } from "../../../jefatura/_componentes/useCambios";
import { leerFichaEmpresa } from "./acciones";
import { deshacerCarga } from "./acciones-excel";
import { Grupo } from "./piezas";
import { soloLeer } from "@/lib/navegacion/fila";

const SIN_CONEXION = () => ({
  ok: false as const,
  error: "No hubo conexión. Vuelve a intentarlo.",
});
const cuando = (iso: string, zona: string) => (iso ? fechaHoraEn(new Date(iso), zona) : "");

/** Cuántas discrepancias resueltas tiene un contrato (de sus cargas aplicadas). */
export function discrepanciasDe(cargas: readonly CargaExcel[]): number {
  return cargas.filter((c) => c.estado === "aplicada").reduce((n, c) => n + c.discrepancias, 0);
}

/**
 * «Discrepancias resueltas» de un contrato (maqueta: registro de respaldo de jefatura): cada Excel
 * aplicado con lo que se decidió en cada diferencia, quién y cuándo; al tocar una, qué decía el
 * contrato y qué decía el catálogo. La carga más reciente se puede deshacer aquí.
 */
export function DiscrepanciasResueltas({
  abierto,
  numero,
  anio,
  cargas,
  empresaId,
  alCerrar,
  alCambiar,
}: {
  abierto: boolean;
  numero: string;
  anio: number;
  cargas: CargaExcel[];
  empresaId: string;
  alCerrar: () => void;
  alCambiar: (f: FichaEmpresa, mensaje?: string) => void;
}) {
  const zona = useZona();
  const [confirmar, setConfirmar] = useState<CargaExcel | null>(null);
  const { guardar, ocupado, avisos } = useCambios();
  // La última que cambió algo: subir el mismo Excel no deja qué deshacer.
  const ultima = cargas.find((c) => c.estado === "aplicada" && c.cambio);

  function deshacer(c: CargaExcel) {
    setConfirmar(null);
    guardar(
      async () => {
        const r = await deshacerCarga(c.id, c.version).catch(siFallaLaAccion(SIN_CONEXION));
        if (!r.ok) return r;
        return soloLeer(leerFichaEmpresa, empresaId).catch(siFallaLaAccion(SIN_CONEXION));
      },
      (f) => {
        alCambiar(f, "Se deshizo la carga del Excel: el contrato quedó como antes.");
        return null;
      },
    );
  }

  return (
    <Hoja
      abierto={abierto}
      alCerrar={alCerrar}
      titulo="Discrepancias resueltas"
      accionDerecha={
        <Boton variante="plano" onClick={alCerrar} className="font-semibold">
          Listo
        </Boton>
      }
    >
      <div className="flex flex-col gap-3">
        <p className="px-1 text-pie text-texto-secundario">
          Contrato {anio} · {numero}. Respaldo de jefatura: qué se decidió en cada diferencia del
          Excel, quién y cuándo.
        </p>
        {avisos}
        {cargas.map((c) => (
          <div key={c.id} className="flex flex-col gap-1.5">
            <div className="flex flex-col items-start gap-1.5 px-1">
              <div className="flex w-full items-start gap-2">
                <Icono
                  nombre="cuadricula"
                  tamano={15}
                  grosor={2.3}
                  className="mt-0.5 shrink-0 text-texto-secundario"
                />
                <span className="min-w-0 flex-1 text-pie text-texto-secundario [overflow-wrap:anywhere]">
                  <b className="text-texto">{c.archivo}</b>
                  <br />
                  {cuando(c.creadoEn, zona)} · {c.quien} · {plural(c.claves, "clave", "claves")}
                </span>
                {c.estado === "deshecha" ? (
                  <Insignia tono="gris" className="shrink-0">
                    Deshecha
                  </Insignia>
                ) : null}
              </div>
              {c === ultima ? (
                <Boton
                  variante="gris"
                  tamano="compacto"
                  icono="deshacer"
                  onClick={() => setConfirmar(c)}
                  cargando={ocupado}
                >
                  Deshacer esta carga
                </Boton>
              ) : null}
            </div>
            <Grupo>
              {c.decisiones.length === 0 ? (
                <p className="px-4 py-3 text-subencabezado text-texto-secundario">
                  Todo cuadró: no hubo nada que decidir.
                </p>
              ) : (
                <ul role="list" className="flex list-none flex-col pl-0">
                  {c.decisiones.map((d, i) => (
                    <RenglonDecision key={i} d={d} />
                  ))}
                </ul>
              )}
            </Grupo>
          </div>
        ))}
      </div>
      <Alerta
        abierto={confirmar !== null}
        alCerrar={() => setConfirmar(null)}
        titulo="¿Deshacer esta carga del Excel?"
        mensaje="El contrato, y los de otros proveedores que se tocaron, quedan como estaban. Las decisiones se quedan en el registro."
        acciones={[
          { etiqueta: "Cancelar", estilo: "cancelar", alElegir: () => setConfirmar(null) },
          {
            etiqueta: "Deshacer",
            estilo: "destructiva",
            alElegir: () => confirmar && deshacer(confirmar),
          },
        ]}
      />
    </Hoja>
  );
}

function RenglonDecision({ d }: { d: DecisionResuelta }) {
  const zona = useZona();
  const [abierta, setAbierta] = useState(false);
  const titulo = d.tipo === "grupo" ? (d.grupo ?? "Grupo") : (d.clave ?? "Sin clave");
  const hayDetalle = !!(d.descripcionContrato || d.descripcionCatalogo || d.referencia);
  return (
    <li className="flex flex-col gap-1.5 px-4 py-3 [&+&]:border-t [&+&]:border-separador">
      <div className="flex flex-wrap items-baseline gap-x-2">
        <b className="text-subencabezado text-texto tabular-nums [overflow-wrap:anywhere]">
          {titulo}
        </b>
        <span className="text-pie text-texto-secundario">
          {d.fila ? `Renglón ${d.fila} · ` : ""}
          {ETIQUETA_TIPO[d.tipo]}
        </span>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Insignia tono="verde" icono="cheque">
          {ETIQUETA_DECISION[d.decision]}
          {d.claveCorregida ? ` · ${d.claveCorregida}` : ""}
        </Insignia>
        {d.nombreCorregida ? (
          <span className="text-pie text-texto-secundario">{d.nombreCorregida}</span>
        ) : null}
      </div>
      {d.nota ? <p className="text-subencabezado text-texto">«{d.nota}»</p> : null}
      <p className="text-pie text-texto-secundario">
        {d.quien} · {cuando(d.cuando, zona)}
      </p>
      {hayDetalle ? (
        <>
          <button
            type="button"
            aria-expanded={abierta}
            onClick={() => setAbierta((v) => !v)}
            className="inline-flex min-h-8 items-center gap-1 self-start rounded-[8px] px-1 text-pie font-semibold text-acento focus-visible:outline-3 focus-visible:outline-foco"
          >
            Qué decía cada lado
            <Icono
              nombre="chevron-derecha"
              tamano={12}
              grosor={2.8}
              className={abierta ? "rotate-90" : undefined}
            />
          </button>
          {abierta ? (
            <dl className="grid grid-cols-1 gap-1.5 rounded-[12px] bg-relleno-suave px-3 py-2 text-pie sm:grid-cols-2">
              {d.descripcionContrato || d.precioContrato !== null ? (
                <div>
                  <dt className="font-semibold text-texto-secundario">El contrato decía</dt>
                  <dd className="text-texto [overflow-wrap:anywhere]">
                    {d.descripcionContrato ? corta(d.descripcionContrato, 400) : ""}
                    {d.precioContrato !== null ? ` · ${formatoPesos(d.precioContrato)}` : ""}
                  </dd>
                </div>
              ) : null}
              {d.descripcionCatalogo || d.referencia || d.tipo === "noesta" ? (
                <div>
                  <dt className="font-semibold text-texto-secundario">
                    {d.tipo === "grupo" || d.tipo === "clave"
                      ? "Lo traía"
                      : d.tipo === "precio"
                        ? "Antes se pagaba"
                        : "El catálogo decía"}
                  </dt>
                  <dd className="text-texto [overflow-wrap:anywhere]">
                    {d.tipo === "precio" || d.tipo === "repetida"
                      ? `${d.precioReferencia !== null ? formatoPesos(d.precioReferencia) : "—"} · ${d.referencia ?? ""}`
                      : d.tipo === "grupo" || d.tipo === "clave"
                        ? d.referencia
                        : d.descripcionCatalogo
                          ? corta(d.descripcionCatalogo, 400)
                          : "Esa clave no existe en el catálogo."}
                  </dd>
                </div>
              ) : null}
            </dl>
          ) : null}
        </>
      ) : null}
    </li>
  );
}
