/**
 * Juntar tareas en tandas y decir por qué (spec de la pendientera §3.5; maqueta «modo»: «Imprimir 4
 * solicitudes de laboratorio · Camas 301, 302, 305 y 307»). Lo que se hace sentado se junta por
 * clase y zona (una vuelta a la impresora); lo de pie de cama, por paciente (una visita a la cama).
 * El recorrido sigue el orden de camas, los graves primero.
 */
import { tituloDeClase } from "./clasificacion";
import type { Aporte, LugarTarea, Tanda, Tarea } from "./tipos";

/** Puntos extra por cada tarea de más en una tanda (juntar ahorra vueltas), con tope. */
export const EXTRA_POR_TAREA = 5;
export const EXTRA_TOPE = 20;

/** Orden de cama «301» < «302» < «1101»; sin cama al final. */
export function compararCama(a: string | null, b: string | null): number {
  return (a ?? "~").localeCompare(b ?? "~", "es", { numeric: true });
}

/** Zona del paciente: piso, cama de otro servicio, o donde espera cama. */
function zona(t: Tarea): string {
  const p = t.paciente;
  if (p.cama === null && p.enEspera) return `espera:${p.lugarEspera ?? "urgencias"}`;
  if (p.camaAjena) return "otro_piso";
  return "piso";
}

/** Orden dentro de una tanda: graves primero, luego la ruta por cama, luego el nacimiento. */
export function ordenRuta(a: Tarea, b: Tarea): number {
  return (
    Number(b.paciente.grave) - Number(a.paciente.grave) ||
    compararCama(a.paciente.cama, b.paciente.cama) ||
    (a.pendiente?.nacioEn ?? "").localeCompare(b.pendiente?.nacioEn ?? "") ||
    a.id.localeCompare(b.id)
  );
}

/**
 * Orden de las tandas: lo urgente del servicio (transfundir, ambulancia…) va antes que todo, sin
 * importar cuántas tareas junte otra tanda; luego más puntos; empate: la más vieja, luego la clave
 * (determinista).
 */
export function ordenTandas(a: Tanda, b: Tanda): number {
  return (
    urgente(b) - urgente(a) ||
    b.puntos - a.puntos ||
    masVieja(a).localeCompare(masVieja(b)) ||
    a.clave.localeCompare(b.clave)
  );
}
const urgente = (t: Tanda) =>
  t.tareas.some((x) => x.aportes.some((a) => a.familia === "clinica" && a.factor === "urgente"))
    ? 1
    : 0;
const masVieja = (t: Tanda) => t.tareas.map((x) => x.pendiente?.nacioEn ?? "~").sort()[0] ?? "~";

/** «la 301», «urgencias», «Paciente Prueba 3». */
export function lugarDe(t: Pick<Tarea, "paciente">): string {
  const p = t.paciente;
  return p.cama ? `la ${p.cama}` : p.enEspera ? (p.lugarEspera ?? "urgencias") : p.nombre;
}

/** «Cama 301», «Camas 301, 302 y 307», «Camas 301 a 307», «… · 1 en urgencias». */
export function dondeDe(tareas: readonly Tarea[]): string {
  const camas = [
    ...new Set(tareas.map((t) => t.paciente.cama).filter((c): c is string => !!c)),
  ].sort(compararCama);
  // Sin cama se cuentan pacientes, no tareas (dos placas del mismo paciente son uno).
  const sinCama = new Map<string, Set<string>>();
  for (const t of tareas) {
    if (t.paciente.cama) continue;
    const k = t.paciente.enEspera ? (t.paciente.lugarEspera ?? "urgencias") : "sin cama";
    sinCama.set(k, (sinCama.get(k) ?? new Set()).add(t.paciente.estanciaId));
  }
  const partes: string[] = [];
  if (camas.length === 1) partes.push(`Cama ${camas[0]}`);
  else if (camas.length >= 4) partes.push(`Camas ${camas[0]} a ${camas[camas.length - 1]}`);
  else if (camas.length > 1)
    partes.push(`Camas ${camas.slice(0, -1).join(", ")} y ${camas[camas.length - 1]}`);
  for (const [k, xs] of [...sinCama].sort((a, b) => a[0].localeCompare(b[0])))
    partes.push(k === "sin cama" ? `${xs.size} sin cama` : `${xs.size} en ${k}`);
  return partes.join(" · ");
}

