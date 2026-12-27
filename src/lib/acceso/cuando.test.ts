import { describe, expect, it } from "vitest";
import { fechaMerida, paredMerida, ZONA_HORARIA } from "@/lib/dominio/fechas";
import { cuandoCorto, fechaHoraCorta } from "@/lib/dominio/tablero";
import { fechaLarga } from "@/app/(personal)/_piso/formato";
import { cuandoFue, diaCorto, textoEnvio } from "./accesos-jefatura";
import { hace } from "./colegiada";
import { cuandoPaso, diaYHora, diaYMes, fechaDelEncabezado, horaDe } from "./cuando";
import { mensajeParaCompartir } from "./mensaje-codigo";
import { cuandoIntento } from "./pin-jefe";

const TIJUANA = "America/Tijuana";

describe("la hora de Acceso es la del hospital", () => {
  // 1 dic 2026, 00:30 en Mérida; en Tijuana, 30 nov 22:30.
  const iso = "2026-12-01T06:30:00Z";

  it("un mismo instante, en cada hospital con su día y su hora", () => {
    expect([horaDe(iso, ZONA_HORARIA), horaDe(iso, TIJUANA)]).toEqual(["00:30", "22:30"]);
    expect([diaYMes(iso, ZONA_HORARIA), diaYMes(iso, TIJUANA)]).toEqual(["1 dic", "30 nov"]);
    expect([diaYHora(iso, ZONA_HORARIA), diaYHora(iso, TIJUANA)]).toEqual([
      "1 dic 00:30",
      "30 nov 22:30",
    ]);
  });

  it("«hoy» y «ayer» cambian a la medianoche de cada hospital", () => {
    const antes = new Date("2026-12-01T07:59:00Z"); // Mérida 01:59 · Tijuana 23:59
    const despues = new Date("2026-12-01T08:00:00Z"); // Mérida 02:00 · Tijuana 00:00
    expect(cuandoPaso(iso, antes, ZONA_HORARIA)).toBe("hoy 00:30");
    expect(cuandoPaso(iso, antes, TIJUANA)).toBe("hoy 22:30");
    expect(cuandoPaso(iso, despues, ZONA_HORARIA)).toBe("hoy 00:30");
    expect(cuandoPaso(iso, despues, TIJUANA)).toBe("ayer 22:30");
    expect(hace(iso, despues, TIJUANA)).toBe("ayer 22:30");
    expect(cuandoFue(iso, despues, TIJUANA)).toBe("Ayer");
    expect(cuandoFue(iso, antes, TIJUANA)).toBe("Hoy 22:30");
    expect(cuandoIntento(iso, TIJUANA, despues)).toBe("el 30/11 a las 22:30");
    const envio = { canal: "compartido", estado: "compartido", en: iso } as const;
    const codigo = { tipo: "alta", venceEn: "2026-12-08T06:30:00Z" } as const;
    expect(textoEnvio({ codigo, envio }, antes, TIJUANA)).toBe("Lo compartiste tú ·\u00a022:30");
    expect(textoEnvio({ codigo, envio }, despues, TIJUANA)).toBe("Lo compartiste tú ·\u00a030 nov");
  });

  it("«ayer» el día que se adelanta o se atrasa el reloj (23 o 25 horas)", () => {
    // 8 de marzo de 2026, 23 horas: a las 00:30 del 9, el 8 es ayer y el 7 no.
    const tras23h = new Date("2026-03-09T07:30:00Z");
    expect(cuandoPaso("2026-03-08T08:30:00Z", tras23h, TIJUANA)).toBe("ayer 00:30");
    expect(cuandoPaso("2026-03-08T07:30:00Z", tras23h, TIJUANA)).toBe("7 mar 23:30");
    // 1 de noviembre de 2026, 25 horas: a las 23:30 sigue siendo hoy lo de las 00:30.
    const tras25h = new Date("2026-11-02T07:30:00Z");
    expect(cuandoPaso("2026-11-01T07:30:00Z", tras25h, TIJUANA)).toBe("hoy 00:30");
  });

  it("el año se dice cuando no es el del hospital", () => {
    const ahora = new Date("2027-01-01T06:30:00Z"); // Mérida, 1 ene 2027; Tijuana, 31 dic 2026
    expect(diaCorto("2026-12-20T18:00:00Z", ahora, ZONA_HORARIA)).toBe("20 dic 2026");
    expect(diaCorto("2026-12-20T18:00:00Z", ahora, TIJUANA)).toBe("20 dic");
  });

  it("el mensaje del código dice el día en que vence en ese hospital", () => {
    const datos = {
      nombre: "Ana Uno",
      servicio: "Cirugía",
      direccion: "ejemplo.mx/h/demo",
      codigo: "4829",
      tipo: "alta" as const,
      venceEn: iso,
      ahora: new Date("2026-11-24T06:30:00Z"),
    };
    expect(mensajeParaCompartir({ ...datos, zona: ZONA_HORARIA })).toContain("vence el 1 dic.");
    expect(mensajeParaCompartir({ ...datos, zona: TIJUANA })).toContain("vence el 30 nov.");
  });

  it("en Mérida todo se escribe igual que antes, a cualquier hora del año", () => {
    const ahora = new Date("2026-12-31T23:45:00Z");
    for (let h = 0; h < 366 * 24; h += 5) {
      const t = new Date(Date.UTC(2026, 0, 1, h, 7));
      const s = t.toISOString();
      const pared = paredMerida(t);
      expect(horaDe(s, ZONA_HORARIA)).toBe(pared.slice(11, 16));
      expect(diaYHora(s, ZONA_HORARIA)).toBe(fechaHoraCorta(s));
      expect(cuandoPaso(s, ahora, ZONA_HORARIA)).toBe(cuandoCorto(s, ahora));
      expect(fechaDelEncabezado(t, ZONA_HORARIA)).toBe(fechaLarga(s));
      expect(diaCorto(s, ahora, ZONA_HORARIA).endsWith(` ${pared.slice(0, 4)}`)).toBe(
        fechaMerida(t).slice(0, 4) !== "2026",
      );
    }
  });
});
