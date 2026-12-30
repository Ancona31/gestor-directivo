import { describe, expect, it } from "vitest";
import type { ClienteSupabase } from "@/lib/datos/cookies";
import {
  deshacerDonadores,
  leerCuentasDelPendiente,
  leerDonadores,
  registrarDonadores,
} from "./donadores";

type Respuesta = { data?: unknown; error?: unknown };
function cliente(responder: (nombre: string) => Respuesta) {
  const llamadas: { nombre: string; args: unknown }[] = [];
  const rpc = async (nombre: string, args: unknown) => {
    llamadas.push({ nombre, args });
    const r = responder(nombre);
    return { data: r.data ?? null, error: r.error ?? null };
  };
  return { c: { schema: () => ({ rpc }) } as unknown as ClienteSupabase, llamadas };
}

describe("leer los donadores", () => {
  const fila = { estancia_id: "e", pedidos: 2, llegaron: 1, sin_numero: false, contestado: true };

  it("sin decir de quiénes, los internados; con pacientes, solo esos; sin ninguno, no pregunta", async () => {
    const { c, llamadas } = cliente(() => ({ data: [fila] }));
    expect((await leerDonadores(c)).get("e")).toMatchObject({ pedidos: 2, llegaron: 1 });
    await leerDonadores(c, ["e", "f"]);
    expect((await leerDonadores(c, [])).size).toBe(0);
    expect(llamadas.map((x) => x.args)).toEqual([{}, { p_estancias: ["e", "f"] }]);
  });

  it("si falla, el censo se ve igual", async () => {
    const { c } = cliente(() => ({ error: { code: "42501", message: "no" } }));
    expect((await leerDonadores(c)).size).toBe(0);
  });
});

describe("las cuentas de un pendiente, con su hoja abierta", () => {
  const cuenta = { id: "c", llegaron: 0, comentario: "Vienen mañana", en: "2027-01-04", por: null };
  it("trae solo las suyas; sin ninguna, vacío", async () => {
    const { c, llamadas } = cliente(() => ({
      data: [
        {
          estancia_id: "e",
          pedidos: 2,
          llegaron: 0,
          contestado: true,
          abiertos: { p: [cuenta], otro: [] },
        },
      ],
    }));
    expect(await leerCuentasDelPendiente(c, "e", "p")).toEqual([cuenta]);
    expect(await leerCuentasDelPendiente(c, "e", "ya-cerrado")).toEqual([]);
    expect(llamadas[0].args).toEqual({ p_estancias: ["e"] });
  });

  it("si no se pudo leer, lo dice: no es lo mismo que no haber ninguna", async () => {
    const { c } = cliente(() => ({ error: { code: "42501", message: "no" } }));
    await expect(leerCuentasDelPendiente(c, "e", "p")).rejects.toThrow();
  });
});

describe("decir cuántos llegaron", () => {
  it("manda lo que se veía y el intento; lo vacío no se manda", async () => {
    const { c, llamadas } = cliente(() => ({
      data: { pendiente_id: "p", registro_id: "r", cerrado: false, repetido: false },
    }));
    expect(
      await registrarDonadores(c, { pendienteId: "p", llegaron: 0, comentario: "", visto: null }),
    ).toEqual({ registroId: "r", cerrado: false, repetido: false });
    await registrarDonadores(c, {
      pendienteId: "p",
      llegaron: 1,
      comentario: "Falta uno",
      visto: "v",
      clave: "k",
    });
    expect(llamadas.map((x) => x.args)).toEqual([
      { p_pendiente: "p", p_llegaron: 0 },
      { p_pendiente: "p", p_llegaron: 1, p_comentario: "Falta uno", p_visto: "v", p_clave: "k" },
    ]);
  });

  it("si otra persona contestó antes, lo dice con quién", async () => {
    const mensaje = "R2 Tun ya anotó que llegaron 0 · hace un momento";
    const { c } = cliente(() => ({
      error: { code: "P0001", message: mensaje, hint: "ya_avanzado" },
    }));
    await expect(registrarDonadores(c, { pendienteId: "p", llegaron: 1 })).rejects.toMatchObject({
      codigo: "ya_hecho",
      message: mensaje,
    });
  });

  it("deshacer solo nombra la cuenta", async () => {
    const { c, llamadas } = cliente(() => ({}));
    await deshacerDonadores(c, "r");
    expect(llamadas).toEqual([{ nombre: "fn_deshacer_donadores", args: { p_registro: "r" } }]);
  });
});
