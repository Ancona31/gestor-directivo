import { describe, expect, it } from "vitest";
import type { DatoCambiado } from "@/lib/dominio/guardado";
import { textosDeEnlace, textosDeFoto, vistoDeLaFoto } from "./choque-acta";
import {
  textosAlMover,
  textosAlQuitarJunta,
  textosDeJunta,
  vistaDeJunta,
  vistoDeJunta,
} from "./choque-junta";
import {
  textosAlQuitarPendiente,
  textosDePendiente,
  vistaDeCapturada,
  vistoDeLoTocado,
} from "./choque-pendiente";
import { congelar } from "@/lib/dominio/guardado";
import {
  cambiosDePersona,
  ESCRITOS_PERSONA,
  sinElTocado,
  textosDePersona,
  vistoDePersona,
} from "./choque-persona";
import type { PersonaColegiada } from "./colegiada-personas";
import { textosDeRevision } from "./mesa/choque-compromiso";
import {
  codigosVistosValidos,
  dejarCodigo,
  faltaTrasDejar,
  textosDeCodigo,
  vistoSinCodigo,
} from "./choque-codigo";
import { textosDeAnestesiologo, textosDeProcedencia } from "./mesa/choque-oficial";
import { textosDeRequisito, vistoAlPalomear } from "./mesa/choque-requisito";
import type { ProtocoloMesa } from "./mesa/tipos";
import { ordenVisto, ordenVistoValido, textosDelOrden } from "./mi-servicio/cola";
import type { ItemColaMs } from "./mi-servicio/tipos";

const cambio = (dato: string, ahora: unknown): DatoCambiado => ({
  dato,
  ahora,
  por: null,
  en: null,
});

describe("lo que se manda como visto", () => {
  it("código: solo de lo que faltaba", () => {
    const op = { codigo: "47.01", complemento: "x" };
    expect(vistoSinCodigo({ operacion: op })).toEqual({ operacion: null });
    expect(vistoSinCodigo({ operacion: null, diagnostico: op })).toEqual({ diagnostico: null });
    expect(codigosVistosValidos({ operacion: null })).toBe(true);
    for (const x of [null, [], { cama: 1 }]) expect(codigosVistosValidos(x)).toBe(false);
  });
  it("requisitos: solo lo que se toca; sin contestar es «no»", () => {
    const p = { vpo: null, donadores: 2 } as ProtocoloMesa;
    expect(vistoAlPalomear(p, { vpo: true })).toEqual({ vpo: false });
    expect(vistoAlPalomear(p, { donadores: 0 })).toEqual({ donadores: 2 });
  });
});

describe("«Dejar el de ahora» en los códigos", () => {
  const escrito = (texto: string) => ({ codigo: { codigo: "81.52", titulo: "x" } as never, texto });
  const codigos = { operacion: escrito("Mía"), diagnostico: escrito("Mío") };
  const falta = { operacion: true, diagnostico: true };
  it("quita solo ese dato y dice el de ahora", () => {
    const r = dejarCodigo(
      { codigos, dejados: {} },
      cambio("operacion", { codigo: "79.35", texto: "De Ana" }),
      { "79.35": "Reducción" },
    );
    expect(r.codigos).toEqual({
      operacion: { codigo: null, texto: "" },
      diagnostico: codigos.diagnostico,
    });
    expect(r.dejados).toEqual({ operacion: "79.35 · Reducción · De Ana" });
    expect(faltaTrasDejar(falta, r.dejados)).toEqual({ operacion: false, diagnostico: true });
  });
  it("si ahora no hay ninguno, sigue faltando", () => {
    const r = dejarCodigo({ codigos, dejados: {} }, cambio("diagnostico", null));
    expect(r.dejados).toEqual({});
    expect(r.codigos.operacion).toBe(codigos.operacion);
    expect(faltaTrasDejar(falta, r.dejados)).toEqual(falta);
  });
});

