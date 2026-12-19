import { describe, expect, it } from "vitest";
import { admiteServicio, porQueNoAdmite, servicioUnicoDeSala } from "./salas";

describe("quién usa una sala en la mesa (1186: solo los chips)", () => {
  const todos = { abierto: true, permitidos: null };
  const soloTyO = { abierto: true, permitidos: ["tyo"] };
  const cerrado = { abierto: false, permitidos: null };

  it("con «Todos» cualquier servicio; con lista, solo los de la lista", () => {
    expect(admiteServicio(todos, "cg")).toBe(true);
    expect(admiteServicio(soloTyO, "tyo")).toBe(true);
    expect(admiteServicio(soloTyO, "cg")).toBe(false);
    expect(porQueNoAdmite(soloTyO, "cg")).toBe("Esa sala no la usa ese servicio");
  });

  it("un turno que la sala no abre no admite a nadie", () => {
    expect(admiteServicio(cerrado, "tyo")).toBe(false);
    expect(porQueNoAdmite(cerrado, "tyo")).toBe("La sala no opera en ese turno");
    expect(porQueNoAdmite(todos, "tyo")).toBeNull();
  });

  it("«solo TyO» solo cuando todos los turnos que abren admiten a uno solo", () => {
    expect(servicioUnicoDeSala([soloTyO, soloTyO, cerrado])).toBe("tyo");
    expect(servicioUnicoDeSala([soloTyO, todos])).toBeNull();
    expect(servicioUnicoDeSala([todos, null])).toBeNull();
    expect(servicioUnicoDeSala([{ abierto: true, permitidos: ["tyo", "cg"] }])).toBeNull();
  });
});
