import { describe, expect, it } from "vitest";
import { congelar, type DatoCambiado } from "@/lib/dominio/guardado";
import {
  abrirBorrador,
  dejarLoDeAhora,
  editarBorrador,
  horasDe,
  releerBorrador,
  textosDeHorario,
  textosDeRegla,
  textosDelNombre,
  tocado,
} from "./choque-horario";
import { horariosCompletos, type HorariosPorTurno } from "./configuracion";
import type { HorarioTurno, Turno } from "./tipos";

const cambio = (dato: string, ahora: unknown): DatoCambiado => ({
  dato,
  ahora,
  por: null,
  en: null,
});
const deFabrica = horariosCompletos(null);
const con = (
  h: HorariosPorTurno,
  t: Turno,
  d: Partial<HorarioTurno>,
  j: "entre_semana" | "acumulada" = "entre_semana",
): HorariosPorTurno => ({ ...h, [j]: { ...h[j], [t]: { ...h[j][t], ...d } } });
const MAT = "entre_semana:matutino:primera";
const VES = "entre_semana:vespertino:primera";

describe("un horario a medias", () => {
  it("solo cuenta lo que se tocó, y regresarlo ya no es un cambio", () => {
    const b = editarBorrador(
      abrirBorrador(deFabrica),
      con(deFabrica, "matutino", { primera: "09:00" }),
    );
    expect(b.visto).toEqual({ [MAT]: "08:00" });
    expect(tocado(editarBorrador(b, deFabrica))).toBe(false);
  });

  it("otra lectura conserva lo escrito y lo que se veía; lo demás se pone al día", () => {
    const b = editarBorrador(
      abrirBorrador(deFabrica),
      con(deFabrica, "matutino", { primera: "09:00" }),
    );
    const deBeto = con(
      con(deFabrica, "matutino", { primera: "08:30", fin: "13:00" }),
      "vespertino",
      { primera: "15:30" },
    );
    const r = releerBorrador(b, deBeto);
    expect(horasDe(r.valor)[MAT]).toBe("09:00");
    expect(r.valor.entre_semana.matutino.fin).toBe("13:00");
    expect(horasDe(r.valor)[VES]).toBe("15:30");
    expect(r.visto).toEqual({ [MAT]: "08:00" });
    // Si la otra persona puso lo mismo, ya no hay nada que guardar.
    expect(tocado(releerBorrador(b, con(deFabrica, "matutino", { primera: "09:00" })))).toBe(false);
  });

  it("dejar lo de ahora quita solo esa hora", () => {
    const b = editarBorrador(
      abrirBorrador(deFabrica),
      con(con(deFabrica, "matutino", { primera: "09:00" }), "vespertino", { primera: "16:00" }),
    );
    const r = dejarLoDeAhora(b, cambio(MAT, "08:30"));
    expect(horasDe(r.valor)[MAT]).toBe("08:30");
    expect(r.visto).toEqual({ [VES]: "15:00" });
    expect(dejarLoDeAhora(b, cambio("propio", false))).toBe(b);
  });
});

describe("lo que dice la tarjeta", () => {
  const mio = con(deFabrica, "matutino", { primera: "09:00" });
  it("una hora", () => {
    expect(
      textosDeHorario(
        cambio(MAT, "08:30"),
        mio,
        congelar({ [MAT]: "08:00" }),
        "Horario del hospital",
      ),
    ).toEqual({
      titulo: "Esa hora ya cambió",
      ahora: "08:30",
      tuyo: "09:00",
      alAbrir: "Al abrir decía 08:00",
      textoDejar: "Dejar 08:30",
      textoPoner: "Poner 09:00",
      descripcion: "Horario del hospital · Matutino · primera cirugía",
    });
    expect(
      textosDeHorario(cambio("acumulada:nocturno:fin", "06:00"), mio, congelar({}), "Horario")
        .descripcion,
    ).toContain("Jornada acumulada");
  });
  it("la sala que otra persona regresó al hospital, y quitar un horario que otra cambió", () => {
    expect(textosDeHorario(cambio("propio", false), mio, congelar({}), "Sala").ahora).toBe(
      "Igual que el hospital",
    );
    const visto = congelar({ horario: horasDe(deFabrica) });
    expect(
      textosDeHorario(cambio("horario", horasDe(mio)), deFabrica, visto, "Sala"),
    ).toMatchObject({
      ahora: "Matutino · primera cirugía: 09:00",
      tuyo: "Igual que el hospital",
      textoPoner: "Poner el del hospital",
    });
    const muchas = Object.fromEntries(Object.keys(horasDe(mio)).map((k) => [k, "01:00"]));
    expect(textosDeHorario(cambio("horario", muchas), deFabrica, visto, "Sala").ahora).toMatch(
      /\ny 27 más$/,
    );
  });
  it("reglas y nombre", () => {
    expect(textosDeRegla(cambio("espacios", 3), 4, congelar({ espacios: 2 }))).toMatchObject({
      alAbrir: "Al abrir decía 2",
      textoDejar: "Dejar 3",
      textoPoner: "Poner 4",
      descripcion: "Espacios por turno",
    });
    expect(textosDeRegla(cambio("tiempo_sala", 150), 135, congelar({})).ahora).toBe("2 h 30");
    expect(textosDelNombre(cambio("nombre", "Híbrida"), "Trauma", "Sala 1")).toMatchObject({
      ahora: "Híbrida",
      tuyo: "Trauma",
      alAbrir: "Al abrir decía Sala 1",
    });
  });
});
