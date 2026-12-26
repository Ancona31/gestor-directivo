import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { COOKIE_PERSONA } from "./pestana";

/** Un almacén como el del navegador: sus llaves se recorren con Object.keys. */
function almacen(): Storage {
  const a = {} as Record<string, string>;
  return new Proxy(a, {
    get: (_, k) =>
      k === "getItem"
        ? (x: string) => a[x] ?? null
        : k === "setItem"
          ? (x: string, v: string) => void (a[x] = v)
          : k === "removeItem"
            ? (x: string) => void delete a[x]
            : a[k as string],
  }) as unknown as Storage;
}

let cookie: string | null;
let sesion: Storage;
let local: Storage;
let ido: string[];

/** Una carga de página: memoria nueva, mismos almacenes. Otra pestaña trae su propia `sesion`. */
async function cargar(deLaPestana = sesion) {
  vi.resetModules();
  const mios: [string, (e: unknown) => void][] = [];
  vi.stubGlobal("document", {
    get cookie() {
      return cookie ? `otra=1; ${COOKIE_PERSONA}=${cookie}` : "otra=1";
    },
    set cookie(v: string) {
      const [, valor, edad] = /=([^;]*);.*Max-Age=(\d+)/.exec(v)!;
      cookie = edad === "0" ? null : valor;
    },
    addEventListener: (n: string, f: (e: unknown) => void) => void mios.push([n, f]),
    removeEventListener: () => {},
  });
  vi.stubGlobal("window", {
    sessionStorage: deLaPestana,
    localStorage: local,
    location: { replace: (r: string) => void ido.push(r), pathname: "/hoy", search: "?a=1" },
    history: {
      pushState: (_: unknown, __: string, r: string) => void ido.push(`historial ${r}`),
      replaceState: (_: unknown, __: string, r: string) => void ido.push(`historial ${r}`),
    },
    dispatchEvent: () => true,
    addEventListener: (n: string, f: (e: unknown) => void) => void mios.push([n, f]),
    removeEventListener: () => {},
  });
  const p = await import("./pestana");
  const avisar = (n: string, e: object = {}) =>
    mios.filter(([x]) => x === n).forEach(([, f]) => f(e));
  return { ...p, avisar };
}
/** Lo que tarda en irse un documento que se suelta solo, si la persona no pidió otra página. */
const reposo = () => vi.advanceTimersByTimeAsync(150);

afterAll(() => void vi.useRealTimers());

/** Ana deja algo suyo y algo del equipo. */
async function deAna() {
  cookie = "ana";
  const p = await cargar();
  p.enPantalla();
  p.casilla("argus.pase.retorno").poner("pase de Ana");
  p.casilla("embudo:jefatura-alta-residente").poner("alta a medias");
  p.casilla("argus:reprogramar-cerrada:1").poner("motivo");
  p.casilla("gd_efectos").poner("ligero");
  p.casilla("gestor:recarga-version").poner("1");
  return p;
}
const loDeAna = () =>
  [sesion, local]
    .flatMap((a) => Object.keys(a))
    .filter((k) => /^(argus|embudo)/.test(k))
    .sort();
const quedaLoDelEquipo = () => {
  expect(local.getItem("gd_efectos")).toBe("ligero");
  expect(sesion.getItem("gestor:recarga-version")).toBe("1");
};

beforeEach(() => {
  vi.useFakeTimers();
  vi.unstubAllGlobals();
  cookie = null;
  sesion = almacen();
  local = almacen();
  ido = [];
});

