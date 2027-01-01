import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CABECERA_PERSONA, SIN_DECIR, personaDeLaPeticion } from "./persona-de-la-peticion";

const ANA = "a".repeat(22);
const BETO = "b".repeat(22);
let cookie = "";
const esta = (quien: string) => void (cookie = `gd_persona=${quien}`);

describe("lo que se manda dice de quién es la pantalla", () => {
  const red = vi.fn<typeof fetch>(async () => new Response());
  const dicho = (n = 0) => new Headers(red.mock.calls[n][1]?.headers).get(CABECERA_PERSONA);

  beforeEach(async () => {
    vi.resetModules();
    red.mockClear();
    cookie = "";
    vi.stubGlobal("document", {
      get cookie() {
        return cookie;
      },
    });
    vi.stubGlobal("window", {
      fetch: red,
      location: { href: "https://argus.example/hoy", origin: "https://argus.example" },
    });
    (await import("./persona-de-la-peticion")).decirDeQuienEs();
  });
  afterEach(() => vi.unstubAllGlobals());

  it("un guardado lleva a la persona del documento, y conserva sus cabeceras", async () => {
    esta(ANA);
    (await import("./pestana")).enPantalla();
    await window.fetch("/hoy", { method: "POST", headers: { "next-action": "x" } });
    expect(dicho()).toBe(ANA);
    expect(new Headers(red.mock.calls[0][1]?.headers).get("next-action")).toBe("x");
  });

  it("lo que esperaba en la fila sale con quien lo tocó, aunque ya haya entrado otra persona", async () => {
    esta(ANA);
    (await import("./pestana")).enPantalla();
    esta(BETO);
    await window.fetch("/hoy", { method: "POST" });
    expect(dicho()).toBe(ANA);
  });

  it("antes de enseñar algo, el documento no es de nadie: no lo dice", async () => {
    esta(ANA);
    await window.fetch("/desbloquear", { method: "POST" });
    expect(dicho()).toBeNull();
  });

  it("las lecturas y lo que va a otro sitio no lo llevan", async () => {
    esta(ANA);
    (await import("./pestana")).enPantalla();
    await window.fetch("/censo");
    await window.fetch("https://otro.example/x", { method: "POST" });
    expect([dicho(0), dicho(1)]).toEqual([null, null]);
  });
});

describe("lo que el servidor le pasa a la base", () => {
  const de = (c: Record<string, string>) => personaDeLaPeticion(new Headers(c));
  it("una acción o un envío, la persona que dijo", () => {
    expect(de({ "next-action": "x", rsc: "1", [CABECERA_PERSONA]: ANA })).toBe(ANA);
    expect(de({ [CABECERA_PERSONA]: ANA })).toBe(ANA);
  });
  it("una acción que no lo dijo, que no lo dijo", () => {
    expect(de({ "next-action": "x" })).toBe(SIN_DECIR);
    expect(de({ "next-action": "x", [CABECERA_PERSONA]: '"; raro' })).toBe(SIN_DECIR);
  });
  it("una pantalla que se pinta, nada: también la que sigue a una acción que redirige", () => {
    expect(de({})).toBeNull();
    expect(de({ rsc: "1", [CABECERA_PERSONA]: ANA })).toBeNull();
  });
});
