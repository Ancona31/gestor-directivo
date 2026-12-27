import { describe, expect, it } from "vitest";
import {
  avisoAlQuitar,
  buscarServicio,
  correoLimpio,
  directorioDeLaBase,
  envioDe,
  estadoCanal,
  faltantes,
  filtrarPersonas,
  iniciales,
  leerListaPegada,
  resumenPersonas,
  sinTitulo,
  telegramLimpio,
  textoAcceso,
  textoEnvio,
  type PersonaColegiada,
  type ServicioDirectorio,
} from "./colegiada-personas";

const SERVICIOS: ServicioDirectorio[] = [
  { id: "s-uro", nombre: "Urología", abreviatura: "URO", color: 3, opera: true },
  { id: "s-cg", nombre: "Cirugía general", abreviatura: "CG", color: 1, opera: true },
  { id: "s-alm", nombre: "Almacén", abreviatura: "ALM", color: 0, opera: false },
];

function persona(p: Partial<PersonaColegiada>): PersonaColegiada {
  return {
    personalId: "p",
    fichaId: "f",
    conFicha: true,
    nombre: "Persona de Prueba",
    papel: "medico",
    deFabrica: false,
    cargo: null,
    servicioHospitalId: "s-uro",
    correo: null,
    telegram: null,
    envio: "ninguno",
    version: 1,
    acceso: {
      estado: "activo",
      tienePin: true,
      codigoTipo: null,
      codigoVenceEn: null,
      ultimoIngreso: null,
      telefonoTapado: null,
    },
    ...p,
  };
}

describe("directorioDeLaBase", () => {
  it("lee lo que da la base y pone valores seguros a lo raro", () => {
    const d = directorioDeLaBase({
      zona: "America/Cancun",
      estrenado: true,
      servicios: [{ id: "s-uro", nombre: "Urología", abreviatura: "URO", color: 3, opera: true }],
      personas: [
        {
          personal_id: "p1",
          ficha_id: "f1",
          con_ficha: true,
          nombre: "Dra. Ana Chablé Pech",
          papel: "medico",
          cargo: "Jefa de Urología",
          servicio_hospital_id: "s-uro",
          correo: "ana@ejemplo.mx",
          telegram: "@anachable",
          envio: "ambos",
          version: 2,
          acceso: { estado: "falta_pin", tiene_pin: false, codigo_tipo: "alta" },
        },
        {
          personal_id: "p2",
          nombre: "Jefe",
          papel: "moderador",
          de_fabrica: true,
          envio: "x",
          acceso: null,
        },
      ],
    });
    expect(d.estrenado).toBe(true);
    expect(d.zona).toBe("America/Cancun");
    expect(d.personas[0]).toMatchObject({
      papel: "medico",
      envio: "ambos",
      acceso: { estado: "falta_pin", codigoTipo: "alta" },
    });
    expect(d.personas[1]).toMatchObject({
      papel: "moderador",
      deFabrica: true,
      envio: "ninguno",
      acceso: null,
    });
    expect(directorioDeLaBase(null)).toEqual({
      zona: null,
      estrenado: false,
      servicios: [],
      personas: [],
    });
  });
});

describe("correo, Telegram y envío", () => {
  it("limpia como la base", () => {
    expect(correoLimpio("  Ana.Chable@Ejemplo.MX ")).toBe("ana.chable@ejemplo.mx");
    expect(correoLimpio("no-es-correo")).toBeNull();
    expect(telegramLimpio("anachable")).toBe("@anachable");
    expect(telegramLimpio("@a")).toBeNull();
    expect(telegramLimpio("")).toBeNull();
  });
  it("dice qué falta para que le llegue el enlace", () => {
    expect(envioDe(true, true)).toBe("ambos");
    expect(envioDe(false, false)).toBe("ninguno");
    const p = persona({ envio: "ambos", correo: "a@b.mx" });
    expect(faltantes(p)).toEqual(["falta usuario de Telegram"]);
    expect(estadoCanal(p, "correo")).toBe("si");
    expect(estadoCanal(p, "telegram")).toBe("falta");
    expect(textoEnvio(p)).toBe("Recibe el enlace por correo · falta usuario de Telegram");
    expect(textoEnvio(persona({}))).toBe("No recibe el enlace");
  });
});

describe("acceso en llano", () => {
  it("el moderador entra con cuenta; la colegiada con PIN", () => {
    expect(textoAcceso(persona({ papel: "moderador", acceso: null })).corto).toBe("Cuenta");
    expect(textoAcceso(persona({})).listo).toBe(true);
    const sin = persona({});
    sin.acceso!.estado = "falta_pin";
    expect(textoAcceso(sin)).toMatchObject({ corto: "Sin PIN", listo: false });
  });
});