describe("lo que dice la tarjeta", () => {
  it("foto del acta: se reconoce por cuándo se subió", () => {
    expect(vistoDeLaFoto(null)).toEqual({ foto: null });
    expect(vistoDeLaFoto({ subidaEn: "2026-12-26T10:00:00Z" })).toEqual({
      foto: { subida_en: "2026-12-26T10:00:00Z" },
    });
    const hay = cambio("foto", { subida_en: "2026-12-26T10:00:00Z" });
    expect(textosDeFoto(hay, "poner", "Acta")).toMatchObject({
      titulo: "El acta ya tiene foto",
      textoDejar: "Dejar la de ahora",
      textoPoner: "Poner la mía",
    });
    expect(textosDeFoto(hay, "quitar", "Acta")).toMatchObject({
      titulo: "La foto del acta ya cambió",
      textoPoner: "Quitar la de ahora",
    });
    expect(textosDeFoto(cambio("foto", null), "poner", "Acta")).toMatchObject({
      ahora: "Sin foto",
      textoDejar: "Dejar sin foto",
    });
  });
  it("enlace de la semana: ya es otro, o ya lo apagaron", () => {
    const otro = cambio("enlace", "11111111-1111-4111-8111-111111111111");
    expect(textosDeEnlace(otro, "cambiar")).toMatchObject({
      titulo: "El enlace ya cambió",
      textoPoner: "Cambiar el de ahora",
    });
    expect(textosDeEnlace(otro, "apagar").textoPoner).toBe("Apagar el de ahora");
    expect(textosDeEnlace(cambio("enlace", null), "cambiar")).toMatchObject({
      ahora: "Apagado",
      textoDejar: "Dejar apagado",
      textoPoner: "Crear uno nuevo",
    });
  });
  it("compromiso ya revisado", () => {
    expect(
      textosDeRevision(cambio("estado", "cumplido"), "no_cumplido", "pendiente", "Sangre"),
    ).toEqual({
      titulo: "Ese compromiso ya se revisó",
      ahora: "Cumplido",
      tuyo: "No cumplido",
      alAbrir: "Al abrir decía por revisar",
      textoDejar: "Dejar cumplido",
      textoPoner: "Poner no cumplido",
      descripcion: "Sangre",
    });
    expect(
      textosDeRevision(cambio("estado", "pendiente"), "cumplido", "no_cumplido", "x"),
    ).toMatchObject({ ahora: "Por revisar", textoDejar: "Dejar por revisar" });
  });
  it("código, con su complemento", () => {
    const mio = { operacion: { codigo: "47.09", complemento: "Abierta" } };
    expect(
      textosDeCodigo(cambio("operacion", { codigo: "47.01", texto: "Laparoscopia" }), mio),
    ).toMatchObject({
      titulo: "La operación ya tiene código",
      ahora: "47.01 · Laparoscopia",
      tuyo: "47.09 · Abierta",
    });
    const nombres = { "47.01": "Apendicectomía laparoscópica" };
    expect(
      textosDeCodigo(cambio("operacion", { codigo: "47.01", texto: "Laparoscopia" }), mio, {
        nombres,
      }),
    ).toMatchObject({
      ahora: "47.01 · Apendicectomía laparoscópica · Laparoscopia",
      tuyo: "47.09 · Abierta",
    });
    expect(textosDeCodigo(cambio("diagnostico", null), {}).titulo).toBe(
      "El diagnóstico ya tiene código",
    );
  });
  it("el código de una cirugía de otro servicio: solo se deja el de ahora", () => {
    const mio = { operacion: { codigo: "47.09", complemento: "Abierta" } };
    const c = cambio("operacion", { codigo: "47.01", texto: "Laparoscopia" });
    const ajena = textosDeCodigo(c, mio, { ajeno: true });
    expect(ajena).toMatchObject({ textoDejar: "Dejar el de ahora", sinPoner: expect.any(String) });
    expect(ajena).not.toHaveProperty("textoPoner");
    expect(textosDeCodigo(c, mio)).toMatchObject({ textoPoner: "Poner el mío" });
  });
  it("donadores, anestesiólogo y procedencia; en blanco también se dice", () => {
    expect(
      textosDeRequisito(cambio("donadores", 2), { donadores: 1 }, { donadores: 0 }),
    ).toMatchObject({
      alAbrir: "Al abrir decía sin donadores",
      textoDejar: "Dejar 2 donadores",
      textoPoner: "Poner 1 donador",
    });
    expect(textosDeAnestesiologo(cambio("nombre", null), "", "Dra. Uno", "Sala 1")).toMatchObject({
      ahora: "Sin anestesiólogo",
      textoDejar: "Dejar en blanco",
      textoPoner: "Quitar anestesiólogo",
    });
    expect(textosDeProcedencia(cambio("procedencia", "Cama 218"), "Externo", null)).toMatchObject({
      textoDejar: "Dejar Cama 218",
      textoPoner: "Poner Externo",
    });
  });
});

