import { ZONA_HORARIA } from "../fechas";
import { describe, expect, it } from "vitest";
import {
  avisosDe,
  cambioDeLaBase,
  cambiosDeProgramacion,
  estadoPublicacionesDeLaBase,
  hojaDelDiaDeLaBase,
  hojasQuirurgicasDeLaBase,
  momentoCorto,
  momentoNumerico,
  porReimprimir,
  programacionesCambiadas,
  renglonDeLaBase,
  textoCambio,
  urlDeCierre,
  type CambioTrasPublicar,
} from "./publicacion";

const cambio = (x: Partial<CambioTrasPublicar> = {}): CambioTrasPublicar => ({
  cirugiaId: "c1",
  programacionId: "p1",
  paciente: "Paciente Prueba",
  tipo: "movida",
  antes: { sala: "Sala 1", horaInicio: "11:15", horaFin: "13:15" },
  ahora: { sala: "Sala 1", horaInicio: "14:00", horaFin: "16:00" },
  reimpresa: false,
  ...x,
});

describe("lo que manda la base", () => {
  it("estado de publicaciones: solo días publicados, con sus cambios", () => {
    const e = estadoPublicacionesDeLaBase({
      hoy: "2026-12-10",
      puede_publicar: true,
      dias: {
        "2026-12-11": {
          id: "x",
          version: 2,
          publicada_en: "2026-12-10T19:05:00Z",
          publicada_por: "Jefe",
          cambios: [
            {
              cirugia_id: "c1",
              programacion_id: "p1",
              paciente: "Paciente Prueba",
              tipo: "movida",
              antes: { sala: "Sala 1", hora_inicio: "11:15", hora_fin: "13:15" },
              ahora: { sala: "Sala 2", hora_inicio: "14:00", hora_fin: "16:00" },
              reimpresa: false,
            },
            { tipo: "otra cosa", cirugia_id: "c9" },
          ],
        },
        basura: { id: "y" },
      },
    });
    expect(e.hoy).toBe("2026-12-10");
    expect(e.puedePublicar).toBe(true);
    expect(Object.keys(e.dias)).toEqual(["2026-12-11"]);
    expect(e.dias["2026-12-11"].version).toBe(2);
    expect(e.dias["2026-12-11"].cambios).toHaveLength(1);
    expect(e.dias["2026-12-11"].cambios[0].ahora?.sala).toBe("Sala 2");
    expect(estadoPublicacionesDeLaBase(null)).toEqual({
      hoy: null,
      puedePublicar: false,
      dias: {},
    });
  });

  it("renglón: tipos, sangre y material solo si son válidos", () => {
    const r = renglonDeLaBase({
      id: "p1",
      cirugia_id: "c1",
      turno: "vespertino",
      origen: "piso",
      sangre: { paquetes: 2, tipo: "O-" },
      material: { nombre: "DHS", estado: "confirmado" },
      alergias: ["penicilina", "", 3],
      folio: 17,
      folio_texto: "ORT-000017",
      sexo: "X",
    });
    expect(r.turno).toBe("vespertino");
    expect(r.sangre).toEqual({ paquetes: 2, tipo: "O-" });
    expect(r.material).toEqual({ nombre: "DHS", estado: "confirmado" });
    expect(r.alergias).toEqual(["penicilina"]);
    expect(r.sexo).toBeNull();
    expect(r.folioTexto).toBe("ORT-000017");
    expect(
      renglonDeLaBase({ sangre: { paquetes: 2, tipo: "Z" }, material: { estado: "x" } }),
    ).toMatchObject({
      sangre: null,
      material: null,
      turno: null,
      origen: "externa",
    });
  });

  it("hoja del día y hojas quirúrgicas", () => {
    const h = hojaDelDiaDeLaBase({
      fecha: "2026-12-11",
      servicio: "Ortopedia",
      turnos: [{ turno: "matutino", inicio: "08:00", fin: "14:00" }, { turno: "x" }],
      salas: [{ id: "s1", nombre: "Sala 1", orden: 1 }],
      publicacion: null,
      cirugias: [{ id: "p1" }],
    });
    expect(h.turnos).toHaveLength(1);
    expect(h.publicacion).toBeNull();
    expect(h.cirugias).toHaveLength(1);
    const q = hojasQuirurgicasDeLaBase({ hojas: [{ id: "p1", token: "t", cambio: null }] });
    expect(q.hojas[0].token).toBe("t");
    expect(q.hojas[0].cambio).toBeNull();
  });
});

