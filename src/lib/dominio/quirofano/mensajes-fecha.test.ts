import { describe, expect, it } from "vitest";
import {
  textoReglaDeFecha,
  TEXTO_CIRUGIA_PASADA,
  TEXTO_DIA_PASADO,
  TEXTO_HOY_NO_CAMBIA_DE_DIA,
  TEXTO_HOY_NO_SE_DESPROGRAMA,
} from "./mensajes-fecha";

describe("mensajes de fecha de la base, en llano", () => {
  it("traduce por el hint los textos que confundían", () => {
    expect(textoReglaDeFecha("hoy", "Solo se desprograma de mañana en adelante")).toBe(
      TEXTO_HOY_NO_SE_DESPROGRAMA,
    );
    expect(textoReglaDeFecha("hoy", "Hoy solo se cambia la sala, la hora o el orden")).toBe(
      TEXTO_HOY_NO_CAMBIA_DE_DIA,
    );
    expect(textoReglaDeFecha("pasado", "Esa fecha ya pasó")).toBe(TEXTO_DIA_PASADO);
    expect(textoReglaDeFecha("pasado", "Ese día ya pasó")).toBe(TEXTO_DIA_PASADO);
    expect(textoReglaDeFecha("pasado", "Esa cirugía ya pasó: no se mueve")).toBe(
      TEXTO_CIRUGIA_PASADA,
    );
  });
  it("ningún texto dice «de mañana en adelante» y lo ajeno no se toca", () => {
    for (const t of [
      TEXTO_DIA_PASADO,
      TEXTO_HOY_NO_CAMBIA_DE_DIA,
      TEXTO_HOY_NO_SE_DESPROGRAMA,
      TEXTO_CIRUGIA_PASADA,
    ])
      expect(t).not.toMatch(/mañana/i);
    expect(textoReglaDeFecha(null, "Solo se programa de mañana en adelante")).toBe(
      TEXTO_DIA_PASADO,
    );
    expect(textoReglaDeFecha("sin_turno", "A esa hora la sala no tiene turno")).toBeNull();
    expect(textoReglaDeFecha(undefined, "No alcanza el tiempo quirúrgico")).toBeNull();
  });
});
