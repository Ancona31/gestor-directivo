import { describe, expect, it } from "vitest";
import type { ClienteSupabase } from "@/lib/datos/cookies";
import type { FaltaIngreso, RespuestaIngreso } from "@/lib/dominio/censo";
import { filaPrueba } from "@/lib/dominio/censo/fixtura.test-util";
import { leerCensoDelDia, leerEntregaDeGuardia } from "./lectura";
import {
  completarDatoDelIngreso,
  leerEstanciaPorCompletar,
  leerIngresosPorCompletar,
} from "./por-completar";

type Respuesta = {
  data?: unknown;
  error?: { code: string; message: string; hint?: string; details?: string };
};
const MEDICO = "00000000-0000-4000-8000-000000000001";
const DX = { cie10: "S52.3", texto: "Fractura en tres partes" };

/** Cliente falso: `rpc` responde por nombre; `tratante` es el que hay ahora en la estancia. */
function clienteFalso(
  rpc: (nombre: string, args: Record<string, unknown>) => Respuesta | undefined,
  tratante: string | null = null,
) {
  const llamadas: { nombre: string; args: Record<string, unknown> }[] = [];
  const tabla = (nombre: string) => {
    const fila =
      nombre === "estancias"
        ? { medico_tratante_id: tratante ? MEDICO : null }
        : { nombre_completo: tratante };
    const q = {
      select: () => q,
      eq: () => q,
      maybeSingle: async () => ({ data: fila, error: null }),
    };
    return q;
  };
  const cliente = {
    schema: () => ({
      rpc: async (nombre: string, args: Record<string, unknown> = {}) => {
        llamadas.push({ nombre, args });
        const r = rpc(nombre, args) ?? {};
        return { data: r.data ?? null, error: r.error ?? null };
      },
    }),
    from: tabla,
  } as unknown as ClienteSupabase;
  return { cliente, llamadas };
}

const lectura = (faltan: FaltaIngreso[], version = 7, diagnostico = DX): Respuesta => ({
  data: {
    por_completar: [{ estancia_id: "e-1", version, faltan, diagnostico }],
    sin_ingresar: [],
  },
});
const conFalta = (
  faltan: FaltaIngreso[],
  otras: Record<string, Respuesta> = {},
  tratante?: string,
) => clienteFalso((n) => (n === "ingresos_por_completar" ? lectura(faltan) : otras[n]), tratante);

describe("la lectura nunca tira el censo", () => {
  it("si no existe, falla o truena: nadie por completar", async () => {
    for (const code of ["PGRST202", "42501", "XX000"]) {
      const { cliente } = clienteFalso(() => ({ error: { code, message: "no" } }));
      expect((await leerIngresosPorCompletar(cliente)).size).toBe(0);
    }
    const roto = {
      schema: () => {
        throw new Error("sin red");
      },
    } as unknown as ClienteSupabase;
    expect((await leerIngresosPorCompletar(roto)).size).toBe(0);
  });

  it("el censo y la entrega llevan lo mismo, y sin la lectura se ven como siempre", async () => {
    const fila = filaPrueba({ estado: "en_evolucion" });
    const leer = (porCompletar: Respuesta) =>
      clienteFalso((n) => {
        if (n === "ingresos_por_completar") return porCompletar;
        if (n === "censo_del_dia")
          return {
            data: {
              fecha_bitacora: "2026-11-29",
              desde: "2026-11-29T13:00:00Z",
              hasta: "2026-11-30T13:00:00Z",
              generado_en: "2026-11-29T18:00:00Z",
              servicio: null,
              config: {},
              ocupacion: null,
              contadores_base: { ingresos: 0, egresos: 0, cirugias_realizadas: 0 },
              pacientes: [fila],
              egresos_del_dia: [],
              cirugias_dia_previo: [],
            },
          };
        if (n === "entrega_de_guardia")
          return { data: { secciones: [{ clave: "ingresos", titulo: "x", pacientes: [fila] }] } };
        return { error: { code: "PGRST202", message: "no" } };
      }).cliente;
    const con = leer(lectura(["lado", "tratante"]));
    const censo = await leerCensoDelDia(con, new Date("2026-11-29T18:00:00Z"));
    expect(censo.pacientes[0].faltan_ingreso).toEqual(["lado", "tratante"]);
    // El paso del día no cambia: el botón azul lo decide `pasoDeLaTarjeta`.
    expect(censo.pacientes[0].siguientePaso.accion).toBe("actualizar_hoy");
    const entrega = await leerEntregaDeGuardia(con);
    expect(entrega.secciones[0].pacientes[0].faltan_ingreso).toEqual(["lado", "tratante"]);

    const sin = leer({ error: { code: "PGRST202", message: "no existe" } });
    const siempre = await leerCensoDelDia(sin, new Date("2026-11-29T18:00:00Z"));
    expect(siempre.pacientes[0].faltan_ingreso).toBeUndefined();
  });
});