describe("textos", () => {
  it("el cambio en llano", () => {
    expect(textoCambio(cambio())).toBe("Ahora 14:00 (antes 11:15)");
    expect(
      textoCambio(cambio({ ahora: { sala: "Sala 2", horaInicio: "14:00", horaFin: "16:00" } })),
    ).toBe("Ahora Sala 2 · 14:00 (antes Sala 1 · 11:15)");
    expect(textoCambio(cambio({ tipo: "nueva", antes: null }))).toBe(
      "Se agregó después de publicar",
    );
    expect(textoCambio(cambio({ tipo: "quitada", ahora: null }))).toMatch(/ya no aplica/);
    expect(textoCambio(cambio({ tipo: "datos" }))).toMatch(/Cambiaron sus datos/);
  });

  it("suspendida o cancelada (0963): ya no va, sin ser un cambio de la programación", () => {
    const base = {
      cirugia_id: "c5",
      programacion_id: "p5",
      paciente: "Paciente Prueba",
      tipo: "quitada",
      antes: { sala: "Sala 1", hora_inicio: "08:00", hora_fin: "10:00" },
      ahora: null,
      reimpresa: false,
    };
    const s = cambioDeLaBase({ ...base, motivo: "suspendida" });
    expect(s?.motivo).toBe("suspendida");
    expect(cambioDeLaBase({ ...base, motivo: "otro" })?.motivo).toBeNull();
    expect(textoCambio(s!)).toBe("Se suspendió: su hoja impresa ya no aplica");
    expect(textoCambio(cambio({ tipo: "quitada", motivo: "cancelada" }))).toMatch(/^Se canceló/);
    const cs = [cambio(), s!, cambio({ cirugiaId: "c6", tipo: "quitada", ahora: null })];
    expect(cambiosDeProgramacion(cs).map((c) => c.cirugiaId)).toEqual(["c1", "c6"]);
    expect(porReimprimir(cs).map((c) => c.cirugiaId)).toEqual(["c1"]);
  });

  it("por reimprimir: ni las quitadas ni las ya reimpresas", () => {
    const cs = [
      cambio(),
      cambio({ cirugiaId: "c2", reimpresa: true }),
      cambio({ cirugiaId: "c3", tipo: "quitada" }),
      cambio({ cirugiaId: "c4", tipo: "nueva" }),
    ];
    expect(porReimprimir(cs).map((c) => c.cirugiaId)).toEqual(["c1", "c4"]);
    const m = programacionesCambiadas({
      id: "x",
      version: 1,
      publicadaEn: "",
      publicadaPor: null,
      cambios: cs,
    });
    expect([...m.keys()]).toEqual(["p1"]);
    expect(programacionesCambiadas(undefined).size).toBe(0);
  });

  it("avisos del renglón", () => {
    const r = renglonDeLaBase({
      alergias: ["penicilina"],
      sangre: { paquetes: 2, tipo: "O-" },
      material: { nombre: "DHS", estado: "solicitado" },
      estado: "propuesta",
    });
    expect(avisosDe(r, cambio()).map((a) => `${a.alerta ? "!" : ""}${a.texto}`)).toEqual([
      "!Alergia: penicilina",
      "!Rh negativo: cruzar 2 paquetes O−",
      "Material sin confirmar",
      "Propuesta en la colegiada, sin autorizar",
      "!Cambió después de publicar: antes 11:15",
    ]);
    expect(avisosDe(renglonDeLaBase({}))).toEqual([]);
  });

  it("horas en la zona de la unidad (no la del servidor)", () => {
    expect(momentoCorto("2026-12-10T19:05:00Z", ZONA_HORARIA)).toBe("jue 10 dic 13:05");
    expect(momentoCorto("2026-12-10T19:05:00Z", "America/Tijuana")).toBe("jue 10 dic 11:05");
    expect(momentoNumerico("2026-12-10T19:05:00Z", ZONA_HORARIA)).toBe("10/12/2026 13:05");
    expect(momentoCorto("no es fecha", ZONA_HORARIA)).toBe("");
  });

  it("el QR lleva la dirección del cierre", () => {
    expect(urlDeCierre("https://argus.ejemplo/", "abc_DEF-123")).toBe(
      "https://argus.ejemplo/q/abc_DEF-123",
    );
  });
});
