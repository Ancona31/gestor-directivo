/** Programación oficial de prueba (ficticia), como la maqueta: textos cortos y muy largos. */
import type { FilaOficial, PapelDia } from "./oficial";

let n = 0;
export function filaDePrueba(x: Partial<FilaOficial> = {}): FilaOficial {
  n += 1;
  return {
    clave: `c:${n}`,
    programacionId: `p${n}`,
    salaId: "s1",
    sala: "Sala 1",
    propiaDe: null,
    turno: "matutino",
    horarioTurno: "07:30–14:00",
    inicio: "08:00",
    fin: "09:59",
    servicio: "URO",
    procedencia: "Cama 218",
    paciente: "Silvia Modelo Ávila",
    nss: "9902478220",
    agregado: "2F1978OR",
    edad: 49,
    sexo: "F",
    cie10: "N20.0",
    diagnostico: "Litiasis renal derecha coraliforme parcial de 28 mm",
    cie9: "55.04",
    procedimiento: "Nefrolitotomía percutánea derecha",
    cirujano: "Dr. Luis Muestra Arce",
    anestesiologo: null,
    ...x,
  };
}

export const DX_LARGO =
  "Fractura transtrocantérica de fémur derecho, trazo inestable 31A3.3 con extensión subtrocantérica y pérdida del apoyo posteromedial, seis días de evolución, secundaria a caída desde su plano de sustentación; osteoporosis sin tratamiento previo; fibrilación auricular con anticoagulante suspendido hace cinco días, puente con enoxaparina; hemoglobina de 9.1 g/dl, dos concentrados eritrocitarios cruzados; enfermedad renal crónica estadio 3b";
export const PX_LARGO =
  "Reducción cerrada, probable abierta, y fijación interna con clavo cefalomedular largo de fémur derecho, bloqueo distal doble, cerclaje subtrocantérico según hallazgos y toma de biopsia ósea transoperatoria";

const larga = (x: Partial<FilaOficial>) =>
  filaDePrueba({
    paciente: "Guadalupe Concepción Prueba de la Fuente y Montes de Oca",
    cie10: "S72.1",
    diagnostico: DX_LARGO,
    cie9: "79.35",
    procedimiento: PX_LARGO,
    servicio: "TyO",
    cirujano: "Dr. Iván Prueba Solís",
    ...x,
  });

/** Un día cargado: varias salas, una propia, noche, huecos y cirugías de media hoja. */
export const filasDeUnDiaCargado = (): FilaOficial[] => [
  filaDePrueba({ anestesiologo: "Dra. Paula Ficticia Mora" }),
  larga({ inicio: "10:00", fin: "12:29", anestesiologo: "Dra. Paula Ficticia Mora" }),
  ...["15:00", "16:30", "18:00"].map((inicio) =>
    filaDePrueba({ turno: "vespertino", horarioTurno: "14:00–20:30", inicio, fin: inicio }),
  ),
  ...["08:00", "09:30", "11:00", "12:00"].map((inicio, i) =>
    (i % 2 ? larga : filaDePrueba)({
      salaId: "s3",
      sala: "Sala 3",
      propiaDe: "TyO",
      inicio,
      fin: inicio,
    }),
  ),
  filaDePrueba({
    salaId: "s4",
    sala: "Sala 4",
    turno: "nocturno",
    horarioTurno: "20:30–07:00",
    inicio: "21:00",
    fin: "22:59",
    cie10: null,
    diagnostico: null,
    cirujano: null,
    procedencia: null,
    nss: null,
  }),
  filaDePrueba({
    salaId: "s5",
    sala: "Quirófano de Cirugía Ambulatoria y Endoscopia",
    turno: null,
    horarioTurno: null,
  }),
];

export const papelDeUnDia = (x: Partial<PapelDia> = {}): PapelDia => ({
  fecha: "2027-01-14",
  hospital: "Hospital General de Prueba",
  festivo: null,
  acumulada: false,
  version: 1,
  en: "2027-01-13T20:04:00Z",
  por: "Dra. Elena Ejemplo Ríos",
  cambios: 0,
  filas: filasDeUnDiaCargado(),
  ...x,
});
