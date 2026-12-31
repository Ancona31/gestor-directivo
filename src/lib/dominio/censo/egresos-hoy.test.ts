import { describe, expect, it } from "vitest";
import {
  camaQuePerdio,
  claveEgreso,
  diaYHora,
  egresoSobrio,
  egresoVisto,
  horaEgresoReal,
  marcaEgreso,
  soloSeFueronLosMios,
  textoMedioEgreso,
  textoQuienEgreso,
  textoTipoEgreso,
  type EgresoDeHoy,
  type EgresosDeHoy,
} from "./egresos-hoy";
import { ZONA_HORARIA } from "../fechas";

const ahora = new Date("2026-12-01T15:09:00Z"); // 09:09 en Mérida

describe("egresos de hoy (0221)", () => {
  it("hora real y tipo; la defunción sin medio y sobria", () => {
    expect(horaEgresoReal({ egreso_en: "2026-12-01T12:09:00Z" })).toBe("06:09");
    expect(textoTipoEgreso({ egreso_tipo: "traslado", egreso_destino: " HGR 1 " })).toBe(
      "Traslado a otra unidad · HGR 1",
    );
    expect(textoTipoEgreso({ egreso_tipo: "alta_voluntaria" })).toBe("Alta voluntaria");
    expect(textoMedioEgreso({ egreso_medio: null })).toBeNull();
    expect(egresoSobrio({ egreso_tipo: "defuncion" })).toBe(true);
    expect(egresoSobrio({ egreso_tipo: "alta" })).toBe(false);
  });

  it("la marca: registrado después, o registrado hoy con hora real de otro día (hallazgo 7)", () => {
    const base = { egreso_en: "2026-12-01T12:09:00Z" };
    expect(marcaEgreso({ ...base, registrado_despues: false }, ahora)).toBeNull();
    expect(marcaEgreso({ ...base, registrado_despues: true }, ahora)).toBe("registrado después");
    expect(
      marcaEgreso(
        { egreso_en: "2026-12-01T05:10:00Z", registrado_despues: true, salio_antes: true },
        ahora,
      ),
    ).toBe("registrado hoy · salió ayer 23:10");
    // En la entrega: salió antes de las 07:00 de hoy y se registró en la guardia.
    expect(
      marcaEgreso({ ...base, registrado_despues: true, salio_antes: true }, ahora, "en la guardia"),
    ).toBe("registrado en la guardia · salió hoy 06:09");
  });

  it("día y hora: hoy, ayer, antier o la fecha (Mérida)", () => {
    expect(diaYHora("2026-12-01T06:30:00Z", ahora)).toBe("hoy 00:30");
    expect(diaYHora("2026-11-30T05:59:00Z", ahora)).toBe("antier 23:59");
    expect(diaYHora("2026-11-29T05:00:00Z", ahora)).toBe("28/11 23:00");
  });

  it("con la zona de la unidad (0280): el día y la hora no se contradicen con la lista", () => {
    // Unidad en una zona donde ahora es mediodía (como la e2e): 2026-12-01 15:09Z = 12:09 en
    // UTC−3. Un egreso de hace 13 h (02:09Z) es «ayer 23:09» ahí, aunque en Mérida sea «hoy»
    // (antes la etiqueta usaba Mérida fija y decía «salió hoy 20:09»).
    const zona = "Etc/GMT+3";
    const hace13 = "2026-12-01T02:09:00Z";
    expect(diaYHora(hace13, ahora, zona)).toBe("ayer 23:09");
    expect(diaYHora(hace13, ahora)).toBe("ayer 20:09");
    expect(
      marcaEgreso(
        { egreso_en: hace13, registrado_despues: true, salio_antes: true },
        ahora,
        "hoy",
        zona,
      ),
    ).toBe("registrado hoy · salió ayer 23:09");
    expect(horaEgresoReal({ egreso_en: "2026-12-01T12:09:00Z" }, zona)).toBe("09:09");
    // Zona con horario de verano: Tijuana el 1 dic es UTC−8.
    expect(diaYHora("2026-12-01T07:30:00Z", ahora, "America/Tijuana")).toBe("ayer 23:30");
    // Sin zona (respuesta anterior a 0280) o zona desconocida: la de fábrica.
    expect(horaEgresoReal({ egreso_en: "2026-12-01T12:09:00Z" }, null)).toBe("06:09");
    expect(horaEgresoReal({ egreso_en: "2026-12-01T12:09:00Z" }, "Zona/Inexistente")).toBe("06:09");
  });

  it("sin dependencia de la hora del día: a cualquier hora, ayer por fecha es «ayer»", () => {
    // Para cada hora del día (cada 7 min durante 48 h, cruzando medianoche, las 07:00 y fin de
    // año), un egreso fechado AYER por calendario en la zona de la unidad es «ayer» y uno de hoy
    // a las 00:00 locales, «hoy»; en tres zonas distintas.
    for (const zona of [ZONA_HORARIA, "Etc/GMT-12", "Etc/GMT+11"]) {
      for (
        let t = Date.parse("2026-12-31T00:00:00Z");
        t < Date.parse("2027-01-02T00:00:00Z");
        t += 7 * 60_000
      ) {
        const reloj = new Date(t);
        const pared = new Intl.DateTimeFormat("en-CA", { timeZone: zona }).format(reloj);
        const inicioHoy = Date.parse(`${pared}T00:00:00Z`) - desfase(zona, reloj);
        const ayer2230 = new Date(inicioHoy - 90 * 60_000).toISOString();
        expect(diaYHora(ayer2230, reloj, zona)).toBe("ayer 22:30");
        expect(diaYHora(new Date(inicioHoy).toISOString(), reloj, zona)).toBe("hoy 00:00");
      }
    }
  });

  it("regresar uno (1376): cuál se vio, quién y a qué hora se registró, y la cama que ya no está", () => {
    const e = {
      egreso_en: "2026-12-01T12:09:00Z",
      egreso_capturado_en: "2026-12-01T14:30:00.123456Z",
      registrado_por: { id: "p", nombre: "Dra. Ficticia" },
    };
    expect(egresoVisto(e)).toBe("2026-12-01T14:30:00.123456Z");
    expect(egresoVisto({ ...e, egreso_capturado_en: null })).toBe("2026-12-01T12:09:00Z");
    expect(textoQuienEgreso(e)).toBe("Lo egresó Dra. Ficticia a las 08:30.");
    expect(textoQuienEgreso({ ...e, registrado_por: null }, "America/Tijuana")).toBe(
      "Lo egresó otra persona a las 06:30.",
    );
    expect(camaQuePerdio({ cama: "302" }, null)).toBe("302");
    expect(camaQuePerdio({ cama: "302" }, "302")).toBeNull();
    expect(camaQuePerdio({ cama: null }, null)).toBeNull();
    expect(camaQuePerdio({ cama: "MI-4" }, "MI-4")).toBeNull();
  });
});

