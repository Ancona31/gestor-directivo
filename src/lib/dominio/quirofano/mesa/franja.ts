/**
 * La franja «Liberar la de mañana» de Mi servicio y la Colegiada (maqueta aprobada por Ángel el
 * 25-dic): cómo va la programación oficial y qué toca hacer, solo para moderadores.
 *
 * Aquí no hay regla propia: la ventana, la hora y los festivos los decide la base (`app.mesa_oficial`),
 * y qué falta liberar es lo mismo que dice el tablero del jefe (`porLiberarOficial`). Aquí solo se
 * pone en palabras. Sin Next ni React.
 */
import { porLiberarOficial } from "@/lib/dominio/calendario-servicio/liberar";
import { paredEn } from "@/lib/dominio/fechas";
import { diasEntre, fechaLarga, mayuscula, sumarDias } from "../dia";
import {
  contar,
  faltantes,
  momentoOficial,
  msHastaLiberar,
  rangoDias,
  situacionOficial,
  type CambioOficial,
  type DiaOficial,
  type LecturaOficial,
} from "./oficial";

/** espera: aún no es hora · lista · tarde: ya empezó el día sin liberar · cambio · hecha. */
export type EstadoFranja = "espera" | "lista" | "tarde" | "cambio" | "hecha";

export interface FranjaOficial {
  estado: EstadoFranja;
  titulo: string;
  detalle: string;
  boton: string;
  /** El mismo botón donde no cabe entero (teléfono). */
  botonCorto: string;
  /** El título de su hoja: «Liberar la de mañana», «Liberar sábado a lunes». */
  tituloHoja: string;
  /** Los días de los que habla, en orden. */
  dias: DiaOficial[];
  /** La de hoy también falta y se libera aparte (desde las 14:00, entre semana). */
  hoyAparte: DiaOficial[];
}

const PARTICULAS = new Set(["DE", "DEL", "LA", "LAS", "LOS", "Y", "E"]);
/** «G.P.F.»: el primer nombre y los dos apellidos, igual que la mesa (`app.mesa_iniciales`). */
export function inicialesPaciente(nombre: string): string {
  const w = nombre
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toUpperCase()
    .split(/\s+/)
    .filter((x) => /^[A-Z]/.test(x) && !PARTICULAS.has(x));
  return (w.length > 3 ? [w[0], ...w.slice(-2)] : w).map((x) => `${x[0]}.`).join("");
}

/** «Rosa M. K.»: el primer nombre entero y la inicial de los apellidos. */
export function nombreConIniciales(nombre: string): string {
  const w = nombre
    .trim()
    .split(/\s+/)
    .filter((x) => x && !PARTICULAS.has(x.toUpperCase()));
  const apellidos = w.length > 3 ? w.slice(-2) : w.slice(1);
  return [w[0], ...apellidos.map((x) => `${x[0].toUpperCase()}.`)].filter(Boolean).join(" ");
}

/** «Sala 1, matutino, 08:00–09:30», como lo dice la base (`app.oficial_lugar`). */
function lugarDe(x: string | null) {
  const m = /^(.+), ([^,;]+), (\d\d:\d\d)–(\d\d:\d\d)$/.exec(x ?? "");
  return m && !m[1].includes(";") ? { sala: m[1], turno: m[2], inicio: m[3] } : null;
}

/** Un cambio en una frase: «Rosa M. K. pasó de Sala 1 a Sala 2». */
export function fraseDeCambio(c: CambioOficial, nombrar: (nombre: string) => string): string {
  const quien = c.paciente ? nombrar(c.paciente) : "una cirugía sin nombre";
  if (c.tipo === "nueva") return `Se agregó ${quien}`;
  if (c.tipo === "quitada") return `Ya no va ${quien}`;
  const [de, a] = [lugarDe(c.de), lugarDe(c.a)];
  if (de && a) {
    if (de.sala !== a.sala) return `${mayuscula(quien)} pasó de ${de.sala} a ${a.sala}`;
    if (de.turno !== a.turno) return `${mayuscula(quien)} pasó de ${de.turno} a ${a.turno}`;
    if (de.inicio !== a.inicio)
      return `${mayuscula(quien)} pasó de las ${de.inicio} a las ${a.inicio}`;
    return `${mayuscula(quien)} cambió de duración`;
  }
  return `Cambiaron datos de ${quien}`;
}

/** «Publicar versión 2», o todas las de los días que cambiaron. */
export const textoPublicar = (dias: readonly DiaOficial[]) =>
  dias.length === 1
    ? `Publicar versión ${(dias[0].versiones[0]?.version ?? 1) + 1}`
    : "Publicar versiones nuevas";

const cirugias = (dias: readonly DiaOficial[]) => dias.reduce((n, d) => n + d.filas.length, 0);
const nombreDia = (f: string) => fechaLarga(f).split(" ")[0];
const TANTAS = ["", "", "las dos", "las tres", "las cuatro", "las cinco"];

/** «la de mañana», «la de hoy», «la del lunes»; varios: «sábado a lunes», «hoy a lunes». */
export function laDe(dias: readonly string[], hoy: string): string {
  const [a, b] = [dias[0], dias[dias.length - 1]];
  if (a === b)
    return a === hoy
      ? "la de hoy"
      : a === sumarDias(hoy, 1)
        ? "la de mañana"
        : `la del ${nombreDia(a)}`;
  // En un puente de más de una semana el puro nombre del día no alcanza.
  if (diasEntre(a, b) > 6) return rangoDias(dias);
  return `${a === hoy ? "hoy" : nombreDia(a)} a ${nombreDia(b)}`;
}

