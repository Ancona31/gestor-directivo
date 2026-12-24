import { describe, expect, it, vi } from "vitest";
import { SIN_COMPROBAR, TEXTO_SIN_COMPROBAR } from "@/lib/acceso/sin-comprobar";
import { crearLectorFalso } from "@/lib/cartilla/falso";
import type { LectorCartilla } from "@/lib/cartilla/proveedor";
import {
  estadoHttp,
  leerCuerpoAcotado,
  leerEnServidor,
  lectorDeModelo,
  modoLector,
  registrarUsoLector,
  type Dependencias,
} from "./cartilla";

const JPEG = new Uint8Array(4096);
JPEG.set([0xff, 0xd8, 0xff], 0);

function deps(cambios: Partial<Dependencias> = {}) {
  const auditar = vi.fn(async () => undefined);
  const frenar = vi.fn(async () => true);
  return {
    auditar,
    frenar,
    dep: {
      usuario: async () => ({ tipo: "dispositivo", id: "s1" }) as const,
      frenar,
      auditar,
      ...cambios,
    } satisfies Dependencias,
  };
}

describe("configuración del lector", () => {
  it("por omisión, local; el modelo solo con LECTOR_CARTILLA=gemini Y clave", () => {
    expect(modoLector({} as NodeJS.ProcessEnv)).toBe("local");
    expect(modoLector({ LECTOR_CARTILLA: "gemini" } as unknown as NodeJS.ProcessEnv)).toBe("local");
    expect(
      modoLector({
        LECTOR_CARTILLA: "gemini",
        GEMINI_API_KEY: "k",
      } as unknown as NodeJS.ProcessEnv),
    ).toBe("modelo");
    expect(
      modoLector({
        LECTOR_CARTILLA: "falso",
        NODE_ENV: "production",
      } as unknown as NodeJS.ProcessEnv),
    ).toBe("local");
    expect(lectorDeModelo({} as NodeJS.ProcessEnv)).toBeNull();
  });
});

describe("registrar uso del lector local", () => {
  it("con sesión: frena por dispositivo y audita un id nuevo, sin contenido", async () => {
    const { dep, auditar, frenar } = deps();
    expect(await registrarUsoLector(dep)).toBeNull();
    expect(frenar).toHaveBeenCalledWith("lector_cartilla:dispositivo:s1");
    expect(auditar).toHaveBeenCalledWith(expect.stringMatching(/^[0-9a-f-]{36}$/));
  });

  it("sin sesión o pasado el límite: no audita ni lee", async () => {
    const sin = deps({ usuario: async () => null });
    const r = await registrarUsoLector(sin.dep);
    expect(r).toMatchObject({ ok: false, codigo: "sin_sesion" });
    expect(estadoHttp(r!)).toBe(401);
    expect(sin.auditar).not.toHaveBeenCalled();
    const lleno = deps({ frenar: async () => false });
    expect(await registrarUsoLector(lleno.dep)).toMatchObject({ codigo: "limite" });
    expect(lleno.auditar).not.toHaveBeenCalled();
  });
});

describe("leer en el servidor (modelo, apagado por omisión)", () => {
  it("no se pudo comprobar la sesión: no lee, y no dice que terminó", async () => {
    const sin = deps({ usuario: async () => SIN_COMPROBAR });
    expect(await registrarUsoLector(sin.dep)).toEqual({
      ok: false,
      codigo: "servicio",
      mensaje: TEXTO_SIN_COMPROBAR,
    });
    expect(sin.frenar).not.toHaveBeenCalled();
    expect(sin.auditar).not.toHaveBeenCalled();
  });

  it("sin lector configurado: no_configurado (503), sin auditar", async () => {
    const { dep, auditar } = deps();
    const r = await leerEnServidor({ ...dep, lector: null }, async () => JPEG);
    expect(r).toMatchObject({ ok: false, codigo: "no_configurado" });
    expect(estadoHttp(r)).toBe(503);
    expect(auditar).not.toHaveBeenCalled();
  });

  it("con el proveedor falso: solo nombre, NSS y agregado procesados", async () => {
    const { dep } = deps();
    const r = await leerEnServidor({ ...dep, lector: crearLectorFalso() }, async () => JPEG);
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.resultado.nss.valor).toBe("9900000012");
      expect(JSON.stringify(r)).not.toContain("PUFP900315");
    }
  });

  it("los errores del proveedor llegan tipados y sin detalle", async () => {
    const { dep } = deps();
    const roto: LectorCartilla = {
      nombre: "roto",
      leer: async () => {
        throw new Error("detalle interno con PACIENTE");
      },
    };
    const r = await leerEnServidor({ ...dep, lector: roto }, async () => JPEG);
    expect(r).toMatchObject({ ok: false, codigo: "servicio" });
    expect(JSON.stringify(r)).not.toContain("PACIENTE");
    const foto = await leerEnServidor({ ...dep, lector: roto }, async () => new Uint8Array(10));
    expect(foto).toMatchObject({ codigo: "foto_invalida" });
  });
});

describe("cuerpo acotado", () => {
  it("corta al pasar el tope sin juntar el resto", async () => {
    const flujo = (n: number) =>
      new ReadableStream<Uint8Array>({
        start(c) {
          for (let i = 0; i < n; i++) c.enqueue(new Uint8Array(1000));
          c.close();
        },
      });
    await expect(leerCuerpoAcotado(flujo(3), 5000)).resolves.toHaveLength(3000);
    await expect(leerCuerpoAcotado(flujo(10), 5000)).rejects.toMatchObject({
      codigo: "foto_invalida",
    });
    await expect(leerCuerpoAcotado(null, 5000)).rejects.toMatchObject({ codigo: "foto_invalida" });
  });
});
