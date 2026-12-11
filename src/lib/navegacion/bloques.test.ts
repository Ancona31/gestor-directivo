import { describe, expect, it } from "vitest";
import { esRutaPersonal } from "@/lib/acceso/canje";
import {
  BLOQUES,
  BLOQUES_PRONTO,
  DESTINOS_CON_ATAJO,
  DESTINOS_CONFIGURACION,
  destinoActivo,
  destinosDe,
  nombreVista,
  padreDeRuta,
  quirofanoEnMas,
  RUTA_MIS_SOLICITUDES,
  RUTA_SOLICITAR_EXTERNA,
  RUTA_VIGENCIAS_EXTERNA,
  solicitudesEnMas,
  RUTA_MAS,
  RUTA_QUIROFANO,
  vistaDeRuta,
} from "./bloques";

describe("navegación por bloques", () => {
  it("existen Piso y Quirófano; los demás bloques se anuncian «pronto», sin destinos", () => {
    expect(BLOQUES.map((b) => b.etiqueta)).toEqual(["Piso", "Quirófano"]);
    expect(BLOQUES_PRONTO.map((b) => b.etiqueta)).toEqual(["Administrativo", "Indicadores"]);
    // Ningún bloque está a la vez construido y «pronto».
    expect(BLOQUES_PRONTO.some((p) => BLOQUES.some((b) => b.etiqueta === p.etiqueta))).toBe(false);
    expect(BLOQUES_PRONTO.some((b) => "destinos" in b || "href" in b)).toBe(false);
    expect(BLOQUES[0].destinos.map((d) => d.etiqueta)).toEqual([
      "Resumen de piso",
      "Censo",
      "Pase de visita",
      "Ingresar",
      "Modo pendientes",
      "Entrega de guardia",
    ]);
    // El modo pendientes es solo de residentes.
    const piso = BLOQUES[0].destinos;
    expect(destinosDe(piso, "residente").map((d) => d.etiqueta)).toContain("Modo pendientes");
    for (const tipo of ["jefe", "medico_base", null] as const)
      expect(destinosDe(piso, tipo).map((d) => d.etiqueta)).not.toContain("Modo pendientes");
    expect(BLOQUES[0].pestanas.map((d) => d.etiqueta)).toEqual([
      "Resumen",
      "Censo",
      "Ingresar",
      "Más",
    ]);
  });

  it("cada ruta cae en su vista", () => {
    expect(vistaDeRuta("/jefatura").tipo).toBe("inicio");
    expect(vistaDeRuta("/jefatura?x=1").tipo).toBe("inicio");
    // La ruta anterior de los pendientes antiguos (solo redirige) sigue en Inicio; la nueva y las
    // entregas anteriores cuelgan de Resumen de piso.
    expect(vistaDeRuta("/jefatura/pendientes").tipo).toBe("inicio");
    for (const r of ["/hoy/pendientes?grupo=laboratorios", "/hoy/entregas"]) {
      const v = vistaDeRuta(r);
      expect(v.tipo === "bloque" && v.bloque.clave).toBe("piso");
    }
    for (const r of [
      "/jefatura/configuracion",
      "/jefatura/plantilla/alta",
      "/jefatura/dispositivos",
    ])
      expect(vistaDeRuta(r).tipo).toBe("configuracion");
    for (const r of [
      "/hoy",
      "/hoy/entrega",
      "/hoy/pase",
      "/censo",
      "/censo/abc/egreso",
      RUTA_MAS,
    ]) {
      const v = vistaDeRuta(r);
      expect(v.tipo === "bloque" && v.bloque.clave).toBe("piso");
    }
    expect(nombreVista(vistaDeRuta("/censo"))).toBe("Piso");
    // Quirófano (0850): su ruta y lo que cuelgue de ella.
    for (const r of [RUTA_QUIROFANO, "/quirofano?vista=semana", "/quirofano/solicitar"]) {
      const v = vistaDeRuta(r);
      expect(v.tipo === "bloque" && v.bloque.clave).toBe("quirofano");
    }
    expect(nombreVista(vistaDeRuta(RUTA_QUIROFANO))).toBe("Quirófano");
    expect(padreDeRuta(RUTA_QUIROFANO)).toBeNull();
  });

  it("el destino elegido es el más específico", () => {
    const piso = BLOQUES[0].destinos;
    expect(destinoActivo(piso, "/censo/ingresar")).toBe("/censo/ingresar");
    expect(destinoActivo(piso, "/censo/123")).toBe("/censo");
    expect(destinoActivo(piso, "/hoy/entrega")).toBe("/hoy/entrega");
    expect(destinoActivo(piso, "/hoy/pase")).toBe("/hoy/pase");
    expect(destinoActivo(piso, "/hoy")).toBe("/hoy");
    expect(destinoActivo(DESTINOS_CONFIGURACION, "/jefatura/plantilla/alta")).toBe(
      "/jefatura/plantilla",
    );
    // Residentes y médicos de base son dos plantillas separadas, cada una con su alta.
    expect(destinoActivo(DESTINOS_CONFIGURACION, "/jefatura/residentes/alta")).toBe(
      "/jefatura/residentes",
    );
    expect(destinoActivo(DESTINOS_CONFIGURACION, "/jefatura/guardias")).toBe("/jefatura/guardias");
    expect(destinoActivo(piso, "/mas")).toBeNull();
  });

  it("atajos 1…4 a los destinos del piso y rutas del personal protegidas", () => {
    expect(DESTINOS_CON_ATAJO.map((d) => d.atajo)).toEqual([1, 2, 3, 4]);
    expect(esRutaPersonal(RUTA_MAS)).toBe(true);
    expect(esRutaPersonal(RUTA_QUIROFANO)).toBe(true);
    // Quirófano: su destino y sus pestañas del teléfono.
    const qx = BLOQUES.find((b) => b.clave === "quirofano")!;
    expect(qx.destinos.map((d) => d.etiqueta)).toEqual([
      "Mi servicio",
      "Solicitar cirugía",
      "Mis solicitudes",
      "Vigencias",
    ]);
    expect(qx.pestanas.map((d) => d.etiqueta)).toEqual(["Quirófano", "Más"]);
  });
});