/** El lugar de una tanda: escritorio si alguna lo es; recorrido si alguna lo es; si no, ambos. */
function lugarDeTanda(tareas: readonly Tarea[]): LugarTarea {
  if (tareas.some((t) => t.lugar === "escritorio")) return "escritorio";
  if (tareas.some((t) => t.lugar === "recorrido")) return "recorrido";
  return "ambos";
}

function tituloDe(clase: string, tareas: readonly Tarea[]): string {
  if (clase === "paciente") {
    const quien = lugarDe(tareas[0]);
    if (tareas.length === 1) return `${tareas[0].titulo} · ${quien}`;
    return `${tareas.length} cosas en ${quien}`;
  }
  return tituloDeClase(clase, tareas.length, tareas.length === 1 ? tareas[0].titulo : undefined);
}

/** Junta tareas en tandas (de `max` como mucho) y las ordena. */
export function armarTandas(tareas: readonly Tarea[], max: number): Tanda[] {
  const grupos = new Map<string, Tarea[]>();
  for (const t of tareas) {
    const k =
      t.agrupa === "paciente"
        ? `paciente:${t.paciente.estanciaId}${t.pendiente ? "" : ":paso"}`
        : `${t.clase}@${zona(t)}`;
    const g = grupos.get(k);
    if (g) g.push(t);
    else grupos.set(k, [t]);
  }
  const tandas: Tanda[] = [];
  for (const [k, g] of grupos) {
    // Lo que más vale va en la primera tanda; dentro de cada una, la ruta.
    const porValor = [...g].sort((a, b) => b.puntos - a.puntos || ordenRuta(a, b));
    const tope = Math.max(1, max);
    for (let i = 0; i * tope < porValor.length; i++) {
      const parte = porValor.slice(i * tope, (i + 1) * tope).sort(ordenRuta);
      const clase = parte[0].agrupa === "paciente" ? "paciente" : parte[0].clase;
      const mejor = Math.max(...parte.map((t) => t.puntos));
      tandas.push({
        clave: i ? `${k}#${i + 1}` : k,
        titulo: tituloDe(clase, parte),
        donde: dondeDe(parte),
        tareas: parte,
        puntos: mejor + Math.min(EXTRA_TOPE, (parte.length - 1) * EXTRA_POR_TAREA),
        lugar: lugarDeTanda(parte),
        razones: razonesDe(parte),
      });
    }
  }
  return tandas.sort(ordenTandas);
}

/** «la 301 y la 305», «3 pacientes». */
/**
 * A quién se refiere una frase: por paciente, no por tarea. «la 301», «la 301 y la 302», «quien
 * espera en urgencias», «3 pacientes de urgencias», «4 pacientes». `cama` dice si la frase habla
 * de una cama (concuerda en femenino: «la 301 … lista»).
 */
function quienes(tareas: readonly Tarea[]): { texto: string; n: number; cama: boolean } {
  const pacientes = [...new Map(tareas.map((t) => [t.paciente.estanciaId, t.paciente])).values()];
  const n = pacientes.length;
  const conCama = pacientes.filter((p) => p.cama);
  if (n === 1) {
    const p = pacientes[0];
    if (p.cama) return { texto: `la ${p.cama}`, n, cama: true };
    if (p.enEspera)
      return { texto: `quien espera en ${p.lugarEspera ?? "urgencias"}`, n, cama: false };
    return { texto: p.nombre, n, cama: false };
  }
  if (n === 2 && conCama.length === 2) {
    const [a, b] = conCama.map((p) => p.cama as string).sort(compararCama);
    return { texto: `la ${a} y la ${b}`, n, cama: true };
  }
  const lugares = new Set(
    pacientes.map((p) => (p.cama ? null : p.enEspera ? (p.lugarEspera ?? "urgencias") : "")),
  );
  const [solo] = [...lugares];
  return {
    texto: lugares.size === 1 && solo ? `${n} pacientes de ${solo}` : `${n} pacientes`,
    n,
    cama: false,
  };
}

/** «la 301», «la 301 y la 302», «3 pacientes»: de quién se habla. */
export const deQuienes = (tareas: readonly Tarea[]) => quienes(tareas).texto;

const mayus = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/**
 * El porqué de una tanda en tres líneas como mucho, con palabras del servicio. Se escoge por los
 * factores que más pesan en sus tareas (nunca se dicen los puntos).
 */
