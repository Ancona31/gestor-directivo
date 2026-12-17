import { describe, expect, it } from "vitest";
import {
  avisoDeSolicitudes,
  codigoDeInvitacion,
  esDeColegiada,
  gradoYRotante,
  idsParaTodos,
  mensajeAlAutorizar,
  mensajeRegistro,
  nombreBuscable,
  primerNombre,
  problemaSolicitud,
  serviciosPara,
  solicitudDeFila,
  textoCategoria,
  unirNombres,
  type SolicitudBandeja,
} from "./registro";

// Datos ficticios.
const base: SolicitudBandeja = {
  id: "00000000-0000-0000-0000-000000000001",
  nombre: "Mariana Euán Pech",
  categoria: "residente",
  grado: "R2",
  rotante: false,
  servicioHospital: null,
  estado: "pendiente",
  creadaEn: "2026-12-17T14:00:00Z",
  resueltaEn: null,
  parecido: null,
};

describe("código del enlace", () => {
  it("acepta 12 símbolos sin ambiguos en 3 grupos, sin importar mayúsculas", () => {
    expect(codigoDeInvitacion(" K7QM-X2PD-9WTN ")).toBe("k7qm-x2pd-9wtn");
    expect(codigoDeInvitacion("k7qm-x2pd-9wt")).toBeNull();
    expect(codigoDeInvitacion("k7qm-x2pd-9wt0")).toBeNull();
    expect(codigoDeInvitacion(null)).toBeNull();
  });
});

describe("formulario", () => {
  it("pide nombre, categoría y, si es residente, su año", () => {
    expect(problemaSolicitud({ nombre: "  ", categoria: null, anio: null })).toMatch(/nombre/);
    expect(problemaSolicitud({ nombre: "123", categoria: "residente", anio: "R1" })).toMatch(
      /nombre/,
    );
    expect(problemaSolicitud({ nombre: "Ana Uno", categoria: null, anio: null })).toMatch(
      /categoría/,
    );
    expect(problemaSolicitud({ nombre: "Ana Uno", categoria: "residente", anio: null })).toMatch(
      /año/,
    );
    expect(problemaSolicitud({ nombre: "Ana Uno", categoria: "residente", anio: "R3" })).toBeNull();
    expect(
      problemaSolicitud({ nombre: "Luis Cámara", categoria: "medico_base", anio: null }),
    ).toBeNull();
  });

  it("el dato extra va como grado o rotante, nunca los dos", () => {
    expect(gradoYRotante({ categoria: "residente", anio: "R2" })).toEqual({
      grado: "R2",
      rotante: false,
    });
    expect(gradoYRotante({ categoria: "residente", anio: "Rotante" })).toEqual({
      grado: null,
      rotante: true,
    });
    expect(gradoYRotante({ categoria: "medico_base", anio: "R2" })).toEqual({
      grado: null,
      rotante: false,
    });
  });

  it("textos de la categoría y el saludo", () => {
    expect(textoCategoria(base)).toBe("Residente R2");
    expect(textoCategoria({ ...base, grado: null, rotante: true })).toBe("Residente rotante");
    expect(
      textoCategoria({ categoria: "medico_base", grado: null, rotante: false }, "Ortopedia"),
    ).toBe("Médico de base de Ortopedia");
    expect(primerNombre("  Mariana   Euán ")).toBe("Mariana");
  });

  it("nombre buscable sin acentos ni mayúsculas", () => {
    expect(nombreBuscable("  Luis  CÁMARA   Ruíz ")).toBe("luis camara ruiz");
  });

  it("los resultados que no son éxito tienen mensaje", () => {
    expect(mensajeRegistro("recibida")).toBeNull();
    expect(mensajeRegistro("ya_pendiente")).toBeNull();
    expect(mensajeRegistro("apagado")).toMatch(/no está recibiendo/);
    expect(mensajeRegistro("lleno")).toBeTruthy();
  });
});

