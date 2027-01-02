import { describe, expect, it } from "vitest";
import { esRutaPersonal } from "@/lib/acceso/canje";
import {
  BLOQUES,
  BLOQUES_PRONTO,
  DESTINOS_CON_ATAJO,
  DESTINOS_CONFIGURACION,
  destinoActivo,
  destinosDe,
  destinosDeQuirofanoMas,
  nombreVista,
  padreDeRuta,
  pestanasDeAdministrativo,
  pestanasDeQuirofano,
  quirofanoEnMas,
  puedeSolicitarExterna,
  RUTA_MIS_SOLICITUDES,
  RUTA_QUIROFANO_COLEGIADA,
  RUTA_AJUSTES_QUIROFANO,
  RUTA_QUIROFANO_CONFIGURACION,
  RUTA_SOLICITUDES_SERVICIO,
  RUTA_SOLICITAR_EXTERNA,
  RUTA_VIGENCIAS_EXTERNA,
  RUTA_MAS,
  RUTA_QUIROFANO,
  seccionesDelPersonal,
  RUTA_URGENCIA,
  vistaDeRuta,
  RUTA_ATENCION,
  RUTA_REPORTES,
  RUTA_CALENDARIO,
  calendarioEnMas,
} from "./bloques";

describe("navegación por bloques", () => {
  it("existen Piso, Quirófano y Administrativo; Indicadores se anuncia «pronto», sin destinos", () => {
    expect(BLOQUES.map((b) => b.etiqueta)).toEqual(["Piso", "Quirófano", "Administrativo"]);
    expect(BLOQUES_PRONTO.map((b) => b.etiqueta)).toEqual(["Indicadores"]);
    // Ningún bloque está a la vez construido y «pronto».
    expect(BLOQUES_PRONTO.some((p) => BLOQUES.some((b) => b.etiqueta === p.etiqueta))).toBe(false);
    expect(BLOQUES_PRONTO.some((b) => "destinos" in b || "href" in b)).toBe(false);
    expect(BLOQUES[0].destinos.map((d) => d.etiqueta)).toEqual([
      "Resumen de piso",
      "Censo",
      "Pase de visita",
      "Ingresar",
      "Pendientes",
      "Entrega de guardia",
    ]);
    // Pendientes: la misma lista para todos (p3).
    const piso = BLOQUES[0].destinos;
    for (const tipo of ["residente", "jefe", "medico_base", null] as const)
      expect(destinosDe(piso, tipo).map((d) => d.etiqueta)).toContain("Pendientes");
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
      "/configuracion",
      "/configuracion/piso/camas",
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
    // El cierre de una cirugía (Q3B) es de Quirófano y vuelve a «Mi servicio».
    const cierre = "/quirofano/cierre/00000000-0000-0000-0000-000000000001?via=qr";
    const vc = vistaDeRuta(cierre);
    expect(vc.tipo === "bloque" && vc.bloque.clave).toBe("quirofano");
    expect(padreDeRuta(cierre)).toEqual({
      href: RUTA_QUIROFANO,
      etiqueta: "Mi servicio",
      soloTelefono: false,
    });
  });

  it("las copias guardadas de la programación vuelven a su lista y a su pantalla", () => {
    const de = (r: string) => {
      const p = padreDeRuta(r);
      return p && [p.href, p.etiqueta, p.soloTelefono];
    };
    const lista = "/quirofano/anteriores";
    expect(de(lista)).toEqual([RUTA_QUIROFANO, "Mi servicio", false]);
    expect(de(`${lista}/2027/01`)).toEqual([lista, "Programaciones anteriores", false]);
    expect(de(`${lista}/2027/01/12`)).toEqual([`${lista}/2027/01`, "Enero", false]);
    expect(de(`${lista}/2027/13/12`)).toEqual([lista, "Programaciones anteriores", false]);
    const colegiadas = `${RUTA_QUIROFANO_COLEGIADA}/anteriores`;
    expect(de(colegiadas)).toEqual([RUTA_QUIROFANO_COLEGIADA, "Colegiada", false]);
    expect(de(`${colegiadas}/x`)).toEqual([colegiadas, "Colegiadas anteriores", false]);
  });

  it("la urgencia es del bloque Quirófano y vuelve a «Mi servicio» en todos los tamaños", () => {
    const v = vistaDeRuta(RUTA_URGENCIA);
    expect(v.tipo === "bloque" && v.bloque.clave).toBe("quirofano");
    expect(padreDeRuta(RUTA_URGENCIA)).toEqual({
      href: RUTA_QUIROFANO,
      etiqueta: "Mi servicio",
      soloTelefono: false,
    });
    // No es un destino de la barra: se entra con el botón de «Mi servicio».
    expect(BLOQUES[1].destinos.some((d) => d.href === RUTA_URGENCIA)).toBe(false);
  });

  it("el destino elegido es el más específico", () => {
    const piso = BLOQUES[0].destinos;
    expect(destinoActivo(piso, "/censo/ingresar")).toBe("/censo/ingresar");
    expect(destinoActivo(piso, "/censo/123")).toBe("/censo");
    expect(destinoActivo(piso, "/hoy/entrega")).toBe("/hoy/entrega");
    expect(destinoActivo(piso, "/hoy/pase")).toBe("/hoy/pase");
    expect(destinoActivo(piso, "/hoy")).toBe("/hoy");
    // Configuración: las siete partes; lo de dentro de una parte la marca a ella.
    expect(destinoActivo(DESTINOS_CONFIGURACION, "/configuracion/piso/camas")).toBe(
      "/configuracion/piso",
    );
    expect(destinoActivo(DESTINOS_CONFIGURACION, "/configuracion")).toBeNull();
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
      "Solicitudes",
      "Solicitar cirugía",
      "Mis solicitudes",
      "Vigencias",
      "Colegiada",
      "Ajustes de quirófano",
    ]);
    expect(qx.pestanas.map((d) => d.etiqueta)).toEqual([
      "Mi servicio",
      "Colegiada",
      "Solicitudes",
      "Más",
    ]);
  });

  it("la barra de abajo de Quirófano dice solo lo que cada quien puede abrir", () => {
    const barra = (...a: Parameters<typeof pestanasDeQuirofano>) =>
      pestanasDeQuirofano(...a).map((d) => d.etiquetaCorta ?? d.etiqueta);
    const mas = (...a: Parameters<typeof destinosDeQuirofanoMas>) =>
      destinosDeQuirofanoMas(...a).map((d) => d.etiqueta);
    expect(barra("jefe", true)).toEqual(["Mi servicio", "Colegiada", "Solicitudes", "Más"]);
    expect(barra("medico_base")).toEqual(["Mi servicio", "Solicitar", "Solicitudes", "Más"]);
    expect(barra("residente")).toEqual(["Mi servicio", "Más"]);
    expect(barra(null)).toEqual(["Mi servicio", "Más"]);
    // «Ajustes de quirófano» pasa a «Más», solo para la jefatura.
    expect(mas("jefe", true)).toEqual([
      "Solicitar cirugía",
      "Mis solicitudes",
      "Ajustes de quirófano",
    ]);
    expect(mas("medico_base")).toEqual(["Vigencias"]);
    expect(mas("residente")).toEqual([]);
  });

  it("la configuración del quirófano solo la ven el jefe y su suplente (Q1P)", () => {
    const qx = BLOQUES.find((b) => b.clave === "quirofano")!;
    // El jefe tiene las vigencias dentro de Configuración (su pestaña «Vigencias»).
    // «Ajustes de quirófano» lleva a la parte Quirófano del engrane (entrega 2A).
    expect(destinosDe(qx.destinos, "jefe", true).map((d) => d.href)).toEqual([
      RUTA_QUIROFANO,
      RUTA_SOLICITUDES_SERVICIO,
      RUTA_SOLICITAR_EXTERNA,
      RUTA_MIS_SOLICITUDES,
      RUTA_QUIROFANO_COLEGIADA,
      RUTA_AJUSTES_QUIROFANO,
    ]);
    expect(RUTA_AJUSTES_QUIROFANO).toBe("/configuracion/quirofano");
    // Un médico de base o residente (aun con tipo «jefe» en un dispositivo propio) no la ve; la
    // colegiada tampoco (E4B: «la colegiada no la ven ellos», 11-dic).
    for (const tipo of ["jefe", "medico_base", "residente", null] as const)
      expect(
        destinosDe(qx.destinos, tipo).some(
          (d) => d.href === RUTA_AJUSTES_QUIROFANO || d.href === RUTA_QUIROFANO_COLEGIADA,
        ),
      ).toBe(false);
    // En el teléfono, la colegiada vuelve a «Mi servicio».
    expect(padreDeRuta(RUTA_QUIROFANO_COLEGIADA)).toEqual({
      href: RUTA_QUIROFANO,
      etiqueta: "Mi servicio",
      soloTelefono: true,
    });
    // El concentrado de solicitudes (E4D), igual: solo jefe y suplente.
    for (const tipo of ["jefe", "medico_base", "residente", null] as const)
      expect(destinosDe(qx.destinos, tipo).some((d) => d.href === RUTA_SOLICITUDES_SERVICIO)).toBe(
        false,
      );
    expect(destinoActivo(qx.destinos, RUTA_SOLICITUDES_SERVICIO)).toBe(RUTA_SOLICITUDES_SERVICIO);
    expect(padreDeRuta(RUTA_SOLICITUDES_SERVICIO)).toBeNull();
    // Sus grupos son de Configuración (el engrane), no del bloque.
    expect(vistaDeRuta(`${RUTA_AJUSTES_QUIROFANO}/servicios`).tipo).toBe("configuracion");
    expect(padreDeRuta(`${RUTA_AJUSTES_QUIROFANO}/festivos`)).toEqual({
      href: RUTA_AJUSTES_QUIROFANO,
      etiqueta: "Quirófano",
      soloTelefono: true,
    });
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
    for (const r of [
      "/jefatura",
      "/jefatura/configuracion",
      "/configuracion",
      "/hoy",
      "/censo",
      "/mas",
      "/",
    ])
      expect(padreDeRuta(r)).toBeNull();
  });

  it("cada parte vuelve a Configuración y las pantallas de antes a su parte (solo en el teléfono)", () => {
    for (const d of DESTINOS_CONFIGURACION) {
      expect(padreDeRuta(d.href)).toEqual({
        href: "/configuracion",
        etiqueta: "Configuración",
        soloTelefono: true,
      });
    }
    for (const [r, href, etiqueta] of [
      ["/jefatura/plantilla", "/configuracion/personas", "Personas y acceso"],
      ["/jefatura/residentes?persona=x", "/configuracion/personas", "Personas y acceso"],
      ["/jefatura/accesos/", "/configuracion/personas", "Personas y acceso"],
      ["/jefatura/servicio", "/configuracion/piso", "Piso"],
      ["/jefatura/guardias", "/configuracion/personas", "Personas y acceso"],
      ["/jefatura/turnos", "/configuracion/hospital", "Hospital e identidad"],
      ["/jefatura/mi-pin", "/configuracion/cuenta", "Mi cuenta"],
    ] as const)
      expect(padreDeRuta(r)).toEqual({ href, etiqueta, soloTelefono: true });
  });

  it("lo de dentro de una parte vuelve a su página de arriba, también en escritorio", () => {
    expect(padreDeRuta("/configuracion/piso/camas")).toEqual({
      href: "/configuracion/piso",
      etiqueta: "Piso",
      soloTelefono: true,
    });
    expect(padreDeRuta("/configuracion/piso/guardias/rol")).toEqual({
      href: "/configuracion/piso/guardias",
      etiqueta: "Rol y entrega",
      soloTelefono: false,
    });
    expect(padreDeRuta("/configuracion/hospital/horario")?.etiqueta).toBe("Hospital e identidad");
  });

  it("lo que cuelga de un destino vuelve a ese destino, también en escritorio", () => {
    expect(padreDeRuta("/jefatura/residentes/alta")).toEqual({
      href: "/jefatura/residentes",
      etiqueta: "Residentes",
      soloTelefono: false,
    });
    expect(padreDeRuta("/jefatura/plantilla/abc/ausencia")?.etiqueta).toBe("Médicos de base");
    // Material: sus secciones vuelven a la parte.
    expect(padreDeRuta("/configuracion/material/claves?clave=060.899.1808")).toEqual({
      href: "/configuracion/material",
      etiqueta: "Material",
      soloTelefono: true,
    });
  });

  it("pendientes antiguos y entregas anteriores vuelven a Resumen; lo desconocido de la jefatura, a Configuración", () => {
    for (const r of ["/hoy/pendientes?grupo=labs", "/hoy/entregas"])
      expect(padreDeRuta(r)).toEqual({ href: "/hoy", etiqueta: "Resumen", soloTelefono: false });
    expect(padreDeRuta("/hoy")).toBeNull();
    expect(padreDeRuta("/hoy/entrega")).toBeNull();
    expect(padreDeRuta("/jefatura/otra-cosa")?.href).toBe("/configuracion");
  });
});