describe("la pestaña es de quien está", () => {
  it("la misma persona, al recargar o al volver de un bloqueo, encuentra lo suyo", async () => {
    await deAna();
    const desbloqueo = await cargar();
    expect(desbloqueo.casilla("argus.pase.retorno").leer()).toBe("pase de Ana");
    const p = await cargar();
    p.enPantalla();
    expect(p.casilla("embudo:jefatura-alta-residente").leer()).toBe("alta a medias");
    expect(p.casilla("argus:reprogramar-cerrada:1").leer()).toBe("motivo");
    expect(ido).toEqual([]);
  });

  it("si entra otra, lo de antes se borra antes de su primera lectura; lo del equipo se queda", async () => {
    await deAna();
    cookie = "beto";
    const p = await cargar();
    expect(p.casilla("argus.pase.retorno").leer()).toBeNull();
    expect(Object.keys(sesion).filter((k) => k.startsWith("embudo"))).toEqual([]);
    expect(p.casilla("argus:reprogramar-cerrada:1").leer()).toBeNull();
    quedaLoDelEquipo();
    // Llegó con carga completa: no hace falta otra.
    p.enPantalla();
    await reposo();
    expect(ido).toEqual([]);
    p.casilla("argus.pase.retorno").poner("pase de Beto");
    const otra = await cargar();
    expect(otra.casilla("argus.pase.retorno").leer()).toBe("pase de Beto");
  });

  it("se borra aunque nadie lo lea, también una llave sin anotar", async () => {
    await deAna();
    sesion.setItem("sin-anotar", "x");
    cookie = "beto";
    (await cargar()).enPantalla();
    expect(loDeAna()).toEqual([]);
    expect(sesion.getItem("sin-anotar")).toBeNull();
    quedaLoDelEquipo();
  });

  it("si cambia con el documento abierto, se borra y se carga la portada completa", async () => {
    const p = await deAna();
    const tapar = vi.fn();
    p.vigilarPestana(tapar);
    cookie = "beto";
    p.avisar("focus");
    await reposo();
    expect(ido).toEqual(["/"]);
    expect(tapar).toHaveBeenCalled();
    expect(loDeAna()).toEqual([]);
    // Lo que aún corre en el documento que se va ya no guarda nada.
    p.casilla("argus.pase.retorno").poner("tarde");
    expect(loDeAna()).toEqual([]);
    expect(cookie).toBe("beto");
  });
});

describe("salir", () => {
  it("vacía lo de la persona, conserva lo del equipo y carga la entrada completa", async () => {
    const p = await deAna();
    p.dejarPestana("/entrar");
    await reposo();
    expect(ido).toEqual(["/entrar"]);
    expect(loDeAna()).toEqual([]);
    expect(cookie).toBeNull();
    quedaLoDelEquipo();
  });

  it("si la sesión terminó sola: nada lo lee, y vuelve solo para la misma persona", async () => {
    const p = await deAna();
    p.terminoLaSesion("/sin-acceso");
    // Lo que aún corre en el documento que se va ya no lee ni guarda.
    expect(p.casilla("argus.pase.retorno").leer()).toBeNull();
    p.casilla("argus.pase.retorno").quitar();
    await reposo();
    expect(ido).toEqual(["/sin-acceso"]);
    expect(cookie).toBeNull();

    // La entrada, cargada de cero: ni lo enseña ni lo borra, ni se vuelve a cargar.
    ido = [];
    const entrada = await cargar();
    entrada.terminoLaSesion("/sin-acceso");
    entrada.revisar();
    expect(entrada.casilla("argus.pase.retorno").leer()).toBeNull();
    expect(entrada.casilla("argus:reprogramar-cerrada:1").leer()).toBeNull();
    entrada.casilla("argus.pase.retorno").poner("de nadie");
    await reposo();
    expect(ido).toEqual([]);

    cookie = "ana";
    const deVuelta = await cargar();
    expect(deVuelta.casilla("argus.pase.retorno").leer()).toBe("pase de Ana");
    expect(deVuelta.casilla("argus:reprogramar-cerrada:1").leer()).toBe("motivo");
  });

  it("si la sesión terminó sola y entra otra persona, se borra", async () => {
    (await deAna()).terminoLaSesion("/sin-acceso");
    cookie = "beto";
    (await cargar()).enPantalla();
    expect(loDeAna()).toEqual([]);
  });

  it("si se quedó sin nadie, un documento que ya enseñó algo se tapa y se carga de nuevo sin borrar", async () => {
    const p = await deAna();
    const tapar = vi.fn();
    p.vigilarPestana(tapar);
    cookie = null;
    p.avisar("focus");
    await reposo();
    expect(tapar).toHaveBeenCalled();
    expect(ido).toEqual(["/hoy?a=1"]);
    expect(loDeAna()).toHaveLength(3);
  });

  it("con «atrás» no se vuelve a ver un documento del que ya se salió", async () => {
    const p = await deAna();
    p.vigilarPestana(() => {});
    p.dejarPestana("/entrar");
    await reposo();
    p.avisar("pageshow", { persisted: true });
    expect(ido).toEqual(["/entrar", "/"]);
  });
});

it("un documento que ya se soltó no escribe en el historial", async () => {
  const p = await deAna();
  window.history.pushState(null, "", "/mas");
  p.dejarPestana("/entrar");
  window.history.pushState(null, "", "/entrar");
  window.history.replaceState(null, "", "/entrar");
  await reposo();
  expect(ido).toEqual(["historial /mas", "/entrar"]);
});

