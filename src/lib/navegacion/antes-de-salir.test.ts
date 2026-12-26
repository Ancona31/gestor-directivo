import { afterEach, describe, expect, it, vi } from "vitest";
import { alPreguntarAntesDeSalir, salirConCuidado } from "./antes-de-salir";
import { ocupar } from "./momento-seguro";

describe("salir con algo subiendo", () => {
  const sueltas: (() => void)[] = [];
  afterEach(() => sueltas.splice(0).forEach((f) => f()));

  it("sin nada subiendo sale en el acto, sin preguntar", () => {
    const pregunta = vi.fn();
    sueltas.push(alPreguntarAntesDeSalir(pregunta));
    const salir = vi.fn();
    salirConCuidado(salir);
    expect(salir).toHaveBeenCalledOnce();
    expect(pregunta).not.toHaveBeenCalled();
  });

  it("con algo subiendo no sale: pregunta, y sale solo si se confirma", () => {
    let confirmar = () => {};
    sueltas.push(
      alPreguntarAntesDeSalir((f) => (confirmar = f)),
      ocupar("subida"),
    );
    const salir = vi.fn();
    salirConCuidado(salir);
    expect(salir).not.toHaveBeenCalled();
    confirmar();
    expect(salir).toHaveBeenCalledOnce();
  });

  it("si ya no hay quien pregunte, no deja a nadie sin poder salir", () => {
    alPreguntarAntesDeSalir(vi.fn())();
    sueltas.push(ocupar("subida"));
    const salir = vi.fn();
    salirConCuidado(salir);
    expect(salir).toHaveBeenCalledOnce();
  });
});
