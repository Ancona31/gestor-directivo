"use client";

import { useState } from "react";
import { congelar, type DatoCambiado, type Visto } from "@/lib/dominio/guardado";
import {
  abrirBorrador,
  dejarLoDeAhora,
  editarBorrador,
  releerBorrador,
  textosDeHorario,
  tocado,
  type BorradorHorario,
  type HorarioVisto,
} from "@/lib/dominio/quirofano/mesa/choque-horario";
import {
  horariosParaGuardar,
  mismosHorarios,
  type HorariosPorTurno,
} from "@/lib/dominio/quirofano/mesa/configuracion";
import { fallaDeAccionCallada } from "@/lib/navegacion/acciones";
import { guardarHorarioAccion } from "@/lib/servidor/quirofano/mesa/configuracion";
import type { SinPisar } from "./comun";

/**
 * Un horario a medias (1376). Si la pantalla se vuelve a leer porque otra persona guardó, lo que no se ha tocado se pone
 * al día y lo escrito se queda, junto con lo que se veía al tocarlo: al guardar, la base dice si otra persona ya cambió
 * esa misma hora.
 */
export function useBorradorHorario(guardado: HorariosPorTurno, versionActual: number | undefined) {
  const [b, setB] = useState(() => abrirBorrador(guardado));
  const [pintado, setPintado] = useState(guardado);
  if (!mismosHorarios(pintado, guardado)) {
    setPintado(guardado);
    setB(releerBorrador(b, guardado));
  }
  // Con la protección apagada manda la versión: la de cuando se empezó a editar.
  const [version, setVersion] = useState<number | undefined | "ahora">(versionActual);
  const editando = tocado(b);
  if (!editando && version !== versionActual) setVersion(versionActual);

  /**
   * Guarda lo escrito, del hospital (`salaId` null) o de una sala. Al dejar una hora, queda como la puso la otra persona
   * y se guardan las demás.
   */
  function guardar(
    sinPisar: SinPisar,
    d: {
      salaId: string | null;
      /** «Horario del hospital». */
      de: string;
      /** De una sala: si ya tenía el suyo. */
      propio?: boolean;
      /** Se dejó que vaya con el del hospital. */
      alDejarSinPropio?: () => void;
    },
  ) {
    let queda = b;
    const paso = ({ valor }: BorradorHorario) => {
      const horarios = horariosParaGuardar(valor);
      return {
        envio: ["horario", d.salaId, horarios],
        lanzar: (visto: Visto<HorarioVisto>, clave: string) =>
          guardarHorarioAccion({
            salaId: d.salaId,
            horarios,
            version: version === "ahora" ? versionActual : version,
            visto,
            clave,
          }).catch(fallaDeAccionCallada),
        textos: (c: DatoCambiado, visto: Visto<HorarioVisto>) =>
          textosDeHorario(c, valor, visto, d.de),
      };
    };
    return sinPisar.guardar({
      ...paso(b),
      visto: congelar<HorarioVisto>(
        d.propio === undefined ? b.visto : { ...b.visto, propio: d.propio },
      ),
      alDejar: (dato) => {
        if (dato.dato === "propio") {
          d.alDejarSinPropio?.();
          return null;
        }
        queda = dejarLoDeAhora(queda, dato);
        setB((x) => dejarLoDeAhora(x, dato));
        return tocado(queda) ? paso(queda) : null;
      },
    });
  }

  return {
    valor: b.valor,
    visto: b.visto,
    tocado: editando,
    guardar,
    editar: (h: HorariosPorTurno) => setB((x) => editarBorrador(x, h)),
    /** Lo escrito se tira: vuelve a lo guardado. */
    descartar: (h: HorariosPorTurno = guardado) => setB(abrirBorrador(h)),
    /** Quedó guardado: lo escrito es lo que hay mientras llega la lectura nueva. */
    quedo: () => setB((x) => abrirBorrador(x.valor)),
    /** La versión cambió: ya se avisó; el siguiente intento va con la de ahora. */
    reintentar: () => setVersion("ahora"),
  };
}
