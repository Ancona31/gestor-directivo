import { describe, expect, it } from "vitest";
import type { Choque } from "@/lib/dominio/guardado";
import {
  escribirEmpresa,
  escribirTelefono,
  escribirTexto,
  loDeAhora,
  textosDelChoque,
} from "./guardado-datos";

const choque = (ahora: Record<string, unknown>): Choque => ({
  tipo: "cambio",
  datos: Object.entries(ahora).map(([dato, valor]) => ({
    dato,
    ahora: valor,
    por: null,
    en: null,
  })),
});
const NOMBRES = {
  nombre: { nombre: "Nombre", cambio: "El nombre ya cambió" },
  origen: { nombre: "Servicio de origen", cambio: "El servicio de origen ya cambió" },
};
const textos = (ahora: Record<string, unknown>, visto: Record<string, unknown> = {}) =>
  textosDelChoque(choque(ahora), {
    nombres: NOMBRES,
    escribir: (_, v) => escribirTexto(v),
    mio: { nombre: "Eva Paz", origen: null },
    visto,
  });

describe("la tarjeta de choque con datos de una persona", () => {
  it("un solo dato se escribe tal cual, con lo que decía al abrir", () => {
    const t = textos({ nombre: "Eva Pérez" }, { nombre: "Eva Peres" });
    expect(t).toMatchObject({
      titulo: "El nombre ya cambió",
      tuyo: "Eva Paz",
      alAbrir: "Al abrir decía «Eva Peres»",
    });
    expect(t.escribir("nombre", "Eva Pérez")).toBe("Eva Pérez");
    expect(textos({ origen: "Urología" }).alAbrir).toBe("Al abrir estaba vacío");
  });
  it("varios datos: cada renglón dice cuál es, y lo que choca es lo único que se enseña", () => {
    const t = textos({ nombre: "Eva Pérez", origen: "Urología" });
    expect(t.titulo).toBe("Estos datos ya cambiaron");
    expect(t.tuyo).toBe("Nombre: Eva Paz\nServicio de origen: Sin dato");
    expect(t.escribir("origen", "Urología")).toBe("Servicio de origen: Urología");
    expect(t.alAbrir).toBeUndefined();
  });
  it("lee lo de ahora; un egreso no trae datos", () => {
    expect(loDeAhora(choque({ nombre: "Eva" }))).toEqual({ nombre: "Eva" });
    expect(loDeAhora({ tipo: "egresado", egreso: { tipo: null, por: null, en: null } })).toEqual(
      {},
    );
  });
  it("empresa: dice con cuál está ligada solo si es otra", () => {
    const empresas = [{ nombre: "Implantes Sur", referencia: "e1" }];
    expect(escribirEmpresa({ nombre: "Implantes Sur", referencia: "e1" }, empresas)).toBe(
      "Implantes Sur",
    );
    expect(escribirEmpresa({ nombre: "Otra", referencia: "e1" }, empresas)).toBe(
      "Otra (ligada a Implantes Sur)",
    );
    expect(escribirEmpresa({ nombre: "Otra", referencia: "e9" }, empresas)).toBe("Otra");
    expect(escribirEmpresa(null, empresas)).toBe("");
  });
  it("teléfono: completo y legible, o que no hay", () => {
    expect(escribirTelefono("9995550177")).toBe("999 555 0177");
    expect(escribirTelefono(null)).toBe("Sin teléfono");
  });
});
