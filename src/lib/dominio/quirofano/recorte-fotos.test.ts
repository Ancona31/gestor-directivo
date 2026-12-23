import { describe, expect, it } from "vitest";
import { modoDeRecorte } from "@/lib/dominio/censo/recorte-fotos";
import { modoDeRecorteQuirofano } from "./recorte-fotos";

describe("modoDeRecorteQuirofano", () => {
  it("los papeles (protocolo y acta firmada) abren en los cuatro puntos", () => {
    expect(modoDeRecorteQuirofano("vpo")).toBe("hoja");
    expect(modoDeRecorteQuirofano("vpa")).toBe("hoja");
    expect(modoDeRecorteQuirofano("laboratorios")).toBe("hoja");
    expect(modoDeRecorteQuirofano("acta_colegiada")).toBe("hoja");
  });

  it("delega en la regla de Piso (la misma decisión para la misma cosa)", () => {
    expect(modoDeRecorteQuirofano("vpo")).toBe(modoDeRecorte("vpo"));
    expect(modoDeRecorteQuirofano("vpa")).toBe(modoDeRecorte("vpa"));
    expect(modoDeRecorteQuirofano("laboratorios")).toBe(modoDeRecorte("labs_prequirurgicos"));
    expect(modoDeRecorteQuirofano("acta_colegiada")).toBe(modoDeRecorte("documento"));
  });
});
