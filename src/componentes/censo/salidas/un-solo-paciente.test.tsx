/**
 * Las pantallas de un paciente leen solo a ese paciente; «cama» lee el censo entero. Se recorre lo que arma el servidor
 * hasta la lectura; con un paciente que no está, todas dicen lo mismo que antes.
 */
import { isValidElement, type ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const ID = "0190aaaa-0000-7000-8000-000000000001";
const leerCensoDelDia = vi.hoisted(() => vi.fn());
const cliente = vi.hoisted(() => ({}));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/datos/censo", async (original) => ({
  ...(await original<object>()),
  leerCensoDelDia,
}));
vi.mock("@/lib/datos/censo/exigir-captura", async (original) => ({
  ...(await original<object>()),
  exigirCaptura: async () => ({ cliente, captura: { personalId: "p" } }),
}));
vi.mock("@/lib/datos/censo/vigente", async (original) => ({
  ...(await original<object>()),
  leerVigente: async () => null,
}));
vi.mock("@/app/(personal)/_piso/datos", () => ({ leerQuien: async () => ({ esJefe: true }) }));

import Protocolo from "@/app/(personal)/censo/[estancia]/protocolo/page";
import SinProtocolo from "@/app/(personal)/censo/[estancia]/sin-protocolo/page";
import Listo from "@/app/(personal)/censo/ingresar/listo/page";
import { leerEgresoSobreLaFicha } from "@/lib/datos/censo/egreso";
import { PaginaSalida, type ClaveSalida } from "./PaginaSalida";

/** Llama a los componentes de servidor y devuelve los títulos de lo que quedó. */
async function recorrer(nodo: ReactNode): Promise<string[]> {
  if (Array.isArray(nodo)) return (await Promise.all(nodo.map(recorrer))).flat();
  if (!isValidElement<{ children?: ReactNode; titulo?: string }>(nodo)) return [];
  const { type, props } = nodo;
  if (typeof type === "function") {
    const esDeServidor =
      type.constructor.name === "AsyncFunction" || type.name === "NoEstaEnElCenso";
    if (esDeServidor) return recorrer(await (type as (p: unknown) => Promise<ReactNode>)(props));
  }
  return [...(props.titulo ? [props.titulo] : []), ...(await recorrer(props.children))];
}

const params = Promise.resolve({ estancia: ID });
const searchParams = Promise.resolve({});

beforeEach(() => {
  leerCensoDelDia.mockReset().mockResolvedValue({
    pacientes: [],
    config: {},
    configLabs: {},
    servicio: null,
    generadoEn: "2026-01-01T12:00:00Z",
    zonaHoraria: "America/Mexico_City",
  });
});

const soloA = [cliente, expect.any(Date), { estancias: [ID] }];

describe("cada pantalla de un paciente pide solo a su paciente", () => {
  const EMBUDOS: ClaveSalida[] = [
    "salida",
    "egreso",
    "alta-demorada",
    "estado",
    "actualizar",
    "grave",
    "tercer-nivel",
    "otro-servicio",
    "regresa",
    "requiere-cirugia",
    "iniciar-protocolo",
    "programar",
    "fuera",
    "regreso",
    "valoracion",
  ];
  it.each(EMBUDOS)("%s", async (embudo) => {
    const titulos = await recorrer(PaginaSalida({ embudo, params }));
    expect(leerCensoDelDia.mock.calls).toEqual([soloA]);
    expect(titulos).toContain("No está en el censo");
  });

  it("cama: el censo entero, para saber quién la comparte y cuáles están apartadas", async () => {
    const titulos = await recorrer(PaginaSalida({ embudo: "cama", params }));
    expect(leerCensoDelDia.mock.calls).toEqual([[cliente]]);
    expect(titulos).toContain("No está en el censo");
  });

  it("protocolo, programar sin protocolo e ingreso listo", async () => {
    await recorrer(Protocolo({ params, searchParams } as Parameters<typeof Protocolo>[0]));
    await recorrer(SinProtocolo({ params } as Parameters<typeof SinProtocolo>[0]));
    await recorrer(Listo({ searchParams: Promise.resolve({ e: ID }) } as never));
    expect(leerCensoDelDia.mock.calls).toEqual([soloA, soloA, soloA]);
  });

  it("el egreso sobre la ficha", async () => {
    const pedido = { tipoInicial: null, servicioInicial: null, yaSeFue: false };
    const r = await leerEgresoSobreLaFicha(cliente as never, ID, null, pedido as never);
    expect(r).toBeNull();
    expect(leerCensoDelDia.mock.calls).toEqual([soloA]);
  });
});