describe("el orden de la cola", () => {
  const id = (n: number) => `00000000-0000-4000-8000-00000000000${n}`;
  const nombre = (x: string) => ["Ana", "Beto", "Carla", "Dora", "Eva"][Number(x.at(-1))];
  it("se manda lo acomodado, en su orden, y todo lo que se veía", () => {
    const i = (n: number, posicion: number | null) =>
      ({ ref: { id: id(n) }, posicion }) as ItemColaMs;
    const v = ordenVisto([i(0, 2), i(1, null), i(2, 1)]);
    expect(v).toEqual({ orden: [id(2), id(0)], lista: [id(0), id(1), id(2)] });
    expect(ordenVistoValido(v)).toBe(true);
    expect(ordenVistoValido({ orden: ["x"], lista: [] })).toBe(false);
  });
  it("enseña los dos desde donde difieren", () => {
    const t = textosDelOrden(
      cambio("orden", [id(0), id(3), id(1), id(2), id(4)]),
      [id(0), id(2), id(1), id(3), id(4)],
      nombre,
    );
    expect(t.ahora).toBe("2. Dora\n3. Beto\n4. Carla");
    expect(t.tuyo).toBe("2. Carla\n3. Beto\n4. Dora");
    const volver = textosDelOrden(cambio("orden", [id(1)]), [], nombre);
    expect(volver).toMatchObject({
      ahora: "1. Beto",
      tuyo: "El orden sugerido",
      textoPoner: "Volver al sugerido",
    });
    expect(textosDelOrden(cambio("orden", []), [id(9)], nombre)).toMatchObject({
      ahora: "El orden sugerido",
      tuyo: "1. Otro paciente",
    });
  });
});