describe("consulta externa (Q2B) dentro del bloque Quirófano", () => {
  it("el médico de base solicita, ve las suyas y las vigencias; el residente no", () => {
    const qx = BLOQUES.find((b) => b.clave === "quirofano")!;
    expect(destinosDe(qx.destinos, "residente").map((d) => d.href)).toEqual([RUTA_QUIROFANO]);
    expect(destinosDe(qx.destinos, null).map((d) => d.href)).toEqual([RUTA_QUIROFANO]);
    for (const tipo of ["jefe", "medico_base"] as const)
      expect(destinosDe(qx.destinos, tipo).map((d) => d.href)).toEqual([
        RUTA_QUIROFANO,
        RUTA_SOLICITAR_EXTERNA,
        RUTA_MIS_SOLICITUDES,
        RUTA_VIGENCIAS_EXTERNA,
      ]);
    expect(puedeSolicitarExterna("medico_base")).toBe(true);
    expect(puedeSolicitarExterna("jefe")).toBe(true);
    expect(puedeSolicitarExterna("residente")).toBe(false);
    expect(puedeSolicitarExterna(null)).toBe(false);
  });

  it("las rutas son del bloque y del personal; las vigencias, una sección de Configuración", () => {
    const qx = BLOQUES.find((b) => b.clave === "quirofano")!;
    expect(RUTA_VIGENCIAS_EXTERNA).toBe(`${RUTA_QUIROFANO_CONFIGURACION}/vigencias`);
    for (const r of [RUTA_SOLICITAR_EXTERNA, RUTA_MIS_SOLICITUDES, RUTA_VIGENCIAS_EXTERNA]) {
      const v = vistaDeRuta(r);
      expect(v.tipo === "bloque" && v.bloque.clave).toBe("quirofano");
      expect(esRutaPersonal(r)).toBe(true);
    }
    // El médico marca «Vigencias»; el jefe, «Configuración» (el destino más largo que la contiene).
    expect(destinoActivo(destinosDe(qx.destinos, "medico_base"), RUTA_VIGENCIAS_EXTERNA)).toBe(
      RUTA_VIGENCIAS_EXTERNA,
    );
    // El jefe las tiene en Configuración › Quirófano (su página de antes lo manda ahí).
    expect(destinoActivo(destinosDe(qx.destinos, "jefe", true), RUTA_VIGENCIAS_EXTERNA)).toBe(
      RUTA_QUIROFANO,
    );
  });

  it("solicitar y mis solicitudes vuelven a «Mi servicio» en el teléfono", () => {
    for (const r of [RUTA_SOLICITAR_EXTERNA, RUTA_MIS_SOLICITUDES, `${RUTA_MIS_SOLICITUDES}?x=1`])
      expect(padreDeRuta(r)).toEqual({
        href: RUTA_QUIROFANO,
        etiqueta: "Mi servicio",
        soloTelefono: true,
      });
    expect(padreDeRuta(RUTA_QUIROFANO)).toBeNull();
    expect(padreDeRuta(RUTA_QUIROFANO_CONFIGURACION)).toBeNull();
  });
});

