import { describe, expect, it } from "vitest";
import {
  cambiosPublicos,
  cuandoCaduca,
  direccionCorta,
  esRobotDeVistaPrevia,
  esRutaDiaPublico,
  gruposPublicos,
  programacionDelDia,
  serviciosPublicos,
  versionPublica,
  type ProgramacionDelDia,
} from "./enlace-dia";

/** Datos ficticios. */
const fila = (x: object = {}) => ({
  sala: "Sala 1",
  turno: "matutino",
  inicio: "08:00",
  fin: "09:59",
  servicio: "TyO",
  procedencia: "Cama 218",
  paciente: "Marisol Prueba Cantera",
  procedimiento: "Reducción abierta",
  cirujano: "Dr. Ramiro Ficticio",
  anestesiologo: null,
  marca: null,
  ...x,
});
const base = (filas: object[], dia: object = {}) => ({
  estado: "publicada",
  hospital: "Hospital de Prueba",
  zona: "America/Mexico_City",
  dias: [
    {
      fecha: "2027-01-14",
      festivo: null,
      version: 1,
      liberada_en: "2027-01-13T20:06:00Z",
      por_liberar: false,
      filas,
      ...dia,
    },
  ],
});
const dia = (d: ProgramacionDelDia) => {
  if (d.estado !== "publicada") throw new Error("Debió publicarse");
  return d.dias[0];
};