describe("bandeja", () => {
  const parecida: SolicitudBandeja = {
    ...base,
    id: "00000000-0000-0000-0000-000000000002",
    nombre: "Luis Cámara Ruiz",
    categoria: "medico_base",
    grado: null,
    parecido: {
      nombre: "Luis Fernando Cámara Ruiz",
      tipo: "medico_base",
      desde: null,
      esSolicitud: false,
    },
  };

  it("«Autorizar a todos» se salta los posibles duplicados y lo ya resuelto", () => {
    const rechazada = {
      ...base,
      id: "00000000-0000-0000-0000-000000000003",
      estado: "rechazada" as const,
    };
    expect(idsParaTodos([base, parecida, rechazada])).toEqual([base.id]);
  });

  it("une nombres con «y N más»", () => {
    expect(unirNombres(["A"])).toBe("A");
    expect(unirNombres(["A", "B"])).toBe("A y B");
    expect(unirNombres(["A", "B", "C"])).toBe("A, B y C");
    expect(unirNombres(["A", "B", "C", "D"])).toBe("A, B y 2 más");
  });

  it("aviso del tablero: una persona con su nombre, varias con el número", () => {
    const ahora = new Date("2026-12-17T14:12:00Z");
    expect(avisoDeSolicitudes([], ahora)).toBeNull();
    expect(avisoDeSolicitudes([base], ahora)).toEqual({
      titulo: "Mariana Euán Pech espera tu autorización",
      detalle: "Residente R2 · hace 12 min",
    });
    const otra = { ...base, nombre: "Andrea Poot Chan", creadaEn: "2026-12-17T13:00:00Z" };
    const aviso = avisoDeSolicitudes([base, otra], ahora);
    expect(aviso?.titulo).toBe("2 personas esperan tu autorización");
    expect(aviso?.detalle).toBe("Andrea Poot Chan y Mariana Euán Pech · la primera hace 1 h");
  });

  it("lee el renglón de la base", () => {
    const s = solicitudDeFila({
      id: "x",
      nombre: "Ana",
      categoria: "medico_base",
      grado: null,
      rotante: false,
      estado: "raro",
      creada_en: "2026-12-17T00:00:00Z",
      resuelta_en: null,
      parecido_nombre: "Otra Ana",
      parecido_tipo: null,
      parecido_desde: null,
      parecido_es_solicitud: true,
    });
    expect(s.estado).toBe("pendiente");
    expect(s.parecido).toEqual({ nombre: "Otra Ana", tipo: null, desde: null, esSolicitud: true });
  });
});

describe("colegiada (segunda entrega)", () => {
  const servicios = [
    { id: "a", nombre: "Anestesiología", opera: true },
    { id: "b", nombre: "CEyE", opera: false },
  ];

  it("al médico solo se le ofrecen servicios que operan; al asistente, todos", () => {
    expect(serviciosPara("colegiada_medico", servicios).map((s) => s.id)).toEqual(["a"]);
    expect(serviciosPara("colegiada_asistente", servicios).map((s) => s.id)).toEqual(["a", "b"]);
    expect(serviciosPara("residente", servicios)).toEqual([]);
    expect(esDeColegiada("colegiada_medico")).toBe(true);
    expect(esDeColegiada("medico_base")).toBe(false);
  });

  it("pide su servicio del hospital", () => {
    const d = { nombre: "Andrea Poot", categoria: "colegiada_medico" as const, anio: null };
    expect(problemaSolicitud(d)).toMatch(/servicio del hospital/);
    expect(problemaSolicitud({ ...d, servicioHospital: "a" })).toBeNull();
  });

  it("textos de la categoría", () => {
    const s = { categoria: "colegiada_medico", grado: null, rotante: false };
    expect(textoCategoria({ ...s, servicioHospital: "Anestesiología" })).toBe(
      "Médico · Anestesiología",
    );
    expect(textoCategoria(s)).toBe("Médico de la colegiada");
    expect(
      textoCategoria({
        categoria: "colegiada_asistente",
        grado: null,
        rotante: false,
        servicioHospital: "CEyE",
      }),
    ).toBe("Asistente · CEyE");
  });

  it("los errores de Quirófano al autorizar, en palabras llanas", () => {
    expect(mensajeAlAutorizar({ code: "42501" }, "sin sesión")).toBe("sin sesión");
    expect(
      mensajeAlAutorizar({ code: "P0002", message: "Esa unidad no tiene colegiada" }, ""),
    ).toMatch(/no tiene programación colegiada/);
    expect(
      mensajeAlAutorizar(
        { code: "22023", message: "CEyE solo asiste: no tiene médicos que programen" },
        "",
      ),
    ).toMatch(/como asistente/);
    expect(
      mensajeAlAutorizar(
        { code: "22023", message: "Registro: elige su servicio del hospital" },
        "",
      ),
    ).toMatch(/ya no está en la lista/);
    expect(mensajeAlAutorizar({ code: "XX000" }, "")).toMatch(/Vuelve a intentarlo/);
  });

  it("lee el renglón de la colegiada con su servicio del hospital", () => {
    const s = solicitudDeFila({
      id: "x",
      nombre: "Andrea",
      categoria: "colegiada_asistente",
      grado: null,
      rotante: false,
      estado: "pendiente",
      creada_en: "2026-12-17T00:00:00Z",
      resuelta_en: null,
      parecido_nombre: null,
      parecido_tipo: null,
      parecido_desde: null,
      parecido_es_solicitud: null,
      servicio_hospital: "CEyE",
    });
    expect(s.categoria).toBe("colegiada_asistente");
    expect(s.servicioHospital).toBe("CEyE");
  });
});
