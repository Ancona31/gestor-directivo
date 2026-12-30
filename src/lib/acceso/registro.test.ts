import { describe, expect, it } from "vitest";
import type { Choque } from "@/lib/dominio/guardado";
import {
  avisoAlResolver,
  avisoDeSolicitudes,
  codigoDeInvitacion,
  esDeColegiada,
  desdeQueVale,
  gradoYRotante,
  idsParaTodos,
  noSePuedeAutorizar,
  mensajeAlAutorizar,
  mensajeRegistro,
  nombreBuscable,
  ofreceAutorizar,
  primerNombre,
  problemaPeriodo,
  seEncima,
  problemaSolicitud,
  serviciosPara,
  solicitudDeFila,
  textoCategoria,
  unirNombres,
  type SolicitudBandeja,
} from "./registro";
import { aLasSiete } from "@/lib/dominio/plantilla";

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
  matricula: null,
  matriculaDe: null,
  aparte: false,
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
  const vacio = { nombre: "Ana Uno", categoria: null, grado: null, rotante: false };

  it("pide nombre, categoría y, si es residente, su grado; al rotante también", () => {
    expect(problemaSolicitud({ ...vacio, nombre: "  " })).toMatch(/nombre/);
    expect(problemaSolicitud({ ...vacio, nombre: "123", categoria: "medico_base" })).toMatch(
      /nombre/,
    );
    expect(problemaSolicitud(vacio)).toMatch(/categoría/);
    expect(problemaSolicitud({ ...vacio, categoria: "residente" })).toMatch(/grado/);
    expect(problemaSolicitud({ ...vacio, categoria: "residente", rotante: true })).toMatch(/grado/);
    expect(problemaSolicitud({ ...vacio, categoria: "residente", grado: "R8" })).toBeNull();
  });

  it("al médico de base, su matrícula: de 5 a 12 números", () => {
    const de = (matricula?: string) =>
      problemaSolicitud({ ...vacio, categoria: "medico_base", matricula });
    for (const m of [undefined, "", "1234", "12a456", "1234567890123"])
      expect(de(m)).toMatch(/matrícula/);
    expect(de(" 1481-1001 ")).toBeNull();
  });

  it("el grado y si es rotante van juntos, solo de un residente", () => {
    const r = { grado: "R3", rotante: true } as const;
    expect(gradoYRotante({ categoria: "residente", ...r })).toEqual(r);
    expect(gradoYRotante({ categoria: "medico_base", ...r })).toEqual({
      grado: null,
      rotante: false,
    });
  });

  it("el periodo de la rotación", () => {
    expect(problemaPeriodo("2026-12-27", "", "2026-12-27")).toBeNull();
    expect(problemaPeriodo("2026-12-20", "2026-12-27", "2026-12-27")).toBeNull();
    expect(problemaPeriodo("2026-12-30", "2026-12-28", "2026-12-27")).toMatch(/después/);
    expect(problemaPeriodo("2026-12-01", "2026-12-26", "2026-12-27")).toMatch(/ya pasó/);
    expect(seEncima("2026-12-17", "2026-12-17", 2026)).toMatch(/^Empieza después del 17 dic/);
    expect(seEncima("2026-12-18", "2026-12-17", 2026)).toBeNull();
    expect(seEncima("", "2026-12-17", 2026)).toBeNull();
    expect(seEncima("2026-12-18", null, 2026)).toBeNull();
  });

  it("la guardia vale desde las 07:00 siguientes, o desde su primer día si es después", () => {
    expect(desdeQueVale("2026-12-31", null)).toBe("2027-01-01");
    expect(desdeQueVale("2026-12-27", "2026-12-20")).toBe("2026-12-28");
    expect(desdeQueVale("2026-12-27", "2027-01-04")).toBe("2027-01-04");
    // A las 03:00 del 28 la guardia sigue siendo la del 27: entra hoy mismo a las 07:00.
    expect(aLasSiete("2026-12-28", "2026-12-28")).toBe("hoy a las 07:00");
    expect(aLasSiete("2026-12-28", "2026-12-27")).toBe("mañana a las 07:00");
    expect(aLasSiete("2027-01-04", "2026-12-27")).toBe("el 4 ene 2027 a las 07:00");
  });

  it("al autorizar, lo que rechaza la base de un residente se dice en claro", () => {
    const dice = (hint: string) => mensajeAlAutorizar({ code: "22023", message: "x", hint }, "E");
    expect(dice("periodo")).toMatch(/rotación/);
    expect(dice("guardia")).toMatch(/ya no está activa/);
    expect(dice("residente_con_guardia")).toMatch(/uno por uno/);
    expect(dice("otra")).toMatch(/Vuelve a intentarlo/);
  });

  it("textos de la categoría y el saludo", () => {
    expect(textoCategoria(base)).toBe("Residente R2");
    expect(textoCategoria({ ...base, rotante: true })).toBe("Residente rotante R2");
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
    aparte: true,
  };

  it("un médico de base sin matrícula, o con la de alguien que ya está, no se puede autorizar y va aparte", () => {
    const de = (
      matricula: string | null,
      matricula_de: string | null,
      categoria = "medico_base",
    ) => {
      const s = solicitudDeFila({
        id: "x",
        nombre: "Ana",
        categoria,
        grado: null,
        rotante: false,
        estado: "pendiente",
        creada_en: "2026-12-17T00:00:00Z",
        resuelta_en: null,
        parecido_nombre: null,
        parecido_tipo: null,
        parecido_desde: null,
        parecido_es_solicitud: false,
        matricula,
        matricula_de,
      });
      return [noSePuedeAutorizar(s), s.aparte];
    };
    expect(de("14811001", null)).toEqual([false, false]);
    expect(de("14811001", "solicitud")).toEqual([false, true]);
    for (const x of ["persona", "baja", "otro_servicio"])
      expect(de("14811001", x)).toEqual([true, true]);
    expect(de(null, null)).toEqual([true, true]);
    expect(de(null, null, "residente")).toEqual([false, false]);
    expect(mensajeAlAutorizar({ code: "23505", message: "… (matricula)" }, "")).toMatch(
      /otra persona/,
    );
    expect(mensajeAlAutorizar({ code: "23502", hint: "falta_matricula" }, "")).toMatch(/No trae/);
  });

  it("«Autorizar a los de base» se salta los posibles duplicados, lo ya resuelto y a los residentes", () => {
    const rechazada = {
      ...base,
      id: "00000000-0000-0000-0000-000000000003",
      estado: "rechazada" as const,
    };
    const deBase = { categoria: "medico_base" as const, grado: null };
    const todas = [base, parecida, rechazada].map((s) => ({ ...s, ...deBase }));
    expect(idsParaTodos(todas)).toEqual([base.id]);
    expect(idsParaTodos([base, parecida, rechazada])).toEqual([]);
    const externa = { ...base, grado: null, categoria: "colegiada_medico" as const };
    expect(idsParaTodos([externa, ...todas], "colegiada")).toEqual([externa.id]);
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
    const d = {
      nombre: "Andrea Poot",
      categoria: "colegiada_medico" as const,
      grado: null,
      rotante: false,
    };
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
    expect(s.aparte).toBe(false);
  });
});

