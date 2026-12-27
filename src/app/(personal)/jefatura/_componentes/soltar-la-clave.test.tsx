/**
 * Se perdió la respuesta, otra persona retiró lo que se guardó y al repetir la base dice que ya cambió, sin un dato que
 * enseñar (`viejo`). El error se dice; volver a tocar es otro guardado, con otra clave. Con cualquier otro error, la misma.
 */
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { m, guardado } = vi.hoisted(() => {
  const m = {
    claves: [] as string[],
    contesta: null as unknown,
    terminar: null as ((r: Record<string, unknown>) => Promise<void>) | null,
  };
  /** La clave va al final: sola o en {visto, clave}. */
  const guardado = (...args: unknown[]) => {
    const x = args.at(-1);
    m.claves.push(typeof x === "string" ? x : (x as { clave: string }).clave);
    return Promise.resolve(m.contesta);
  };
  return { m, guardado };
});
vi.mock("../acciones", () => ({
  guardarDias: guardado,
  nombrarSuplente: guardado,
  altaMedicoBase: guardado,
  altaResidente: guardado,
}));
vi.mock("./useTarjetaDeChoque", () => ({
  loPusisteALas: () => "",
  useTarjetaDeChoque: () => ({ abrir: () => {}, tarjeta: null }),
}));
vi.mock("@/componentes/ui", async (original) => ({
  ...(await original<object>()),
  useNavegar: () => () => {},
  Embudo: (p: { alTerminar: (r: Record<string, unknown>) => Promise<void> }) => {
    m.terminar = p.alTerminar;
    return null;
  },
}));

import { ProveedorReloj } from "@/componentes/RelojDelHospital";
import { ZonaDeLaUnidad } from "@/componentes/ui";
import type { PersonaFicha } from "../datos";
import { useChoqueDeCambios } from "./useChoqueDeCambios";
import { useGuardadosDePersona } from "./useGuardadosDePersona";

const persona = {
  id: "p1",
  nombre: "Ana Ficticia",
  dias: { quirofano: [1], consulta: [] },
  suplencias: [],
} as unknown as PersonaFicha;

/** Lo que en la app ponen el layout y la página: la zona y el reloj de la unidad. */
const pintar = (hijo: ReactNode) =>
  renderToStaticMarkup(
    <ZonaDeLaUnidad zona="America/Mexico_City">
      <ProveedorReloj instante="2026-12-10T18:00:00.000Z" zona="America/Mexico_City">
        {hijo}
      </ProveedorReloj>
    </ZonaDeLaUnidad>,
  );

/** Un gancho, fuera de pantalla. */
function usar<T>(gancho: () => T): T {
  let g!: T;
  function Prueba() {
    g = gancho();
    return null;
  }
  pintar(<Prueba />);
  return g;
}
const ficha = () =>
  usar(() =>
    useGuardadosDePersona({
      cambios: { guardar: ((a: () => unknown) => a()) as never, limpiar: () => {} },
      guardias: [],
      anio: 2026,
      hoy: "2026-12-20",
      cerrarPregunta: () => {},
    }),
  );

/** Guarda, repite sin respuesta, repite cuando ya cambió y vuelve a tocar. */
async function claves(guardar: () => unknown) {
  const tocar = async (contesta: unknown) => {
    m.contesta = contesta;
    await Promise.resolve(guardar()).catch(() => {});
    await new Promise((listo) => setTimeout(listo));
  };
  await tocar({ ok: false, error: "Sin respuesta" });
  await tocar({ ok: false, error: "Ya cambió", viejo: true });
  await tocar({ ok: false, error: "Sin respuesta" });
  await tocar({ ok: false, error: "Sin respuesta" });
  const [a, b, c, d] = m.claves;
  expect(m.claves).toHaveLength(4);
  return { repite: a === b, otra: b !== c, repiteLaOtra: c === d };
}
const BIEN = { repite: true, otra: true, repiteLaOtra: true };

describe("la clave cuando lo suyo ya no está y no hay un dato que enseñar", () => {
  beforeEach(() => {
    m.claves = [];
  });

  it("los días", async () => {
    const guardar = ficha().dias(persona, "quirofano");
    expect(await claves(() => guardar([1, 2]))).toEqual(BIEN);
  });
  it("la suplencia", async () => {
    const guardar = ficha().suplencia(persona);
    expect(await claves(() => guardar("2027-01-10", "2027-01-12"))).toEqual(BIEN);
  });
  it("una guardia nueva, y lo demás de Guardias que guarda sin lo visto", async () => {
    const { pedido } = usar(() =>
      useChoqueDeCambios({ ocupado: false, limpiar: () => {}, escribir: () => "" }),
    );
    const guardar = () =>
      pedido({
        envio: { nombre: "D" },
        accion: (clave) => guardado("D", clave) as never,
        alGuardar: () => ({ mensaje: "" }),
      })[0]();
    expect(await claves(guardar)).toEqual(BIEN);
  });
  it("un alta", async () => {
    const { AltaPersonal } = await import("../plantilla/alta/AltaPersonal");
    pintar(<AltaPersonal clase="base" />);
    const alta = { nombre: "Nuevo Ficticio", matricula: "1376001", rol: "no" };
    expect(await claves(() => m.terminar!(alta))).toEqual(BIEN);
  });
});