describe("programación pública del día", () => {
  it("aunque la base mandara de más, solo pasa lo de la maqueta", () => {
    const d = programacionDelDia({
      ...base([
        fila({
          nss: "99023303981",
          agregado: "1F1984OR",
          edad: 42,
          sexo: "F",
          diagnostico: "Fractura",
          cie10: "S82",
          cie9: "7936",
          clave: "c:1",
          marca: { tipo: "cambio", antes: "10:30", de: "NSS 99023303981" },
        }),
      ]),
      unidad_id: "u",
    });
    const texto = JSON.stringify(d);
    for (const no of ["99023303981", "1F1984OR", "42", "Fractura", "S82", "7936", "c:1", "unidad"])
      expect(texto).not.toContain(no);
    expect(Object.keys(dia(d).filas[0]).sort()).toEqual(Object.keys(fila()).sort());
  });

  it("lo que no se entiende es «no disponible»; el freno, «espera»", () => {
    for (const x of [null, "x", {}, { estado: "no_disponible" }, { estado: "otra", dias: [] }])
      expect(programacionDelDia(x)).toEqual({ estado: "no_disponible" });
    expect(programacionDelDia({ estado: "espera" })).toEqual({ estado: "espera" });
  });

  it("agrupa por sala y turno y filtra por servicio", () => {
    const d = dia(
      programacionDelDia(
        base([
          fila(),
          fila({ servicio: "CIR" }),
          fila({ turno: "vespertino" }),
          fila({ sala: "Sala 2", turno: null }),
        ]),
      ),
    );
    expect(gruposPublicos(d).map((g) => [g.titulo, g.filas.length])).toEqual([
      ["Sala 1 · Matutino", 2],
      ["Sala 1 · Vespertino", 1],
      ["Sala 2 · Fuera de turno", 1],
    ]);
    expect(gruposPublicos(d, "CIR").map((g) => g.filas.length)).toEqual([1]);
    expect(serviciosPublicos([d])).toEqual(["TyO", "CIR"]);
  });

  it("dice la versión y resume lo que cambió", () => {
    const de = (filas: object[], version = 2) => dia(programacionDelDia(base(filas, { version })));
    expect(versionPublica(de([fila()], 1), "America/Mexico_City")).toBe(
      "Versión 1 · liberada mié 13 ene, 14:06",
    );
    expect(cambiosPublicos(de([fila()]))).toBeNull();
    const marca = (tipo: string, antes?: string) => fila({ marca: { tipo, antes } });
    expect(
      cambiosPublicos(de([marca("cambio", "10:30"), marca("quitada"), marca("nueva"), fila()])),
    ).toEqual({
      titulo: "3 cambios contra la versión 1",
      detalle: "Una cambió de hora, una ya no va y una es nueva.",
    });
    expect(cambiosPublicos(de([marca("cambio", "Sala 2"), marca("cambio", "10:30")], 3))).toEqual({
      titulo: "2 cambios contra la versión 2",
      detalle: "2 cambiaron.",
    });
  });

  it("la dirección se enseña abreviada", () => {
    expect(direccionCorta(`https://ejemplo.mx/dia/k7Qm${"a".repeat(39)}`)).toBe(
      "ejemplo.mx/dia/k7Qm…",
    );
  });

  it("al robot de la vista previa se le reconoce; a un celular, no", () => {
    for (const robot of [
      "WhatsApp/2.24.6.77 A",
      "facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)",
      "meta-externalagent/1.1",
      "Mozilla/5.0 (Macintosh) AppleWebKit/601 Safari/601 facebookexternalhit/1.1 Facebot Twitterbot/1.0",
      "TelegramBot (like TwitterBot)",
      "Slackbot-LinkExpanding 1.0 (+https://api.slack.com/robots)",
      "Mozilla/5.0 (compatible; Discordbot/2.0; +https://discordapp.com)",
      "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)",
      "Mozilla/5.0 (Windows NT 6.1) SkypeUriPreview Preview/0.5",
      "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko); compatible; ChatGPT-User/1.0; +https://openai.com/bot",
      "Iframely/1.3.1 (+https://iframely.com/docs/about)",
      "facebookexternalhit/1.1; kakaotalk-scrap/1.0; +https://devtalk.kakao.com/t/scrap/33984",
      "Mozilla/5.0 (compatible; Google-InspectionTool/1.0;)",
      "GoogleOther",
      "Mediapartners-Google",
      "APIs-Google (+https://developers.google.com/webmasters/APIs-Google.html)",
      "AdsBot-Google (+http://www.google.com/adsbot.html)",
      "FeedFetcher-Google; (+http://www.google.com/feedfetcher.html)",
      "Mozilla/5.0 (Linux; Android 7.0;) AppleWebKit/537.36 (compatible; Google-Read-Aloud; +https://support.google.com)",
      "",
      null,
    ])
      expect(esRobotDeVistaPrevia(robot), String(robot)).toBe(true);
    for (const persona of [
      "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1",
      "Mozilla/5.0 (Linux; Android 13; CUBOT P80) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36",
      "Mozilla/5.0 (Linux; Android 12; CUBOT) AppleWebKit/537.36 Chrome/120.0.0.0 Mobile Safari/537.36",
      "Mozilla/5.0 (Linux; Android 11; CUBOT_NOTE_20; wv) AppleWebKit/537.36 Chrome/120.0.0.0 Mobile Safari/537.36",
      "Mozilla/5.0 (Linux; Android 10; Build/CUBOT/X50) AppleWebKit/537.36 Chrome/120.0.0.0 Mobile Safari/537.36",
      "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 KAKAOTALK 10.4.5",
      "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 GSA/300.0 Mobile/15E148 Safari/604.1",
      "Mozilla/5.0 (Linux; Android 14; SM-A546E) AppleWebKit/537.36 Chrome/130.0.0.0 Mobile Safari/537.36 [FB_IAB/FB4A;FBAV/480.0.0.0;]",
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36",
    ])
      expect(esRobotDeVistaPrevia(persona), persona).toBe(false);
  });

  it("cuándo caduca y qué ruta es", () => {
    expect(cuandoCaduca(["2027-01-14"])).toBe("Caduca el jueves 14 a las 23:59.");
    expect(cuandoCaduca(["2027-01-16", "2027-01-18"])).toBe("Caduca el lunes 18 a las 23:59.");
    expect(["/dia/x", "/dia", "/diario", "/"].map(esRutaDiaPublico)).toEqual([
      true,
      true,
      false,
      false,
    ]);
  });
});
