import { beforeEach, describe, expect, it, vi } from "vitest";
import { COOKIE_PERSONA } from "@/lib/navegacion/pestana";
import { anotarReanudar, leerBorradores } from "@/componentes/ui/borradores";
import {
  leerAMedias,
  rutaDelBorrador,
  VERSION_BORRADOR_SALIDA,
  visitaDelEmbudo,
  type LugarDelBorrador,
} from "./a-medias";

vi.mock("next/navigation", () => ({ usePathname: () => "/" }));

let cookie: string | null = "ana";
const almacen = () => {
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
};
const RUTA = "/censo/e1/grave";
const lugar = (paciente = "e1", persona = "ana"): LugarDelBorrador => ({
  espacio: `salidas:${persona}`,
  id: `grave:${paciente}`,
  titulo: "Borrador · Marcar grave",
  detalle: "Paciente Ficticio",
});
interface Datos {
  texto: string;
  sinRespuesta?: boolean;
}
/** Un embudo con un campo: lo que se escribe y lo que enseña. */
function abrir(l = lugar(), ruta = RUTA, seQueda = true) {
  const e = { texto: "" };
  const v = visitaDelEmbudo<Datos>({
    lugar: l,
    get hay() {
      return !!e.texto;
    },
    datos: () => ({ texto: e.texto }),
    alRetomar: (d) => void (e.texto = d.texto),
  });
  v.llegar(ruta);
  if (seQueda) v.conservar();
  return {
    ...v,
    texto: () => e.texto,
    escribir: (t: string) => {
      e.texto = t;
    },
  };
}
const pasan = (min: number) => vi.setSystemTime(Date.now() + min * 60_000);
const guardados = (persona = "ana") =>
  leerBorradores(`salidas:${persona}`, VERSION_BORRADOR_SALIDA).length;

beforeEach(() => {
  vi.useFakeTimers({ now: new Date("2027-01-05T15:00:00Z") });
  cookie = "ana";
  vi.stubGlobal("document", {
    get cookie() {
      return cookie ? `${COOKIE_PERSONA}=${cookie}` : "";
    },
    set cookie(_: string) {},
    addEventListener: () => {},
  });
  vi.stubGlobal("window", {
    sessionStorage: almacen(),
    localStorage: almacen(),
    location: { pathname: "/", search: "", replace: () => {} },
    addEventListener: () => {},
    dispatchEvent: () => true,
  });
});

