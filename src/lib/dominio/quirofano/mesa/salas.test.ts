import { describe, expect, it } from "vitest";
import {
  admiteServicio,
  claseDeLibre,
  porQueNoAdmite,
  porQueNoEnEspacio,
  prestamoLibreEn,
  servicioUnicoDeSala,
} from "./salas";
import { libresEnLaMesa, ocupadosEnLaMesa } from "./contadores";
import type { EspacioMesa, TurnoMesa } from "./tipos";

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

describe("S4 · sala propia en la mesa (espejo de app.mesa_no_permitido, 1220)", () => {
  const libre = (espacio: number, extra: Partial<EspacioMesa> = {}): EspacioMesa => ({
    espacio,
    extra: false,
    cirugia: null,
    bloqueo: null,
    inicioMin: null,
    finMin: null,
    ...extra,
  });
  const prestamo = (completo = false, tomado = false) => ({
    id: "k",
    servicioHospitalId: "tyo",
    completo,
    tomado,
    reservaMin: tomado ? null : 120,
  });
  const propia = (espacios: EspacioMesa[], extra: Partial<TurnoMesa> = {}) =>
    ({
      abierto: true,
      permitidos: ["tyo"],
      propiaDe: "tyo",
      espacios,
      turnoCompleto: false,
      extraLibre: null,
      ...extra,
    }) as unknown as TurnoMesa;

  it("el dueño primero: ni lo que prestó ni lo que ofrece se aparta en la mesa", () => {
    const t = propia([libre(1), libre(2, { prestamo: prestamo() })], { ofrecidoAbierto: true });
    expect(porQueNoEnEspacio(t, "tyo", 2)).toBe("Tu sala propia se programa en Mi servicio");
    expect(porQueNoEnEspacio(t, "tyo", 1)).toBe("Tu sala propia se programa en Mi servicio");
  });
  it("lo prestado y libre lo toma cualquiera, aunque los chips no lo admitan; lo demás, no", () => {
    const t = propia([libre(1), libre(2, { prestamo: prestamo() })]);
    expect(porQueNoEnEspacio(t, "cg", 2)).toBeNull();
    expect(porQueNoEnEspacio(t, "cg", 1)).toBe("Esa sala no la usa ese servicio");
    expect(claseDeLibre(t, 2)).toBe("prestado");
    expect(claseDeLibre(t, 1)).toBe("propia");
    // Tomado: ya no es libre.
    const tomado = propia([libre(1), libre(2, { prestamo: prestamo(false, true) })]);
    expect(prestamoLibreEn(tomado, 2)).toBeNull();
    expect(porQueNoEnEspacio(tomado, "cg", 2)).toBe("Esa sala no la usa ese servicio");
  });
  it("lo ofrecido: candado hasta la junta; después, de cualquiera", () => {
    const candado = propia([libre(1)], { ofrecido: true, ofrecidoAbierto: false });
    expect(claseDeLibre(candado, 1)).toBe("candado");
    expect(porQueNoEnEspacio(candado, "cg", 1)).toBe("Esa sala no la usa ese servicio");
    const abierto = propia([libre(1)], { ofrecido: true, ofrecidoAbierto: true });
    expect(claseDeLibre(abierto, 1)).toBe("ofrecido");
    expect(porQueNoEnEspacio(abierto, "cg", 1)).toBeNull();
  });
  it("una sala de la colegiada sigue con sus chips", () => {
    const t = { abierto: true, permitidos: ["cg"], propiaDe: null } as unknown as TurnoMesa;
    expect(claseDeLibre(t, 1)).toBe("colegiada");
    expect(porQueNoEnEspacio(t, "uro", 1)).toBe("Esa sala no la usa ese servicio");
    expect(porQueNoEnEspacio(t, "cg", 1)).toBeNull();
  });
  it("la mesa cuenta como libre solo lo prestado u ofrecido; lo del dueño no ocupa la colegiada", () => {
    const cir = { programacionId: "p", servicioHospitalId: "tyo", turnoCompleto: false };
    const t = propia([libre(1, { cirugia: cir as never }), libre(2, { prestamo: prestamo() })]);
    expect(libresEnLaMesa(t, 2)).toBe(1);
    expect(ocupadosEnLaMesa(t, 2)).toBe(0);
    const completo = propia([libre(1, { prestamo: prestamo(true) })], { turnoCompleto: true });
    expect(libresEnLaMesa(completo, 2)).toBe(1);
    const cerrada = propia([libre(1), libre(2)]);
    expect(libresEnLaMesa(cerrada, 2)).toBe(0);
    const ajena = propia([
      libre(1),
      libre(2, { cirugia: { ...cir, servicioHospitalId: "cg" } as never }),
    ]);
    expect(ocupadosEnLaMesa(ajena, 2)).toBe(1);
  });
});