/** Desfase de la zona en un instante (ms; positivo al este de UTC), para armar el caso. */
function desfase(zona: string, instante: Date): number {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", {
      timeZone: zona,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hourCycle: "h23",
    })
      .formatToParts(instante)
      .map((x) => [x.type, x.value]),
  );
  const pared = Date.parse(`${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}:${p.second}Z`);
  return pared - Math.floor(instante.getTime() / 1000) * 1000;
}

describe("lo que se fue de la lista, ¿lo regresó quien mira?", () => {
  const e = (id: string, capturado = "2026-12-01T14:00:00Z") =>
    ({ estancia_id: id, nombre: `Paciente ${id}`, egreso_capturado_en: capturado }) as EgresoDeHoy;
  const lista = (egresos: EgresoDeHoy[], antes: EgresoDeHoy[] = []) =>
    ({ generado_en: `${Math.random()}`, egresos, antes_del_corte: antes }) as EgresosDeHoy;
  const [a, b, c] = ["a", "b", "c"].map((x) => e(x));
  const mios = new Set([claveEgreso(a)]);

  it("sí, si solo se fue el suyo; también de los de antes del corte", () => {
    expect(soloSeFueronLosMios(lista([a, b, c]), lista([b, c]), mios)).toBe(true);
    expect(soloSeFueronLosMios(lista([b], [a, c]), lista([b], [c]), mios)).toBe(true);
  });
  it("no, si además se fue, llegó o cambió otro", () => {
    expect(soloSeFueronLosMios(lista([a, b, c]), lista([c]), mios)).toBe(false);
    expect(soloSeFueronLosMios(lista([a, b]), lista([b, c]), mios)).toBe(false);
    expect(soloSeFueronLosMios(lista([a, b]), lista([{ ...b, cama: "302" }]), mios)).toBe(false);
  });
  it("no, si se fue el de otra persona o el suyo sigue ahí", () => {
    expect(soloSeFueronLosMios(lista([a, b]), lista([a]), mios)).toBe(false);
    expect(soloSeFueronLosMios(lista([a, b]), lista([a, b]), mios)).toBe(false);
  });
  it("el mismo paciente, egresado otra vez, ya es otro egreso", () => {
    const otraVez = e("a", "2026-12-01T16:00:00Z");
    expect(soloSeFueronLosMios(lista([a, b]), lista([otraVez, b]), mios)).toBe(false);
    expect(soloSeFueronLosMios(lista([otraVez, b]), lista([b]), mios)).toBe(false);
  });
});
