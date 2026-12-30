import { describe, expect, it } from "vitest";
import type { ClienteSupabase } from "@/lib/datos/cookies";
import { loQueSeCancela } from "@/lib/dominio/censo/egreso-con-cirugia";
import {
  loQueConserva,
  plazoDelRegistro,
  textosDelRegistro,
} from "@/lib/dominio/censo/registro-por-error";
import { anularIngresoReciente } from "./ingreso-completo";
import {
  anularIngreso,
  deshacerRegistro,
  leerCirugiasDelRegistro,
  retirarDelCenso,
} from "./registro-por-error";

const ESTANCIA = "11111111-1111-4111-8111-111111111111";
const CIRUGIA = "33333333-3333-4333-8333-333333333333";
const REGISTRO = "2026-12-27T18:00:00.123456+00:00";
type Contesta = { data?: unknown; error?: object };

function clienteFalso(respuestas: Record<string, Contesta>) {
  const llamadas: [string, unknown][] = [];
  const cliente = {
    schema: () => ({
      rpc: async (nombre: string, args: unknown) => {
        llamadas.push([nombre, args]);
        return { data: null, error: null, ...respuestas[nombre] };
      },
    }),
  } as unknown as ClienteSupabase;
  return { cliente, llamadas };
}

const LUGAR = { sala: "Sala 2", fecha: "2027-01-04", hora: "08:00" };
const VISTA = { id: CIRUGIA, ...LUGAR };
const ABIERTA = {
  cirugia_id: CIRUGIA,
  que: "Placa de tobillo",
  ...LUGAR,
  es_hoy: false,
  por_cerrar: false,
  material: { que: "Placa", confirmado: true },
};
const CAMBIO = { code: "P0001", message: "Su cirugía programada cambió.", hint: "cirugia_cambio" };