describe("lo que se deja a medias en un embudo de salida", () => {
  it("mismo paciente: con «atrás» o desde la ficha, sigue lo escrito, también lo del último instante", () => {
    const a = abrir();
    a.escribir("Derrame de prueba");
    a.irse();
    expect(abrir().texto()).toBe("Derrame de prueba");
    // Desde otra dirección (el egreso sobre la ficha), lo mismo.
    expect(abrir(lugar(), "/censo").texto()).toBe("Derrame de prueba");
  });

  it("otro paciente, u otro embudo del mismo: nada", () => {
    const a = abrir();
    a.escribir("Derrame de prueba");
    a.irse();
    expect(abrir(lugar("e2"), "/censo/e2/grave").texto()).toBe("");
    expect(abrir({ ...lugar(), id: "cama:e1" }).texto()).toBe("");
    expect(abrir().texto()).toBe("Derrame de prueba");
  });

  it("otra persona en el mismo equipo: no lo ve, y se borra", () => {
    const a = abrir();
    a.escribir("Derrame de prueba");
    a.irse();
    cookie = "beto";
    expect(abrir(lugar("e1", "beto")).texto()).toBe("");
    expect(guardados()).toBe(0);
    cookie = "ana";
    expect(abrir().texto()).toBe("");
  });

  it("bloqueo: con el equipo bloqueado nada lo lee; tras su PIN, sigue ahí", () => {
    const a = abrir();
    a.escribir("Derrame de prueba");
    a.seVaLaPagina(RUTA);
    cookie = null;
    expect(leerAMedias(lugar())).toBeNull();
    cookie = "ana";
    pasan(20);
    expect(abrir().texto()).toBe("Derrame de prueba");
  });

  it("guardado o cerrado con ✕: no vuelve, tampoco al esconderse la pantalla después", () => {
    const a = abrir();
    a.escribir("Derrame de prueba");
    a.conservar();
    a.olvidar();
    a.conservar();
    a.irse();
    a.seVaLaPagina(RUTA);
    expect(guardados()).toBe(0);
    expect(abrir().texto()).toBe("");
  });

  it("media hora después empieza en blanco; volver un instante a la pantalla de antes no lo renueva", () => {
    const a = abrir();
    a.escribir("Derrame de prueba");
    a.irse();
    pasan(29);
    expect(leerAMedias(lugar())).not.toBeNull();
    pasan(2);
    a.llegar(RUTA);
    a.irse();
    expect(abrir().texto()).toBe("");
    // Pedido a propósito («Continuar» en Resumen), sí.
    expect(leerAMedias(lugar(), true)).toEqual({ texto: "Derrame de prueba" });
  });

  it("«Continuar» media hora después, sin recargar: lo abre la pantalla nueva, no la de antes que se asoma", () => {
    const a = abrir();
    a.escribir("Derrame de prueba");
    a.irse();
    pasan(40);
    anotarReanudar(RUTA, lugar().id);
    a.llegar(RUTA);
    a.irse();
    expect(abrir().texto()).toBe("Derrame de prueba");
    // Lo pedido vale una vez.
    pasan(40);
    expect(abrir().texto()).toBe("");
  });

  it("escribir e irse enseguida, sin una pausa: también queda", () => {
    const a = abrir(lugar(), RUTA, false);
    a.escribir("Derrame de prueba");
    a.irse();
    expect(abrir().texto()).toBe("Derrame de prueba");
  });

  it("si se borra lo escrito, no queda nada que retomar", () => {
    const a = abrir();
    a.escribir("Derrame de prueba");
    a.conservar();
    a.escribir("");
    a.conservar();
    expect(guardados()).toBe(0);
  });

  it("se fue mientras guardaba y vuelve antes: si se guardó, no se enseña", async () => {
    const a = abrir();
    a.escribir("Derrame de prueba");
    const llego = a.empezar();
    a.irse();
    const b = abrir();
    expect(b.texto()).toBe("");
    a.olvidar();
    llego(true);
    await vi.runAllTimersAsync();
    expect(b.texto()).toBe("");
    expect(guardados()).toBe(0);
  });

  it("se fue mientras guardaba y no se guardó: se retoma, con lo que se supo; lo escrito al volver no se pisa", async () => {
    const a = abrir();
    a.escribir("Derrame de prueba");
    const llego = a.empezar();
    a.irse();
    const b = abrir();
    llego(false, { sinRespuesta: true });
    await vi.runAllTimersAsync();
    expect(b.texto()).toBe("Derrame de prueba");
    expect(leerAMedias<Datos>(lugar())?.sinRespuesta).toBe(true);
    b.olvidar();

    const c = abrir();
    c.escribir("Primero");
    const otro = c.empezar();
    c.irse();
    const d = abrir();
    d.escribir("Segundo");
    otro(false);
    await vi.runAllTimersAsync();
    expect(d.texto()).toBe("Segundo");
  });

  it("«Continuar» en Resumen: la dirección de cada embudo", () => {
    const id = "0b6f7c1e-1111-4222-8333-444455556666";
    const ruta = (x: string) => rutaDelBorrador(`${x}:${id}`);
    expect(ruta("grave")).toBe(`/censo/${id}/grave`);
    expect(ruta("fuera-301-A")).toBe(`/censo/${id}/fuera`);
    expect(ruta("cama-otro-servicio")).toBe(`/censo/${id}/cama`);
    expect(ruta("egreso-con-cirugia")).toBe(`/censo/${id}/egreso`);
    expect(ruta(`valoracion-decidir-${id}`)).toBeNull();
    expect(ruta("detener")).toBeNull();
    expect(rutaDelBorrador("grave:no-es-id")).toBeNull();
  });
});
