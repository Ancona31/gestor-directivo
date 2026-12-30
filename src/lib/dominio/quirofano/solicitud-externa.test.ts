import { describe, expect, it } from "vitest";
import {
  cargaSolicitud,
  diasIncapacidadFormulario,
  faltaDelPunto,
  faltasPorPaso,
  faltasSolicitud,
  fechaEnLlano,
  formularioVacio,
  telefonoDiez,
  telefonoVisible,
  puntoConFecha,
  pacienteDeColaExterna,
  textoEnCola,
  type FilaColaExterna,
  type FormularioExterna,
} from "./solicitud-externa";
import { VIGENCIAS_DE_FABRICA } from "./vigencias";

const HOY = "2026-12-11";

function completo(): FormularioExterna {
  return {
    ...formularioVacio(),
    nss: "4316207758",
    agregado: "1m1985or",
    nombre: "  Paciente   Prueba Uno ",
    edad: "41",
    telefono: "999 000 0001",
    diagnostico: {
      codigo: { codigo: "S52.3", descripcion: "Fractura de radio" },
      texto: "Fx radio",
    },
    operacion: {
      codigo: { codigo: "79.32", descripcion: "RAFI", delServicio: true, procedimientoId: "p1" },
      texto: "RAFI de radio",
    },
    material: { requiere: false, texto: "" },
    incapacidad: { tiene: true, tipo: "RT", inicio: "2026-07-31" },
    prioritaria: true,
    ruta: "ambulatoria",
    protocolo: {
      laboratorios: { ok: true, fecha: "2026-11-18" },
      vpo: { ok: true, fecha: "2026-11-20" },
      vpa: { ok: true, fecha: "2026-11-27" },
    },
  };
}

