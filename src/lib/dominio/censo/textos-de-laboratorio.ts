/**
 * «Pasar a laboratorios» (pedido 98; Ángel, 26 dic: «Sí, propuesta 3»): lo que se había cerrado como texto o con
 * pura foto. De cada parte del texto se propone estudio, número y unidad; la persona los revisa, elige el día de la
 * toma y guarda. Nada se da por bueno solo: lo que no se lee sin duda se queda vacío.
 */
import {
  RENGLONES_FIJOS,
  bateriaEnBlanco,
  entradaDeBateria,
  limpiarNumero,
  problemaBateria,
  restarDias,
  type BorradorBateria,
  type EntradaBateria,
  type FijoBateria,
  type OtroBateria,
} from "./bateria";
import { leerPieza, nombreDelEstudio, unidadesDe } from "./estudios-pendiente";
import { DIAS_MAXIMOS_TOMA, type Adjunto } from "./laboratorios";
import {
  estudiosEnValor,
  numerosEnValor,
  restoDelValor,
  unicoSeguro,
} from "./lectura-de-laboratorios";
import { fechaEnZona } from "@/lib/dominio/fechas";

/** Una vez que se anotó un resultado como texto (app.labs_en_texto). */
export interface LabEnTexto {
  pendiente_id: string;
  /** Lo que se había pedido. */
  pedido: string | null;
  para: "vpo" | "vpa" | null;
  anotado_en: string;
  por: string | null;
  solo_foto: boolean;
  /** Las partes que faltan por pasar, tal como se escribieron. */
  partes: string[];
  fotos: Adjunto[];
}

export const TITULO_EN_TEXTO = "Anotados como texto";
export const NOTA_EN_TEXTO = "No cuentan para los avisos hasta pasarlos a laboratorios.";

/** Un resultado que sale de una parte del texto: en su renglón o con su nombre. */
export type ResultadoDelTexto =
  | { clase: "fijo"; id: string; clave: FijoBateria; valor: string }
  | { clase: "otro"; id: string; otro: OtroBateria };

export interface ParteDelTexto {
  parte: string;
  resultados: ResultadoDelTexto[];
  /** Trae más números que resultados propuestos: hay que mirar que no falte ninguno. */
  masNumeros: boolean;
  /** La persona ya revisó esta parte. Con una sola, basta con guardar. */
  confirmada: boolean;
}

const NUMERO = /[0-9]+(?:[.,][0-9]+)*/g;
/** «Troponina: 0.8 ng/mL», «proBNP > 1450»: nombre, número y lo demás como unidad. */
const NOMBRE_VALOR =
  /^([^0-9<>=:]*[^0-9<>=:\s])\s*[:=]?\s*([<>]?\s*[0-9]+(?:[.,][0-9]+)?)\s*(\D*)$/;
const SOLO_VALOR = /^([<>]?\s*[0-9]+(?:[.,][0-9]+)?)\s*(\D*)$/;

const enSuRenglon = (k: FijoBateria, n: string | undefined) => {
  if (!n) return "";
  const v = Number(n.replace(",", "."));
  // Las plaquetas van en miles.
  return limpiarNumero(String(k === "plaquetas" && v >= 5000 ? v / 1000 : v));
};

/** Lo que se propone para una parte. `pedido`: el nombre, si el texto solo trae el número. */
export function resultadosDeParte(
  parte: string,
  pedido: string | null,
  soloFoto = false,
): ResultadoDelTexto[] {
  const fijo = (clave: FijoBateria, valor = ""): ResultadoDelTexto => ({
    clase: "fijo",
    id: `${parte}:${clave}`,
    clave,
    valor,
  });
  const otro = (nombre: string, valor: string, unidad: string, i = 0): ResultadoDelTexto => {
    const suyas = unidadesDe(nombre);
    return {
      clase: "otro",
      id: `${parte}:${i}`,
      otro: {
        id: `${parte}:${i}`,
        nombre: nombreDelEstudio(nombre),
        valor,
        unidad: unidad || (suyas.length === 1 ? suyas[0] : ""),
        de: parte,
      },
    };
  };
  if (soloFoto) {
    const k = unicoSeguro(parte);
    if (k) return [fijo(k)];
    const p = leerPieza(parte);
    return p.clase === "renglones"
      ? p.renglones.map((r, i) => otro(r.nombre, "", r.unidad, i))
      : [otro(p.clase === "abierta" ? "" : parte, "", "")];
  }
  const claves = estudiosEnValor(parte);
  if (claves.length) {
    const n = numerosEnValor(parte);
    // «Hb 8.5 glucosa capilar 260»: lo demás con su nombre, para que no se pierda.
    const resto = claves.every((k) => n[k]) ? restoDelValor(parte) : "";
    return [
      ...claves.map((k) => fijo(k, enSuRenglon(k, n[k]))),
      ...(/[0-9]/.test(resto) && resto !== parte ? resultadosDeParte(resto, null) : []),
    ];
  }
  const texto = parte.trim();
  const m = NOMBRE_VALOR.exec(texto);
  if (m) return [otro(m[1], m[2].replace(/\s+/g, ""), m[3].trim().slice(0, 20))];
  const v = SOLO_VALOR.exec(texto);
  const k = pedido ? unicoSeguro(pedido) : null;
  if (v && k) {
    // En otra unidad, el número lo escribe la persona.
    const dudoso = /^[<>]/.test(v[1]) || /mmol|^\s*g\s*\/\s*l$/i.test(v[2]);
    return [fijo(k, dudoso ? "" : enSuRenglon(k, v[1]))];
  }
  if (v) return [otro(pedido ?? "", v[1].replace(/\s+/g, ""), v[2].trim().slice(0, 20))];
  // Sin número («Negativo») o con varios: el nombre de lo pedido y el texto, si cabe.
  return [otro(pedido ?? "", texto.length <= 40 ? texto : "", "")];
}