describe("lo que se dice al resolver solicitudes", () => {
  const p = (accion: "autorizar" | "rechazar", n = 1) => ({
    accion,
    ids: Array.from({ length: n }, (_, i) => `s${i}`),
    nombre: "Mariana Euán Pech",
  });
  const ahora = Date.parse("2026-12-26T16:44:00Z");
  const choque = (estado: string): Choque => ({
    tipo: "cambio",
    datos: [
      {
        dato: "s0",
        ahora: estado,
        por: { nombre: "Ana Luna Ficticia", tipo: "residente", grado: "R3", tu: false },
        en: "2026-12-26T16:42:00Z",
      },
    ],
  });
  const mal = (estado: string) => ({ ok: false as const, error: "x", choque: choque(estado) });

  it("si todo quedó como se pidió, nada", () => {
    expect(avisoAlResolver(p("autorizar"), { ok: true, valor: 1 })).toBeNull();
    expect(avisoAlResolver(p("autorizar", 8), { ok: true, valor: 8 })).toBeNull();
  });
  it("si no se hizo nada, o solo una parte, lo dice", () => {
    expect(avisoAlResolver(p("rechazar"), { ok: true, valor: 0 })).toBe(
      "No se guardó: la solicitud de Mariana Euán Pech ya estaba resuelta. Revisa la lista.",
    );
    expect(avisoAlResolver(p("autorizar", 8), { ok: true, valor: 6 })).toBe(
      "Se autorizó a 6 de 8. Las demás ya estaban resueltas: revisa la lista.",
    );
    expect(avisoAlResolver(p("autorizar", 8), { ok: true, valor: 0 })).toMatch(/^No se guardó/);
  });
  it("no autorizada por otra persona: la tarjeta deja autorizar; de regreso, solo se avisa", () => {
    expect(ofreceAutorizar(p("autorizar"), choque("rechazada"))).toBe(true);
    expect(avisoAlResolver(p("autorizar"), mal("rechazada"))).toBeNull();
    expect(ofreceAutorizar(p("rechazar"), choque("autorizada"))).toBe(false);
    expect(avisoAlResolver(p("rechazar"), mal("autorizada"), null, ahora)).toMatch(
      /^No se guardó\. La solicitud de Mariana Euán Pech ya cambió: autorizada \(R3 .+ · hace 2 min\)\.$/,
    );
    expect(ofreceAutorizar(p("autorizar"), choque("retirada"))).toBe(false);
  });
  it("otro error se dice tal cual", () => {
    expect(avisoAlResolver(p("autorizar"), { ok: false, error: "Sin permiso" })).toBe(
      "Sin permiso",
    );
  });
});