describe("faltasSolicitud", () => {
  it("vacío: dice todo lo que falta, en el orden del formulario", () => {
    const l = faltasSolicitud(formularioVacio(), HOY, VIGENCIAS_DE_FABRICA);
    expect(l[0]).toBe("El NSS, de 10 dígitos");
    expect(l).toContain("El agregado: 8 caracteres, como 1M1985OR");
    expect(l).toContain("La prioridad");
    expect(l).toContain("Si es ambulatoria o con ingreso");
    expect(l.slice(-3)).toEqual([
      "Laboratorios: falta la fecha",
      "Valoración preoperatoria: falta la fecha",
      "Valoración preanestésica: falta la fecha",
    ]);
  });

  it("el lado no se pide ni se manda aparte: va en lo escrito y la base lo lee de ahí", () => {
    const f = completo();
    f.diagnostico = {
      codigo: { codigo: "S52.3", descripcion: "Fractura de radio", admiteLado: true },
      texto: "Fractura de radio",
    };
    expect(faltasSolicitud(f, HOY, VIGENCIAS_DE_FABRICA)).toEqual([]);
    f.diagnostico.texto = "Fractura de radio derecho";
    expect(faltasSolicitud(f, HOY, VIGENCIAS_DE_FABRICA)).toEqual([]);
    expect(cargaSolicitud(f).p_cirugia.diagnostico_texto).toBe("Fractura de radio derecho");
    expect(cargaSolicitud(f).p_cirugia).not.toHaveProperty("lado");
  });

  it("completo y vigente: nada", () => {
    expect(faltasSolicitud(completo(), HOY, VIGENCIAS_DE_FABRICA)).toEqual([]);
  });

  it("1136: el complemento es obligatorio; puede ser igual al nombre oficial (26-dic)", () => {
    const f = completo();
    const sin = { ...f, diagnostico: { ...f.diagnostico, texto: " " } };
    expect(faltasSolicitud(sin, HOY, VIGENCIAS_DE_FABRICA)).toEqual([
      expect.stringMatching(/^Falta el complemento del diagnóstico/),
    ]);
    const op = { codigo: { ...f.operacion.codigo!, nombreCatalogo: "Reducción abierta radio" } };
    expect(
      faltasSolicitud(
        { ...f, operacion: { ...op, texto: "reduccion abierta radio" } },
        HOY,
        VIGENCIAS_DE_FABRICA,
      ),
    ).toEqual([]);
    expect(
      faltasSolicitud({ ...f, operacion: { ...op, texto: "RAFI" } }, HOY, VIGENCIAS_DE_FABRICA),
    ).toEqual([]);
  });

  it("vencida: dice cuándo venció, como la base", () => {
    const f = completo();
    f.protocolo.vpa = { ok: true, fecha: "2026-09-02" };
    expect(faltasSolicitud(f, HOY, VIGENCIAS_DE_FABRICA)).toEqual([
      "Valoración preanestésica: venció el 2 de diciembre de 2026; hace falta una nueva",
    ]);
  });

  it("el día del vencimiento ya no vale; el anterior sí", () => {
    const v = { ...VIGENCIAS_DE_FABRICA };
    expect(faltaDelPunto("vpa", { ok: true, fecha: "2026-09-11" }, HOY, v)).toMatch(/venció el 11/);
    expect(faltaDelPunto("vpa", { ok: true, fecha: "2026-09-12" }, HOY, v)).toBeNull();
  });

  it("las vigencias del jefe mandan (laboratorios a 2 meses)", () => {
    const f = completo();
    f.protocolo.laboratorios = { ok: true, fecha: "2026-10-01" };
    expect(faltasSolicitud(f, HOY, VIGENCIAS_DE_FABRICA)).toEqual([]);
    expect(faltasSolicitud(f, HOY, { ...VIGENCIAS_DE_FABRICA, laboratorios: 2 })).toEqual([
      "Laboratorios: venció el 1 de diciembre de 2026; hace falta una nueva",
    ]);
  });

  it("poner la fecha palomea; borrarla quita la paloma; una vencida o futura no se da por buena", () => {
    const v = VIGENCIAS_DE_FABRICA;
    expect(puntoConFecha("")).toEqual({ ok: false, fecha: "" });
    expect(puntoConFecha("2026-12-01")).toEqual({ ok: true, fecha: "2026-12-01" });
    expect(faltaDelPunto("vpa", puntoConFecha("2026-12-01"), HOY, v)).toBeNull();
    expect(faltaDelPunto("vpa", puntoConFecha("2026-12-31"), HOY, v)).toContain("después de hoy");
    expect(faltaDelPunto("vpa", puntoConFecha("2026-01-01"), HOY, v)).toContain("venció el");
    expect(faltaDelPunto("vpa", puntoConFecha(""), HOY, v)).toContain("falta la fecha");
  });

  it("palomita sin fecha, fecha sin palomita y fecha futura", () => {
    const v = VIGENCIAS_DE_FABRICA;
    expect(faltaDelPunto("vpo", { ok: true, fecha: "" }, HOY, v)).toBe(
      "Valoración preoperatoria: falta la fecha",
    );
    expect(faltaDelPunto("vpo", { ok: false, fecha: "2026-12-01" }, HOY, v)).toBe(
      "Valoración preoperatoria: falta la palomita",
    );
    expect(faltaDelPunto("vpo", { ok: true, fecha: "2026-12-12" }, HOY, v)).toBe(
      "Valoración preoperatoria: la fecha no puede ser después de hoy",
    );
  });

  it("sangre, material e incapacidad a medias", () => {
    const f = completo();
    f.sangre = { requiere: true, paquetes: 2, tipo: null };
    f.material = { requiere: true, texto: "  " };
    f.incapacidad = { tiene: true, tipo: null, inicio: "2026-12-20" };
    expect(faltasSolicitud(f, HOY, VIGENCIAS_DE_FABRICA)).toEqual([
      "El tipo de sangre (si no se sabe, «Sin tipificar»)",
      "Qué material de osteosíntesis",
      "El tipo de incapacidad",
      "La fecha de inicio de la incapacidad no puede ser después de hoy",
    ]);
  });

  it("NSS de 11 con verificador malo y agregado fuera de formato", () => {
    const f = completo();
    f.nss = "43162077581";
    f.agregado = "1X1985OR";
    const l = faltasSolicitud(f, HOY, VIGENCIAS_DE_FABRICA);
    expect(l[0]).toBe("El NSS: el dígito verificador no coincide; revisa el número");
    expect(l[1]).toBe("El agregado: 8 caracteres, como 1M1985OR");
  });
});