describe("juntas de la semana", () => {
  const j = {
    dia: 4,
    hora: "12:00",
    rango: [0, 1, 2, 3, 4, 5, 6],
    apertura: "dia" as const,
    aperturaDia: 1,
    aperturaHora: "08:00",
    limiteHora: "15:00",
  };
  it("solo lo que se toca; la apertura es un solo dato", () => {
    expect(vistoDeJunta(j, { hora: "13:00" })).toEqual({ hora: "12:00" });
    expect(vistoDeJunta(j, { apertura: "al_cerrar" })).toEqual({
      apertura: { tipo: "dia", dia: 1, hora: "08:00" },
    });
    expect(vistoDeJunta(j, { apertura: "dia", aperturaDia: 2, aperturaHora: "08:00" })).toEqual({
      apertura: { tipo: "dia", dia: 1, hora: "08:00" },
    });
  });
  it("cómo se dice cada dato", () => {
    const t = (dato: string, ahora: unknown, cambios: Partial<typeof j>) =>
      textosDeJunta(
        cambio(dato, ahora),
        { ...j, ...cambios },
        vistoDeJunta(j, cambios),
        "La junta",
      );
    expect(t("hora", "13:00", { hora: "11:00" })).toMatchObject({
      titulo: "La hora de la junta ya cambió",
      ahora: "13:00",
      tuyo: "11:00",
      alAbrir: "Al abrir decía 12:00",
    });
    expect(t("dia", 3, { dia: 2 })).toMatchObject({ ahora: "Miércoles", tuyo: "Martes" });
    expect(t("rango", [0, 1], { rango: [0] })).toMatchObject({
      ahora: "Lunes a martes de la semana siguiente",
    });
    expect(
      t("apertura", { tipo: "al_cerrar", dia: null, hora: null }, { aperturaDia: 2 }),
    ).toMatchObject({ ahora: "Al cerrar la junta anterior", tuyo: "El martes a las 08:00" });
  });
  it("al quitarla, solo lo que ya no es como se veía; al moverla, en la zona de la unidad", () => {
    const visto = congelar({ junta: vistaDeJunta(j) });
    const c = cambio("junta", { ...vistaDeJunta(j), hora: "13:00", limite_hora: "16:00" });
    expect(textosAlQuitarJunta(c, visto, "Junta 1").ahora).toBe("Hora: 13:00\nHora límite: 16:00");
    expect(
      textosAlMover(
        cambio("junta_en", "2026-12-26T19:00:00+00:00"),
        "2026-12-26T20:00:00.000Z",
        congelar({ junta_en: "2026-12-26T18:00:00+00:00" }),
        "America/Mexico_City",
        "2026-12-26",
      ),
    ).toMatchObject({
      ahora: "Hoy a las 13:00",
      tuyo: "Hoy a las 14:00",
      alAbrir: "Al abrir estaba hoy a las 12:00",
    });
  });
});

describe("pendientes de la colegiada", () => {
  const d = {
    paciente: "Paciente Ficticio",
    nss: "9801468001",
    agregado: "1F1970OR",
    edad: 56,
    diagnosticoCie10: "N20.0",
    diagnostico: "Lito",
    procedimientoCie9: "55.04",
    procedimiento: "Con láser",
    cirujano: "Dr. Uno",
    duracionMin: 60,
    material: false,
    materialTexto: "",
    sangre: null,
    procedencia: "Externo",
  };
  const v = vistaDeCapturada(d);
  it("solo lo que se tocó, como se veía; el orden de las llaves de la base no cuenta", () => {
    expect(vistoDeLoTocado(v, v)).toEqual({});
    expect(
      vistoDeLoTocado(
        v,
        vistaDeCapturada({ ...d, cirujano: "Dr. Dos", material: true, materialTexto: "Láser" }),
      ),
    ).toEqual({ cirujano: "Dr. Uno", material: null });
    const deLaBase = { ...v, operacion: { texto: "Con láser", codigo: "55.04" } };
    expect(vistoDeLoTocado(deLaBase, v)).toEqual({});
  });
  it("cómo se dice cada dato", () => {
    const mio = vistaDeCapturada({ ...d, duracionMin: 90, sangre: { paquetes: 2, tipo: "O-" } });
    const t = (dato: string, ahora: unknown, nombres?: Record<string, string>) =>
      textosDePendiente(cambio(dato, ahora), mio, congelar(v), "Paciente", nombres);
    expect(t("duracion", 120)).toMatchObject({
      titulo: "El tiempo de sala ya cambió",
      ahora: "2 h",
      tuyo: "1 h 30 min",
      alAbrir: "Al abrir decía 1 h",
    });
    expect(t("sangre", { tipo: "sin_tipificar", paquetes: 1 })).toMatchObject({
      ahora: "1 paquete sin tipificar",
      tuyo: "2 paquetes O−",
      alAbrir: "Al abrir decía No requiere",
    });
    expect(
      t("operacion", { codigo: "55.04", texto: "Izquierda" }, { "55.04": "Nefrolitotomía" }).ahora,
    ).toBe("55.04 · Nefrolitotomía · Izquierda");
  });
  it("al quitarla, solo lo que ya no es como se veía", () => {
    const c = cambio("cirugia", { ...v, cirujano: "Dr. Dos", edad: 57 });
    expect(textosAlQuitarPendiente(c, congelar({ cirugia: v }), "Paciente")).toMatchObject({
      titulo: "Esa cirugía ya cambió",
      ahora: "Edad: 57 años\nCirujano: Dr. Dos",
      textoPoner: "Quitarla",
    });
  });
});

