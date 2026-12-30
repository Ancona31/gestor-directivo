import { describe, expect, it } from "vitest";
import {
  cargaUrgencia,
  conPacienteDelCenso,
  formularioConPaciente,
  faltasUrgencia,
  formularioUrgenciaVacio,
  guardiaDe,
  hojasDelPaquete,
  horaEnZona,
  nombreMotivo,
  textoGuardia,
  urgenciaDeLaBase,
  type FormularioUrgencia,
  type PacienteDelCenso,
} from "./urgencias";

const CDMX = "America/Mexico_City"; // UTC−6, sin horario de verano
const TIJUANA = "America/Tijuana"; // UTC−8 en diciembre

describe("guardiaDe (espejo de app.guardia_de_la_unidad)", () => {
  it("una urgencia de las 03:40 cuenta en la guardia que empezó el día anterior", () => {
    expect(guardiaDe(new Date("2026-12-10T09:40:00Z"), CDMX)).toBe("2026-12-09");
  });
  it("las 06:59 siguen en la anterior; las 07:00 abren la del día", () => {
    expect(guardiaDe(new Date("2026-12-10T12:59:00Z"), CDMX)).toBe("2026-12-09");
    expect(guardiaDe(new Date("2026-12-10T13:00:00Z"), CDMX)).toBe("2026-12-10");
    expect(guardiaDe(new Date("2026-12-11T05:59:00Z"), CDMX)).toBe("2026-12-10");
  });
  it("cada unidad con su zona", () => {
    // Las 08:00 de Ciudad de México son las 06:00 de Tijuana.
    const t = new Date("2026-12-10T14:00:00Z");
    expect(guardiaDe(t, CDMX)).toBe("2026-12-10");
    expect(guardiaDe(t, TIJUANA)).toBe("2026-12-09");
  });
  it("cruza el fin de año", () => {
    expect(guardiaDe(new Date("2027-01-01T08:00:00Z"), CDMX)).toBe("2026-12-31");
  });
});

describe("textos", () => {
  it("guardia en llano", () => {
    expect(textoGuardia("2026-12-09")).toBe("Guardia del miércoles 9 de diciembre");
    expect(textoGuardia("2027-01-03")).toBe("Guardia del domingo 3 de enero");
  });
  it("hora en la zona de la unidad", () => {
    expect(horaEnZona("2026-12-10T09:40:00Z", CDMX)).toBe("03:40");
    expect(horaEnZona("2026-12-10T09:40:00Z", TIJUANA)).toBe("01:40");
  });
  it("motivo", () => {
    expect(nombreMotivo("sindrome_compartimental")).toBe("Síndrome compartimental");
    expect(nombreMotivo("otro", "  Herida por proyectil ")).toBe("Herida por proyectil");
    expect(nombreMotivo("otro", "")).toBe("Otro");
  });
});

describe("paquete", () => {
  it("tres hojas con sangre; dos sin sangre (no hay hoja aparte de pruebas cruzadas)", () => {
    expect(hojasDelPaquete(2)).toBe(3);
    expect(hojasDelPaquete(0)).toBe(2);
    expect(hojasDelPaquete(null)).toBe(2);
  });
});

const CIE10 = { codigo: "S82.2", descripcion: "Fractura de la diáfisis de la tibia" };
const CIE9 = { codigo: "78.17", descripcion: "Aplicación de fijador externo, tibia y peroné" };

function completo(cambio: Partial<FormularioUrgencia> = {}): FormularioUrgencia {
  return {
    ...formularioUrgenciaVacio("c1"),
    modo: "nuevo",
    nombre: "Paciente Prueba Urgencia",
    diagnostico: { codigo: CIE10, texto: "Fractura expuesta de tibia" },
    operacion: { codigo: CIE9, texto: "Fijación externa" },
    motivo: "fractura_expuesta",
    ...cambio,
  };
}