describe("teléfonos de contacto", () => {
  const faltas = (telefono: string, telefono2 = "") =>
    faltasSolicitud({ ...completo(), telefono, telefono2 }, HOY, VIGENCIAS_DE_FABRICA);

  it("el primero es obligatorio y el segundo puede ir vacío", () => {
    expect(faltas("")).toEqual(["Un teléfono de contacto"]);
    expect(faltas("9990000001")).toEqual([]);
    expect(faltas("999000000")).toEqual(["El teléfono 1 lleva 10 dígitos"]);
    expect(faltas("9990000001", "123")).toEqual(["El teléfono 2 lleva 10 dígitos, o déjalo vacío"]);
    expect(faltas("", "9990000002")).toEqual(["Un teléfono de contacto"]);
  });

  it("van en 10 dígitos, sin espacios ni clave del país", () => {
    for (const t of ["999 000 0001", "(999) 000-0001", "+52 999 000 0001", "5219990000001"])
      expect(telefonoDiez(t)).toBe("9990000001");
    for (const t of ["", "999000000", "99900000011", "539990000001"])
      expect(telefonoDiez(t)).toBeNull();
    expect(telefonoVisible("+529990000001")).toBe("999 000 0001");
    expect(telefonoVisible(" 999 ")).toBe("999");
    const c = cargaSolicitud({ ...completo(), telefono2: "+52 999 000 0002" });
    expect(c.p_paciente).toMatchObject({ telefono: "9990000001", telefono_2: "9990000002" });
  });
});

describe("cargaSolicitud", () => {
  it("las observaciones van con sus renglones; vacías no van ni faltan", () => {
    const con = (observaciones: string) => ({ ...completo(), observaciones });
    expect(cargaSolicitud(con(" Vive lejos.\nSolo lunes. ")).p_cirugia.observaciones).toBe(
      "Vive lejos.\nSolo lunes.",
    );
    expect(cargaSolicitud(con(" \n ")).p_cirugia.observaciones).toBeNull();
    expect(faltasSolicitud(con(""), HOY, VIGENCIAS_DE_FABRICA)).toEqual([]);
  });

  it("lo que recibe la base", () => {
    const c = cargaSolicitud(completo());
    expect(c.p_paciente).toEqual({
      nss: "4316207758",
      agregado: "1M1985OR",
      nombre: "Paciente Prueba Uno",
      edad: 41,
      telefono: "9990000001",
      telefono_2: null,
    });
    expect(c.p_cirugia).toMatchObject({
      diagnostico_cie10: "S52.3",
      procedimiento_cie9: "79.32",
      procedimiento_id: "p1",
      prioritaria: true,
      ruta: "ambulatoria",
      sangre_paquetes: null,
      sangre_tipo: null,
    });
    expect(c.p_incapacidad).toEqual({ tiene: true, tipo: "riesgo_trabajo", inicio: "2026-07-31" });
    expect(c.p_material).toEqual({ requiere: false, texto: null });
    expect(c.p_protocolo.vpa).toEqual({ ok: true, fecha: "2026-11-27" });
  });

  it("el NSS de 11 va en su forma de 10", () => {
    const f = completo();
    f.nss = "4316207758" + "5";
    // El verificador correcto de 4316207758:
    const c = cargaSolicitud({ ...f, nss: "43162077580" });
    expect(c.p_paciente.nss.length).toBe(10);
  });
});

describe("apoyos", () => {
  it("días de incapacidad del formulario", () => {
    expect(diasIncapacidadFormulario(completo(), HOY)).toBe(133);
    expect(diasIncapacidadFormulario(formularioVacio(), HOY)).toBeNull();
  });
  it("fecha en llano y texto en cola", () => {
    expect(fechaEnLlano("2026-12-06")).toBe("6 de diciembre de 2026");
    expect(textoEnCola("2026-12-03", 5, 20)).toBe(
      "En la cola desde el 3 de diciembre · espera 5 de 20 días hábiles",
    );
  });
});