describe("guardar cada dato", () => {
  const lado: RespuestaIngreso = { dato: "lado", lado: "derecho", visto: DX };

  it("lado: mismo código y texto, el lado siempre explícito y la versión recién leída", async () => {
    const { cliente, llamadas } = conFalta(["lado", "tratante"], {
      fn_corregir_diagnostico: { data: { cambio: true, version: 8 } },
    });
    expect(await completarDatoDelIngreso(cliente, "e-1", lado)).toEqual({
      guardado: true,
      aviso: null,
      faltan: ["tratante"],
    });
    expect(llamadas.map((l) => l.nombre)).toEqual([
      "ingresos_por_completar",
      "fn_corregir_diagnostico",
    ]);
    expect(llamadas[1].args).toEqual({
      p_estancia: "e-1",
      p_diagnostico_cie10: "S52.3",
      p_complemento: "Fractura en tres partes",
      p_lado: "derecho",
      p_version: 7,
    });
  });

  it("lado: «No aplica» también viaja explícito", async () => {
    const { cliente, llamadas } = conFalta(["lado"], { fn_corregir_diagnostico: { data: {} } });
    await completarDatoDelIngreso(cliente, "e-1", { ...lado, lado: "no_aplica" });
    expect(llamadas[1].args.p_lado).toBe("no_aplica");
  });

  it("lado: si el diagnóstico cambió o dice otro lado, no guarda", async () => {
    const { cliente, llamadas } = conFalta(["lado"]);
    await expect(
      completarDatoDelIngreso(cliente, "e-1", { ...lado, visto: { ...DX, texto: "Otro" } }),
    ).rejects.toMatchObject({ codigo: "conflicto_version" });
    const dicho = { cie10: "M16.1", texto: "Coxartrosis derecha" };
    const otro = clienteFalso(() => lectura(["lado"], 1, dicho));
    await expect(
      completarDatoDelIngreso(otro.cliente, "e-1", {
        dato: "lado",
        lado: "izquierdo",
        visto: dicho,
      }),
    ).rejects.toMatchObject({ codigo: "regla" });
    expect([...llamadas, ...otro.llamadas].map((l) => l.nombre)).toEqual([
      "ingresos_por_completar",
      "ingresos_por_completar",
    ]);
  });

  it("antecedentes: «ninguna» es la lista vacía", async () => {
    const { cliente, llamadas } = conFalta(["cronicas", "alergias"], {
      fn_contestar_antecedente: { data: { pendiente_id: "x", nota: "Sin enfermedades crónicas" } },
    });
    const r = await completarDatoDelIngreso(cliente, "e-1", { dato: "cronicas", respuesta: [] });
    expect(r.faltan).toEqual(["alergias"]);
    expect(llamadas[1].args).toEqual({
      p_estancia: "e-1",
      p_pregunta: "cronicas",
      p_respuesta: [],
      // Va con lo que se veía («Sin preguntar»): la base suma y no borra lo que otra persona anotó en medio (1338).
      p_visto: { cronicas: null },
      p_ninguna: true,
      // Y con clave: el «Deshacer» de otra persona ve que aquí también se contestó.
      p_clave: expect.stringMatching(/^[0-9a-f-]{36}$/),
    });
  });

  it("antecedentes: si otra persona anotó algo en medio, no se borra y se dice qué hay", async () => {
    const { cliente } = conFalta(["alergias"], {
      fn_contestar_antecedente: {
        error: {
          code: "PT409",
          message: "Ya hay algo anotado. Revísalo antes de quitarlo",
          hint: "confirmar_quitar",
          details: JSON.stringify({
            datos: [{ dato: "alergias", ahora: ["Penicilina"], por: null, en: null }],
          }),
        },
      },
    });
    const r = await completarDatoDelIngreso(cliente, "e-1", { dato: "alergias", respuesta: [] });
    expect(r.guardado).toBe(false);
    expect(r.aviso).toBe("Ya tiene anotado: Penicilina. Si no es así, cámbialo en su ficha.");
  });

  it("alergias que ya están en la ficha: no se borran por este camino", async () => {
    const { cliente, llamadas } = conFalta(["lado"]);
    expect(
      await completarDatoDelIngreso(cliente, "e-1", { dato: "alergias", respuesta: [] }),
    ).toEqual({
      guardado: false,
      aviso: "Alguien más ya lo contestó. No se cambió nada.",
      faltan: ["lado"],
    });
    expect(llamadas.map((l) => l.nombre)).toEqual(["ingresos_por_completar"]);
  });

  it("imagen: prepara el pendiente de la lesión y lo decide con su motivo", async () => {
    const { cliente, llamadas } = conFalta(["imagen"], {
      fn_preparar_estudio_de_imagen: { data: { pendiente_id: "p-rx", estado: "abierto" } },
      fn_cerrar_estudio_de_imagen: { data: { pendiente_id: "p-rx", estado: "abierto" } },
    });
    const r = await completarDatoDelIngreso(cliente, "e-1", {
      dato: "imagen",
      decision: "sin_estudio",
      motivo: "tomando",
    });
    expect(r.faltan).toEqual([]);
    expect(llamadas.slice(1)).toEqual([
      {
        nombre: "fn_preparar_estudio_de_imagen",
        args: { p_tipo: "rx_lesion", p_estancia: "e-1" },
      },
      {
        nombre: "fn_cerrar_estudio_de_imagen",
        args: { p_pendiente: "p-rx", p_decision: "sin_estudio", p_motivo: "tomando" },
      },
    ]);
  });

  describe("tratante", () => {
    const elegir: RespuestaIngreso = { dato: "tratante", medicoId: MEDICO };

    it("vacío: queda el elegido", async () => {
      const { cliente, llamadas } = conFalta(["tratante"], {
        fn_reasignar_medico_tratante: { data: {} },
      });
      expect((await completarDatoDelIngreso(cliente, "e-1", elegir)).guardado).toBe(true);
      expect(llamadas[1].args).toEqual({ p_estancia: "e-1", p_medico: MEDICO });
    });

    it("ya puesto (tampoco el jefe lo pisa desde aquí): dice quién quedó", async () => {
      const { cliente, llamadas } = conFalta(["lado"], {}, "Dra. Prueba Dos");
      expect(await completarDatoDelIngreso(cliente, "e-1", elegir)).toEqual({
        guardado: false,
        aviso: "Alguien más ya eligió al médico tratante: quedó Dra. Prueba Dos.",
        faltan: ["lado"],
      });
      expect(llamadas.map((l) => l.nombre)).toEqual(["ingresos_por_completar"]);
    });

    it("dos a la vez: la base rechaza al segundo y se dice quién quedó", async () => {
      const rechazo = {
        fn_reasignar_medico_tratante: {
          error: {
            code: "P0001",
            message: "Ya tiene médico tratante: solo el jefe puede cambiarlo",
          },
        },
      };
      const { cliente } = conFalta(["tratante"], rechazo, "Dra. Prueba Dos");
      expect(await completarDatoDelIngreso(cliente, "e-1", elegir)).toEqual({
        guardado: false,
        aviso: "Alguien más ya eligió al médico tratante: quedó Dra. Prueba Dos.",
        faltan: [],
      });
      // Si sigue vacío, el error es otro y se dice tal cual.
      const otro = conFalta(["tratante"], {
        fn_reasignar_medico_tratante: { error: { code: "22023", message: "Médico inactivo" } },
      });
      await expect(completarDatoDelIngreso(otro.cliente, "e-1", elegir)).rejects.toMatchObject({
        message: "Médico inactivo",
      });
    });
  });
});