describe("retirar por error y anular el ingreso (1497)", () => {
  it("retirar manda el motivo y lo que se veía, y contesta qué se canceló", async () => {
    const f = clienteFalso({
      fn_retirar_del_censo: {
        data: {
          registro: REGISTRO,
          quirofano: {
            quitadas: [{ que: "Placa de tobillo", ...LUGAR, material: null }],
            separadas: [{ cirugia_id: CIRUGIA, que: "Clavo", fecha: LUGAR.fecha }],
          },
        },
      },
    });
    const r = await retirarDelCenso(f.cliente, ESTANCIA, "  Se capturó dos veces ", [
      { ...VISTA, material: { que: "Placa", confirmado: true } },
    ]);
    expect(f.llamadas).toEqual([
      [
        "fn_retirar_del_censo",
        {
          p_estancia: ESTANCIA,
          p_motivo: "Se capturó dos veces",
          p_cirugia: {
            vistas: [
              { cirugia_id: CIRUGIA, ...LUGAR, material: { que: "Placa", confirmado: true } },
            ],
          },
        },
      ],
    ]);
    expect(r).toEqual({
      hecho: true,
      registro: REGISTRO,
      quitadas: [{ que: "Placa de tobillo", ...LUGAR, material: null }],
      separadas: [{ que: "Clavo", fecha: LUGAR.fecha }],
      seDeshace: true,
      minutos: null,
    });
  });

  it("si se cancelaría una que no se veía, no guarda y contesta cuáles son", async () => {
    const f = clienteFalso({
      fn_anular_ingreso: { error: CAMBIO },
      cirugias_para_retirar: {
        data: { cirugias: [ABIERTA], separadas: [{ que: "Clavo", fecha: null }] },
      },
    });
    const r = await anularIngreso(f.cliente, ESTANCIA);
    expect(f.llamadas).toEqual([
      ["fn_anular_ingreso", expect.objectContaining({ p_cirugia: { vistas: [] } })],
      ["cirugias_para_retirar", { p_estancia: ESTANCIA }],
    ]);
    expect(r).toEqual({
      hecho: false,
      cirugias: [
        {
          id: CIRUGIA,
          que: "Placa de tobillo",
          ...LUGAR,
          esHoy: false,
          porCerrar: false,
          material: { que: "Placa", confirmado: true },
        },
      ],
      separadas: [{ que: "Clavo", fecha: null }],
    });
  });

  it("quien anuló lo deshace solo si la base lo dice; repetido, no afirma qué se quitó", async () => {
    const dice = async (data: object) =>
      anularIngreso(clienteFalso({ fn_anular_ingreso: { data } }).cliente, ESTANCIA);
    expect(
      await dice({ registro: REGISTRO, quirofano: null, se_deshace: true, deshacer_min: 15 }),
    ).toMatchObject({ seDeshace: true, minutos: 15, quitadas: null });
    expect(await dice({ registro: REGISTRO, se_deshace: false })).toMatchObject({
      seDeshace: false,
      minutos: null,
    });
  });

  it("sin motivo, sin paciente o sin saber cuál registro, no llega a la base", async () => {
    const f = clienteFalso({});
    await expect(retirarDelCenso(f.cliente, ESTANCIA, "  ")).rejects.toThrow("Escribe el motivo.");
    await expect(retirarDelCenso(f.cliente, "x", "Duplicado")).rejects.toThrow("paciente");
    await expect(leerCirugiasDelRegistro(f.cliente, "x")).rejects.toThrow("paciente");
    await expect(deshacerRegistro(f.cliente, ESTANCIA, null)).rejects.toThrow("Jefatura");
    await expect(deshacerRegistro(f.cliente, ESTANCIA, "ayer")).rejects.toThrow("Jefatura");
    expect(f.llamadas).toEqual([]);
  });

  it("lo que rechaza la base llega con sus palabras", async () => {
    const error = { code: "P0001", message: "El paciente ya egresó" };
    const f = clienteFalso({ fn_retirar_del_censo: { error }, fn_anular_ingreso: { error } });
    await expect(retirarDelCenso(f.cliente, ESTANCIA, "Duplicado")).rejects.toThrow(error.message);
    expect(await anularIngresoReciente(f.cliente, ESTANCIA)).toMatchObject({
      ok: false,
      error: error.message,
    });
  });

  it("deshacer manda cuál registro se vio y dice la cama y qué pasó con su cirugía", async () => {
    const f = clienteFalso({
      fn_deshacer_registro_error: {
        data: {
          cama: "341",
          quirofano: {
            cirugias: [
              {
                que: "Placa",
                ...LUGAR,
                resultado: "por_programar",
                motivo: "ocupado",
                texto: "Ya",
              },
            ],
          },
        },
      },
    });
    const r = await deshacerRegistro(f.cliente, ESTANCIA, REGISTRO);
    expect(f.llamadas).toEqual([
      ["fn_deshacer_registro_error", { p_estancia: ESTANCIA, p_registro: REGISTRO }],
    ]);
    expect(r).toMatchObject({
      cama: "341",
      cirugias: [{ resultado: "por_programar", motivo: "ocupado" }],
    });
  });

  it("la de consulta externa: qué conserva; la urgencia, sin lugar, no se dice «por programar»", async () => {
    expect(loQueConserva([])).toBeNull();
    expect(loQueConserva([{ que: "Clavo", fecha: LUGAR.fecha }])).toBe(
      "Su cirugía del lunes 4 de enero viene de consulta externa: conserva su fecha, su sala y su material.",
    );
    expect(loQueConserva([{ que: "Clavo", fecha: null }])).toBe(
      "Clavo viene de consulta externa: no se cancela.",
    );
    const urgencia = { ...ABIERTA, sala: null, fecha: null, hora: null, urgencia: true };
    const f = clienteFalso({ cirugias_para_retirar: { data: { cirugias: [urgencia] } } });
    const { cirugias } = await leerCirugiasDelRegistro(f.cliente, ESTANCIA);
    expect(loQueSeCancela(cirugias)[0]?.detalle).toBe("De urgencia: sale de la guardia");
  });

  it("los textos de la tarjeta y el plazo de quien lo quitó", () => {
    expect(textosDelRegistro("retirar").boton).toBe("Retirar y cancelar cirugía");
    expect(textosDelRegistro("anular", true).boton).toBe("Anular ingreso y cancelar cirugías");
    expect(plazoDelRegistro(true, 15)).toContain("Jefatura");
    expect(plazoDelRegistro(false, 15)).toBe(
      "Lo puedes deshacer durante 15 minutos; después, solo el jefe.",
    );
  });
});