describe("pacienteDeColaExterna", () => {
  const fila: FilaColaExterna = {
    id: "c1",
    solicitud_id: "s1",
    version: 1,
    paciente_id: "p1",
    paciente: "Paciente Prueba Uno",
    edad: 41,
    nss: "4316207758",
    agregado: "1M1985OR",
    diagnostico: "Fx radio",
    diagnostico_cie10: "S52.3",
    procedimiento: "RAFI",
    procedimiento_cie9: "79.32",
    procedimiento_id: null,
    mandada_por_id: "m1",
    mandada_por: "Base Cinco",
    enviada_el: "2026-11-20",
    enviada_en: "2026-11-20T15:00:00Z",
    prioritaria: true,
    ruta: "con_ingreso",
    incapacidad_tipo: "RT",
    incapacidad_inicio: "2026-07-31",
    dias_incapacidad: 133,
    prolongada: true,
    laboratorios_fecha: "2026-11-18",
    vpo_fecha: "2026-11-20",
    vpa_fecha: "2026-11-27",
    vence_punto: "laboratorios",
    vence_el: "2027-02-18",
    vence_en_dias: 69,
    vigencia: "vigente",
    archivos: 2,
    requiere_material: true,
    material_nombre: "Placa",
    material_estado: "solicitado",
    sangre_paquetes: 2,
    sangre_tipo: "O-",
    espera_dias_habiles: 15,
    espera_semaforo: "naranja",
    orden_sugerido: 1,
  };
  it("lleva lo que pide el renglón de la cola", () => {
    expect(pacienteDeColaExterna(fila)).toMatchObject({
      id: "c1",
      origen: "externa",
      cirujano: "Base Cinco",
      mandadaPor: "Base Cinco",
      incapacidad: { tipo: "RT", inicio: "2026-07-31" },
      ruta: "con_ingreso",
      enviadaEl: "2026-11-20",
      protocolo: { laboratorios: "2026-11-18", vpo: "2026-11-20", vpa: "2026-11-27" },
      archivos: 2,
      material: { nombre: "Placa", estado: "solicitado" },
      requiereMaterial: false,
      sangre: { paquetes: 2, tipo: "O-" },
    });
  });
  it("sin incapacidad ni sangre", () => {
    const p = pacienteDeColaExterna({
      ...fila,
      incapacidad_tipo: null,
      incapacidad_inicio: null,
      sangre_paquetes: null,
      sangre_tipo: null,
      material_nombre: null,
      material_estado: null,
    });
    expect(p.incapacidad).toBeNull();
    expect(p.sangre).toBeNull();
    expect(p.material).toBeNull();
  });
  it("requiere material y aún no se pide: va como pendiente de pedir", () => {
    const p = pacienteDeColaExterna({
      ...fila,
      requiere_material: true,
      material_nombre: null,
      material_estado: null,
    });
    expect(p.requiereMaterial).toBe(true);
  });
});

describe("faltas por paso (teléfono)", () => {
  it("cada una con su paso y su nombre corto; los avisos son los de siempre", () => {
    const vacias = faltasPorPaso(formularioVacio(), HOY, VIGENCIAS_DE_FABRICA);
    expect(vacias.map((x) => x.aviso)).toEqual(
      faltasSolicitud(formularioVacio(), HOY, VIGENCIAS_DE_FABRICA),
    );
    const cortas = (paso: number) => vacias.filter((x) => x.paso === paso).map((x) => x.corto);
    expect(cortas(0)).toEqual(["NSS", "agregado", "nombre", "edad", "teléfono"]);
    expect(cortas(1)).toEqual([
      "diagnóstico",
      "operación",
      "material",
      "incapacidad",
      "prioridad",
      "ruta",
    ]);
    expect(cortas(2)).toEqual(["laboratorios", "preoperatoria", "preanestésica"]);
  });
});