describe("la persona va a otra página", () => {
  const sinNadie = async () => {
    const p = await deAna();
    p.vigilarPestana(() => ido.push("tapada"));
    return p;
  };

  it("si ya la pidió, un documento que se suelta solo se tapa; carga lo suyo si aquella no llega", async () => {
    const p = await sinNadie();
    p.avisar("beforeunload");
    cookie = null;
    p.avisar("focus");
    await reposo();
    expect(ido).toEqual(["tapada"]);
    vi.advanceTimersByTime(10_000);
    expect(ido).toEqual(["tapada", "/hoy?a=1"]);
  });

  it("también si el aviso de que la pidió llega justo después", async () => {
    const p = await sinNadie();
    cookie = null;
    p.avisar("focus");
    await vi.advanceTimersByTimeAsync(20);
    p.avisar("beforeunload");
    await vi.advanceTimersByTimeAsync(9_900);
    expect(ido).toEqual(["tapada"]);
    await vi.advanceTimersByTimeAsync(100);
    expect(ido).toEqual(["tapada", "/hoy?a=1"]);
  });

  it("si aquella llegó, el documento anterior ya no carga nada", async () => {
    const p = await sinNadie();
    p.avisar("beforeunload");
    cookie = null;
    p.avisar("focus");
    await reposo();
    p.avisar("pagehide");
    vi.advanceTimersByTime(60_000);
    expect(ido).toEqual(["tapada"]);
  });

  it("una que pidió hace rato y no llegó no cuenta; salir a propósito no espera", async () => {
    const p = await sinNadie();
    p.avisar("beforeunload");
    vi.advanceTimersByTime(10_000);
    p.soltarPestana("/entrar");
    await reposo();
    expect(ido).toEqual(["tapada", "/entrar"]);

    ido = [];
    const q = await sinNadie();
    q.avisar("beforeunload");
    q.dejarPestana("/entrar");
    await reposo();
    expect(ido).toEqual(["/entrar"]);
  });

  it("«atrás» en un documento que ya se soltó lo tapa y vuelve a pedir su destino", async () => {
    const p = await sinNadie();
    p.avisar("popstate");
    expect(ido).toEqual([]);
    p.dejarPestana("/entrar");
    await reposo();
    p.avisar("popstate");
    expect(ido).toEqual(["/entrar", "tapada", "/entrar"]);
  });
});

describe("dos pestañas", () => {
  it("de la misma persona: cada una con lo suyo", async () => {
    const una = await deAna();
    const otraSesion = almacen();
    const otra = await cargar(otraSesion);
    otra.enPantalla();
    otra.casilla("argus.pase.retorno").poner("otro pase");
    expect(sesion.getItem("argus.pase.retorno")).toBe("pase de Ana");
    expect(una.casilla("argus:reprogramar-cerrada:1").leer()).toBe("motivo");
    expect(otra.casilla("argus:reprogramar-cerrada:1").leer()).toBe("motivo");
  });

  it("salir en una vacía y recarga la otra; lo de quien entró después no se toca", async () => {
    const una = await deAna();
    una.vigilarPestana(() => {});
    // La otra pestaña: Beto entra y deja lo suyo en lo que comparten.
    cookie = "beto";
    const otra = await cargar(almacen());
    otra.enPantalla();
    otra.casilla("argus:reprogramar-cerrada:2").poner("de Beto");
    // El navegador le avisa a la primera.
    vi.stubGlobal("window", { ...window, sessionStorage: sesion, localStorage: local });
    una.avisar("storage", { key: una.MARCA, newValue: "beto", storageArea: local });
    await reposo();
    expect(ido).toEqual(["/"]);
    expect(Object.keys(sesion)).toEqual(["gestor:recarga-version"]);
    expect(local.getItem("argus:reprogramar-cerrada:2")).toBe("de Beto");
    expect(cookie).toBe("beto");
  });
});

describe("la persona sale en otra pestaña", () => {
  /** Lo que le llega a esta: lo que comparten ya no está y no hay nadie. */
  async function saleEnOtra(p: Awaited<ReturnType<typeof cargar>>) {
    for (const k of Object.keys(local)) if (k !== "gd_efectos") local.removeItem(k);
    cookie = null;
    p.avisar("storage", { key: p.MARCA, newValue: null, storageArea: local });
    await reposo();
  }

  it("aquí también se borra, y si había algo a medias se dice hasta que lo lea o entre alguien", async () => {
    const p = await deAna();
    p.vigilarPestana(() => {});
    await saleEnOtra(p);
    expect(ido).toEqual(["/"]);
    expect(loDeAna()).toEqual([]);
    const entrada = await cargar();
    expect(entrada.hayQueDecirQueSeBorro()).toBe(true);
    entrada.olvidarSeBorro();
    expect(entrada.hayQueDecirQueSeBorro()).toBe(false);
  });

  it("sin nada a medias no se dice nada", async () => {
    const p = await deAna();
    p.casilla("embudo:jefatura-alta-residente").quitar();
    p.vigilarPestana(() => {});
    await saleEnOtra(p);
    expect(loDeAna()).toEqual([]);
    expect((await cargar()).hayQueDecirQueSeBorro()).toBe(false);
  });
});

