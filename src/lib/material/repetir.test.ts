import { describe, expect, it } from "vitest";
import {
  claveDe,
  congelar,
  vistoTrasChoque,
  type Choque,
  type ClaveDeGuardado,
} from "@/lib/dominio/guardado";
import { loQueSeManda } from "./repetir";

describe("la clave contra repetidos incluye lo visto", () => {
  let n = 0;
  const nueva = () => `clave-${++n}`;
  const de = (antes: ClaveDeGuardado | null, ...x: Parameters<typeof loQueSeManda>) =>
    claveDe(antes, loQueSeManda(...x), nueva);
  const choque = (ahora: unknown, en: string): Choque => ({
    tipo: "cambio",
    datos: [{ dato: "requiere_material", ahora, por: null, en }],
  });
  const visto = congelar({ requiere_material: null as boolean | null });

  it("repetir lo mismo por mala señal lleva la misma clave", () => {
    const primera = de(null, false, visto);
    expect(de(primera, false, congelar({ requiere_material: null })).clave).toBe(primera.clave);
  });

  it("lo mismo, después de ver lo que otra persona puso, lleva otra", () => {
    const primera = de(null, false, visto);
    const cambio = choque(true, "2026-12-26T10:00:00Z");
    expect(de(primera, false, vistoTrasChoque(visto, cambio)).clave).not.toBe(primera.clave);
  });

  it("también si la otra persona regresó el dato a lo que se vio al abrir", () => {
    const primera = de(null, false, visto);
    const regreso = choque(null, "2026-12-26T10:00:00Z");
    const poner = de(primera, false, vistoTrasChoque(visto, regreso), regreso);
    expect(poner.clave).not.toBe(primera.clave);
    // Y repetir «Poner lo mío» es el mismo guardado.
    expect(de(poner, false, vistoTrasChoque(visto, regreso), regreso).clave).toBe(poner.clave);
  });
});
