import { expect, it, vi } from "vitest";
import { anunciarDeshacer, hayDeshacerALaVista, suscribirDeshacer } from "./deshacer-a-la-vista";

it("hay «Deshacer» a la vista mientras quede alguno; avisa solo cuando cambia", () => {
  const oyente = vi.fn();
  const salir = suscribirDeshacer(oyente);
  anunciarDeshacer("barra", true);
  anunciarDeshacer("barra", true);
  anunciarDeshacer("aviso", true);
  expect(oyente).toHaveBeenCalledTimes(2);
  anunciarDeshacer("barra", false);
  expect(hayDeshacerALaVista()).toBe(true);
  anunciarDeshacer("aviso", false);
  expect(hayDeshacerALaVista()).toBe(false);
  salir();
  anunciarDeshacer("barra", true);
  expect(oyente).toHaveBeenCalledTimes(4);
  anunciarDeshacer("barra", false);
});
