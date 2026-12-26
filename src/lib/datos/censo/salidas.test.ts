import { describe, expect, it } from "vitest";
import type { ClienteSupabase } from "@/lib/datos/cookies";
import { congelar } from "@/lib/dominio/guardado";
import { altaDemoradaCaso, cambiarCamaCaso, deshacerEgresoCaso, egresarCaso } from "./salidas";

const ESTANCIA = "11111111-1111-4111-8111-111111111111";

type Respuesta = {
  data: unknown;
  error: { code: string; message: string; hint?: string; details?: string } | null;
};

/** Cliente falso: anota cada función de la base que se llama y responde lo que se le diga. */
function clienteFalso(respuestas: Record<string, Respuesta>, sesion: object | null = SESION) {
  const llamadas: { nombre: string; args: unknown }[] = [];
  const cliente = {
    auth: { getClaims: async () => ({ data: { claims: { sub: "u", is_anonymous: true } } }) },
    schema: () => ({
      rpc: async (nombre: string, args: unknown) => {
        if (nombre === "sesion_con_zona") return { data: sesion && [{ sesion }], error: null };
        llamadas.push({ nombre, args });
        return respuestas[nombre] ?? { data: null, error: null };
      },
    }),
  } as unknown as ClienteSupabase;
  return { cliente, llamadas, nombres: () => llamadas.map((l) => l.nombre) };
}

const SESION = { id: "d", ambito: "personal", servicio_id: "s", personal_declarado_id: "r" };
const CIERRE = { data: { cerrados: 2, estado: "listo_para_alta" }, error: null };
const EGRESO = {
  data: {
    egresado: true,
    repetido: false,
    estado: "egresado",
    pendientes_cerrados: 0,
    egreso_en: null,
    registrado_despues: false,
  },
  error: null,
};
const REGLA = { data: null, error: { code: "P0001", message: "Tiene pendientes abiertos." } };
const PLAN = {
  tipo: "alta_voluntaria",
  medio: "propios_medios",
  sinCirugia: "alta_voluntaria",
} as const;

describe("candado de alta: se va sin operarse y luego la salida", () => {
  it("camino feliz: cierra el protocolo y luego egresa, en ese orden", async () => {
    const f = clienteFalso({ fn_se_va_sin_operarse: CIERRE, fn_egresar_censo: EGRESO });
    const r = await egresarCaso(f.cliente, ESTANCIA, PLAN);
    expect(f.nombres()).toEqual(["fn_se_va_sin_operarse", "fn_egresar_censo"]);
    expect(f.llamadas[0].args).toEqual({ p_estancia: ESTANCIA, p_motivo: "alta_voluntaria" });
    expect(r.refrescar).toBe(true);
    expect(r.respuesta).toMatchObject({ ok: true, valor: { egresado: true, estado: "egresado" } });
  });

  it("si el egreso falla, reabre el protocolo que cerró y devuelve el mismo error", async () => {
    const f = clienteFalso({ fn_se_va_sin_operarse: CIERRE, fn_egresar_censo: REGLA });
    const r = await egresarCaso(f.cliente, ESTANCIA, PLAN);
    expect(f.nombres()).toEqual([
      "fn_se_va_sin_operarse",
      "fn_egresar_censo",
      "fn_deshacer_sin_operarse",
    ]);
    expect(f.llamadas[2].args).toEqual({ p_estancia: ESTANCIA });
    expect(r).toEqual({
      respuesta: { ok: false, codigo: "regla", error: "Tiene pendientes abiertos." },
      refrescar: true,
    });
  });

  it("si no cerró nada, no hay qué reabrir; y si reabrir falla, el error sigue siendo el de la salida", async () => {
    const nada = clienteFalso({
      fn_se_va_sin_operarse: { data: { cerrados: 0, estado: "listo_para_alta" }, error: null },
      fn_egresar_censo: REGLA,
    });
    await egresarCaso(nada.cliente, ESTANCIA, PLAN);
    expect(nada.nombres()).toEqual(["fn_se_va_sin_operarse", "fn_egresar_censo"]);

    const falla = clienteFalso({
      fn_se_va_sin_operarse: CIERRE,
      fn_cambiar_estado: REGLA,
      fn_deshacer_sin_operarse: {
        data: null,
        error: { code: "P0001", message: "Ya pasó el plazo." },
      },
    });
    const r = await altaDemoradaCaso(falla.cliente, ESTANCIA, "Espera ambulancia", "traslado");
    expect(falla.nombres()).toEqual([
      "fn_se_va_sin_operarse",
      "fn_cambiar_estado",
      "fn_deshacer_sin_operarse",
    ]);
    expect(r.respuesta).toEqual({
      ok: false,
      codigo: "regla",
      error: "Tiene pendientes abiertos.",
    });
  });

  it("si ya estaba egresado al cerrar el protocolo, contesta el egreso: repetido, o quién lo hizo (1359)", async () => {
    const YA = {
      data: null,
      error: { code: "P0001", message: "El paciente ya egresó del censo" },
    };
    const f = clienteFalso({ fn_se_va_sin_operarse: YA, fn_egresar_censo: EGRESO });
    const r = await egresarCaso(f.cliente, ESTANCIA, PLAN);
    expect(f.nombres()).toEqual(["fn_se_va_sin_operarse", "fn_egresar_censo"]);
    expect(r.respuesta.ok).toBe(true);
  });

  it("si otra persona ya lo egresó no se vuelve a leer: el aviso se queda en la hoja (1359)", async () => {
    const error = { code: "P0001", message: "Ya estaba egresado: alta a su casa." };
    const f = clienteFalso({ fn_egresar_censo: { data: null, error } });
    const r = await egresarCaso(f.cliente, ESTANCIA, { tipo: "alta", medio: "propios_medios" });
    expect(r).toEqual({
      respuesta: { ok: false, codigo: "regla", error: error.message },
      refrescar: false,
    });
  });

  it("sin motivo no se cierra nada: solo la salida", async () => {
    const f = clienteFalso({ fn_egresar_censo: EGRESO });
    await egresarCaso(f.cliente, ESTANCIA, { tipo: "alta", medio: "propios_medios" });
    expect(f.nombres()).toEqual(["fn_egresar_censo"]);
  });

  it("la forma se revisa antes que la sesión, y sin sesión no se toca la base", async () => {
    const f = clienteFalso({}, null);
    const forma = await egresarCaso(f.cliente, ESTANCIA, { tipo: "alta" });
    expect(forma).toEqual({
      respuesta: { ok: false, codigo: "dato", error: "Falta cómo se va." },
      refrescar: false,
    });
    const sesion = await egresarCaso(f.cliente, ESTANCIA, PLAN);
    expect(sesion.respuesta).toMatchObject({ ok: false, codigo: "sesion" });
    expect(sesion.refrescar).toBe(false);
    expect(f.llamadas).toEqual([]);
  });

  it("con sesión, avisa a quien llama antes de tocar la base", async () => {
    const f = clienteFalso({ fn_egresar_censo: EGRESO });
    const orden: string[] = [];
    await egresarCaso(
      f.cliente,
      ESTANCIA,
      { tipo: "alta", medio: "propios_medios" },
      { alCapturar: (s) => orden.push(`captura:${s.personalId}:${f.llamadas.length}`) },
    );
    expect(orden).toEqual(["captura:r:0"]);
  });
});

