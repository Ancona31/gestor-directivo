/**
 * Iconos de los servicios del hospital (mesa-decisiones §15): una línea, monocromo, caja de 24, trazo
 * 1.7. Dibujo propio del proyecto (maqueta aprobada de la mesa, símbolos `s-*`), con los flojos
 * redibujados en P5 (rodilla, columna, prótesis de cadera, tiroides, tráquea, hígado, colon, piel e
 * injerto). Health Icons (CC0) se evaluó y no se usa: a 14 px sus trazos rellenos quedan de medio
 * píxel y no casan con estos. Origen y licencia: docs/licencias/iconos-servicios.md.
 * La clave es la que guarda la base (`servicios_hospital.icono`, `^[a-z0-9-]{1,40}$`) y la de
 * fábrica la pone `app.mesa_icono_de_fabrica` (1150). Las claves no se cambian nunca (la base las
 * guarda); el nombre y las palabras solo sirven para elegir y buscar.
 */

export interface IconoCatalogo {
  clave: string;
  nombre: string;
  /** Trazos del dibujo (atributo `d` de cada `<path>`). */
  d: string[];
  /** Transformación de todo el dibujo (p. ej. «rotate(-40 12 12)»). */
  transforma?: string;
  /** Otras palabras con que se busca (sin acentos): especialidades, sinónimos. */
  palabras?: string[];
}

export interface CategoriaIconos {
  categoria: string;
  iconos: IconoCatalogo[];
}