describe("la hoja lee una sola estancia", () => {
  const fila = filaPrueba({ estancia_id: "e-1" });
  /** `activa`: lo que la sesión ve de esa estancia sin egreso. */
  const leer = async (activa: boolean, filas: Respuesta) => {
    const llamadas: { nombre: string; args: unknown }[] = [];
    const q = {
      select: () => q,
      eq: () => q,
      is: () => q,
      maybeSingle: async () => ({ data: activa ? { id: "e-1" } : null, error: null }),
    };
    const cliente = {
      schema: () => ({
        rpc: async (nombre: string, args: unknown) => {
          llamadas.push({ nombre, args });
          const r = nombre === "censo_filas" ? filas : lectura(["lado"]);
          return { data: r.data ?? null, error: r.error ?? null };
        },
      }),
      from: () => q,
    } as unknown as ClienteSupabase;
    return { r: await leerEstanciaPorCompletar(cliente, "e-1"), llamadas };
  };

  it("su renglón con lo que le falta, sin leer el censo", async () => {
    const { r, llamadas } = await leer(true, { data: [{ estancia_id: "e-1", fila }] });
    expect(r).toMatchObject({ estancia_id: "e-1", faltan_ingreso: ["lado"] });
    expect(llamadas.map((x) => x.nombre)).toEqual(["censo_filas", "ingresos_por_completar"]);
    expect(llamadas[0].args).toEqual({ p_estancias: ["e-1"] });
  });

  it("egresada o de otro servicio: no está; si la lectura falla, se dice", async () => {
    expect((await leer(false, { data: [{ estancia_id: "e-1", fila }] })).r).toBeNull();
    expect((await leer(false, { data: [] })).r).toBeNull();
    await expect(leer(true, { error: { code: "XX000", message: "no" } })).rejects.toThrow();
  });
});
