import { describe, expect, it } from "vitest";
import { conSuPaciente, partirAviso } from "./de-quien-es";

const NOMBRES = ["Paciente Ficticio", "Otro Paciente Ficticio", ""];

describe("de quién es un aviso", () => {
  it("separa al paciente del pendiente, y toma el nombre completo", () => {
    expect(partirAviso("Cambiar férula · Paciente Ficticio", NOMBRES)).toEqual({
      mensaje: "Cambiar férula",
      deQuien: "Paciente Ficticio",
    });
    expect(partirAviso("Avisar · hoy · Otro Paciente Ficticio", NOMBRES)).toEqual({
      mensaje: "Avisar · hoy",
      deQuien: "Otro Paciente Ficticio",
    });
  });
  it("solo el paciente, o sin reconocerlo: el mensaje va entero", () => {
    expect(partirAviso("Paciente Ficticio", NOMBRES)).toEqual({
      mensaje: undefined,
      deQuien: "Paciente Ficticio",
    });
    expect(partirAviso("Avisar · Alguien", NOMBRES)).toEqual({ mensaje: "Avisar · Alguien" });
    expect(partirAviso(undefined, NOMBRES)).toEqual({});
  });
  it("no repite al paciente", () => {
    expect(conSuPaciente("Avisar", "Paciente Ficticio")).toBe("Avisar · Paciente Ficticio");
    expect(conSuPaciente("Avisar · Paciente Ficticio", "Paciente Ficticio")).toBe(
      "Avisar · Paciente Ficticio",
    );
    expect(conSuPaciente("Avisar", undefined)).toBe("Avisar");
  });
});