describe("formulario", () => {
  it("vacío: falta todo lo mínimo, en orden", () => {
    expect(faltasUrgencia(formularioUrgenciaVacio(), 2026)).toEqual([
      "paciente",
      "diagnóstico",
      "cirugía",
      "motivo",
      "cirujano",
    ]);
  });
  it("1136: con código y sin complemento, falta el complemento", () => {
    const f = completo();
    expect(faltasUrgencia({ ...f, operacion: { ...f.operacion, texto: "" } }, 2026)).toEqual([
      "complemento de la cirugía",
    ]);
    expect(faltasUrgencia({ ...f, diagnostico: { ...f.diagnostico, texto: "" } }, 2026)).toEqual([
      "complemento del diagnóstico",
    ]);
  });
  it("paciente nuevo sin NSS: provisional, nada más que pedir", () => {
    const f = completo();
    expect(faltasUrgencia(f, 2026)).toEqual([]);
    const c = cargaUrgencia(f);
    expect(c.p_paciente).toEqual({
      nombre: "Paciente Prueba Urgencia",
      edad: null,
      sexo: null,
      nss: null,
      agregado: null,
    });
    expect(c.p_datos.entrada_local).toBeNull();
    expect(c.p_datos.sangre_tipo).toBeNull();
  });
  it("con NSS: debe ser válido; el agregado, si va, también", () => {
    expect(faltasUrgencia(completo({ sinNss: false, nss: "123" }), 2026)).toEqual(["NSS válido"]);
    expect(
      faltasUrgencia(completo({ sinNss: false, nss: "4119903374", agregado: "XX" }), 2026),
    ).toEqual(["agregado válido"]);
    const c = cargaUrgencia(completo({ sinNss: false, nss: "4119903374", agregado: "1m1998or" }));
    expect(c.p_paciente).toMatchObject({ nss: "4119903374", agregado: "1M1998OR" });
  });
  it("sangre: con paquetes pide el tipo; «otro» pide cuál; el material, qué", () => {
    expect(faltasUrgencia(completo({ paquetes: 2 }), 2026)).toEqual(["tipo de sangre"]);
    expect(faltasUrgencia(completo({ motivo: "otro", motivoTexto: "a" }), 2026)).toEqual([
      "cuál motivo",
    ]);
    expect(faltasUrgencia(completo({ material: { requiere: true, texto: " " } }), 2026)).toEqual([
      "qué material",
    ]);
    const c = cargaUrgencia(
      completo({ paquetes: 2, tipoSangre: "O-", entrada: "2026-12-10T03:40" }),
    );
    expect(c.p_datos).toMatchObject({
      sangre_paquetes: 2,
      sangre_tipo: "O-",
      entrada_local: "2026-12-10T03:40",
    });
  });
  it("del censo: precarga diagnóstico, tipo de sangre y al tratante como cirujano", () => {
    const p: PacienteDelCenso = {
      estanciaId: "e1",
      paciente: "Paciente Censo",
      cama: "306-B",
      edad: 28,
      sexo: "M",
      nss: "4119903374",
      agregado: "1M1998OR",
      tipoSangre: "O+",
      diagnosticoCie10: "S82.2",
      diagnosticoTexto: "Fractura expuesta de tibia derecha",
      tratanteId: "t1",
      urgenciaAbierta: false,
    };
    const f = conPacienteDelCenso(formularioUrgenciaVacio(), p, CIE10.descripcion);
    expect(f.estanciaId).toBe("e1");
    expect(f.diagnostico).toEqual({ codigo: CIE10, texto: "Fractura expuesta de tibia derecha" });
    expect(f.tipoSangre).toBe("O+");
    expect(f.cirujanoId).toBe("t1");
    expect(cargaUrgencia(f).p_paciente).toEqual({ estancia_id: "e1" });
    // El cirujano ya elegido no se pisa.
    expect(conPacienteDelCenso(formularioUrgenciaVacio("yo"), p, null).cirujanoId).toBe("yo");
  });
  it("abierto desde su ficha, llega elegido; con una urgencia sin cerrar, no", () => {
    const p = {
      estanciaId: "e1",
      paciente: "Paciente Ficticio",
      cama: null,
      edad: 40,
      sexo: null,
      nss: null,
      agregado: null,
      tipoSangre: null,
      diagnosticoCie10: "S72.0",
      diagnosticoTexto: "Fractura",
      tratanteId: "t1",
      urgenciaAbierta: false,
    };
    const f = formularioConPaciente(null, p);
    expect(f).toMatchObject({ modo: "censo", estanciaId: "e1", cirujanoId: "t1" });
    expect(f.diagnostico.codigo?.codigo).toBe("S72.0");
    expect(formularioConPaciente(null, { ...p, urgenciaAbierta: true }).estanciaId).toBeNull();
    expect(formularioConPaciente("yo", null)).toEqual(formularioUrgenciaVacio("yo"));
  });
});

describe("urgenciaDeLaBase", () => {
  it("lee la forma de app.urgencia_json", () => {
    const u = urgenciaDeLaBase({
      id: "u1",
      cirugia_id: "c1",
      folio: "UR-261210-01",
      estado: "programada",
      motivo: "fractura_expuesta",
      motivo_texto: "Fractura expuesta",
      entrada_en: "2026-12-10T09:40:00+00:00",
      guardia: "2026-12-09",
      guardia_texto: "Guardia del miércoles 9 de diciembre",
      paciente: { nombre: "Paciente Prueba", provisional: true, sexo: "M", edad: 28 },
      diagnostico: { cie10: "S82.2", texto: "Fractura" },
      procedimiento: { cie9: "78.17", texto: "Fijación" },
      cirujano: { id: "c5", nombre: "Base Cinco", matricula: "95000005" },
      solicito: { nombre: "Residente Seis", tipo: "residente", grado: "R4" },
      sangre: { paquetes: 2, tipo: "O+" },
      material: null,
    });
    expect(u).toMatchObject({
      folio: "UR-261210-01",
      paciente: { provisional: true, nss: null, sexo: "M" },
      sangre: { paquetes: 2, tipo: "O+" },
      material: null,
    });
    expect(urgenciaDeLaBase({})).toBeNull();
  });
});
