import { describe, expect, it } from "vitest";
import type { PendienteAbierto } from "./fila";
import type { RenglonHistorial } from "./historial";
import type { Adjunto, FotosDePendiente } from "./laboratorios";
import { imagenesDelOperado, resumenImagenes } from "./imagenes-del-operado";
import { esPiezaDelProtocolo, protocoloPendiente } from "./siguiente-paso";

const abierto = (
  id: string,
  tipo: "rx_lesion" | "rx_control" | "ecg",
  o: Partial<PendienteAbierto> = {},
) =>
  ({
    id,
    tipo,
    descripcion: null,
    creado_en: "2026-12-20T10:00:00Z",
    datos: {},
    ...o,
  }) as unknown as PendienteAbierto;
const hecho = (id: string, tipo: "rx_lesion" | "rx_control", o: Partial<RenglonHistorial> = {}) =>
  ({
    id,
    tipo,
    descripcion: null,
    estado: "resuelto",
    cierre_decision: "hecho",
    creado_en: "2026-12-20T10:00:00Z",
    fotos: [],
    ...o,
  }) as unknown as RenglonHistorial;
const foto = (id: string, anulado = false) =>
  ({ id, anulado_en: anulado ? "2026-12-21T10:00:00Z" : null }) as unknown as Adjunto;
const fotosDe = (pendiente_id: string, ...fotos: Adjunto[]) =>
  ({ pendiente_id, tipo: "rx_control", fotos }) as unknown as FotosDePendiente;
const armar = (o: Partial<Parameters<typeof imagenesDelOperado>[0]>) =>
  imagenesDelOperado({ operado: true, pendientes: [], historial: [], fotos: [], ...o });

describe("las dos imágenes del operado (Ángel, 25 dic)", () => {
  it("sin operar no hay renglones: la lesión es del protocolo y el estudio pedido, un pendiente más", () => {
    const pendientes = [abierto("l", "rx_lesion"), abierto("e", "rx_control")];
    expect(armar({ operado: false, pendientes })).toBeNull();
    expect(esPiezaDelProtocolo("rx_lesion", false)).toBe(true);
  });

  it("operado: siempre dos, aunque nadie las haya pedido, y la lesión sale del protocolo", () => {
    const i = armar({})!;
    expect(i.lesion).toMatchObject({ tipo: "rx_lesion", abierto: null, hecho: null });
    expect(i.control).toMatchObject({ tipo: "rx_control", abierto: null, hecho: null });
    expect(i.ids.size).toBe(0);
    expect(esPiezaDelProtocolo("rx_lesion", true)).toBe(false);
    expect(esPiezaDelProtocolo("ecg", true)).toBe(true);
    // El que llegó operado sin cirugía registrada ya no «se va sin operarse» por su radiografía.
    expect(
      protocoloPendiente({ cirugia: null, operado: true, pendientes: [{ tipo: "rx_lesion" }] }),
    ).toBe(false);
  });

  it("de consulta externa sin cirugía ligada: basta su control de resultado", () => {
    const i = armar({
      operado: false,
      pendientes: [abierto("c", "rx_control", { datos: { resultado: true } })],
    })!;
    expect(i.lesion).not.toBeNull();
    expect(i.control.abierto?.id).toBe("c");
  });

  it("la lectura que ya la trae contestada es la más nueva: lo que se manda es lo que se ve", () => {
    // Se guardó la foto y el historial llegó antes que el censo, que aún la trae abierta.
    const i = armar({
      pendientes: [abierto("c", "rx_control", { datos: { cirugia_id: "x" } })],
      historial: [hecho("c", "rx_control", { momento: "resultado" })],
      fotos: [fotosDe("c", foto("f"))],
    })!;
    expect(i.control.abierto).toBeNull();
    expect(i.control.hecho).toMatchObject({ id: "c", estado: "resuelto" });
    expect(i.control.fotos).toHaveLength(1);
    expect(i.ids.has("c")).toBe(true);
  });

  it("manda el control de la cirugía; el que se pidió aparte sigue en su lista", () => {
    const i = armar({
      pendientes: [
        abierto("tac", "rx_control", {
          descripcion: "TAC de tobillo",
          creado_en: "2026-12-22T10:00:00Z",
        }),
        abierto("c", "rx_control", { datos: { cirugia_id: "x" } }),
      ],
    })!;
    expect(i.control.abierto?.id).toBe("c");
    expect(i.ids.has("tac")).toBe(false);
  });

  it("reintervenido: manda el de la última cirugía", () => {
    const i = armar({
      historial: [hecho("v", "rx_control", { momento: "resultado" })],
      pendientes: [
        abierto("n", "rx_control", {
          datos: { cirugia_id: "y" },
          creado_en: "2026-12-23T10:00:00Z",
        }),
      ],
    })!;
    expect(i.control.abierto?.id).toBe("n");
    expect(i.ids.has("v")).toBe(false);
  });

  it("con «No aplica» no se enseñan fotos; las anuladas nunca", () => {
    const fotos = [fotosDe("c", foto("a"), foto("b", true))];
    const con = armar({ historial: [hecho("c", "rx_control")], fotos })!;
    expect(con.control.fotos.map((f) => f.id)).toEqual(["a"]);
    const no = armar({
      historial: [
        hecho("c", "rx_control", {
          estado: "cancelado",
          cierre_decision: "no_aplica",
          fotos: [foto("a")],
        }),
      ],
      fotos,
    })!;
    expect(no.control.noAplica).toBe(true);
    expect(no.control.fotos).toEqual([]);
  });

  it("el encabezado nombra lo que falta, también lo que nadie ha contestado", () => {
    const l = abierto("l", "rx_lesion");
    const c = abierto("c", "rx_control", { datos: { cirugia_id: "x" } });
    const las2 = "Faltan las fotos de la lesión y de control";
    expect(resumenImagenes(armar({ pendientes: [l, c] })!)).toBe(las2);
    // Recién operado: el control ya nació y la lesión no tiene pendiente.
    expect(resumenImagenes(armar({ pendientes: [c] })!)).toBe(las2);
    expect(resumenImagenes(armar({})!)).toBe(las2);
    const lesion = hecho("l", "rx_lesion");
    expect(resumenImagenes(armar({ historial: [lesion] })!)).toBe("Falta la foto de control");
    const no = hecho("c", "rx_control", { estado: "cancelado", cierre_decision: "no_aplica" });
    expect(resumenImagenes(armar({ historial: [no] })!)).toBe("Falta la foto de la lesión");
    expect(resumenImagenes(armar({ historial: [lesion, no] })!)).toBe("Completo");
  });
});
