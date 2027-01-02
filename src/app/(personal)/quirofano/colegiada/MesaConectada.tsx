"use client";

import type { ReactNode } from "react";
import { Mesa } from "@/componentes/quirofano/mesa/Mesa";
import { useLlegadaDeProgramar } from "@/componentes/quirofano/useLlegadaDeProgramar";
import type { Regreso } from "@/componentes/quirofano/mesa/CirugiasSemana";
import type { CargaMesa } from "@/lib/datos/quirofano/mesa/carga";
import { useQuirofanoEnVivo } from "../_mi-servicio/enVivo";

/**
 * La mesa de la colegiada con datos reales (P1): lo que leyó el servidor y, en vivo, «leer de nuevo»
 * cuando otra persona cambia algo de Quirófano en el rango que se ve (tema `quirofano:<unidad>`; sin
 * canal, el sondeo de la huella). Lo usan las dos rutas: la del bloque Quirófano y la de PIN.
 */
export function MesaConectada({
  carga,
  enlaceSubir = null,
  inicioBarra,
  regreso = null,
  rutaConfiguracion,
  dentroDeLaApp = false,
  yo,
  programarInicial = null,
}: {
  carga: CargaMesa;
  enlaceSubir?: string | null;
  inicioBarra?: ReactNode;
  regreso?: Regreso | null;
  /** A dónde lleva el engrane del moderador (con jefatura, Configuración › Quirófano › Colegiada). */
  rutaConfiguracion?: string;
  /** En el bloque Quirófano (con su selector de bloques), no en /colegiada. */
  dentroDeLaApp?: boolean;
  /** Quien mira: lo suyo no se relee dos veces. */
  yo: string | null;
  /** `?programar=<cirugía>`, en minúsculas. */
  programarInicial?: string | null;
}) {
  const llegada = useLlegadaDeProgramar(programarInicial);
  useQuirofanoEnVivo(carga.huella, carga.desde, carga.hasta, yo, {
    pantalla: "mesa",
    enPantalla: carga,
  });
  return (
    <Mesa
      lectura={carga.lectura}
      cola={carga.cola}
      vista={carga.vista}
      dia={carga.dia}
      bandeja={carga.bandeja}
      avisos={carga.avisos}
      oficial={carga.oficial}
      cirugias={carga.cirugias}
      mes={carga.mes}
      mesInicio={carga.mesInicio}
      hoy={carga.hoy}
      enlaceSubir={enlaceSubir}
      inicioBarra={inicioBarra}
      regreso={regreso}
      rutaConfiguracion={rutaConfiguracion}
      dentroDeLaApp={dentroDeLaApp}
      programarInicial={llegada.id}
      llegada={llegada.n}
      alSoltarLlegada={llegada.alSoltar}
    />
  );
}