describe("la computadora del piso: quién entró lo dice su PIN", () => {
  it("la misma persona retoma lo suyo; mientras contesta no se enseña ni se borra", async () => {
    await deAna();
    const p = await cargar();
    const entro = p.porEntrar();
    expect(p.casilla("argus.pase.retorno").leer()).toBeNull();
    entro("ana");
    expect(p.casilla("argus.pase.retorno").leer()).toBe("pase de Ana");
  });

  it("otra persona: se borra sin recargar un documento que no enseñó nada", async () => {
    await deAna();
    const p = await cargar();
    p.porEntrar()("beto");
    expect(loDeAna()).toEqual([]);
    p.enPantalla();
    p.casilla("argus.pase.retorno").poner("pase de Beto");
    await reposo();
    expect(ido).toEqual([]);
    expect(p.casilla("argus.pase.retorno").leer()).toBe("pase de Beto");
  });

  it("un PIN equivocado no borra nada", async () => {
    await deAna();
    const p = await cargar();
    p.porEntrar()(null);
    expect(cookie).toBe("ana");
    expect(p.casilla("argus.pase.retorno").leer()).toBe("pase de Ana");
  });

  it("si no llegó la respuesta, no se sabe quién entró: al abrir una pantalla se borra", async () => {
    await deAna();
    (await cargar()).porEntrar();
    const p = await cargar();
    expect(p.casilla("argus.pase.retorno").leer()).toBeNull();
    p.enPantalla();
    expect(loDeAna()).toEqual([]);
    expect(cookie).toBe(p.SIN_NOMBRE);
  });

  it("si no llegó la respuesta, al abrir una pantalla es de quien puso su PIN", async () => {
    await deAna();
    (await cargar()).porEntrar("ana");
    const p = await cargar();
    expect(p.casilla("argus.pase.retorno").leer()).toBeNull();
    p.enPantalla();
    expect(cookie).toBe("ana");
    expect(p.casilla("argus.pase.retorno").leer()).toBe("pase de Ana");

    (await cargar()).porEntrar("beto");
    (await cargar()).enPantalla();
    expect(cookie).toBe("beto");
    expect(loDeAna()).toEqual([]);
  });

  it("con dos PIN sin respuesta de distintas personas no se sabe: no se enseña lo de ninguna", async () => {
    await deAna();
    const p = await cargar();
    p.porEntrar("beto");
    p.porEntrar("ana")(null);
    expect(p.quienEntro(cookie)).toBe("beto");
    p.porEntrar("ana");
    expect(p.quienEntro(cookie)).toBe(p.SIN_NOMBRE);
  });

  it("sin respuesta, volver atrás en el documento de otra persona lo tapa y carga completo", async () => {
    const p = await deAna();
    const tapar = vi.fn();
    p.vigilarPestana(tapar);
    p.porEntrar("beto");
    // En la pantalla del PIN se puede volver a intentar.
    p.avisar("focus");
    await reposo();
    expect(ido).toEqual([]);
    p.enPantalla();
    expect(p.casilla("argus.pase.retorno").leer()).toBeNull();
    await reposo();
    expect(tapar).toHaveBeenCalled();
    expect(ido).toEqual(["/"]);
    (await cargar()).enPantalla();
    expect(loDeAna()).toEqual([]);
  });

  it("si el documento ya había enseñado algo, quien entra no guarda nada hasta la carga completa", async () => {
    const p = await deAna();
    p.porEntrar()("beto");
    p.casilla("argus.pase.retorno").poner("tarde");
    expect(loDeAna()).toEqual([]);
  });
});

it("con el almacenamiento bloqueado nada falla, y el cambio de persona se nota igual", async () => {
  cookie = "ana";
  const p = await cargar();
  vi.stubGlobal("window", {
    ...window,
    get sessionStorage(): Storage {
      throw new Error("bloqueado");
    },
    get localStorage(): Storage {
      throw new Error("bloqueado");
    },
  });
  p.enPantalla();
  p.casilla("gd_efectos").poner("ligero");
  expect(p.casilla("argus.pase.retorno").leer()).toBeNull();
  cookie = "beto";
  p.enPantalla();
  await reposo();
  expect(ido).toEqual(["/"]);
});