describe("personas de la colegiada", () => {
  const p = {
    personalId: "p",
    nombre: "Uróloga Ficticia",
    papel: "medico",
    servicioHospitalId: "uro",
    cargo: null,
    correo: null,
    telegram: null,
    envio: "ninguno",
  } as PersonaColegiada;
  it("solo lo que se toca, con el nombre de la base", () => {
    expect(vistoDePersona(p, { servicioHospitalId: "cg" })).toEqual({
      servicio_hospital_id: "uro",
    });
    expect(vistoDePersona(p, { correo: "x@ejemplo.mx", envio: "correo" })).toEqual({
      correo: null,
      envio: "ninguno",
    });
  });
  it("con lo escrito: se guarda junto y con lo que se veía al empezar", () => {
    const escrito = {
      nombre: { texto: " De  Beto ", visto: "Uno" },
      cargo: { texto: "", visto: "" },
    };
    const de = (k: string) => escrito[k as keyof typeof escrito];
    expect(cambiosDePersona(p, { papel: "asistente" }, de, ESCRITOS_PERSONA)).toEqual({
      papel: "asistente",
      nombre: "De Beto",
    });
    expect(cambiosDePersona(p, {}, de, ["cargo"])).toEqual({});
    expect(vistoDePersona(p, { papel: "asistente" }, { nombre: "Uno", cargo: "" })).toEqual({
      papel: "medico",
      nombre: "Uno",
      cargo: null,
      envio: "ninguno",
    });
    expect(
      sinElTocado({ servicioHospitalId: "cg", papel: "medico" }, "servicio_hospital_id"),
    ).toEqual({ papel: "medico" });
  });
  it("vaciar un correo lo apaga en el envío; escribirlo no enciende nada", () => {
    const q = { ...p, correo: "x@ejemplo.mx", envio: "ambos" } as PersonaColegiada;
    const vacio = () => ({ texto: "", visto: "x@ejemplo.mx" });
    expect(cambiosDePersona(q, {}, vacio, ["correo"])).toEqual({ correo: null, envio: "telegram" });
    const nuevo = () => ({ texto: "y@ejemplo.mx", visto: "" });
    expect(cambiosDePersona(p, {}, nuevo, ["correo"])).toEqual({ correo: "y@ejemplo.mx" });
  });
  it("cómo se dice", () => {
    const servicios = [
      { id: "uro", nombre: "Urología" },
      { id: "cg", nombre: "Cirugía general" },
    ];
    expect(
      textosDePersona(
        cambio("nombre", "De Ana"),
        p,
        { nombre: "De Beto" },
        { nombre: "Uróloga Ficticia" },
        servicios,
      ),
    ).toMatchObject({
      titulo: "El nombre ya cambió",
      ahora: "De Ana",
      tuyo: "De Beto",
      alAbrir: "Al abrir decía Uróloga Ficticia",
    });
    expect(
      textosDePersona(
        cambio("servicio_hospital_id", "cg"),
        p,
        { servicioHospitalId: "uro" },
        { servicio_hospital_id: "uro" },
        servicios,
      ),
    ).toMatchObject({ ahora: "Cirugía general", tuyo: "Urología" });
    expect(
      textosDePersona(cambio("cargo", null), p, { cargo: "Jefa" }, { cargo: null }, servicios),
    ).toMatchObject({
      ahora: "Sin dato",
      alAbrir: "Al abrir no había nada",
    });
  });
});