describe("«Quirófano» en «Más» (decisión del jefe, 11 dic)", () => {
  it("médicos de base y residentes lo ven; el jefe no, porque ya lo tiene en su selector", () => {
    const personas = [
      { tipo: "medico_base", esJefe: false },
      { tipo: "residente", esJefe: false },
      { tipo: null, esJefe: false },
    ] as const;
    for (const p of personas)
      expect(quirofanoEnMas(p)).toMatchObject({
        href: RUTA_QUIROFANO,
        etiqueta: "Quirófano",
        icono: "bisturi",
      });
    // El mismo icono que el bloque en el selector del jefe.
    expect(quirofanoEnMas({ esJefe: false })?.icono).toBe(
      BLOQUES.find((b) => b.clave === "quirofano")!.icono,
    );
    const jefe = { tipo: "jefe", esJefe: true } as const;
    expect(quirofanoEnMas(jefe)).toBeNull();
    // No cambia los destinos de Piso de nadie ni las pestañas del teléfono.
    for (const tipo of ["jefe", "medico_base", "residente"] as const)
      expect(destinosDe(BLOQUES[0].destinos, tipo).map((d) => d.href)).not.toContain(
        RUTA_QUIROFANO,
      );
  });
});

describe("padre lógico de cada pantalla (botón de volver, punto 34)", () => {
  it("censos anteriores: el índice vuelve a Inicio; un mes, al índice; un día, a su mes", () => {
    expect(padreDeRuta("/jefatura/censos")).toEqual({
      href: "/jefatura",
      etiqueta: "Inicio",
      soloTelefono: true,
    });
    expect(padreDeRuta("/jefatura/censos/2026/12")).toEqual({
      href: "/jefatura/censos",
      etiqueta: "Censos anteriores",
      soloTelefono: false,
    });
    expect(padreDeRuta("/jefatura/censos/2026/12/06")).toEqual({
      href: "/jefatura/censos/2026/12",
      etiqueta: "Diciembre",
      soloTelefono: false,
    });
    expect(vistaDeRuta("/jefatura/censos/2026/12/06")).toEqual({ tipo: "inicio" });
  });

  it("las raíces de cada vista no tienen padre", () => {
    for (const r of ["/jefatura", "/jefatura/configuracion", "/hoy", "/censo", "/mas", "/"])
      expect(padreDeRuta(r)).toBeNull();
  });

  it("cada destino de Configuración vuelve a Configuración (solo en el teléfono)", () => {
    for (const d of DESTINOS_CONFIGURACION.filter((x) => x.href !== "/jefatura/configuracion")) {
      expect(padreDeRuta(d.href)).toEqual({
        href: "/jefatura/configuracion",
        etiqueta: "Configuración",
        soloTelefono: true,
      });
    }
    // Con consulta, barra final o ancla: la misma ruta.
    expect(padreDeRuta("/jefatura/residentes?persona=x")?.href).toBe("/jefatura/configuracion");
    expect(padreDeRuta("/jefatura/accesos/")?.href).toBe("/jefatura/configuracion");
  });

  it("lo que cuelga de un destino vuelve a ese destino, también en escritorio", () => {
    expect(padreDeRuta("/jefatura/residentes/alta")).toEqual({
      href: "/jefatura/residentes",
      etiqueta: "Residentes",
      soloTelefono: false,
    });
    expect(padreDeRuta("/jefatura/plantilla/abc/ausencia")?.etiqueta).toBe("Médicos de base");
  });

  it("pendientes antiguos y entregas anteriores vuelven a Resumen; lo desconocido de la jefatura, a Configuración", () => {
    for (const r of ["/hoy/pendientes?grupo=labs", "/hoy/entregas"])
      expect(padreDeRuta(r)).toEqual({ href: "/hoy", etiqueta: "Resumen", soloTelefono: false });
    expect(padreDeRuta("/hoy")).toBeNull();
    expect(padreDeRuta("/hoy/entrega")).toBeNull();
    expect(padreDeRuta("/jefatura/otra-cosa")?.href).toBe("/jefatura/configuracion");
  });
});