export const CATALOGO_ICONOS: CategoriaIconos[] = [
  {
    categoria: "Hueso y movimiento",
    iconos: [
      {
        clave: "fractura",
        nombre: "Hueso fracturado",
        palabras: ["traumatologia", "ortopedia", "trauma", "roto", "tyo"],
        d: [
          "M7 10H10.3l1.1 1.1-1.1 1.2 1.1 1.7H7M7 10a2.1 2.1 0 1 0-2.1 2 2.1 2.1 0 1 0 2.1 2M17 10h-3.1l-1.1 1.2 1.1 1.1-1.1 1.7H17M17 10a2.1 2.1 0 1 1 2.1 2 2.1 2.1 0 1 1-2.1 2",
        ],
        transforma: "rotate(-40 12 12)",
      },
      {
        clave: "hueso",
        nombre: "Hueso",
        palabras: ["ortopedia", "esqueleto"],
        d: [
          "M8.6 10.1l5.3 5.3M7.3 4.6a2.3 2.3 0 0 0-2.7 2.7 2.3 2.3 0 0 0-.3 3.9 2.3 2.3 0 0 0 3.4-.2l.9-.9M15.4 13.9l.9-.9a2.3 2.3 0 0 1 3.4-.2 2.3 2.3 0 0 1-.3 3.9 2.3 2.3 0 0 1-2.7 2.7 2.3 2.3 0 0 1-3.9.3 2.3 2.3 0 0 1 .2-3.4M10.1 8.6l.9-.9a2.3 2.3 0 0 0-.2-3.4 2.3 2.3 0 0 0-3.5.3",
        ],
      },
      {
        clave: "rodilla",
        nombre: "Rodilla",
        palabras: ["artroscopia", "articulacion", "pierna"],
        d: [
          "M8.8 2.5v4.8C6.9 7.9 6 9.2 6.6 10.4c.6 1.1 2.1 1.3 3.2.6.9.7 2.5.7 3.4 0 1.1.7 2.6.5 3.2-.6.6-1.2-.3-2.5-2.2-3.1V2.5",
          "M6.5 13.8h10M8 13.8c0 1.8 1.2 2.4 1.2 4v3.7M15 13.8c0 1.8-1.2 2.4-1.2 4v3.7",
          "M18.2 9.6a1.6 2 0 1 0 3.2 0a1.6 2 0 1 0 -3.2 0",
        ],
      },
      {
        clave: "columna",
        nombre: "Columna",
        palabras: ["vertebra", "espalda", "neurocirugia"],
        d: [
          "M9.2 2.8h5.6l1.6 1.4-1.6 1.4H9.2L7.6 4.2z",
          "M8.4 8h5.6l1.6 1.4L14 10.8H8.4L6.8 9.4z",
          "M8.4 13.2h5.6l1.6 1.4-1.6 1.4H8.4l-1.6-1.4z",
          "M9.2 18.4h5.6l1.6 1.4-1.6 1.4H9.2l-1.6-1.4z",
        ],
      },
      {
        clave: "mano",
        nombre: "Mano",
        palabras: ["reconstructiva", "dedos"],
        d: [
          "M8 13V6a1.5 1.5 0 013 0v5M11 11V4.5a1.5 1.5 0 013 0V11M14 11V6a1.5 1.5 0 013 0v7c0 4-2.5 7-6 7-2.5 0-4-1.2-5.5-3.5L3.8 13.6a1.4 1.4 0 012.3-1.6L8 14",
        ],
      },
      {
        clave: "pie",
        nombre: "Pie",
        palabras: ["tobillo", "podologia"],
        d: [
          "M9 21c-2.3 0-3.4-1.9-3.4-4.3 0-2.6 1.5-3.7 1.5-6.6 0-2.4 1.3-4 3.2-4s2.9 1.7 2.9 3.9c0 2.9-1.7 4.3-1.7 6.7S11.3 21 9 21z",
          "M13.1 3.6a1.2 1.2 0 1 0 2.4 0a1.2 1.2 0 1 0 -2.4 0",
          "M15.9 5a1 1 0 1 0 2 0a1 1 0 1 0 -2 0",
          "M17.8 7.2a0.9 0.9 0 1 0 1.8 0a0.9 0.9 0 1 0 -1.8 0",
          "M18.8 9.8a0.8 0.8 0 1 0 1.6 0a0.8 0.8 0 1 0 -1.6 0",
        ],
      },
      {
        clave: "protesis",
        nombre: "Prótesis de cadera",
        palabras: ["cadera", "artroplastia", "reemplazo"],
        d: [
          "M3.8 6.4a4.4 4.4 0 0 1 8.5-1.7",
          "M5.6 6.6a2.5 2.5 0 1 0 5 0a2.5 2.5 0 1 0 -5 0",
          "M10.2 8.4l3.7 3.4c.6.6 1 1.4 1 2.3V21.5h-2.5l-.2-7.4c0-.5-.2-1-.6-1.4L8.4 9.3",
        ],
      },
    ],
  },
  {
    categoria: "Tórax y vasos",
    iconos: [
      {
        clave: "corazon",
        nombre: "Corazón",
        palabras: ["cardiologia", "cardiaca"],
        d: [
          "M12 20s-7.5-4.6-7.5-10.2A4.1 4.1 0 0 1 12 7.4a4.1 4.1 0 0 1 7.5 2.4C19.5 15.4 12 20 12 20z",
        ],
      },
      {
        clave: "cardiotorax",
        nombre: "Corazón y costillas",
        palabras: ["cardiotoracica", "torax", "costillas", "corazon"],
        d: [
          "M12 17.5s-4.2-2.6-4.2-5.7A2.3 2.3 0 0 1 12 10.5a2.3 2.3 0 0 1 4.2 1.3c0 3.1-4.2 5.7-4.2 5.7zM4 9c1-2.3 2.6-3.8 4.5-4.6M20 9c-1-2.3-2.6-3.8-4.5-4.6M3.5 13.5c.4 2.8 1.8 5.1 3.8 6.6M20.5 13.5c-.4 2.8-1.8 5.1-3.8 6.6M12 3.5v4",
        ],
      },
      {
        clave: "pulmon",
        nombre: "Pulmón",
        palabras: ["torax", "neumologia", "toracica"],
        d: [
          "M12 3.5v7.5M12 9.5l-2 1.5M12 9.5l2 1.5M10 7.5C6.5 9 4 13 4 17.5c0 1.5.6 2 1.6 2C8.5 19.5 10 16 10 12zM14 7.5c3.5 1.5 6 5.5 6 10 0 1.5-.6 2-1.6 2-2.9 0-4.4-3.5-4.4-7.5z",
        ],
      },
      {
        clave: "arteria",
        nombre: "Arteria",
        palabras: ["angiologia", "vascular", "vasos", "venas"],
        d: ["M12 21v-7M12 14L7 9M12 14l5-4.5M7 9L5.5 4.5M7 9L3.5 9.5M17 9.5l1.5-5M17 9.5l3.5 1.5"],
      },
      {
        clave: "gota",
        nombre: "Gota de sangre",
        palabras: ["sangre", "hematologia", "banco"],
        d: ["M12 3.5s6 6.8 6 11a6 6 0 0 1-12 0c0-4.2 6-11 6-11z"],
      },
    ],
  },
  {
    categoria: "Cabeza y cuello",
    iconos: [
      {
        clave: "cerebro",
        nombre: "Cerebro",
        palabras: ["neurocirugia", "neurologia", "craneo", "cabeza"],
        d: [
          "M12 5.5a3 3 0 0 0-5.7 1.2A3 3 0 0 0 4.5 11.5a3.1 3.1 0 0 0 1.4 4.3A3.2 3.2 0 0 0 12 18.5zM12 5.5a3 3 0 0 1 5.7 1.2 3 3 0 0 1 1.8 4.8 3.1 3.1 0 0 1-1.4 4.3 3.2 3.2 0 0 1-6.1 2.7zM12 5.5v13",
        ],
      },
      {
        clave: "ojo",
        nombre: "Ojo",
        palabras: ["oftalmologia", "vista"],
        d: [
          "M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z",
          "M9 12a3 3 0 1 0 6 0a3 3 0 1 0 -6 0",
        ],
      },
      {
        clave: "oido",
        nombre: "Oído",
        palabras: ["otorrino", "otorrinolaringologia", "oreja"],
        d: [
          "M7 9.5a5 5 0 0 1 10 0c0 3.4-3.5 4.4-3.5 7.5a2.7 2.7 0 0 1-5.2 1M10 9.8a2 2 0 0 1 4 0c0 1.2-1 1.6-1.6 2.4",
        ],
      },
      {
        clave: "nariz",
        nombre: "Nariz",
        palabras: ["otorrino", "rinologia"],
        d: [
          "M10 3c.4 3.8-.6 7.3-3.4 10.8-.8 1-.1 2.7 1.3 2.7H11.5M11.5 16.5a2.3 2.3 0 0 0 3.3-2M14.5 21c-1.2-.8-2.6-1.2-4-1.2",
        ],
      },
      {
        clave: "diente",
        nombre: "Diente",
        palabras: ["odontologia", "dental", "maxilofacial"],
        d: [
          "M7.5 4.5c-2 0-3.5 1.6-3.5 3.9 0 3.1 2 4.2 2 7 0 2.8 1 5.1 2.1 5.1s1.6-3.9 2.1-5.6c.3-1 1.3-1 1.6 0 .5 1.7 1 5.6 2.1 5.6S16 18.2 16 15.4c0-2.8 2-3.9 2-7 0-2.3-1.5-3.9-3.5-3.9-1.8 0-2.7.9-4.5.9s-2.7-.9-4.5-.9z",
        ],
      },
      {
        clave: "mandibula",
        nombre: "Mandíbula",
        palabras: ["maxilofacial", "cara", "boca"],
        d: ["M4 5.5V10c0 5 3.6 9 8 9s8-4 8-9V5.5M7.8 11v2M10.6 12v2M13.4 12v2M16.2 11v2"],
      },
      {
        clave: "tiroides",
        nombre: "Tiroides",
        palabras: ["cuello", "endocrino"],
        d: [
          "M12 2.5v6.5",
          "M11 11c-.8-3.6-3.4-5.8-5.2-4.8-1.9 1-1.7 5.2-.5 8.6 1 2.9 3.1 3.9 4.3 2.7.8-.8 1.2-3 1.4-4.5z",
          "M13 11c.8-3.6 3.4-5.8 5.2-4.8 1.9 1 1.7 5.2.5 8.6-1 2.9-3.1 3.9-4.3 2.7-.8-.8-1.2-3-1.4-4.5z",
          "M11 13h2",
        ],
      },
      {
        clave: "traquea",
        nombre: "Tráquea",
        palabras: ["vias aereas", "bronquios", "cuello", "torax"],
        d: [
          "M12 2.5v9.8",
          "M12 12.3c-1.1 1.5-2.8 2.4-4.4 3.1-1.1.5-1.8 1.6-1.8 2.9v2.2M12 12.3c1.1 1.5 2.8 2.4 4.4 3.1 1.1.5 1.8 1.6 1.8 2.9v2.2",
          "M10 4.4h4M10 7.2h4M10 10h4",
        ],
      },
    ],
  },
  {
    categoria: "Abdomen y pelvis",
    iconos: [
      {
        clave: "estomago",
        nombre: "Estómago",
        palabras: ["gastro", "digestivo", "cirugia general"],
        d: [
          "M9 3v3.2c0 1.6 1.2 2.8 2.8 2.8 2.3 0 3.6-1.8 5.5-1.8 1.6 0 2.7 1.4 2.7 3.4 0 5.4-4.6 9.4-10.2 9.4-3.3 0-5.3-1.7-5.3-3.7 0-1.6 1.2-2.5 2.8-2.5h1.4",
        ],
      },
      {
        clave: "higado",
        nombre: "Hígado",
        palabras: ["hepatobiliar", "vesicula", "digestivo"],
        d: [
          "M3.5 9c0-2.3 1.7-3.7 4-3.7 4.4 0 8.8-.6 11.6-1.5 1.3-.4 2.2.7 1.5 1.9-2.6 4.6-7.2 9.3-12.3 11.4-1.5.6-2.8-.2-3.1-1.7L4.6 12.6C3.9 11.5 3.5 10.3 3.5 9z",
          "M11 7.5v4.2c0 1.6-1.1 2.7-2.5 3.1",
        ],
      },
      {
        clave: "colon",
        nombre: "Colon",
        palabras: ["coloproctologia", "intestino", "recto", "digestivo"],
        d: [
          "M6.5 20V8a3 3 0 0 1 3-3h5a3 3 0 0 1 3 3v8.2c0 1.6-1.2 2.8-2.8 2.8H12.5a1.5 1.5 0 0 0-1.5 1.5v1",
          "M6.5 11h1.8M6.5 15.5h1.8M17.5 10.5h-1.8M17.5 14.5h-1.8M10.5 5v1.8M14 5v1.8",
        ],
      },
      {
        clave: "rinon",
        nombre: "Riñón",
        palabras: ["urologia", "nefrologia", "rinones"],
        d: [
          "M14.5 4C10 4 6 7.5 6 12.3S9.6 20 13.8 20c2.4 0 3.7-1.5 3.7-3.1 0-1.9-2.2-2.6-2.2-4.9s2.2-3 2.2-4.9C17.5 5.5 16.6 4 14.5 4zM15.3 12H19",
        ],
      },
      {
        clave: "vejiga",
        nombre: "Vejiga",
        palabras: ["urologia", "vias urinarias"],
        d: [
          "M8.5 3c0 2.5.5 4.5 1 6M15.5 3c0 2.5-.5 4.5-1 6M6 13.5C6 10.5 8.7 9 12 9s6 1.5 6 4.5-2.7 5-6 5-6-2-6-5zM12 18.5V21",
        ],
      },
      {
        clave: "utero",
        nombre: "Útero",
        palabras: ["ginecologia", "obstetricia", "mujer", "gyo"],
        d: [
          "M3.5 7.5c2.5-1.5 4.5 0 5 2.5v3.5a3.5 3.5 0 0 0 7 0V10c.5-2.5 2.5-4 5-2.5M12 17v3.5M10 20.5h4",
          "M2.8 10.5a1.2 1.2 0 1 0 2.4 0a1.2 1.2 0 1 0 -2.4 0",
          "M18.8 10.5a1.2 1.2 0 1 0 2.4 0a1.2 1.2 0 1 0 -2.4 0",
        ],
      },
      {
        clave: "embarazo",
        nombre: "Embarazo",
        palabras: ["obstetricia", "ginecologia", "mujer"],
        d: [
          "M8.8 4.5a2.2 2.2 0 1 0 4.4 0a2.2 2.2 0 1 0 -4.4 0",
          "M10.5 21v-4.5c-1.8-1.3-2.4-3.4-1.5-5.6l.8-1.9c.5-1 1.4-1.5 2.4-1.5M13 8.5c3.3.6 5.3 3.3 4.8 6.3-.3 2-2.2 3.2-4.8 3.2M13 21v-3",
        ],
      },
      {
        clave: "masculino",
        nombre: "Masculino",
        palabras: ["urologia", "hombre", "andrologia"],
        d: ["M4.5 14a5.5 5.5 0 1 0 11 0a5.5 5.5 0 1 0 -11 0", "M14 10l6-6M15 4h5v5"],
      },
    ],
  },
  {
    categoria: "Piel y reconstructiva",
    iconos: [
      {
        clave: "llama",
        nombre: "Llama (quemados)",
        palabras: ["quemados", "quemaduras", "fuego"],
        d: [
          "M12 21c-3.5 0-6-2.4-6-5.6 0-3 2-4.6 3.2-6.8.5 1.5 1.3 2.4 2.3 2.8C11.5 8 12.5 5 15 3c-.3 3 3 5.2 3 9.6 0 4.8-2.7 8.4-6 8.4z",
        ],
      },
      {
        clave: "piel",
        nombre: "Piel e injerto",
        palabras: ["plastica", "injerto", "reconstructiva", "dermatologia"],
        d: [
          "M9 8.2l1.2-4.2h5.4l-1.2 4.2",
          "M3 11.5c1.5-1 3-1 4.5 0s3 1 4.5 0 3-1 4.5 0 3 1 4.5 0",
          "M3 15.5h18M3 19.5h18M8 15.5v4M16 15.5v4",
        ],
      },
      {
        clave: "curita",
        nombre: "Curita",
        palabras: ["herida", "curacion", "plastica"],
        d: [
          "M6 8.5h12a3.5 3.5 0 0 1 3.5 3.5v0a3.5 3.5 0 0 1 -3.5 3.5h-12a3.5 3.5 0 0 1 -3.5 -3.5v-0a3.5 3.5 0 0 1 3.5 -3.5z",
          "M9.5 8.5v7M14.5 8.5v7M11.3 11h.01M12.7 13h.01",
        ],
        transforma: "rotate(-45 12 12)",
      },
    ],
  },
  {
    categoria: "Personas, cirugía y apoyo",
    iconos: [
      {
        clave: "nino",
        nombre: "Niño",
        palabras: ["pediatria", "cirugia pediatrica", "infantil"],
        d: [
          "M9.5 5.5a2.5 2.5 0 1 0 5 0a2.5 2.5 0 1 0 -5 0",
          "M8 20.5v-5.5L6 11.5l3-2.5h6l3 2.5-2 3.5v5.5M12 15v5.5",
        ],
      },
      {
        clave: "bebe",
        nombre: "Recién nacido",
        palabras: ["neonatologia", "recien nacido", "pediatria"],
        d: [
          "M9 6.5a3 3 0 1 0 6 0a3 3 0 1 0 -6 0",
          "M7.5 13c0-1.6 2-2.6 4.5-2.6s4.5 1 4.5 2.6v4.5a4.5 4.5 0 0 1-9 0zM7.5 14.5l9 2.5",
        ],
      },
      {
        clave: "liston",
        nombre: "Listón",
        palabras: ["oncologia", "cancer", "tumor"],
        d: [
          "M12 12.3c-1.6-2-3-3.9-3-6 0-1.8 1.3-3.3 3-3.3s3 1.5 3 3.3c0 2.1-1.4 4-3 6zM12 12.3L6.5 20.5M12 12.3l5.5 8.2",
        ],
      },
      {
        clave: "bisturi",
        nombre: "Bisturí",
        palabras: ["cirugia general", "cirugia"],
        d: ["M4 20l8.5-8.5M12.5 11.5l6-6c1.3 1.3 1.1 3.4-.6 5.1l-3.1 3.1zM9.5 14.5l-2-2"],
      },
      {
        clave: "laparoscopio",
        nombre: "Laparoscopio",
        palabras: ["endoscopia", "laparoscopia", "minima invasion"],
        d: [
          "M7.5 16.5L17 7M17 7l.5-3M17 7l3-.5",
          "M3.4 15.2a1.8 1.8 0 1 0 3.6 0a1.8 1.8 0 1 0 -3.6 0",
          "M7 18.8a1.8 1.8 0 1 0 3.6 0a1.8 1.8 0 1 0 -3.6 0",
        ],
      },
      {
        clave: "trasplante",
        nombre: "Trasplante",
        palabras: ["donacion", "organos"],
        d: [
          "M4.5 11a7.5 7.5 0 0 1 12.8-4.8M19.5 13a7.5 7.5 0 0 1-12.8 4.8M17.8 3v3.4h-3.4M6.2 21v-3.4h3.4M12 15.2s-2.6-1.6-2.6-3.5A1.4 1.4 0 0 1 12 10.9a1.4 1.4 0 0 1 2.6.8c0 1.9-2.6 3.5-2.6 3.5z",
        ],
      },
      {
        clave: "jeringa",
        nombre: "Jeringa",
        palabras: ["anestesiologia", "anestesia", "medicamento"],
        d: [
          "M7 9.5h8a1 1 0 0 1 1 1v3a1 1 0 0 1 -1 1h-8a1 1 0 0 1 -1 -1v-3a1 1 0 0 1 1 -1z",
          "M16 12h3M19 9.5v5M6 12H2.5M9 9.5v2M12 9.5v2",
        ],
        transforma: "rotate(-45 12 12)",
      },
      {
        clave: "tubo",
        nombre: "Tubo de ensayo",
        palabras: ["laboratorio", "muestras", "analisis"],
        d: ["M9 3h6M10 3v13.5a2 2 0 0 0 4 0V3M10 11h4"],
        transforma: "rotate(30 12 12)",
      },
      {
        clave: "bolsa",
        nombre: "Bolsa de sangre",
        palabras: ["banco de sangre", "transfusion", "hemocomponentes"],
        d: [
          "M7 5h10v10a5 5 0 0 1-10 0zM12 20v1.5M10 2.5h4v2.5M12 9s-2 2.2-2 3.5a2 2 0 0 0 4 0C14 11.2 12 9 12 9z",
        ],
      },
      {
        clave: "instrumental",
        nombre: "Instrumental",
        palabras: ["ceye", "esterilizacion", "caja"],
        d: ["M3.5 10h17v9.5h-17zM3 7h18v3H3zM10 4.5h4V7h-4zM9.5 14.5h5"],
      },
      {
        clave: "paquete",
        nombre: "Paquete",
        palabras: ["almacen", "material", "insumos"],
        d: ["M12 3l8 4.5v9L12 21l-8-4.5v-9zM4 7.5l8 4.5 8-4.5M12 12v9"],
      },
      {
        clave: "cama",
        nombre: "Cama",
        palabras: ["terapia intensiva", "uci", "uti", "hospitalizacion"],
        d: [
          "M3 7v12M3 15h18v4M21 15v-3a2 2 0 0 0-2-2h-8v5",
          "M5.2 12.3a1.6 1.6 0 1 0 3.2 0a1.6 1.6 0 1 0 -3.2 0",
        ],
      },
      {
        clave: "rayosx",
        nombre: "Rayos X",
        palabras: ["imagenologia", "radiologia", "imagen"],
        d: [
          "M6 3.5h12a2 2 0 0 1 2 2v13a2 2 0 0 1 -2 2h-12a2 2 0 0 1 -2 -2v-13a2 2 0 0 1 2 -2z",
          "M12 7v10M8.2 9.2c1.4-.8 2.6-1 3.8-1s2.4.2 3.8 1M8.2 12.6c1.4-.6 2.6-.8 3.8-.8s2.4.2 3.8.8M9 16c1-.4 2-.5 3-.5s2 .1 3 .5",
        ],
      },
      {
        clave: "estetoscopio",
        nombre: "Estetoscopio",
        palabras: ["enfermeria", "medicina interna", "consulta"],
        d: [
          "M6 3.5v5.5a4 4 0 0 0 8 0V3.5M10 13v2.5a4 4 0 0 0 8 0v-1.6",
          "M16 12a2 2 0 1 0 4 0a2 2 0 1 0 -4 0",
        ],
      },
      {
        clave: "cruz",
        nombre: "Cruz médica",
        palabras: ["farmacia", "urgencias", "general"],
        d: ["M10 4.5h4v5.5h5.5v4H14v5.5h-4V14H4.5v-4H10z"],
      },
    ],
  },
];

