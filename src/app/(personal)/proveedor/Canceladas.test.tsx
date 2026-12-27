import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Canceladas } from "./Canceladas";

const una = {
  id: "s1",
  paciente: "Ficticio Uno",
  fecha: "2026-06-17",
  urgencia: false,
  turno: "matutino",
};

describe("cirugías canceladas", () => {
  it("dice cuál y nada más: sin alerta ni botones", () => {
    const html = renderToStaticMarkup(<Canceladas lista={[una]} />);
    expect(html).toContain("Ficticio Uno");
    expect(html).toContain("Se canceló la cirugía del miércoles 17 de junio, turno matutino.");
    expect(html).not.toMatch(/<button|<a |role="(alert|status)"|egres|motivo/i);
  });
  it("sin canceladas no ocupa lugar", () => {
    expect(renderToStaticMarkup(<Canceladas lista={[]} />)).toBe("");
  });
});
