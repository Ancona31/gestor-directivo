/**
 * Cómo se reparte la programación pública en hojas (maqueta aprobada por Ángel el 26-dic): por sala, y una
 * sala que cabe completa no se parte. El nombre de la sala va una vez, con sus turnos debajo; solo se repite si
 * la sala pasa a otra hoja. Las alturas ya vienen medidas; aquí solo se acomodan. Sin Next ni React.
 */

export interface SalaMedida {
  /** Lo que mide su nombre. */
  nombre: number;
  /** Por turno: su celda de la izquierda (sin el nombre) y cada una de sus cirugías. */
  turnos: readonly { celda: number; filas: readonly number[] }[];
}

/** Un trozo de turno en una hoja: de la cirugía `desde` hasta antes de `hasta`. */
export interface TrozoDeHoja {
  sala: number;
  turno: number;
  desde: number;
  hasta: number;
  /** El primero de su sala en esta hoja: lleva el nombre. */
  nombra: boolean;
  /** La sala viene de la hoja anterior: «continúa». */
  sigue: boolean;
}

/** Lo que agrega «continúa» a la celda de la izquierda. */
const RENGLON_CONTINUA = 18;

export function repartirEnHojas(salas: readonly SalaMedida[], alto: number): TrozoDeHoja[][] {
  const hojas: TrozoDeHoja[][] = [[]];
  let usado = 0;
  const hojaNueva = () => {
    hojas.push([]);
    usado = 0;
  };
  const enBlanco = () => !hojas.at(-1)!.length;
  const suma = (n: readonly number[]) => n.reduce((a, b) => a + b, 0);

  salas.forEach(({ nombre, turnos }, sala) => {
    const completa = suma(
      turnos.map((t, i) => Math.max(t.celda + (i ? 0 : nombre), suma(t.filas))),
    );
    if (!enBlanco() && usado + completa > alto && completa <= alto) hojaNueva();
    turnos.forEach((t, turno) => {
      let desde = 0;
      let filas = 0;
      const nombra = () => hojas.at(-1)!.at(-1)?.sala !== sala;
      const sigue = () => nombra() && (turno > 0 || desde > 0);
      const celda = () => t.celda + (nombra() ? nombre : 0) + (sigue() ? RENGLON_CONTINUA : 0);
      const cierra = (hasta: number) => {
        if (hasta <= desde) return;
        usado += Math.max(celda(), filas);
        hojas.at(-1)!.push({ sala, turno, desde, hasta, nombra: nombra(), sigue: sigue() });
        desde = hasta;
        filas = 0;
      };
      t.filas.forEach((f, i) => {
        // Una cirugía más alta que la hoja entera va sola: no hay dónde quepa.
        if (usado + Math.max(celda(), filas + f) > alto && (i > desde || !enBlanco())) {
          cierra(i);
          hojaNueva();
        }
        filas += f;
      });
      cierra(t.filas.length);
    });
  });
  return hojas;
}
