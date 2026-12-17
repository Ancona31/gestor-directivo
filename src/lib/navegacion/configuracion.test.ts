import { describe, expect, it } from "vitest";
import { esRutaPersonal } from "@/lib/acceso/canje";
import {
  AJUSTES,
  buscarAjustes,
  GRUPOS_PISO,
  PARTES,
  parteDeRuta,
  RUTA_CONFIGURACION,
} from "./configuracion";

describe("Configuración en siete partes", () => {
  it("las siete partes, en el orden aprobado, y los siete grupos de Piso", () => {
    expect(PARTES.map((p) => p.etiqueta)).toEqual([
      "Personas y acceso",
      "Hospital e identidad",
      "Piso",
      "Quirófano",
      "Material",
      "Avisos",
      "Mi cuenta",
    ]);
    expect(GRUPOS_PISO.map((g) => g.etiqueta)).toEqual([
      "Camas y censo",
      "Guardias y rol",
      "Alertas y umbrales",
      "Laboratorios",
      "Impresos y formatos",
      "Archivo",
      "Historial de cambios",
    ]);
    // Es ruta del personal: el proxy comprueba la sesión (y confina a la colegiada y al proveedor).
    expect(esRutaPersonal(RUTA_CONFIGURACION)).toBe(true);
    expect(esRutaPersonal(`${RUTA_CONFIGURACION}/piso/camas`)).toBe(true);
  });

  it("cada ruta marca su parte, también las pantallas de antes", () => {
    expect(parteDeRuta("/configuracion")).toBeNull();
    expect(parteDeRuta("/configuracion/piso/guardias/rol")).toBe("piso");
    expect(parteDeRuta("/jefatura/plantilla/alta?x=1")).toBe("personas");
    expect(parteDeRuta("/jefatura/servicio")).toBe("piso");
    expect(parteDeRuta("/jefatura/turnos")).toBe("hospital");
    expect(parteDeRuta("/jefatura/mi-pin")).toBe("cuenta");
    expect(parteDeRuta("/jefatura")).toBeNull();
    expect(parteDeRuta("/hoy")).toBeNull();
  });

  it("el buscador encuentra por nombre, sin acentos ni mayúsculas, y lleva a su lugar", () => {
    const labs = buscarAjustes("vigencia laboratorios");
    expect(labs[0]).toMatchObject({
      titulo: "Vigencia de laboratorios prequirúrgicos",
      href: "/configuracion/piso/laboratorios",
    });
    expect(buscarAjustes("HORARIO")[0]?.href).toBe("/configuracion/hospital/horario");
    expect(buscarAjustes("camas censables")[0]?.donde).toBe("Piso › Camas y censo");
    expect(buscarAjustes("   ")).toEqual([]);
    expect(buscarAjustes("zzzz")).toEqual([]);
    // Lo que empieza con lo buscado va primero.
    expect(buscarAjustes("tema")[0]?.titulo).toBe("Tema");
  });

  it("todo ajuste vive en una parte que existe", () => {
    const claves = new Set(PARTES.map((p) => p.clave));
    for (const a of AJUSTES) expect(claves.has(a.parte)).toBe(true);
  });
});
