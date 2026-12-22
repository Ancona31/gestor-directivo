import { describe, expect, it } from "vitest";
import { esRutaPersonal } from "@/lib/acceso/canje";
import {
  AJUSTES,
  buscarAjustes,
  GRUPOS_PISO,
  GRUPOS_QUIROFANO,
  padreEnConfiguracion,
  PARTES,
  parteDeRuta,
  PESTANAS_PERSONAS,
  RUTA_CONFIGURACION,
  RUTA_SOLICITUDES,
  rutaFichaPersona,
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

  it("Personas y acceso en seis pestañas; Solicitudes es la página de la parte (entrega 2A)", () => {
    expect(PESTANAS_PERSONAS.map((p) => p.etiqueta)).toEqual([
      "Solicitudes",
      "Médicos de base",
      "Residentes",
      "Colegiada",
      "Proveedores",
      "Equipos",
    ]);
    expect(RUTA_SOLICITUDES).toBe("/configuracion/personas");
    // Cada pestaña vuelve, como Solicitudes, a Configuración (solo en el teléfono).
    for (const p of PESTANAS_PERSONAS)
      expect(padreEnConfiguracion(p.href)).toEqual({
        href: RUTA_CONFIGURACION,
        etiqueta: "Configuración",
        soloTelefono: true,
      });
    // La ficha de una persona vuelve a su pestaña, también en escritorio.
    const ficha = rutaFichaPersona("residente", "abc");
    expect(ficha).toBe("/configuracion/personas/residentes/abc");
    expect(padreEnConfiguracion(ficha)).toEqual({
      href: "/configuracion/personas/residentes",
      etiqueta: "Residentes",
      soloTelefono: false,
    });
    expect(parteDeRuta(ficha)).toBe("personas");
  });

  it("Quirófano dentro del marco: sus cinco grupos vuelven a la parte", () => {
    expect(GRUPOS_QUIROFANO.map((g) => g.etiqueta)).toEqual([
      "Salas y horario",
      "Servicios del hospital",
      "Festivos",
      "Vigencias del protocolo",
      "Colegiada",
    ]);
    for (const g of GRUPOS_QUIROFANO) {
      expect(g.href.startsWith("/configuracion/quirofano/")).toBe(true);
      expect(padreEnConfiguracion(g.href)).toEqual({
        href: "/configuracion/quirofano",
        etiqueta: "Quirófano",
        soloTelefono: true,
      });
    }
  });

  it("el buscador lleva a las pestañas y grupos nuevos", () => {
    expect(buscarAjustes("autoriz")[0]?.href).toBe(RUTA_SOLICITUDES);
    expect(buscarAjustes("invitar")[0]?.donde).toBe("Personas y acceso › Solicitudes");
    expect(buscarAjustes("moderadores")[0]?.href).toBe("/configuracion/personas/colegiada");
    expect(buscarAjustes("computadora del piso")[0]?.href).toBe("/configuracion/personas/equipos");
    expect(buscarAjustes("festivos")[0]?.href).toBe("/configuracion/quirofano/festivos");
    expect(buscarAjustes("junta")[0]?.href).toBe("/configuracion/quirofano/colegiada");
    expect(buscarAjustes("iconos")[0]?.href).toBe("/configuracion/quirofano/colegiada");
    // S5: horario, reglas y salas viven en UN lugar: Quirófano › Salas y horario.
    for (const q of [
      "espacios por turno",
      "servicios que pueden usar",
      "tiempo de sala",
      "fin aprovechable",
      "sala propia",
      "ofrecer los espacios",
      "cerrar una sala por fecha",
    ])
      expect(buscarAjustes(q)[0]?.href, q).toBe("/configuracion/quirofano/salas");
    expect(buscarAjustes("espacio extra")[0]?.donde).toBe("Quirófano › Salas y horario");
    // Lo que se retiró ya no se encuentra.
    for (const q of ["sala fija", "semana tipo", "preparación de sala"])
      expect(buscarAjustes(q), q).toEqual([]);
    expect(AJUSTES.filter((a) => a.titulo === "Espacios por turno")).toHaveLength(1);
    expect(buscarAjustes("mi cuenta")[0]?.href).toBe("/configuracion/cuenta");
    // Nada del buscador lleva ya a la configuración de antes del quirófano.
    expect(AJUSTES.some((a) => a.href.startsWith("/quirofano/configuracion"))).toBe(false);
  });
});