export function razonesDe(tareas: readonly Tarea[]): string[] {
  const porFactor = new Map<string, { a: Aporte; tareas: Tarea[] }>();
  for (const t of tareas)
    for (const a of t.aportes) {
      if (a.puntos <= 0) continue;
      const k = `${a.familia}:${a.factor}`;
      const x = porFactor.get(k);
      if (x) x.tareas.push(t);
      else porFactor.set(k, { a, tareas: [t] });
    }
  // La frase más precisa se queda con el peso de la general: «solo le falta esto» dice también
  // «acerca a estar lista»; «más de lo esperado sin cama», «espera cama»; «ya puede irse», «egreso».
  const absorbe = (precisa: string[], general: string) => {
    const g = porFactor.get(general);
    const p = precisa.map((k) => porFactor.get(k)).find(Boolean);
    if (!g || !p) return;
    p.a = { ...p.a, puntos: p.a.puntos + g.a.puntos };
    porFactor.delete(general);
  };
  absorbe(["cirugia:unico", "cirugia:dos"], "cirugia:para_listo");
  absorbe(["urgencias:umbral"], "urgencias:espera");
  absorbe(["camas:egresar"], "camas:egreso");
  const orden = [...porFactor.entries()].sort(
    (x, y) =>
      y[1].a.puntos * y[1].tareas.length - x[1].a.puntos * x[1].tareas.length ||
      x[0].localeCompare(y[0]),
  );
  const frases: string[] = [];
  for (const [k, { tareas: ts }] of orden) {
    const f = frase(k, ts);
    if (f && !frases.includes(f)) frases.push(f);
    if (frases.length === 3) break;
  }
  if (frases.length === 0)
    frases.push(
      porFactor.has("antiguedad:horas")
        ? "Es lo que más tiempo lleva abierto de lo que se puede hacer ya."
        : "Nada lo detiene: se puede hacer ya.",
    );
  return frases;
}

function frase(k: string, ts: readonly Tarea[]): string | null {
  const { texto: q, n, cama } = quienes(ts);
  const uno = n === 1;
  // Concordancia: «la 301 … lista», «3 pacientes … listos»; de una persona sin cama no se
  // supone el género («para poder programarse»).
  const estarListo =
    uno && !cama
      ? "poder programarse"
      : `estar ${cama ? (uno ? "lista" : "listas") : "listos"} para programar`;
  switch (k) {
    case "clinica:urgente":
      // El título ya dice qué es; la frase dice por qué va primero (lo urgente de fábrica).
      return ts.length === 1
        ? "Es de lo urgente del servicio: va antes que lo demás."
        : "Son de lo urgente del servicio: van antes que lo demás.";
    case "clinica:grave":
      return uno ? `${mayus(q)} está grave.` : `${mayus(q)} están graves.`;
    case "cirugia:unico":
      return uno
        ? `A ${q} solo le falta esto para ${estarListo}.`
        : `A ${q} solo les falta esto para ${estarListo}.`;
    case "cirugia:dos":
      return uno
        ? `A ${q} le faltan dos cosas para programar: esta es una.`
        : `A ${q} les faltan dos cosas para programar.`;
    case "cirugia:para_listo":
      return `Acerca a ${q} a ${estarListo}.`;
    case "cirugia:destraba":
      return "Sin esto no se puede pedir la valoración preoperatoria.";
    case "cirugia:revaloracion":
      return "Ya contestaron: toca pedir la revaloración.";
    case "camas:egreso":
      return `Acerca el egreso de ${q}: libera cama.`;
    case "camas:egresar":
      return uno
        ? `${mayus(q)} ya puede irse: libera cama.`
        : `${mayus(q)} ya pueden irse: liberan cama.`;
    case "camas:salida":
      return uno
        ? `${mayus(q)} ya salió de quirófano: falta anotarlo.`
        : `${mayus(q)} ya salieron de quirófano: falta anotarlo.`;
    case "urgencias:espera":
      return uno
        ? `${mayus(q)} espera cama: su protocolo no avanza ahí.`
        : `${mayus(q)} esperan cama: su protocolo no avanza ahí.`;
    case "urgencias:umbral":
      return uno
        ? `${mayus(q)} lleva más de lo esperado sin cama.`
        : `${mayus(q)} llevan más de lo esperado sin cama.`;
    case "equipo:relevo": {
      const por = ts[0].pendiente?.solicitud?.por?.nombre;
      return por ? `La pidió ${por}, que ya no está en el modo: el relevo es de quien siga.` : null;
    }
    case "equipo:actualizar":
      return "Falta la actualización de hoy.";
    case "jefe:del_jefe":
      return "Lo pidió el jefe.";
    case "antiguedad:alerta":
      return "Pasa del tiempo de alerta del servicio.";
    case "antiguedad:horas":
      return null;
    default:
      return null;
  }
}