describe("«Deshacer» un egreso (1359)", () => {
  const VUELVE = { data: { id: ESTANCIA, cama: null }, error: null };
  const egreso = "2026-12-01T14:30:00.123456+00:00";

  it("desde el aviso nunca va como de otra persona, aunque se pida", async () => {
    const f = clienteFalso({ fn_deshacer_egreso: VUELVE });
    const r = await deshacerEgresoCaso(f.cliente, ESTANCIA, {
      egreso,
      desde: "aviso",
      deOtraPersona: true,
    });
    expect(f.llamadas[0].args).toEqual({
      p_estancia: ESTANCIA,
      p_motivo: "Deshecho desde el aviso del egreso",
      p_egreso: egreso,
      p_de_otra_persona: false,
    });
    expect(r.respuesta).toEqual({ ok: true, valor: { cama: null } });
  });

  it("desde «Egresos de hoy», confirmado; sin motivo inventado y con el egreso que se vio", async () => {
    const f = clienteFalso({ fn_deshacer_egreso: VUELVE });
    await deshacerEgresoCaso(f.cliente, ESTANCIA, {
      egreso,
      desde: "egresos_de_hoy",
      deOtraPersona: true,
    });
    expect(f.llamadas[0].args).toEqual({
      p_estancia: ESTANCIA,
      p_egreso: egreso,
      p_de_otra_persona: true,
    });
    const nada = await deshacerEgresoCaso(f.cliente, ESTANCIA, {
      egreso: null,
      desde: "egresos_de_hoy",
    });
    expect(nada.respuesta.ok).toBe(false);
    expect(f.llamadas).toHaveLength(1);
  });
});

describe("cambio de cama con lo que se veía (1431)", () => {
  const visto = congelar({ cama: { cama: "101", ajena: false } });
  const clave = ESTANCIA;

  it("manda la cama, la que se veía y la clave en un solo viaje", async () => {
    const f = clienteFalso({
      fn_cambiar_cama: { data: { cama: "102", cambio: true }, error: null },
    });
    const r = await cambiarCamaCaso(f.cliente, ESTANCIA, { cama: "102", visto, clave });
    expect(f.llamadas).toEqual([
      {
        nombre: "fn_cambiar_cama",
        args: {
          p_estancia: ESTANCIA,
          p_cama: "102",
          p_de_otro_servicio: false,
          p_visto: { cama: { cama: "101", ajena: false } },
          p_clave: clave,
        },
      },
    ]);
    expect(r.respuesta).toEqual({ ok: true, valor: { cama: "102", cambio: true } });
  });

  it("si otra persona la cambió, la pantalla recibe qué hay, quién y cuándo", async () => {
    const f = clienteFalso({
      fn_cambiar_cama: {
        data: null,
        error: {
          code: "PT409",
          message: "Alguien lo cambió",
          hint: "dato_cambio",
          details: JSON.stringify({
            datos: [
              {
                dato: "cama",
                ahora: { cama: "102", ajena: false },
                por: { nombre: "Beto Ficticio", tipo: "residente", grado: "R3", tu: false },
                en: "2026-12-26T12:00:00Z",
              },
            ],
          }),
        },
      },
    });
    const r = await cambiarCamaCaso(f.cliente, ESTANCIA, { cama: "103", visto, clave });
    expect(r.refrescar).toBe(true);
    expect(r.respuesta).toMatchObject({
      ok: false,
      codigo: "regla",
      choque: { tipo: "cambio", datos: [{ dato: "cama", por: { nombre: "Beto Ficticio" } }] },
    });
  });

  it("sin lo visto no se guarda", async () => {
    const f = clienteFalso({});
    const r = await cambiarCamaCaso(f.cliente, ESTANCIA, {
      cama: "102",
      visto: null as never,
      clave,
    });
    expect(r.respuesta).toMatchObject({ ok: false, codigo: "dato" });
    expect(f.nombres()).toEqual([]);
  });
});