describe("lista: filtros y resumen", () => {
  const gente = [
    persona({
      personalId: "1",
      nombre: "Dra. Ana Chablé",
      envio: "ambos",
      correo: "a@b.mx",
      telegram: "@anachable",
    }),
    persona({
      personalId: "2",
      nombre: "Mario Cocom",
      papel: "asistente",
      servicioHospitalId: "s-alm",
      envio: "correo",
    }),
    persona({
      personalId: "3",
      nombre: "Jefe Ortopedia",
      papel: "moderador",
      acceso: null,
      servicioHospitalId: null,
    }),
  ];
  it("busca sin acentos por nombre, cargo y servicio", () => {
    expect(filtrarPersonas(gente, SERVICIOS, "chable", "", "").map((p) => p.personalId)).toEqual([
      "1",
    ]);
    expect(filtrarPersonas(gente, SERVICIOS, "almacen", "", "").map((p) => p.personalId)).toEqual([
      "2",
    ]);
    expect(filtrarPersonas(gente, SERVICIOS, "", "s-uro", "").map((p) => p.personalId)).toEqual([
      "1",
    ]);
    expect(filtrarPersonas(gente, SERVICIOS, "", "", "moderador")).toHaveLength(1);
    expect(
      filtrarPersonas(gente, SERVICIOS, "", "", "falta_dato").map((p) => p.personalId),
    ).toEqual(["2", "3"]);
  });
  it("cuenta quién programa, asiste y recibe", () => {
    expect(resumenPersonas(gente)).toEqual({
      total: 3,
      programan: 1,
      asisten: 1,
      moderadores: 1,
      reciben: 1,
      porCorreo: 1,
      porTelegram: 1,
      conFaltante: 2,
    });
  });
});

describe("pegar una lista", () => {
  it("reconoce el servicio por abreviatura o nombre y el correo y Telegram en cualquier columna", () => {
    const r = leerListaPegada(
      [
        "Dra. Ana Chablé Pech, Jefa de Urología, URO, ana@ejemplo.mx",
        "Enf. Luis Pat Canul\tJefe de piso\tcirugia general\t@luispat",
        "",
        "Mario Cocom Ek; Auxiliar; Farmacia",
        "Dra. Ana Chablé Pech, Otra, URO",
        "Jefe Ortopedia, Jefe, URO",
      ].join("\n"),
      SERVICIOS,
      [{ nombre: "Jefe Ortopedia" }],
    );
    expect(r).toHaveLength(5);
    expect(r[0]).toMatchObject({
      servicioHospitalId: "s-uro",
      correo: "ana@ejemplo.mx",
      problemas: [],
    });
    expect(r[1]).toMatchObject({ servicioHospitalId: "s-cg", telegram: "@luispat", renglon: 2 });
    expect(r[2].problemas).toEqual(["No hay servicio «Farmacia»"]);
    expect(r[3].problemas).toEqual(["Repetido"]);
    expect(r[4].problemas).toEqual(["Ya está en la lista"]);
  });
  it("busca servicios y saca iniciales", () => {
    expect(buscarServicio("alm", SERVICIOS)?.id).toBe("s-alm");
    expect(buscarServicio("Urologia", SERVICIOS)?.id).toBe("s-uro");
    expect(buscarServicio("", SERVICIOS)).toBeNull();
    expect(iniciales("Dra. Ana Chablé Pech")).toBe("AC");
    expect(sinTitulo("Enf. Luis Pat")).toBe("Luis Pat");
  });
});

describe("lo que se dice al quitar a alguien", () => {
  const ahora = Date.parse("2026-12-26T16:44:00Z");
  const en = "2026-12-26T16:42:00Z";
  const por = { nombre: "Dra. Ana Cámara", tipo: null, grado: null, tu: false };
  const aviso = (ya: Parameters<typeof avisoAlQuitar>[1], enlace: string | null) =>
    avisoAlQuitar("Luz Prueba", ya, enlace, "America/Tijuana", ahora);

  it("la quité yo, también si repito", () => {
    const mio = { titulo: "Se quitó a Luz Prueba.", mensaje: "Ya no entra a la colegiada." };
    expect(aviso(null, null)).toEqual(mio);
    expect(aviso({ por: { ...por, tu: true }, en }, null)).toEqual(mio);
    expect(aviso(null, "El enlace cambió: reparte el nuevo.").mensaje).toBe(
      "Ya no entra a la colegiada. El enlace cambió: reparte el nuevo.",
    );
  });

  it("ya la había quitado otra persona: quién y cuándo", () => {
    const r = aviso({ por, en }, null);
    expect(r.titulo).toBe("Ya se había quitado a Luz Prueba.");
    expect(r.mensaje).toMatch(/Cámara · 08:42, hace 2 min\.$/);
  });
});
