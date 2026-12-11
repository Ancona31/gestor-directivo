"use client";

import { useId, useState } from "react";
import { clases, Icono, Insignia, Interruptor, Stepper } from "@/componentes/ui";
import {
  lineaDelProveedor,
  llaveRenglon,
  llenadoInicial,
  type LlenadoPieza,
  type RenglonSistema,
} from "@/lib/material/sistemas";
import { empresasDeRenglon } from "@/lib/material/contratos";
import { sugerenciasDeLlenado, tieneSugerencia, tocarSugerencia } from "@/lib/material/sugerencias";
import { useQuienLoTrae } from "./contratadas";
import { Plegable } from "./piezas";

const OBSERVACIONES_MAX = 300;
const COMPLEMENTO_MAX = 120;

/**
 * Las dos vistas previas del editor (maqueta material-configuracion.html): «Así lo verá el médico»,
 * rellenable para probarla (¿Cuántas vas a ocupar? y complemento VACÍOS de inicio, con sugerencias
 * de llenado que se tocan; los complementos opcionales llegan apagados), y «Así lo verá el
 * proveedor», que refleja lo que se escribió. Nada se guarda: es una prueba. Sin precios.
 */
export function VistasPrevias({
  nombre,
  renglones,
}: {
  nombre: string;
  /** Solo los renglones encendidos, en su orden. */
  renglones: readonly RenglonSistema[];
}) {
  const id = useId();
  const [abierta, setAbierta] = useState<{ medico: boolean; proveedor: boolean }>({
    medico: false,
    proveedor: false,
  });
  const [llenado, setLlenado] = useState<Record<string, LlenadoPieza>>({});
  const [observaciones, setObservaciones] = useState("");
  const de = (r: RenglonSistema) => llenado[llaveRenglon(r)] ?? llenadoInicial(r);
  const poner = (r: RenglonSistema, cambio: Partial<LlenadoPieza>) =>
    setLlenado((l) => ({ ...l, [llaveRenglon(r)]: { ...de(r), ...cambio } }));
  const pedidos = renglones.filter((r) => de(r).pedir);
  const quien = useQuienLoTrae();
  // El proveedor de cada renglón sale de su clave: si el sistema está repartido, cada quien ve y
  // confirma su parte (maqueta). Sin proveedor al final.
  const partes = new Map<string, RenglonSistema[]>();
  for (const r of pedidos) {
    const e = quien.hay ? (empresasDeRenglon(r, quien.mapa).empresas[0] ?? "") : "";
    partes.set(e, [...(partes.get(e) ?? []), r]);
  }
  const ordenPartes = [...partes.keys()].sort((a, b) => Number(!a) - Number(!b));
  const varias = ordenPartes.length > 1;
  const idMedico = `${id}-medico`;
  const idProveedor = `${id}-proveedor`;

  return (
    <section aria-label="Vistas previas" className="flex flex-col">
      <div className="esquina-continua overflow-hidden rounded-grupo bg-superficie shadow-tarjeta">
        <Plegable
          abierto={abierta.medico}
          alAlternar={() => setAbierta((a) => ({ ...a, medico: !a.medico }))}
          titulo="Así lo verá el médico"
          icono="estetoscopio"
          controla={idMedico}
        />
        <div id={idMedico} hidden={!abierta.medico} className="px-3 pb-3 sm:px-4 sm:pb-4">
          <div className="flex flex-col gap-3 rounded-[16px] bg-fondo p-3 sm:p-4">
            <p className="text-pie font-semibold tracking-[0.02em] text-texto-secundario uppercase">
              Pedido de material · {nombre.trim() || "Sistema"}
            </p>
            <p className="flex items-start gap-1.5 text-pie text-texto-secundario">
              <Icono nombre="info" tamano={14} grosor={2.4} className="mt-0.5 shrink-0" />
              Esto lo llena quien pide, no el sistema. Pruébalo: no se guarda.
            </p>
            {renglones.length === 0 ? (
              <p className="text-subencabezado text-texto-secundario">Sin renglones prendidos.</p>
            ) : (
              renglones.map((r) => (
                <RenglonDelMedico
                  key={llaveRenglon(r)}
                  r={r}
                  llenado={de(r)}
                  alCambiar={(c) => poner(r, c)}
                />
              ))
            )}
            <label className="flex flex-col gap-1.5 border-t border-separador pt-3">
              <span className="text-subencabezado font-semibold text-texto">Observaciones</span>
              <textarea
                value={observaciones}
                onChange={(e) => setObservaciones(e.currentTarget.value)}
                maxLength={OBSERVACIONES_MAX}
                rows={2}
                placeholder="p. ej. Favor de traer completo el set de colocación"
                className="min-h-11 w-full resize-y rounded-[10px] bg-superficie px-3 py-2.5 text-cuerpo text-texto outline-none placeholder:text-texto-terciario focus-visible:outline-3 focus-visible:outline-foco"
              />
            </label>
          </div>
        </div>
        <div className="border-t border-separador">
          <Plegable
            abierto={abierta.proveedor}
            alAlternar={() => setAbierta((a) => ({ ...a, proveedor: !a.proveedor }))}
            titulo="Así lo verá el proveedor"
            icono="edificio"
            controla={idProveedor}
          />
        </div>
        <div id={idProveedor} hidden={!abierta.proveedor} className="px-3 pb-3 sm:px-4 sm:pb-4">
          <div className="flex flex-col gap-2">
            {(ordenPartes.length ? ordenPartes : [""]).map((empresa) => (
              <div
                key={empresa || "sin"}
                className="flex flex-col rounded-[16px] bg-fondo p-3 sm:p-4"
              >
                <p className="pb-2 text-pie font-semibold tracking-[0.02em] text-texto-secundario uppercase">
                  {empresa
                    ? `${empresa}${varias ? " · su parte" : ""}`
                    : quien.hay
                      ? "Sin proveedor este año"
                      : "Sin proveedor este año · Sin contrato cargado"}
                </p>
                {(partes.get(empresa) ?? []).length === 0 ? (
                  <p className="py-2 text-subencabezado text-texto-secundario">Sin renglones.</p>
                ) : (
                  <ul role="list" className="flex list-none flex-col pl-0">
                    {(partes.get(empresa) ?? []).map((r) => {
                      const l = de(r);
                      const vacio = r.tipo === "pieza" && !l.complemento.trim() && !l.cuantas;
                      return (
                        <li
                          key={llaveRenglon(r)}
                          className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 py-2 text-subencabezado text-texto [&+&]:border-t [&+&]:border-separador"
                        >
                          <span className="min-w-0 [overflow-wrap:anywhere]">
                            {lineaDelProveedor(r, l)}
                            {vacio ? (
                              <span className="text-texto-secundario">
                                {" "}
                                · — lo que el médico escriba —
                              </span>
                            ) : null}
                          </span>
                          {r.tipo === "pieza" ? (
                            <span className="text-pie text-texto-secundario tabular-nums">
                              {r.clave}
                            </span>
                          ) : (
                            <span className="text-pie text-texto-secundario">Juego completo</span>
                          )}
                          {quien.hay ? (
                            empresa ? (
                              <span className="ml-auto inline-flex items-center gap-1 text-pie font-semibold text-verde-texto">
                                <Icono nombre="cheque" tamano={13} grosor={2.8} />
                                Confirmar
                              </span>
                            ) : (
                              <span className="ml-auto inline-flex items-center gap-1 text-pie font-semibold text-naranja-texto">
                                <Icono nombre="atencion" tamano={13} grosor={2.6} />
                                No contratada
                              </span>
                            )
                          ) : null}
                        </li>
                      );
                    })}
                  </ul>
                )}
                <div className="mt-1 flex flex-col gap-0.5 border-t border-separador pt-2">
                  <span className="text-pie text-texto-secundario">Observaciones</span>
                  <span className="text-subencabezado text-texto [overflow-wrap:anywhere]">
                    {observaciones.trim() || (
                      <span className="text-texto-secundario">— lo que el médico escriba —</span>
                    )}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
      <p className="px-4 pt-1.5 text-pie text-texto-secundario">
        Ninguna de las dos lleva precios. Sin contrato, el pedido sale sin proveedor y lo confirma
        jefatura.
      </p>
    </section>
  );
}

function RenglonDelMedico({
  r,
  llenado,
  alCambiar,
}: {
  r: RenglonSistema;
  llenado: LlenadoPieza;
  alCambiar: (c: Partial<LlenadoPieza>) => void;
}) {
  const id = useId();
  const nombre = r.tipo === "pieza" ? r.nombreCorto : r.nombre;
  const sugerencias = r.tipo === "pieza" ? sugerenciasDeLlenado(r.tipoClave, r.nombreCorto) : [];
  return (
    <div className="flex flex-col gap-2 border-t border-separador pt-3 first-of-type:border-t-0 first-of-type:pt-0">
      <div className="flex items-start gap-3">
        <div className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-2 gap-y-1">
          <span className="text-cuerpo font-semibold text-texto [overflow-wrap:anywhere]">
            {nombre}
          </span>
          {r.tipo === "pieza" ? (
            <span className="text-pie text-texto-secundario tabular-nums">{r.clave}</span>
          ) : (
            <Insignia tono="gris" icono="capas">
              Juego completo
            </Insignia>
          )}
          {r.complemento ? <Insignia tono="acento">Opcional</Insignia> : null}
        </div>
        {r.complemento ? (
          <Interruptor
            etiquetaAccesible={`Pedir ${nombre}`}
            checked={llenado.pedir}
            onChange={(e) => alCambiar({ pedir: e.currentTarget.checked })}
          />
        ) : null}
      </div>
      {r.tipo === "pieza" && llenado.pedir ? (
        <>
          <div className="flex min-h-11 items-center justify-between gap-3">
            <span id={`${id}-cuantas`} className="text-subencabezado text-texto">
              ¿Cuántas vas a ocupar?
            </span>
            <Stepper
              etiqueta={`cuántas de ${nombre}`}
              valor={llenado.cuantas ?? 0}
              minimo={0}
              maximo={20}
              formato={(v) => (v ? String(v) : "—")}
              alCambiar={(v) => alCambiar({ cuantas: v || null })}
            />
          </div>
          <label className="flex flex-col">
            <span className="sr-only">Medidas de {nombre}</span>
            <input
              value={llenado.complemento}
              onChange={(e) => alCambiar({ complemento: e.currentTarget.value })}
              maxLength={COMPLEMENTO_MAX}
              autoComplete="off"
              placeholder={`p. ej. ${sugerencias[0] ?? "todas las medidas"}`}
              className="min-h-11 w-full rounded-[10px] bg-superficie px-3 text-cuerpo text-texto outline-none placeholder:text-texto-terciario focus-visible:outline-3 focus-visible:outline-foco"
            />
          </label>
          <div
            role="group"
            aria-label={`Sugerencias para ${nombre}`}
            className="flex flex-wrap gap-1.5"
          >
            {sugerencias.map((s) => {
              const puesta = tieneSugerencia(llenado.complemento, s);
              return (
                <button
                  key={s}
                  type="button"
                  aria-pressed={puesta}
                  onClick={() =>
                    alCambiar({
                      complemento: tocarSugerencia(llenado.complemento, s, COMPLEMENTO_MAX),
                    })
                  }
                  className={clases(
                    "relative inline-flex min-h-9 items-center rounded-full px-3 text-subencabezado whitespace-nowrap after:absolute after:-inset-y-1 after:inset-x-0 after:content-[''] focus-visible:outline-3 focus-visible:outline-foco",
                    puesta
                      ? "bg-acento-suave font-semibold text-acento"
                      : "bg-relleno text-texto active:bg-relleno-fuerte",
                  )}
                >
                  {puesta ? (
                    <Icono nombre="cheque" tamano={13} grosor={2.8} className="mr-1" />
                  ) : null}
                  {s}
                </button>
              );
            })}
          </div>
        </>
      ) : null}
    </div>
  );
}
