import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { datosDemo } from "@/lib/pdf/plantillas/formatos/demo";
import {
  borradorRayos,
  borradorResumen,
  camposFijos,
  CATALOGOS_FABRICA,
  conCamposFijos,
  conFirmasGuardadas,
  contenidoInicial,
  diagnosticoImpreso,
  MAX_SOLICITUDES_JUNTAS,
  tandasDeSolicitudes,
  ErrorContenido,
  FORMATOS,
  FORMATOS_DE_PENDIENTE,
  FORMATOS_DE_PISO,
  esFormatoRetirado,
  formatoAlCompletar,
  LIMITE,
  normalizarCatalogos,
  normalizarContenido,
  normalizarDatosFormato,
  resumenContenido,
  seEmite,
} from "./formatos";

describe("qué formato pide cada pendiente", () => {
  it("es la misma tabla que la base (app.formatos_de_pendiente, completa desde 0565)", () => {
    const sql = readFileSync(
      path.join(process.cwd(), "supabase/migrations/0565_pendientes_con_categoria.sql"),
      "utf8",
    );
    const cuerpo = sql.slice(sql.indexOf("app.formatos_de_pendiente(t public.tipo_pendiente)"));
    const enBase = Object.fromEntries(
      [
        ...cuerpo.slice(0, cuerpo.indexOf("$$;")).matchAll(/when '(\w+)' then array\[([^\]]+)\]/g),
      ].map((m) => [m[1], m[2].split(",").map((x) => x.trim().replace(/'/g, ""))]),
    );
    expect(enBase).toEqual(FORMATOS_DE_PENDIENTE);
    // La interconsulta: dentro de la unidad la 4-30-200 (primera, por omisión); fuera, la 4-30-8.
    expect(enBase.interconsulta).toEqual(["servicios", "referencia"]);
  });

  it("al completar: laboratorios y rayos → estudios; VPO → 4-30-200; traslado → 4-30-8; sangre → hemoderivados", () => {
    expect(formatoAlCompletar("hb_posquirurgica")).toBe("estudios");
    expect(formatoAlCompletar("rx_control")).toBe("estudios");
    expect(formatoAlCompletar("vpo")).toBe("servicios");
    expect(formatoAlCompletar("envio_tercer_nivel")).toBe("referencia");
    expect(formatoAlCompletar("transfundir")).toBe("transfusion");
    // «Otro» no se sabe si es dentro o fuera; «Programar» se cierra sola: van por «Formatos».
    expect(formatoAlCompletar("otro")).toBeNull();
    expect(formatoAlCompletar("programar_cirugia")).toBeNull();
    expect(formatoAlCompletar("curacion")).toBeNull();
  });

  it("el vale de material ya no se emite, pero no está retirado: se reimprime y sigue en blanco", () => {
    expect(seEmite("material")).toBe(false);
    expect(esFormatoRetirado("material")).toBe(false);
    expect(FORMATOS_DE_PISO).toContain("material");
    expect(formatoAlCompletar("material_osteosintesis")).toBeNull();
    expect(FORMATOS.filter((f) => !seEmite(f))).toEqual(["hoja_quirurgica", "material"]);
  });
});

describe("lo capturado se cierra contra listas", () => {
  it("descarta lo desconocido y recorta lo largo", () => {
    const c = normalizarContenido("estudios", {
      laboratorio: {
        estudios: ["Biometría hemática", "Biometría hemática", 4],
        prioridad: "ya",
        otros: "x".repeat(900),
      },
      rayos: { regiones: ["huesos", "marte"], proyecciones: ["AP", "Cenital"] },
      servicio_id: "ajeno",
    });
    expect(c).toEqual({
      laboratorio: {
        estudios: ["Biometría hemática"],
        prioridad: "ordinaria",
        otros: "x".repeat(LIMITE.otrosLab),
      },
      rayos: { regiones: ["huesos"], proyecciones: ["AP"] },
    });
    expect(() => normalizarContenido("estudios", { laboratorio: { estudios: [] } })).toThrow(
      ErrorContenido,
    );
    expect(() => normalizarContenido("servicios", { motivo: "x" })).toThrow(/servicio/);
    expect(normalizarContenido("referencia", { motivo: 9, prioridad: "urgente" })).toEqual({
      prioridad: "urgente",
    });
    expect(normalizarContenido("transfusion", { paquetes: "3", hora_operacion: "25:00" })).toEqual({
      producto: "concentrado",
      prioridad: "ordinaria",
      paquetes: 3,
    });
  });

  it("todos los formatos aceptan su contenido inicial", () => {
    const d = datosDemo();
    for (const f of FORMATOS) {
      const c = contenidoInicial(f, d, CATALOGOS_FABRICA, null);
      expect(normalizarContenido(f, c), f).toEqual(c);
    }
  });
});

describe("lo que llega marcado", () => {
  const d = datosDemo();
  it("Hb posquirúrgica: biometría (y lo pedido al ingresar); urgente", () => {
    const c = contenidoInicial("estudios", d, CATALOGOS_FABRICA, {
      id: "x",
      tipo: "hb_posquirurgica",
      descripcion: "Hb posquirúrgica: biometría hemática y química sanguínea",
    });
    expect(c.laboratorio?.estudios).toEqual(["Biometría hemática", "Química sanguínea"]);
    expect(c.laboratorio?.prioridad).toBe("urgente");
    expect(c.rayos).toBeUndefined();
  });

  it("«Laboratorio» con estudios marcados (0962): cada uno en su renglón; lo demás en «Otros»", () => {
    const c = contenidoInicial("estudios", d, CATALOGOS_FABRICA, {
      id: "x",
      tipo: "lab_especial",
      descripcion: "Labs: Hb, glucosa, procalcitonina · Ferritina",
      datos: {
        escrito: true,
        estudios: ["hb", "glucosa", "plaquetas", "procalcitonina"],
        raro: "Ferritina",
      },
    });
    expect(c.laboratorio?.estudios).toEqual(["Biometría hemática", "Química sanguínea"]);
    expect(c.laboratorio?.otros).toBe("procalcitonina, Ferritina");
  });

  it("vale de material: lo escrito en el pendiente nunca se convierte en pieza (23 dic)", () => {
    expect(
      contenidoInicial("material", d, CATALOGOS_FABRICA, {
        id: "x",
        tipo: "material_osteosintesis",
        descripcion: " Placa DCP 4.5 de 8 orificios ",
      }).material,
    ).toEqual([]);
    expect(
      contenidoInicial("material", d, CATALOGOS_FABRICA, {
        id: "x",
        tipo: "material_osteosintesis",
      }).material,
    ).toEqual([]);
  });

  it("hemoderivados: «Transfusiones previas» arranca en «No» también para donadores (n1)", () => {
    for (const tipo of ["transfundir", "donadores"] as const)
      expect(
        contenidoInicial("transfusion", d, CATALOGOS_FABRICA, {
          id: "x",
          tipo,
          datos: tipo === "donadores" ? { paquetes: 2 } : {},
        }).transfusiones_previas,
        tipo,
      ).toBe("no");
  });

  it("prequirúrgicos: el paquete de la jefatura; TSH: perfil tiroideo", () => {
    expect(
      contenidoInicial("estudios", d, CATALOGOS_FABRICA, { id: "x", tipo: "labs_prequirurgicos" })
        .laboratorio?.estudios,
    ).toEqual(CATALOGOS_FABRICA.prequirurgicos);
    expect(
      contenidoInicial("estudios", d, CATALOGOS_FABRICA, { id: "x", tipo: "tomar_tsh" }).laboratorio
        ?.estudios,
    ).toEqual(["Perfil tiroideo / TSH"]);
  });

  it("rayos: huesos con AP y lateral de la región y el lado; tórax PA para la tele", () => {
    const c = contenidoInicial("estudios", d, CATALOGOS_FABRICA, { id: "x", tipo: "rx_control" });
    expect(c.rayos?.regiones).toEqual(["huesos"]);
    expect(c.rayos?.datos_clinicos).toBe(
      "Rx AP y lateral de fémur derecho. Control posquirúrgico.",
    );
    expect(
      contenidoInicial("estudios", d, CATALOGOS_FABRICA, { id: "x", tipo: "rx_torax" }).rayos
        ?.regiones,
    ).toEqual(["torax"]);
    expect(
      borradorRayos({ ...d, estancia: { ...d.estancia, region: "rodilla" } }, ["AP", "Lateral"]),
    ).toBe("Rx AP y lateral de rodilla derecha.");
  });

  it("VPO: Medicina Interna con el motivo redactado; resumen del 4-30-8 con lo de la ficha", () => {
    const c = contenidoInicial("servicios", d, CATALOGOS_FABRICA, { id: "x", tipo: "vpo" });
    expect(c.para).toMatch(/Medicina Interna/);
    expect(c.motivo).toMatch(/valoración preoperatoria/);
    const r = borradorResumen(d);
    expect(r).toMatch(/^Masculino de 78 años que ingresa el 30\/11\/2026/);
    expect(r).toMatch(/hipertensión arterial/);
    expect(r).toMatch(/Hemoglobina 11.8 g\/dL/);
  });

  it("consentimiento: el texto del servicio; resumen de lo emitido en una línea", () => {
    const c = contenidoInicial("consentimiento", d, CATALOGOS_FABRICA, null);
    expect(c.riesgos).toBe(CATALOGOS_FABRICA.riesgos);
    expect(c.tipo).toBe("electiva");
    expect(
      resumenContenido("estudios", {
        laboratorio: { estudios: ["Biometría hemática"] },
        rayos: { regiones: ["huesos"] },
      }),
    ).toBe("Laboratorio: Biometría hemática · Rayos X: Huesos");
  });
});

describe("diagnóstico y procedimiento fijos (1137)", () => {
  const d = datosDemo();
  it("4-30-8: el diagnóstico de envío es el del internamiento, aunque el navegador mande otro", () => {
    expect(camposFijos("referencia", d)).toEqual({
      diagnostico: "Fractura transtrocantérica de fémur derecho (S72.1)",
    });
    const c = conCamposFijos(
      "referencia",
      { prioridad: "ordinario", diagnostico: "Otra cosa escrita a mano" },
      d,
    );
    expect(c.diagnostico).toBe("Fractura transtrocantérica de fémur derecho (S72.1)");
    expect(contenidoInicial("referencia", d, CATALOGOS_FABRICA, null).diagnostico).toBe(
      c.diagnostico,
    );
  });
  it("consentimiento: diagnóstico previo y procedimiento proyectado de su cirugía, con su código", () => {
    const f = camposFijos("consentimiento", d);
    expect(f).toEqual({
      diagnostico: "Fractura transtrocantérica de fémur derecho (S72.1)",
      procedimiento: "Osteosíntesis con clavo centromedular de fémur derecho (79.35)",
    });
    const c = conCamposFijos("consentimiento", { diagnostico: "x", procedimiento: "y" }, d);
    expect(c).toMatchObject(f);
    expect(contenidoInicial("consentimiento", d, CATALOGOS_FABRICA, null)).toMatchObject(f);
  });
  it("consentimiento sin cirugía: el procedimiento no es fijo y se queda lo escrito", () => {
    const sinCx = { ...d, cirugia: null };
    expect(camposFijos("consentimiento", sinCx)).toEqual({
      diagnostico: "Fractura transtrocantérica de fémur derecho (S72.1)",
    });
    const c = conCamposFijos("consentimiento", { procedimiento: "Artroscopia de rodilla" }, sinCx);
    expect(c.procedimiento).toBe("Artroscopia de rodilla");
  });
  it("otros formatos no tienen nada fijo", () => {
    expect(camposFijos("servicios", d)).toEqual({});
    expect(conCamposFijos("servicios", { para: "Cardiología", diagnostico: "z" }, d)).toEqual({
      para: "Cardiología",
      diagnostico: "z",
    });
  });
  it("paciente de antes sin complemento: la descripción oficial, no solo el código", () => {
    expect(
      diagnosticoImpreso({
        diagnosticoTexto: null,
        diagnosticoCie10: "S72.1",
        diagnosticoDescripcion: "Fractura pertrocanteriana",
        lado: "derecho",
      }),
    ).toBe("Fractura pertrocanteriana derecho (S72.1)");
    expect(
      diagnosticoImpreso({ diagnosticoTexto: null, diagnosticoCie10: "S72.1", lado: null }),
    ).toBe("S72.1");
  });
});

describe("lecturas tolerantes", () => {
  it("datos y catálogos raros no rompen: valen los de fábrica", () => {
    const d = normalizarDatosFormato({
      paciente: { nombre: "X", sexo: "Z" },
      labs: { hb: { valor: "9.1" } },
    });
    expect(d.paciente.sexo).toBeNull();
    expect(d.labs.hb).toBe(9.1);
    expect(d.cirugia).toBeNull();
    const c = normalizarCatalogos({ laboratorio: [], riesgos: 4 });
    expect(c.laboratorio).toEqual(CATALOGOS_FABRICA.laboratorio);
    expect(c.riesgos).toBe(CATALOGOS_FABRICA.riesgos);
  });
});

describe("«Imprimir todas» por tandas (26 dic)", () => {
  it("reparte todas, en su orden, sin pasar del máximo de un PDF", () => {
    const todas = Array.from({ length: 2 * MAX_SOLICITUDES_JUNTAS + 5 }, (_, i) => i);
    const tandas = tandasDeSolicitudes(todas);
    expect(tandas.map((t) => t.length)).toEqual([
      MAX_SOLICITUDES_JUNTAS,
      MAX_SOLICITUDES_JUNTAS,
      5,
    ]);
    expect(tandas.flat()).toEqual(todas);
    expect(tandasDeSolicitudes(todas.slice(0, MAX_SOLICITUDES_JUNTAS))).toHaveLength(1);
    expect(tandasDeSolicitudes([])).toEqual([]);
  });
});

// 1503 y 1512: la reimpresión lleva a los de la primera vez, no a los de hoy.
describe("las firmas guardadas con la hoja", () => {
  const datos = datosDemo();
  const firma = { nombre: "Dra. Firma De Prueba", matricula: "99000011", tipo: "medico_base" };
  const autoriza = {
    persona: "00000000-0000-0000-0000-000000000001",
    nombre: "Dr. Directivo De Prueba",
    matricula: null,
    tipo: "medico_base",
    suplente: true,
  };
  it("mandan sobre las de hoy, cada una en su renglón", () => {
    const d = conFirmasGuardadas(datos, { firma, autoriza });
    expect(d.firma).toMatchObject({ nombre: firma.nombre, matricula: "99000011" });
    // Sin su matrícula, no toma la del jefe de hoy.
    expect(d.jefe).toMatchObject({ nombre: autoriza.nombre, matricula: null, suplente: true });
    expect({ ...d, firma: datos.firma, jefe: datos.jefe }).toEqual(datos);
  });
  it("sin nada guardado, quedan las de hoy", () => {
    expect(conFirmasGuardadas(datos, null)).toEqual(datos);
    expect(conFirmasGuardadas(datos, { firma: null, autoriza: null })).toEqual(datos);
  });
});
