import { describe, expect, it } from "vitest";
import { faseDelDia } from "../mi-servicio/prestamos";
import { enFecha, permisosDeLaSemana } from "./permisos";
import type { FaseMesa, LecturaMesa } from "./tipos";

// La semana del lunes 11 con días de viernes a jueves: la del 8 al 14 ya cerró, la del 15 al 21 carga.
const ciclo = (id: string, desde: string, hasta: string, fase: FaseMesa) => ({
  id,
  version: 1,
  juntaEn: `${desde}T18:00:00Z`,
  limiteEn: `${desde}T21:00:00Z`,
  cerradaEn: null,
  desde,
  hasta,
  fase,
});
const anterior = ciclo("a", "2027-01-08", "2027-01-14", "cerrada");
const sigue = ciclo("b", "2027-01-15", "2027-01-21", "carga");
const lectura = {
  fase: "carga",
  ciclo: { ...sigue, fase: undefined },
  ciclos: [anterior, sigue],
} as unknown as LecturaMesa;
const opts = { esSuyo: true, turnoDeSuServicio: false };

describe("una semana de la mesa con dos colegiadas", () => {
  it("cada día lleva la fase y el ciclo de la que lo reparte", () => {
    const jueves = enFecha(lectura, "2027-01-14");
    expect([jueves.fase, jueves.ciclo?.id]).toEqual(["cerrada", "a"]);
    expect(jueves.ciclo).not.toHaveProperty("fase");
    expect(enFecha(lectura, "2027-01-15")).toBe(lectura);
    // Volver a ajustar lo ya ajustado da lo mismo.
    expect(enFecha(jueves, "2027-01-13")).toBe(jueves);
    expect(enFecha(jueves, "2027-01-15").fase).toBe("carga");
  });
  it("con una sola, o un día que no reparte ninguna, todo sigue igual", () => {
    expect(enFecha(lectura, "2027-02-01")).toBe(lectura);
    const sola = { fase: "cerrada", ciclo: null } as unknown as LecturaMesa;
    expect(enFecha(sola, "2027-01-14")).toBe(sola);
  });
  it("si la de cabecera está en junta, el jefe todavía puede en los días de la otra", () => {
    const enJunta = {
      ...lectura,
      fase: "en_sesion",
      ciclos: [anterior, { ...sigue, fase: "en_sesion" }],
    } as LecturaMesa;
    expect(permisosDeLaSemana(enJunta, "jefe", opts)).toMatchObject({
      apartar: true,
      extemporaneo: true,
    });
    expect(permisosDeLaSemana({ ...enJunta, ciclos: undefined }, "jefe", opts).apartar).toBe(false);
  });
  it("Mi servicio: la fase del día; sin colegiadas, la de la semana", () => {
    const l = { faseJunta: "en_sesion" as const, ciclos: [anterior] };
    expect(faseDelDia(l, "2027-01-14")).toBe("cerrada");
    expect(faseDelDia(l, "2027-01-15")).toBe("en_sesion");
    expect(faseDelDia(null, "2027-01-15")).toBe("sin_ciclo");
  });
});