describe("«Quirófano» en la barra lateral del personal (decisión del jefe, 11 dic)", () => {
  const hrefs = (tipo: Parameters<typeof seccionesDelPersonal>[0], clave: string) =>
    seccionesDelPersonal(tipo)
      .find((s) => s.bloque.clave === clave)
      ?.destinos.map((d) => d.href) ?? null;

  it("médico de base: Piso, Administrativo y Quirófano con Mi servicio, Solicitar, Mis solicitudes y Vigencias", () => {
    expect(seccionesDelPersonal("medico_base").map((s) => s.bloque.etiqueta)).toEqual([
      "Piso",
      "Quirófano",
      "Administrativo",
    ]);
    expect(hrefs("medico_base", "quirofano")).toEqual([
      RUTA_QUIROFANO,
      RUTA_SOLICITAR_EXTERNA,
      RUTA_MIS_SOLICITUDES,
      RUTA_VIGENCIAS_EXTERNA,
    ]);
  });

  it("residente y computadora del piso: en Quirófano solo Mi servicio", () => {
    for (const tipo of ["residente", null] as const)
      expect(hrefs(tipo, "quirofano")).toEqual([RUTA_QUIROFANO]);
  });

  it("Administrativo: el Calendario, para cada persona del servicio; la computadora del piso, no", () => {
    for (const tipo of ["medico_base", "residente"] as const) {
      expect(hrefs(tipo, "administrativo")).toEqual([RUTA_CALENDARIO]);
      expect(calendarioEnMas({ esJefe: false, tipo })?.href).toBe(RUTA_CALENDARIO);
    }
    expect(seccionesDelPersonal(null).map((s) => s.bloque.clave)).toEqual(["piso", "quirofano"]);
    expect(calendarioEnMas({ esJefe: false, tipo: null })).toBeNull();
    // El jefe (y su suplente) lo tienen en su selector: sin repetirlo en «Más».
    expect(calendarioEnMas({ esJefe: true, tipo: "medico_base" })).toBeNull();
    for (const r of [`${RUTA_CALENDARIO}?vista=dia`, RUTA_ATENCION, RUTA_REPORTES])
      expect(vistaDeRuta(r)).toMatchObject({
        tipo: "bloque",
        bloque: { clave: "administrativo" },
      });
    expect(padreDeRuta(RUTA_ATENCION)).toBeNull();
    expect(padreDeRuta(RUTA_CALENDARIO)).toBeNull();
  });

  it("Atención a pacientes y Reportes, solo el jefe y su suplente; en el teléfono, en su barra de abajo", () => {
    const { destinos } = BLOQUES.find((b) => b.clave === "administrativo")!;
    const deJefe = [RUTA_CALENDARIO, RUTA_ATENCION, RUTA_REPORTES];
    expect(destinosDe(destinos, "jefe", true).map((d) => d.href)).toEqual(deJefe);
    expect(pestanasDeAdministrativo(true)?.map((d) => d.href)).toEqual(deJefe);
    expect(pestanasDeAdministrativo(false)).toBeNull();
    for (const r of [RUTA_ATENCION, RUTA_REPORTES]) expect(destinoActivo(destinos, r)).toBe(r);
  });

  it("nadie que no sea jefe ve Configuración, ni otros bloques; Piso no cambia", () => {
    for (const tipo of ["medico_base", "residente", null] as const) {
      const todas = seccionesDelPersonal(tipo).flatMap((s) => s.destinos.map((d) => d.href));
      expect(todas).not.toContain(RUTA_AJUSTES_QUIROFANO);
      expect(todas.some((h) => h.startsWith("/jefatura") || h.startsWith("/colegiada"))).toBe(
        false,
      );
      expect(hrefs(tipo, "piso")).toEqual(destinosDe(BLOQUES[0].destinos, tipo).map((d) => d.href));
    }
    // Solo los bloques que existen (los de «pronto» no se ofrecen al personal).
    expect(seccionesDelPersonal("medico_base").map((s) => s.bloque.clave)).toEqual(
      BLOQUES.map((b) => b.clave),
    );
  });
});
