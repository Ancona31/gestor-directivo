/**
 * Se perdió la respuesta, la otra persona regresó el dato a lo que se veía al abrir y sale la tarjeta: «Poner lo mío» manda lo
 * mismo que la primera vez, pero con otra clave; si no, la base volvería a contestar el choque, sin fin.
 */
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Choque } from "@/lib/dominio/guardado";

const { m, guardado } = vi.hoisted(() => {
  const m = {
    claves: [] as string[],
    contesta: null as unknown,
    alPoner: null as (() => void) | null,
    elegir: null as ((v: string) => void) | null,
  };
  // Lo último que recibe cada acción es {visto, clave}.
  const guardado = (...args: unknown[]) => {
    m.claves.push((args.at(-1) as { clave: string }).clave);
    return Promise.resolve(m.contesta);
  };
  return { m, guardado };
});
vi.mock("../acciones", () => ({
  asignarGuardia: guardado,
  cambiarRotacion: guardado,
  guardarDatoDePersona: guardado,
  guardarAjustesDelServicio: guardado,
}));
vi.mock("../servicio/acciones-tipo", () => ({ tipoHospitalAccion: guardado }));
vi.mock("./useTarjetaDeChoque", () => ({
  loPusisteALas: () => "",
  useTarjetaDeChoque: () => ({
    abrir: (_: Choque, t: { alPoner: () => void }) => (m.alPoner = t.alPoner),
    tarjeta: null,
  }),
}));
vi.mock("./useCambios", () => ({
  useCambios: () => ({ guardar: (accion: () => unknown) => accion(), limpiar: () => {} }),
}));
vi.mock("./Pregunta", () => ({
  Pregunta: (p: { alGuardar: (v: string) => void }) => {
    m.elegir = p.alGuardar;
    return null;
  },
}));

import { congelar } from "@/lib/dominio/guardado";
import type { PersonaFicha } from "../datos";
import { TipoHospital } from "../servicio/TipoHospital";
import { useAjustesDelServicio } from "./useAjustesDelServicio";
import { useGuardadosDePersona } from "./useGuardadosDePersona";

const regreso = (dato: string, ahora: unknown) => ({
  ok: false,
  error: "x",
  choque: { tipo: "cambio", datos: [{ dato, ahora, por: null, en: "2026-12-26T10:00:00Z" }] },
});
const persona = {
  id: "p1",
  nombre: "Ana Ficticia",
  tipo: "residente",
  grado: "R1",
  rotante: false,
  finRotacion: null,
  guardia: { id: "g1" },
} as unknown as PersonaFicha;

/** Los guardados de la ficha, fuera de pantalla. */
function ficha() {
  let g!: ReturnType<typeof useGuardadosDePersona>;
  function Prueba() {
    g = useGuardadosDePersona({
      cambios: { guardar: ((a: () => unknown) => a()) as never, limpiar: () => {} },
      guardias: [],
      anio: 2026,
      hoy: "2026-12-20",
      cerrarPregunta: () => {},
    });
    return null;
  }
  renderToStaticMarkup(<Prueba />);
  return g;
}

/** Guarda, repite sin respuesta y toca dos veces «Poner lo mío»: qué claves van iguales. */
async function claves(guardar: () => void, contesta: unknown) {
  m.contesta = { ok: false, error: "Sin respuesta" };
  guardar();
  m.contesta = contesta;
  guardar();
  await vi.waitFor(() => expect(m.alPoner).not.toBeNull());
  const poner = m.alPoner!;
  poner();
  poner();
  const [a, b, c, d] = m.claves;
  expect(m.claves).toHaveLength(4);
  return { repite: a === b, otra: b !== c, repitePoner: c === d };
}
const BIEN = { repite: true, otra: true, repitePoner: true };

describe("«Poner lo mío» cuando la otra persona regresó el dato", () => {
  beforeEach(() => {
    m.claves = [];
    m.alPoner = null;
  });

  it("un dato de la ficha", async () => {
    const guardar = ficha().dato(persona, "grado", "Grado");
    expect(await claves(() => guardar("R2"), regreso("grado", "R1"))).toEqual(BIEN);
  });
  it("la rotación", async () => {
    const guardar = ficha().rotacion(persona);
    const antes = { rotante: false, fin: null };
    expect(await claves(() => guardar(true, null), regreso("rotacion", antes))).toEqual(BIEN);
  });
  it("la guardia", async () => {
    const guardar = ficha().guardia(persona);
    expect(await claves(() => guardar("g2"), regreso("guardia", "g1"))).toEqual(BIEN);
  });
  it("las camas censables", async () => {
    let g!: ReturnType<typeof useAjustesDelServicio>;
    function Prueba() {
      g = useAjustesDelServicio({
        guardar: ((a: () => unknown) => a()) as never,
        limpiar: () => {},
      });
      return null;
    }
    renderToStaticMarkup(<Prueba />);
    const ajuste = { nuevo: { camas: 25 }, visto: congelar({ camas: 20 }), mensaje: "" };
    expect(await claves(() => g.guardarAjuste(ajuste), regreso("camas", 20))).toEqual(BIEN);
  });
  it("el tipo de hospital", async () => {
    const actual = { tipo: null, nivel: 2, juego: "CAISN", umbralUrgenciasHoras: null };
    renderToStaticMarkup(<TipoHospital actual={actual as never} titular />);
    expect(await claves(() => m.elegir!("hgz"), regreso("tipo", null))).toEqual(BIEN);
  });
});
