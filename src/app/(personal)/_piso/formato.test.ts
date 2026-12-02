import { describe, expect, it } from "vitest";
import { cuentaLista, tituloListaPendientes } from "./formato";
import { ETIQUETA_GRUPO } from "@/lib/dominio/censo";

/** Defectos D3 y D12 de la mesa de Piso (2 dic). Datos ficticios. */
describe("listas de Hoy en el piso", () => {
  it("D12: cuenta pacientes, no renglones, cuando un paciente tiene varios pendientes", () => {
    const filas = [
      { clave: "p1", estanciaId: "e1" },
      { clave: "p2", estanciaId: "e1" },
      { clave: "p3", estanciaId: "e2" },
    ];
    expect(cuentaLista(filas, true)).toBe("3 pendientes de 2 pacientes");
    expect(cuentaLista(filas.slice(0, 1), true)).toBe("1 paciente");
    expect(cuentaLista([filas[0], filas[2]], true)).toBe("2 pacientes");
    // Las listas que no son de pendientes (graves, fuera, en espera) son de pacientes.
    expect(cuentaLista(filas, false)).toBe("3 pacientes");
  });

  it("D3: «Preguntas pendientes del ingreso», sin «pendientes» al final", () => {
    expect(tituloListaPendientes(ETIQUETA_GRUPO.preguntas)).toBe(
      "Preguntas pendientes del ingreso",
    );
    expect(tituloListaPendientes(ETIQUETA_GRUPO.rayos_x)).toBe("Rayos X pendientes");
  });
});