const POR_CLAVE = new Map(
  CATALOGO_ICONOS.flatMap((c) => c.iconos.map((i) => [i.clave, i] as const)),
);

/** El icono de una clave (null si no existe o es «Sin icono»). */
export function iconoDe(clave: string | null | undefined): IconoCatalogo | null {
  return clave ? (POR_CLAVE.get(clave) ?? null) : null;
}

/** Icono de fábrica por abreviatura (espejo de `app.mesa_icono_de_fabrica`). */
export const ICONO_DE_FABRICA: Record<string, string> = {
  ORT: "fractura",
  TYO: "fractura",
  CG: "bisturi",
  GIN: "utero",
  GYO: "utero",
  URO: "rinon",
  OFT: "ojo",
  ORL: "oido",
  ANG: "arteria",
  NCX: "cerebro",
  CPR: "llama",
  CPED: "nino",
  MAX: "mandibula",
  ONC: "liston",
  CPX: "colon",
  CTX: "cardiotorax",
  END: "laparoscopio",
  ANE: "jeringa",
  ENF: "estetoscopio",
  CEYE: "instrumental",
  BS: "bolsa",
  ALM: "paquete",
  UTI: "cama",
  UCI: "cama",
  LAB: "tubo",
  IMG: "rayosx",
  FAR: "cruz",
};

/** Texto para comparar: minúsculas y sin acentos. */
export function sinAcentos(t: string): string {
  return t
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

/**
 * El catálogo que coincide con lo buscado (sin acentos; por nombre, clave, categoría o sus palabras:
 * «angiologia» encuentra la arteria, «quemados» la llama). Vacío = todo. Las categorías sin
 * coincidencias no salen.
 */
export function buscarIconos(q: string): CategoriaIconos[] {
  const t = sinAcentos(q);
  if (!t) return CATALOGO_ICONOS;
  const partes = t.split(/\s+/);
  return CATALOGO_ICONOS.map((c) => ({
    categoria: c.categoria,
    iconos: c.iconos.filter((i) => {
      const texto = sinAcentos([i.nombre, i.clave, c.categoria, ...(i.palabras ?? [])].join(" "));
      return partes.every((p) => texto.includes(p));
    }),
  })).filter((c) => c.iconos.length > 0);
}
