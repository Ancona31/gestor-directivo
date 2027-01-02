import { expect, it, vi } from "vitest";
import type { LecturaPrioritarios } from "@/lib/dominio/prioritarios";
import { crearAvisosDelJefe } from "./avisos-del-jefe";

const lectura = (generadoEn: string): LecturaPrioritarios => ({
  generadoEn,
  realertaMin: 60,
  sinTomarMin: 30,
  yo: null,
  soyResidente: false,
  activos: [],
  avisos: [],
});
const pantalla = (leidos: LecturaPrioritarios | null) => ({
  leidos,
  releer: () => Promise.resolve(true),
});

it("la hoja se entera solo cuando la pantalla leyó otros, y al salir de ella vuelven los de la página", () => {
  const a = crearAvisosDelJefe();
  const oido = vi.fn();
  const callar = a.oir(oido);
  const censo = {};
  const uno = lectura("1");
  a.poner(censo, pantalla(null));
  expect(oido).not.toHaveBeenCalled();
  a.poner(censo, pantalla(uno));
  a.poner(censo, pantalla(uno));
  expect(oido).toHaveBeenCalledTimes(1);
  expect(a.leidos()).toBe(uno);
  a.quitar(censo);
  expect([a.leidos(), a.releer()]).toEqual([null, null]);
  expect(oido).toHaveBeenCalledTimes(2);
  callar();
  a.poner(censo, pantalla(uno));
  expect(oido).toHaveBeenCalledTimes(2);
});

it("la pantalla que se va después de que llegó otra no quita lo de la otra", async () => {
  const a = crearAvisosDelJefe();
  const [censo, hoy] = [{}, {}];
  a.poner(censo, pantalla(lectura("censo")));
  const suyos = lectura("hoy");
  a.poner(hoy, pantalla(suyos));
  a.quitar(censo);
  expect(a.leidos()).toBe(suyos);
  expect(await a.releer()).toBe(true);
});
