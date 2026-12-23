/**
 * Un acta de la mesa de prueba (datos ficticios, iniciales): la usan las pruebas del dominio y del
 * PDF. No es parte de la app.
 */
/** El acta de la mesa como la congela la base al cerrar (1175). */
export const ACTA_MESA_DE_PRUEBA = {
  actaId: "a1",
  congelada: true,
  encabezado: {
    hospital: "Hospital General de Prueba",
    numero: "2/2027",
    semana: "2027-01-11",
    desde: "2027-01-11",
    hasta: "2027-01-17",
    juntaEn: "2027-01-07T18:00:00Z",
    cerradaEn: "2027-01-07T19:40:00Z",
    zona: "America/Mexico_City",
    moderador: "Dr. Moderador de Prueba",
  },
  servicios: [
    { id: "uro", abreviatura: "URO", nombre: "Urología", opera: true },
    { id: "bs", abreviatura: "BS", nombre: "Banco de Sangre", opera: false },
    { id: "alm", abreviatura: "ALM", nombre: "Almacén", opera: false },
  ],
  salas: [
    { id: "s1", nombre: "Sala 1" },
    { id: "s2", nombre: "Sala 2" },
  ],
  asistentes: [
    { nombre: "Dr. Moderador de Prueba", cargo: "Moderador", servicio: null, origen: "app" },
    {
      nombre: "Dra. Urología Prueba",
      cargo: "Jefa de Urología",
      servicio: "Urología",
      origen: "alta_en_junta",
    },
  ],
  compromisosPasados: [
    {
      id: "k0",
      version: 1,
      general: false,
      programacionId: "p0",
      responsableServicioHospitalId: "alm",
      responsablePersona: null,
      texto: "Placa de bloqueo",
      paraFecha: "2027-01-06",
      estado: "no_cumplido",
      cirugia: {
        paciente: { nombre: null, iniciales: "DPC", edad: 50, nss: null },
        codigo: "79.36",
        complemento: "RAFI de tibia",
        servicioHospitalId: "uro",
      },
    },
  ],
  cirugias: [
    {
      servicioHospitalId: "uro",
      servicio: "URO",
      nombre: "Urología",
      conteo: 2,
      lista: [
        {
          fecha: "2027-01-11",
          sala: "Sala 1",
          turno: "matutino",
          horario: "08:00–08:59",
          duracionMin: 60,
          paciente: "Paciente Uno",
          iniciales: "PU",
          codigo: "55.04",
          complemento: "Nefrolitotomía ficticia",
        },
        {
          fecha: "2027-01-16",
          sala: "Sala 2",
          turno: "vespertino",
          horario: "15:00–16:59",
          duracionMin: 120,
          paciente: "Paciente Dos",
          iniciales: "PD",
          codigo: "60.29",
          complemento: "RTUP",
        },
      ],
    },
  ],
  semana: [
    {
      fecha: "2027-01-11",
      salaId: "s1",
      sala: "Sala 1",
      turno: "matutino",
      espacio: 2,
      turnoCompleto: false,
      servicio: "CG",
    },
    {
      fecha: "2027-01-11",
      salaId: "s1",
      sala: "Sala 1",
      turno: "matutino",
      espacio: 1,
      turnoCompleto: false,
      servicio: "URO",
    },
    {
      fecha: "2027-01-16",
      salaId: "s2",
      sala: "Sala 2",
      turno: "vespertino",
      espacio: 1,
      turnoCompleto: true,
      servicio: "URO",
    },
  ],
  cesiones: ["URO cedió a CG"],
  desacuerdos: ["Desacuerdo: URO prefería otro lugar; decidió el moderador"],
  compromisosNuevos: [
    {
      id: "k1",
      version: 1,
      general: false,
      programacionId: "p1",
      responsableServicioHospitalId: "bs",
      responsablePersona: "Lic. Banco Prueba",
      texto: "Sangre disponible",
      paraFecha: "2027-01-11",
      estado: "pendiente",
      cirugia: {
        paciente: { nombre: null, iniciales: "PU", edad: 60, nss: null },
        codigo: "55.04",
        complemento: "Nefrolitotomía ficticia",
        servicioHospitalId: "uro",
      },
    },
    {
      id: "k2",
      version: 1,
      general: true,
      programacionId: null,
      responsableServicioHospitalId: "alm",
      responsablePersona: null,
      texto: "Material listo",
      paraFecha: "2027-01-12",
      estado: "pendiente",
      cirugia: null,
    },
  ],
  fuera: [
    {
      servicioHospitalId: "uro",
      servicio: "URO",
      nombre: "Urología",
      conteo: 1,
      lista: [
        {
          iniciales: "PT",
          codigo: "55.04",
          complemento: "Nefrolitotomía ficticia",
          subidaEn: "2027-01-04T15:00:00Z",
        },
      ],
    },
  ],
  firmas: ["Dr. Moderador de Prueba"],
};

/**
 * La misma acta como se guarda desde 1257 (versión 2): cirujano, edad, turnos abiertos y, el sábado,
 * una sola que llena el turno. La Sala 1 abre el lunes en los tres turnos; la 2, lunes y sábado.
 */
export const ACTA_CON_ANEXO_DE_PRUEBA = {
  ...ACTA_MESA_DE_PRUEBA,
  version: 2,
  turnos: [
    { fecha: "2027-01-11", salaId: "s1", turno: "matutino" },
    { fecha: "2027-01-11", salaId: "s1", turno: "vespertino" },
    { fecha: "2027-01-11", salaId: "s1", turno: "nocturno" },
    { fecha: "2027-01-11", salaId: "s2", turno: "matutino" },
    { fecha: "2027-01-16", salaId: "s2", turno: "vespertino" },
    { fecha: "2027-01-17", salaId: "s1", turno: "matutino" },
  ],
  cirugias: ACTA_MESA_DE_PRUEBA.cirugias.map((s) => ({
    ...s,
    lista: s.lista.map((c, i) => ({
      ...c,
      salaId: i ? "s2" : "s1",
      inicioMin: i ? 900 : 480,
      edad: i ? null : 60,
      cirujano: i ? null : "Dr. Cirujano Ficticio",
      turnoCompleto: i === 1,
    })),
  })),
};
