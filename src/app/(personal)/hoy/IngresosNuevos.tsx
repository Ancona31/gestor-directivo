"use client";

import { clases, EnlaceTransicion, Icono } from "@/componentes/ui";
import { CifraToque } from "../_piso/piezas";
import { TARJETA } from "./piezas-hoy";

/**
 * «Ingresos nuevos» (Ángel, 4 dic): lo primero que llega a ver quien recibe, sin desplegar nada.
 * «¿Cuántos nuevos llegaron?, ¿cuántos tenemos de alta?, ¿cuántos no se han ido?»
 *  - Ingresos nuevos: los del día de guardia anterior (los entrega la guardia anterior), con
 *    cuántos traen pendientes y cuántos esperan cama (app.guardia_anterior_del_piso, 0580);
 *  - De alta: listos para alta más altas demoradas; no se han ido: las demoradas (los mismos de
 *    «Salidas»).
 * Cada cifra abre su lista con un toque (cama, paciente, diagnóstico, hora, vía, lo que trae y lo
 * que le falta). «Cómo va la guardia» sigue con los ingresos que van de la guardia en curso.
 */
export function IngresosNuevos({
  dia,
  guardia,
  ingresos,
  conPendientes,
  sinCama,
  deAlta,
  noSeHanIdo,
  alAbrirLista,
  enlace,
  className,
}: {
  /** «jueves 3»: el día de guardia de esos ingresos. */
  dia: string;
  /** Letra de la guardia que los entrega, si hay rol. */
  guardia: string | null;
  ingresos: number;
  conPendientes: number;
  sinCama: number;
  deAlta: number;
  noSeHanIdo: number;
  /** Abre la lista de cada cifra (Resumen de piso). */
  alAbrirLista?: (clave: string) => void;
  /** Sin listas aquí (tablero del jefe): un enlace lleva a Resumen de piso, donde están. */
  enlace?: string;
  className?: string;
}) {
  const abrir = (clave: string) => (alAbrirLista ? () => alAbrirLista(clave) : undefined);
  return (
    <section
      data-ingresos-nuevos={ingresos}
      aria-label="Ingresos nuevos"
      className={clases(TARJETA, "flex flex-col gap-2 px-4 py-3 lg:px-3 lg:py-2.5", className)}
    >
      <h2 className="flex flex-wrap items-baseline gap-x-2 text-encabezado font-bold text-texto">
        <span className="inline-flex items-center gap-1.5">
          <Icono nombre="persona-mas" tamano={16} grosor={2.2} className="text-acento" />
          Ingresos nuevos
        </span>
        <span className="text-pie font-normal text-texto-secundario">
          Guardia del {dia}
          {guardia ? ` · los entrega la Guardia ${guardia}` : ""}
        </span>
      </h2>
      <div className="flex flex-wrap gap-x-5 gap-y-1">
        <CifraToque
          n={ingresos}
          texto={ingresos === 1 ? "ingreso nuevo" : "ingresos nuevos"}
          alTocar={abrir("ingn")}
        />
        <CifraToque n={conPendientes} texto="con pendientes" alTocar={abrir("ingnp")} />
        <CifraToque n={sinCama} texto="esperan cama" alTocar={abrir("ingnsc")} />
        <CifraToque n={deAlta} texto="de alta" alTocar={abrir("alt")} />
        <CifraToque n={noSeHanIdo} texto="no se han ido" alTocar={abrir("det")} />
      </div>
      {enlace ? (
        <EnlaceTransicion
          href={enlace}
          transicion="avanzar"
          className="inline-flex items-center gap-0.5 self-start text-pie font-semibold text-acento"
        >
          Ver en Resumen de piso
          <Icono nombre="chevron-derecha" tamano={12} grosor={2.4} />
        </EnlaceTransicion>
      ) : null}
    </section>
  );
}
