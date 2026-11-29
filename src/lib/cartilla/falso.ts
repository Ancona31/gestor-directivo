/**
 * Proveedor falso: devuelve transcripciones fijas y FICTICIAS (Paciente Prueba, NSS 99…), sin
 * mirar la foto. Para pruebas, la muestra (/muestra/lector-cartilla) y el desarrollo local sin
 * clave de Gemini. Cada escenario reproduce un caso del mundo real: limpio, sello encima, dígito
 * mal leído, agregado que contradice la CURP, foto que no es cartilla.
 */
import type { LectorCartilla } from "./proveedor";
import type { LecturaCruda, NombreRenglon, RenglonLeido } from "./tipos";

/** Datos ficticios de la cartilla de prueba (los mismos de las fotos en __fixtures__/). */
export const CARTILLA_DE_PRUEBA = {
  apellidos: "PRUEBA FICTICIO",
  nombres: "PACIENTE",
  /** 10 dígitos + verificador Luhn (7). */
  nss: "9900000012 - 7",
  agregado: "1M1990OR",
  /** Coherente con el nombre, nacido el 15-03-1990, hombre, Yucatán; verificador correcto. */
  curp: "PUFP900315HYNRCC08",
  edad: "021",
  dia: "15",
  mes: "03",
  anio: "1990",
} as const;

export type EscenarioFalso =
  | "limpia"
  | "sello_en_nombre"
  | "digito_mal_leido"
  | "agregado_contradice_curp"
  | "sin_verificador"
  | "no_es_cartilla";

export const ESCENARIOS_FALSOS: readonly { escenario: EscenarioFalso; etiqueta: string }[] = [
  { escenario: "limpia", etiqueta: "Foto limpia" },
  { escenario: "sello_en_nombre", etiqueta: "Sello sobre el nombre" },
  { escenario: "digito_mal_leido", etiqueta: "Dígito mal leído" },
  { escenario: "agregado_contradice_curp", etiqueta: "Agregado contra CURP" },
  { escenario: "sin_verificador", etiqueta: "Sin verificador" },
  { escenario: "no_es_cartilla", etiqueta: "No es cartilla" },
];

const bien = (texto: string): RenglonLeido => ({
  texto,
  estado: "legible",
  obstruccion: "ninguna",
});

function base(): Record<NombreRenglon, RenglonLeido> {
  const c = CARTILLA_DE_PRUEBA;
  return {
    nss: bien(c.nss),
    agregado: bien(c.agregado),
    apellidos: bien(c.apellidos),
    nombres: bien(c.nombres),
    curp: bien(c.curp),
    edad: bien(c.edad),
    nacimiento_dia: bien(c.dia),
    nacimiento_mes: bien(c.mes),
    nacimiento_anio: bien(c.anio),
  };
}

/** Transcripción cruda de cada escenario (copia nueva en cada llamada). */
export function lecturaFalsa(escenario: EscenarioFalso): LecturaCruda {
  const renglones = base();
  let es_cartilla = true;
  let calidad: LecturaCruda["calidad"] = "buena";
  switch (escenario) {
    case "limpia":
      break;
    case "sello_en_nombre":
      // El sello cruza los apellidos: dos letras no se distinguen.
      renglones.apellidos = { texto: "PRU?BA FIC?ICIO", estado: "parcial", obstruccion: "sello" };
      renglones.curp = { texto: "PUFP9003?5HYNRCC08", estado: "parcial", obstruccion: "sello" };
      calidad = "regular";
      break;
    case "digito_mal_leido":
      // Un 1 leído como 7: el Luhn ya no cuadra.
      renglones.nss = bien("9900000072 - 7");
      break;
    case "agregado_contradice_curp":
      // Año y sexo del agregado contra la CURP (1990, H).
      renglones.agregado = bien("1F1991OR");
      break;
    case "sin_verificador":
      renglones.nss = { texto: "9900000012 - ?", estado: "parcial", obstruccion: "grapa" };
      break;
    case "no_es_cartilla":
      es_cartilla = false;
      calidad = "mala";
      for (const k of Object.keys(renglones) as NombreRenglon[]) {
        renglones[k] = { texto: null, estado: "ilegible", obstruccion: "ninguna" };
      }
      break;
  }
  return { es_cartilla, calidad, renglones };
}

export function crearLectorFalso(
  opciones: { escenario?: EscenarioFalso; demoraMs?: number } = {},
): LectorCartilla {
  const escenario = opciones.escenario ?? "limpia";
  const demora = opciones.demoraMs ?? 0;
  return {
    nombre: "falso",
    async leer(_foto, { senal } = {}) {
      if (demora > 0) {
        await new Promise<void>((resolver, rechazar) => {
          const t = setTimeout(resolver, demora);
          senal?.addEventListener("abort", () => {
            clearTimeout(t);
            rechazar(senal.reason);
          });
        });
      }
      return lecturaFalsa(escenario);
    },
  };
}
