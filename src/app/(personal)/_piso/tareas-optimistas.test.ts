import { describe, expect, it } from "vitest";
import {
  claveTarea,
  confirmar,
  marcar,
  revertir,
  soltarConfirmadas,
  valorTarea,
  type TareasOptimistas,
} from "./tareas-optimistas";

/**
 * «Preparar para mañana» (ronda de correcciones del 2 dic, punto 4): la casilla se marcaba, se
 * desmarcaba y volvía a aparecer. Se reproduce el orden real de los sucesos en la pantalla y se
 * mira lo que se pinta en cada uno: nunca debe verse vacía después del toque.
 */
const clave = claveTarea("cx1", "ayuno");

describe("casillas de Preparar para mañana: lo optimista y los datos del servidor", () => {
  it("la respuesta de la acción llega ANTES que los datos nuevos: sigue marcada (era el defecto)", () => {
    let m: TareasOptimistas = new Map();
    let servidor = false; // los datos que tiene la pantalla
    const pintado: boolean[] = [];
    const pintar = () => pintado.push(valorTarea(m, clave, servidor));

    pintar(); // antes del toque
    m = marcar(m, clave, true, 1);
    pintar(); // toque: marcada en el acto
    // La acción respondió bien; la actualización tras el `await` se pinta sola, con los datos
    // VIEJOS todavía (el refresh() llega en otra pasada). Antes aquí se borraba lo optimista y se
    // pintaba vacía.
    m = confirmar(m, clave, 1);
    pintar();
    // Llegan los datos nuevos del servidor (ya marcada) y luego se suelta lo optimista.
    servidor = true;
    pintar();
    m = soltarConfirmadas(m);
    pintar();

    expect(pintado).toEqual([false, true, true, true, true]);
    expect(m.size).toBe(0);
  });

  it("los datos nuevos llegan ANTES que la respuesta: sigue marcada y no se suelta antes de tiempo", () => {
    let m: TareasOptimistas = marcar(new Map(), clave, true, 1);
    // Una lectura nueva llega mientras la acción sigue en vuelo: lo no confirmado se queda.
    m = soltarConfirmadas(m);
    expect(valorTarea(m, clave, false)).toBe(true);
    m = confirmar(m, clave, 1);
    expect(valorTarea(m, clave, true)).toBe(true);
  });

  it("si la base lo rechaza, vuelve a lo del servidor", () => {
    let m: TareasOptimistas = marcar(new Map(), clave, true, 1);
    m = revertir(m, clave, 1);
    expect(valorTarea(m, clave, false)).toBe(false);
  });

  it("dos toques seguidos: la respuesta del primero no pisa al segundo", () => {
    let m: TareasOptimistas = marcar(new Map(), clave, true, 1);
    m = marcar(m, clave, false, 2); // la desmarca enseguida
    m = confirmar(m, clave, 1); // respuesta (tardía) del primer toque
    m = soltarConfirmadas(m); // y llega una lectura con la casilla marcada
    expect(valorTarea(m, clave, true)).toBe(false); // se ve lo último que tocó
    m = revertir(m, clave, 1); // un error tardío del primero tampoco la cambia
    expect(valorTarea(m, clave, true)).toBe(false);
    m = confirmar(m, clave, 2);
    m = soltarConfirmadas(m);
    expect(valorTarea(m, clave, false)).toBe(false);
    expect(m.size).toBe(0);
  });

  it("cada casilla es independiente", () => {
    let m: TareasOptimistas = marcar(new Map(), clave, true, 1);
    expect(valorTarea(m, claveTarea("cx1", "indicaciones"), false)).toBe(false);
    m = confirmar(m, claveTarea("cx2", "ayuno"), 1);
    expect(m.get(clave)?.confirmada).toBe(false);
  });
});