describe("consulta externa (Q2B)", () => {
  it("los residentes no ven solicitar, mis solicitudes ni vigencias; los demás sí", () => {
    const qx = BLOQUES.find((b) => b.clave === "quirofano")!;
    expect(destinosDe(qx.destinos, "residente").map((d) => d.href)).toEqual([RUTA_QUIROFANO]);
    for (const tipo of ["jefe", "medico_base"] as const)
      expect(destinosDe(qx.destinos, tipo).map((d) => d.href)).toEqual([
        RUTA_QUIROFANO,
        RUTA_SOLICITAR_EXTERNA,
        RUTA_MIS_SOLICITUDES,
        RUTA_VIGENCIAS_EXTERNA,
      ]);
    for (const r of [RUTA_SOLICITAR_EXTERNA, RUTA_MIS_SOLICITUDES, RUTA_VIGENCIAS_EXTERNA]) {
      const v = vistaDeRuta(r);
      expect(v.tipo === "bloque" && v.bloque.clave).toBe("quirofano");
      expect(esRutaPersonal(r)).toBe(true);
    }
  });

  it("en «Más», solo el médico de base: solicitar y sus solicitudes", () => {
    expect(solicitudesEnMas({ esJefe: false, tipo: "medico_base" }).map((d) => d.href)).toEqual([
      RUTA_SOLICITAR_EXTERNA,
      RUTA_MIS_SOLICITUDES,
    ]);
    expect(solicitudesEnMas({ esJefe: false, tipo: "residente" })).toEqual([]);
    expect(solicitudesEnMas({ esJefe: true, tipo: "jefe" })).toEqual([]);
  });
});