export function partesDelTexto(t: LabEnTexto): ParteDelTexto[] {
  return t.partes.map((parte) => {
    const resultados = resultadosDeParte(
      parte,
      t.partes.length === 1 ? t.pedido : null,
      t.solo_foto,
    );
    return {
      parte,
      resultados,
      masNumeros:
        !t.solo_foto &&
        (parte.replace(/[a-z]+[0-9]+[a-z]*/gi, " ").match(NUMERO) ?? []).length > resultados.length,
      confirmada: t.partes.length === 1,
    };
  });
}

/** Los días de un toque: el que se anotó y los dos de antes, por su fecha. Ninguno viene elegido. */
export function diasDelTexto(t: Pick<LabEnTexto, "anotado_en">, zona: string | null): string[] {
  const dia = fechaEnZona(new Date(t.anotado_en), zona);
  return [dia, restarDias(dia, 1), restarDias(dia, 2)];
}

/** El primer día que acepta la base. */
export const primerDiaDeToma = (ingresoEn: string, zona: string | null) =>
  restarDias(fechaEnZona(new Date(ingresoEn), zona), DIAS_MAXIMOS_TOMA);

function borradorDe(partes: readonly ParteDelTexto[], fecha: string | null) {
  const b: BorradorBateria = { ...bateriaEnBlanco(), fecha, atajo: "otra" };
  const de: Partial<Record<FijoBateria, string>> = {};
  for (const p of partes)
    if (p.confirmada)
      for (const r of p.resultados)
        if (r.clase === "fijo") {
          b.valores[r.clave] = r.valor;
          de[r.clave] = p.parte;
        } else b.otros.push({ ...r.otro, de: p.parte, sinSaltar: true });
  return { b, de };
}

/** Lo que la base rechazaría, o lo que se perdería de vista (null si está bien). */
export function problemaDelTexto(
  partes: readonly ParteDelTexto[],
  fecha: string | null,
  o: { anotadoEn: string; ingresoEn: string; ahora: Date; zona: string | null },
): string | null {
  const elegidas = partes.filter((p) => p.confirmada);
  if (!elegidas.length) return "Confirma al menos un resultado";
  const vistas = new Set<FijoBateria>();
  for (const p of elegidas) {
    if (!p.resultados.length) return `Falta el resultado de «${p.parte}»`;
    for (const r of p.resultados) {
      if (r.clase !== "fijo") continue;
      const nombre = RENGLONES_FIJOS[r.clave].nombre;
      if (!r.valor.trim()) return `Falta el número de ${nombre}`;
      if (vistas.has(r.clave))
        return `${nombre} está dos veces: pásalas por separado, cada una con su día`;
      vistas.add(r.clave);
    }
  }
  if (!fecha) return "Elige el día en que se tomó la muestra";
  const anotado = fechaEnZona(new Date(o.anotadoEn), o.zona);
  if (fecha > anotado) return "La toma no puede ser después del día en que se anotó";
  const { b } = borradorDe(partes, fecha);
  return problemaBateria(b, new Date(o.ingresoEn), o.ahora, undefined, o.zona);
}

/** Lo que recibe app.fn_pasar_a_laboratorios. Supone `problemaDelTexto(...) === null`. */
export function entradaDelTexto(
  partes: readonly ParteDelTexto[],
  fecha: string,
  o: { ahora: Date; zona: string | null },
): EntradaBateria {
  const { b, de } = borradorDe(partes, fecha);
  return entradaDeBateria(b, { ...o, de });
}
