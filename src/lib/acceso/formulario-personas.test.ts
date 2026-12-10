import { describe, expect, it } from "vitest";
import {
  erroresDeLaBase,
  formatoTelefono,
  nombresPegados,
  resumenRevision,
  revisarRenglones,
  soloNumeros,
  telefonoConLada,
  textoVistaPrevia,
} from "./formulario-personas";

// Datos ficticios de la maqueta (teléfonos 999 555 01xx).
const r = (id: string, nombre: string, telefono = "") => ({ id, nombre, telefono });

describe("revisión al escribir, renglón por renglón (maqueta 1A)", () => {
  it("los mensajes de la maqueta", () => {
    const v = revisarRenglones([
      r("1", "Dra. Wendy Recién Llegada", "999 555 0101"),
      r("2", "Dr. Alan Nuevo Ingreso", "999 555 0102"),
      r("3", "Dra. Bety Rotante Demo", "9995550102"),
      r("4", "Dr. Ciro Prueba Final", "999 555 01044"),
      r("5", "Dra. Laura Boceto Paz", ""),
      r("6", "", "999 555 0106"),
      r("7", "Dr. Darío Ejemplo Sol", "999 555 01"),
    ]);
    expect(v.renglones.map((x) => x.mensaje)).toEqual([
      "10 números ✓",
      "Mismo teléfono que Dra. Bety Rotante Demo.",
      "Mismo teléfono que Dr. Alan Nuevo Ingreso.",
      "Sobra 1 número.",
      "Sin teléfono: le compartes el código tú.",
      "Falta el nombre.",
      "Faltan 2 números.",
    ]);
    expect(v.errores).toBe(5);
    expect(v.resumen).toBe("Corrige 5 renglones para continuar.");
    expect(v.listo).toBe(false);
    expect(v.conTelefono).toBe(1);
    expect(v.renglones[0].telefono).toBe("9995550101");
  });

  it("singular y plural", () => {
    const uno = revisarRenglones([
      r("1", "Ana Uno", "999555010"),
      r("2", "Eva Dos", "99955501011"),
    ]);
    expect(uno.renglones.map((x) => x.mensaje)).toEqual(["Falta 1 número.", "Sobra 1 número."]);
    const varios = revisarRenglones([r("1", "Ana Uno", "9995"), r("2", "Eva Dos", "999555010111")]);
    expect(varios.renglones.map((x) => x.mensaje)).toEqual([
      "Faltan 6 números.",
      "Sobran 2 números.",
    ]);
    expect(revisarRenglones([r("1", "", "1")]).resumen).toBe("Corrige 1 renglón para continuar.");
  });

  it("los renglones vacíos no cuentan ni estorban; sin nadie no se avanza", () => {
    expect(revisarRenglones([r("1", "")]).listo).toBe(false);
    const v = revisarRenglones([r("1", "Dra. Laura Boceto Paz"), r("2", "  ", "")]);
    expect(v.personas).toBe(1);
    expect(v.listo).toBe(true);
    expect(v.renglones[1]).toMatchObject({ estado: "vacio", mensaje: "" });
    expect(textoVistaPrevia(v.personas)).toBe("Vista previa (1)");
  });

  it("nombre corto o repetido (la base los rechazaría)", () => {
    const v = revisarRenglones([
      r("1", "Al"),
      r("2", "Dra. Wendy  Recién"),
      r("3", "dra. wendy recien"),
    ]);
    expect(v.renglones.map((x) => x.mensaje)).toEqual([
      "Escribe el nombre completo.",
      "Sin teléfono: le compartes el código tú.",
      "Ese nombre ya está en la lista.",
    ]);
  });

  it("el error de la base va en su renglón hasta que se corrige", () => {
    const v = revisarRenglones([r("a", "Ana Uno", "9995550101"), r("b", "Eva Dos", "")], {
      a: "Ese teléfono ya es de otra persona del servicio.",
    });
    expect(v.renglones[0]).toMatchObject({
      estado: "error",
      mensaje: "Ese teléfono ya es de otra persona del servicio.",
    });
    expect(v.listo).toBe(false);
  });
});

describe("teléfono al escribir", () => {
  it("solo números, de 3 en 3 y el resto, hasta 12", () => {
    expect(soloNumeros("+52 (999) 555-0101")).toBe("529995550101");
    expect(formatoTelefono("9995550101")).toBe("999 555 0101");
    expect(formatoTelefono("99955")).toBe("999 55");
    expect(formatoTelefono("999")).toBe("999");
    expect(formatoTelefono("9995550101444")).toBe("999 555 010144");
    expect(telefonoConLada("9995550101")).toBe("+52 999 555 0101");
  });
});

describe("errores de la base por renglón", () => {
  it("uno, dos o ninguno", () => {
    expect(erroresDeLaBase("Renglón 3: el teléfono lleva 10 números")).toEqual([
      { renglon: 3, mensaje: "El teléfono lleva 10 números." },
    ]);
    expect(erroresDeLaBase("Renglones 2 y 5: el mismo teléfono")).toEqual([
      { renglon: 2, mensaje: "El mismo teléfono." },
      { renglon: 5, mensaje: "El mismo teléfono." },
    ]);
    expect(erroresDeLaBase("Persona 4: ese teléfono ya es de otra persona del servicio")).toEqual([
      { renglon: 4, mensaje: "Ese teléfono ya es de otra persona del servicio." },
    ]);
    expect(erroresDeLaBase("No se pudo. Vuelve a intentarlo.")).toBeNull();
  });
});

describe("pegar una lista de nombres", () => {
  it("solo nombres, sin vacíos ni repetidos, y la primera columna de Excel", () => {
    expect(
      nombresPegados(
        "Dr. Darío Ejemplo Sol\n\n  Dra. Eva Muestra Ríos  \nDR. DARIO EJEMPLO SOL\nAna\t9995550101",
        ["Dra. Eva Muestra Rios"],
      ),
    ).toEqual(["Dr. Darío Ejemplo Sol", "Ana"]);
  });
});

describe("resumen de «Revisa antes de enviar»", () => {
  it("como la maqueta", () => {
    expect(
      resumenRevision({
        grupo: "5 residentes · terminan el 31 ene 2027",
        nuevas: 5,
        conTelefono: 3,
        telegram: true,
      }),
    ).toBe(
      "5 residentes · terminan el 31 ene 2027. A 3 se les enviará su código por Telegram; a 2 se lo compartes tú o imprimes su hoja.",
    );
    expect(
      resumenRevision({ grupo: "2 médicos de base", nuevas: 2, conTelefono: 2, telegram: true }),
    ).toBe("2 médicos de base. A las 2 se les enviará su código por Telegram.");
    expect(
      resumenRevision({ grupo: "1 residente", nuevas: 1, conTelefono: 1, telegram: false }),
    ).toBe("1 residente. A esa persona se lo compartes tú o imprimes su hoja.");
    expect(resumenRevision({ grupo: "x", nuevas: 0, conTelefono: 0, telegram: true })).toBe(
      "No hay nadie nuevo que agregar.",
    );
  });
});
