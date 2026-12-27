import { describe, expect, it } from "vitest";
import {
  avisoDeChoque,
  avisoDeNovedades,
  camaPublica,
  cambiosPublicos,
  direccionCorta,
  esRobotDeVistaPrevia,
  esRutaDiaPublico,
  etiquetaDia,
  filtroPosible,
  novedades,
  opcionesPublicas,
  programacionDelDia,
  rangoPublico,
  salasPublicas,
  SIN_FILTRO,
  type EnlaceDia,
  type ProgramacionDelDia,
} from "./enlace-dia";

/** Datos ficticios. */
const fila = (x: object = {}) => ({
  sala: "Sala 1",
  turno: "matutino",
  horario: "07:30–14:00",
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

describe("programación pública", () => {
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

  it("agrupa por sala y, dentro, por turno con su horario", () => {
    const d = dia(
      programacionDelDia(
        base([
          fila(),
          fila({ servicio: "CIR" }),
          fila({ turno: "vespertino", horario: "14:00–20:30" }),
          fila({ sala: "Sala 2", turno: null, horario: null }),
        ]),
      ),
    );
    const leer = (filtro = SIN_FILTRO) =>
      salasPublicas(d, filtro).map((s) => [
        s.sala,
        ...s.turnos.map((t) => `${t.titulo} ${t.horario} ${t.filas.length}`),
      ]);
    expect(leer()).toEqual([
      ["Sala 1", "Matutino 07:30–14:00 2", "Vespertino 14:00–20:30 1"],
      ["Sala 2", "Fuera de turno null 1"],
    ]);
    expect(leer({ ...SIN_FILTRO, servicio: "CIR" })).toEqual([
      ["Sala 1", "Matutino 07:30–14:00 1"],
    ]);
    expect(leer({ ...SIN_FILTRO, sala: "Sala 2" })).toHaveLength(1);
    expect(leer({ ...SIN_FILTRO, soloCambios: true })).toEqual([]);
    expect(opcionesPublicas(d)).toEqual({
      salas: ["Sala 1", "Sala 2"],
      servicios: ["CIR", "TyO"],
    });
    // Lo elegido que ya no viene se suelta; lo demás se queda.
    expect(filtroPosible(d, { sala: "Sala 9", servicio: "TyO", soloCambios: true })).toEqual({
      sala: null,
      servicio: "TyO",
      soloCambios: false,
    });
  });

  it("dice de qué días es, según lo liberado de verdad", () => {
    expect(rangoPublico(["2027-01-18"])).toBe("del lunes 18 de enero");
    expect(rangoPublico(["2027-01-15", "2027-01-16", "2027-01-17", "2027-01-18"])).toBe(
      "del viernes 15 al lunes 18 de enero",
    );
    expect(rangoPublico(["2027-01-31", "2027-02-01"])).toBe(
      "del domingo 31 de enero al lunes 1 de febrero",
    );
    expect(rangoPublico(["2027-01-15", "2027-01-18", "2027-01-19"])).toBe(
      "del viernes 15, lunes 18 y martes 19 de enero",
    );
    expect(rangoPublico(["2027-01-29", "2027-02-01"])).toBe(
      "del viernes 29 de enero y lunes 1 de febrero",
    );
    expect(rangoPublico([])).toBe("");
    const e = (f: string) => Object.values(etiquetaDia(f, "2027-01-15")).join(" ");
    expect(["2027-01-15", "2027-01-16", "2027-01-18"].map(e)).toEqual([
      "Hoy 15 ene",
      "Mañana 16 ene",
      "Lunes 18 ene",
    ]);
  });

  it("de la cama solo el número; de fuera, EXT; sin cama, un guion", () => {
    expect(["Cama 221", "Cama 12-B", "Externo", null].map(camaPublica)).toEqual([
      { texto: "221", voz: null },
      { texto: "12-B", voz: null },
      { texto: "EXT", voz: "externo" },
      { texto: "–", voz: "sin cama asignada" },
    ]);
  });

  it("dice qué acaba de salir y si es lo que se está viendo", () => {
    const d = (fecha: string, version: number) =>
      dia(programacionDelDia(base([], { fecha, version })));
    const antes = [d("2027-01-15", 1), d("2027-01-18", 1)];
    expect(novedades(antes, [d("2027-01-18", 1)])).toEqual([]);
    const nuevas = novedades(antes, [d("2027-01-18", 2), d("2027-01-19", 1)]);
    expect(nuevas).toEqual([
      { fecha: "2027-01-18", version: 2 },
      { fecha: "2027-01-19", version: 1 },
    ]);
    expect(avisoDeNovedades([nuevas[0]], "2027-01-18")).toEqual({
      titulo: "Acaba de salir la versión 2 del lunes 18",
      detalle: "Ya es la que estás viendo.",
    });
    expect(avisoDeNovedades(nuevas, "2027-01-15")).toEqual({
      titulo: "Acaba de salir la versión 2 del lunes 18 y la del martes 19",
      detalle: "Elige ese día arriba para verla.",
    });
    expect(avisoDeNovedades([], "2027-01-18")).toBeNull();
  });

  it("resume lo que cambió", () => {
    const de = (filas: object[], version = 2) => dia(programacionDelDia(base(filas, { version })));
    expect(cambiosPublicos(de([fila()]))).toBeNull();
    const marca = (tipo: string, antes?: string) => fila({ marca: { tipo, antes } });
    expect(
      cambiosPublicos(de([marca("cambio", "10:30"), marca("quitada"), marca("nueva"), fila()])),
    ).toEqual({
      titulo: "3 cambios contra la versión 1",
      detalle: "Una cambió de hora, una es nueva y una ya no va.",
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

  it("qué ruta es", () => {
    expect(["/dia/x", "/dia", "/diario", "/"].map(esRutaDiaPublico)).toEqual([
      true,
      true,
      false,
      false,
    ]);
  });
});

describe("aviso cuando otro moderador movió el enlace", () => {
  const ahora = Date.parse("2026-12-26T16:44:00Z");
  const visto = { id: "a", movimiento: 1 };
  const enlace = (x: Partial<EnlaceDia>, tu = false): EnlaceDia => ({
    visto: { id: "a", movimiento: 3 },
    apagado: false,
    url: null,
    sinCopia: false,
    choque: {
      por: { nombre: "Dra. Ana Cámara", tipo: null, grado: null, tu },
      en: "2026-12-26T16:42:00Z",
    },
    ...x,
  });
  const aviso = (e: EnlaceDia) => avisoDeChoque(e, visto, "America/Tijuana", ahora);

  it("dice qué hizo, quién y a qué hora del hospital", () => {
    expect(aviso(enlace({ apagado: true }))).toMatch(
      /^Lo apagó .*Cámara · 08:42, hace 2 min\. Así está ahora\.$/,
    );
    expect(aviso(enlace({}))).toMatch(/^Lo encendió .*Cámara · /);
    const otro = { id: "b", movimiento: 0 };
    expect(aviso(enlace({ visto: otro }))).toMatch(/^Lo cambió por otro /);
    // El que se cambió estando apagado nace apagado.
    expect(aviso(enlace({ visto: otro, apagado: true }))).toMatch(/^Lo cambió por otro /);
  });

  it("si el nuevo ya se movió, no atribuye el cambio a quien lo movió al último", () => {
    // A lo cambió y perdió la respuesta; B apagó y encendió el nuevo; A repite «Cambiar».
    const nuevo = { id: "b", movimiento: 2 };
    expect(aviso(enlace({ visto: nuevo }))).toMatch(
      /^Lo encendió .*Cámara · 08:42, hace 2 min\. Así está ahora\.$/,
    );
    expect(aviso(enlace({ visto: { ...nuevo, movimiento: 1 }, apagado: true }))).toMatch(
      /^Lo apagó .*Cámara · /,
    );
    expect(aviso(enlace({ visto: nuevo }, true))).toMatch(/^Ya lo encendiste tú · /);
  });

  it("si el nuevo ya se movió, no atribuye el cambio a quien lo movió al último", () => {
    // A lo cambió y perdió la respuesta; B apagó y encendió el nuevo; A repite «Cambiar».
    const nuevo = { id: "b", movimiento: 2 };
    expect(aviso(enlace({ visto: nuevo }))).toMatch(
      /^Lo encendió .*Cámara · 08:42, hace 2 min\. Así está ahora\.$/,
    );
    expect(aviso(enlace({ visto: { ...nuevo, movimiento: 1 }, apagado: true }))).toMatch(
      /^Lo apagó .*Cámara · /,
    );
    expect(aviso(enlace({ visto: nuevo }, true))).toMatch(/^Ya lo encendiste tú · /);
  });

  it("si fue uno mismo no culpa a otra persona; sin nombre no lo inventa", () => {
    expect(aviso(enlace({ apagado: true }, true))).toBe(
      "Ya lo apagaste tú · 08:42, hace 2 min. Así está ahora.",
    );
    expect(aviso(enlace({ choque: { por: null, en: null } }))).toBe(
      "Alguien lo cambió mientras lo veías. Así está ahora.",
    );
  });
});