/** «Jueves 14» o «16 al 18 de enero». */
export function cuandoFranja(dias: readonly string[]): string {
  const [a, b] = [dias[0], dias[dias.length - 1]];
  if (a === b) return mayuscula(fechaLarga(a).replace(/ de \S+$/, ""));
  if (a.slice(0, 7) !== b.slice(0, 7)) return rangoDias(dias);
  return `${Number(a.slice(8))} al ${fechaLarga(b).replace(/^\S+ /, "")}`;
}

function cuentas(dias: readonly DiaOficial[]): string {
  const n = cirugias(dias);
  return `${contar(n, "cirugía")}${dias.length > 1 && n > 1 ? " juntas" : ""}`;
}
/** «1 sin cama»: lo que más falta, para que quepa; la hoja dice todo. */
const loQueFalta = (dias: readonly DiaOficial[]) => {
  const f = faltantes(dias)[0];
  return f ? `${f.filas.length} sin ${f.que}` : null;
};

function versionYHora(l: LecturaOficial, d: DiaOficial): string {
  const v = d.versiones[0];
  const cuando = momentoOficial(v.en, l.zona);
  const deHoy = paredEn(new Date(v.en), l.zona).slice(0, 10) === l.hoy;
  return `versión ${v.version} · ${deHoy ? `hoy ${cuando.slice(-5)}` : cuando}`;
}

const renglon = (...partes: (string | null)[]) => partes.filter(Boolean).join(" · ");

/**
 * Lo que dice la franja, o null si no hay nada que decir (sin cirugías por delante). `l` es la lectura
 * sin día: la de lo que toca. En orden: lo que falta liberar, lo que cambió, lo que espera a las
 * 14:00 y lo ya liberado. `nombrar`: cómo se dice el paciente en la franja (la mesa, solo iniciales).
 */
export function franjaOficial(
  l: LecturaOficial,
  nombrar: (nombre: string) => string = inicialesPaciente,
): FranjaOficial | null {
  const de = (fechas: readonly string[]) => l.dias.filter((d) => fechas.includes(d.fecha));

  const falta = porLiberarOficial(l);
  if (falta) {
    const dias = de(falta.dias);
    const tarde = falta.dias[0] === l.hoy;
    const la = laDe(falta.dias, l.hoy);
    const varios = dias.length > 1;
    const boton = varios
      ? `Liberar ${TANTAS[dias.length] ?? "todas"}`
      : `Liberar ${laDe(falta.dias, l.hoy)}`;
    const primera = dias[0].filas.map((f) => f.inicio).sort()[0];
    return {
      estado: tarde ? "tarde" : "lista",
      titulo: tarde
        ? varios
          ? `De ${la} no se liberó`
          : "La de hoy no se liberó"
        : `Falta liberar ${la}`,
      detalle: renglon(
        cuandoFranja(falta.dias),
        cuentas(dias),
        falta.hoyAparte
          ? "la de hoy también falta"
          : tarde && primera
            ? `la primera, a las ${primera}`
            : loQueFalta(dias),
      ),
      boton,
      botonCorto: "Liberar",
      tituloHoja: `Liberar ${la}`,
      dias,
      hoyAparte: falta.hoyAparte ? de([l.hoy]) : [],
    };
  }

  const s = situacionOficial(l, l.dia);
  const cambiados = l.dias.filter(
    (d) =>
      d.cambios.length &&
      (d.fecha === l.hoy || s.ambito.some((x) => x.fecha === d.fecha)) &&
      d.fecha >= l.hoy,
  );
  if (cambiados.length) {
    const n = cambiados.reduce((t, d) => t + d.cambios.length, 0);
    const uno = cambiados.length === 1 ? cambiados[0] : null;
    const boton = textoPublicar(cambiados);
    const fechas = cambiados.map((d) => d.fecha);
    return {
      estado: "cambio",
      titulo: `${mayuscula(laDe(fechas, l.hoy))} ${uno ? "tiene" : "tienen"} ${contar(n, "cambio")} sin publicar`,
      detalle: `${fraseDeCambio(cambiados[0].cambios[0], nombrar)}${
        n > 1 ? ` y ${contar(n - 1, "cambio")} más` : ""
      }. ${
        uno
          ? `En el enlace sigue la versión ${uno.versiones[0].version}.`
          : "En el enlace siguen las versiones de antes."
      }`,
      boton,
      botonCorto: "Publicar",
      tituloHoja: boton,
      dias: cambiados,
      hoyAparte: [],
    };
  }

  if (!cirugias(s.ambito)) return null;
  const fechas = s.ambito.map((d) => d.fecha);
  const la = mayuscula(laDe(fechas, l.hoy));
  if (s.liberada)
    return {
      estado: "hecha",
      titulo: fechas.length > 1 ? `${la} ya está liberado` : `${la} ya está liberada`,
      detalle: mayuscula(versionYHora(l, s.ambito[0])),
      boton: "Compartir",
      botonCorto: "Compartir",
      tituloHoja: "Compartir",
      dias: s.ambito,
      hoyAparte: [],
    };
  if (!s.espera) return null;
  return {
    estado: "espera",
    titulo: `${la} se libera a las ${l.horaDeLiberar}`,
    detalle: renglon(cuandoFranja(fechas), cuentas(s.ambito), loQueFalta(s.ambito)),
    boton: "Ver borrador",
    botonCorto: "Ver",
    tituloHoja: "Borrador",
    dias: s.ambito,
    hoyAparte: [],
  };
}

/** Hasta lo próximo que cambia solo: las 14:00 o la medianoche de la unidad (un poco después). */
export function msHastaElCambio(ahora: Date, zona: string): number {
  const [h, m, s] = paredEn(ahora, zona).slice(11, 19).split(":").map(Number);
  const medianoche = (86_400 - (h * 3600 + m * 60 + s)) * 1000 + 1500;
  return Math.min(medianoche, msHastaLiberar(ahora, zona));
}
