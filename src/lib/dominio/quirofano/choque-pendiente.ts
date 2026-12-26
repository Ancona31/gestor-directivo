/** Una cirugía pendiente de la colegiada que otra persona ya cambió (1468): cómo se veía y cómo se dice. Puro. */
import { congelar, type DatoCambiado, type Visto } from "@/lib/dominio/guardado";
import type { PendienteColegiada } from "./colegiada/pendientes";
import { textoSangre, type Sangre } from "./sangre";
import { duracionLarga } from "./tiempo";

interface Codigo {
  codigo: string;
  texto: string | null;
}
/** Con los nombres que usa la base (app.colegiada_pendiente_vista). */
export interface PendienteVista {
  paciente: string;
  nss: string;
  agregado: string;
  edad: number | null;
  diagnostico: Codigo;
  operacion: Codigo;
  cirujano: string;
  duracion: number;
  /** Cuál; null: no requiere. */
  material: string | null;
  sangre: { paquetes: number; tipo: string } | null;
  procedencia: string | null;
}
type Dato = keyof PendienteVista;

/** Lo que manda el formulario corto. */
interface Capturada {
  paciente: string;
  nss: string;
  agregado: string;
  edad: number | null;
  diagnosticoCie10: string;
  diagnostico: string;
  procedimientoCie9: string;
  procedimiento: string;
  cirujano: string;
  duracionMin: number;
  material: boolean;
  materialTexto: string | null;
  sangre: { paquetes: number; tipo: string } | null;
  procedencia?: string | null;
}

export const vistaDeCapturada = (d: Capturada): PendienteVista => ({
  paciente: d.paciente,
  nss: d.nss,
  agregado: d.agregado,
  edad: d.edad,
  diagnostico: { codigo: d.diagnosticoCie10, texto: d.diagnostico || null },
  operacion: { codigo: d.procedimientoCie9, texto: d.procedimiento || null },
  cirujano: d.cirujano,
  duracion: d.duracionMin,
  material: d.material ? (d.materialTexto ?? "") : null,
  sangre: d.sangre && { paquetes: d.sangre.paquetes, tipo: d.sangre.tipo },
  procedencia: d.procedencia ?? null,
});

export const vistaDePendiente = (p: PendienteColegiada): PendienteVista =>
  vistaDeCapturada({
    ...p,
    diagnostico: p.diagnosticoComplemento,
    procedimiento: p.procedimientoComplemento,
  });

/** La base escribe las llaves en otro orden. */
const canonico = (v: unknown) =>
  JSON.stringify(v && typeof v === "object" ? Object.entries(v).sort() : v);
const igual = (a: unknown, b: unknown) => canonico(a) === canonico(b);

/** Lo que la persona cambió, como se veía al abrir. */
export const vistoDeLoTocado = (visto: PendienteVista, mio: PendienteVista) =>
  congelar<Partial<PendienteVista>>(
    Object.fromEntries(
      (Object.keys(visto) as Dato[])
        .filter((k) => !igual(visto[k], mio[k]))
        .map((k) => [k, visto[k]]),
    ),
  );

const NOMBRE: Record<Dato, string> = {
  paciente: "Nombre",
  nss: "NSS",
  agregado: "Agregado",
  edad: "Edad",
  diagnostico: "Diagnóstico",
  operacion: "Operación",
  cirujano: "Cirujano",
  duracion: "Tiempo de sala",
  material: "Material",
  sangre: "Sangre",
  procedencia: "Cama o externo",
};
const TITULO: Record<Dato, string> = {
  paciente: "El nombre ya cambió",
  nss: "El NSS ya cambió",
  agregado: "El agregado ya cambió",
  edad: "La edad ya cambió",
  diagnostico: "El diagnóstico ya cambió",
  operacion: "La operación ya cambió",
  cirujano: "El cirujano ya cambió",
  duracion: "El tiempo de sala ya cambió",
  material: "El material ya cambió",
  sangre: "La sangre ya cambió",
  procedencia: "La cama ya cambió",
};

function escribir(dato: Dato, v: unknown, nombres: Record<string, string> = {}): string {
  switch (dato) {
    case "diagnostico":
    case "operacion": {
      const c = v as Codigo;
      return [c.codigo, nombres[c.codigo], c.texto].filter(Boolean).join(" · ");
    }
    case "duracion":
      return duracionLarga(Number(v));
    case "edad":
      return `${String(v)} años`;
    case "material":
      return v === null ? "No requiere" : String(v);
    case "sangre":
      return v === null ? "No requiere" : textoSangre(v as Sangre).replace("Sangre: ", "");
    default:
      return typeof v === "string" ? v : "";
  }
}

export function textosDePendiente(
  c: DatoCambiado,
  mio: PendienteVista,
  visto: Visto<Partial<PendienteVista>>,
  descripcion: string,
  nombres?: Record<string, string>,
) {
  const dato = c.dato as Dato;
  return {
    titulo: TITULO[dato],
    ahora: escribir(dato, c.ahora, nombres),
    tuyo: escribir(dato, mio[dato], nombres),
    alAbrir: `Al abrir decía ${escribir(dato, visto[dato]) || "nada"}`,
    textoDejar: "Dejar lo de ahora",
    textoPoner: "Poner lo mío",
    descripcion,
  };
}

/** Al quitar una pendiente que alguien corrigió: solo lo que ya no es como se veía. */
export function textosAlQuitarPendiente(
  c: DatoCambiado,
  visto: Visto<{ cirugia: PendienteVista }>,
  descripcion: string,
) {
  const ahora = c.ahora as PendienteVista;
  return {
    titulo: "Esa cirugía ya cambió",
    ahora: (Object.keys(NOMBRE) as Dato[])
      .filter((k) => escribir(k, ahora[k]) !== escribir(k, visto.cirugia[k]))
      .map((k) => `${NOMBRE[k]}: ${escribir(k, ahora[k])}`)
      .join("\n"),
    tuyo: "Quitarla de tus pendientes",
    textoDejar: "Dejar la cirugía",
    textoPoner: "Quitarla",
    descripcion,
  };
}
