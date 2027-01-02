import { describe, expect, it } from "vitest";
import {
  antesDeUsted,
  errorDeCorreo,
  errorDeDatos,
  errorDeTelefono,
  esRutaPaciente,
  leerInicio,
  leerPeticion,
  SIN_INFORMACION,
  soloTelefono,
} from "./atencion-paciente";
import { renglonesDeFaltas } from "./atencion";
import { TEXTOS_DE_FABRICA } from "./atencion-incapacidad";
import { digitoVerificadorCurp } from "./curp";
import { generarNssDePrueba } from "./nss";

const CURP = `XAAX900101HYNXXX0${digitoVerificadorCurp("XAAX900101HYNXXX0")}`;
const NSS = generarNssDePrueba(1);
const bien = { nombre: "María Prueba Sol", afiliacion: NSS, curp: CURP };

describe("lo que escribe el paciente", () => {
  it("sus datos: el número con o sin agregado, y dice cuál está mal", () => {
    expect(errorDeDatos(bien)).toBeNull();
    expect(
      errorDeDatos({ ...bien, afiliacion: `${NSS.slice(0, 4)} ${NSS.slice(4)} 1f1980or` }),
    ).toBe(null);
    expect(errorDeDatos({ ...bien, nombre: " María " })?.campo).toBe("nombre");
    for (const afiliacion of ["", "123", `${NSS} 1X1980OR`, "abc"])
      expect(errorDeDatos({ ...bien, afiliacion })?.campo).toBe("afiliacion");
    expect(errorDeDatos({ ...bien, curp: "ABC" })?.texto).toMatch(/18/);
    expect(errorDeDatos({ ...bien, curp: `${bien.curp.slice(0, 17)}?` })?.campo).toBe("curp");
  });

  it("teléfono: diez números, ni uno más, y cuántos faltan", () => {
    expect(soloTelefono("55 0000-0014 99")).toBe("5500000014");
    expect(errorDeTelefono("5500000014")).toBeNull();
    expect(errorDeTelefono("550000001")).toBe("Falta 1 número.");
    expect(errorDeTelefono("5500")).toBe("Faltan 6 números.");
    expect(errorDeTelefono("")).toMatch(/10 números/);
  });

  it("correo: vacío sí; si no, dice qué falta", () => {
    for (const c of ["", "  ", "ana@ejemplo.mx"]) expect(errorDeCorreo(c)).toBeNull();
    expect(errorDeCorreo("ana")).toMatch(/Falta el @/);
    expect(errorDeCorreo("ana@")).toMatch(/después del @/);
    expect(errorDeCorreo("@ejemplo.mx")).toMatch(/antes del @/);
    expect(errorDeCorreo("ana@ejemplo")).toMatch(/final/);
    expect(errorDeCorreo("a b@ejemplo.mx")).toMatch(/espacios/);
    expect(errorDeCorreo("a@b@ejemplo.mx")).toMatch(/un solo @/);
  });
});

describe("lo que lee el paciente", () => {
  const ninguna = () => null;
  const base = {
    nombre: "María Prueba Sol",
    telefono: "0014",
    respuesta: { texto: "Venga el lunes.", en: "2026-12-24T10:00:00Z", respondido_por: "x" },
    turno: { numero: 12, quien: "María S.", pasa: false, antes: 1, motivo: "otro" },
    nss: NSS,
    hoy: "2026-12-28",
    config: { dias: [1, 2, 3, 4, 5], abre: "08:00", cierra: "11:00", cupo: 20 },
    mensaje: null,
    cerrados: [],
    cupo: 20,
    quedan: 5,
    abre: false,
    medicos: [{ id: "m", nombre: "Dr. Prueba", curp: "x" }],
  };

  it("solo lo de la lista, aunque la base mande de más", () => {
    expect(leerInicio(base, true, ninguna)).toEqual({
      nombre: base.nombre,
      afiliacion: null,
      telefono: "0014",
      respuesta: { texto: "Venga el lunes.", en: "2026-12-24T10:00:00Z" },
      turno: { numero: 12, quien: "María S.", pasa: false, antes: 1 },
      conQr: true,
      mensaje: null,
      sinPendientes: false,
      paso: false,
      quitado: false,
      haySuTurno: true,
      sinTurno: null,
      medicos: [{ id: "m", nombre: "Dr. Prueba" }],
      textos: TEXTOS_DE_FABRICA,
      comprobantes: [],
      queja: null,
      cirugia: null,
      piso: null,
      horario: "De 8:00 a 11:00",
    });
    expect(leerInicio(null, true, ninguna)).toBeNull();
  });

  it("su queja, solo la que se le da aparte: sin su folio y con la dirección de su solicitud", () => {
    const suya = {
      ...{ id: "q", anio: 2026, numero: 7, texto: "x" },
      ...{ medico: "Dr. Prueba", cambio: true, version_clave: 2 },
    };
    const direccion = (id: string, version: number) => `${id}${version}`;
    const leida = leerInicio({ ...base, config: null }, true, direccion, suya)!;
    expect(leida.queja).toEqual({
      medico: "Dr. Prueba",
      cambio: true,
      solicitud: "q2",
    });
    expect(leida.horario).toBeNull();
    const vencida = leerInicio(base, true, direccion, { ...suya, version_clave: null })!;
    expect(vencida.queja?.solicitud).toBeNull();
    expect(leerInicio({ ...base, queja: suya }, true, direccion)!.queja).toBeNull();
  });

  it("en qué paso va su cirugía: el día, la hora y lo que le falta, nada más", () => {
    const cirugia = { id: "c", medico: "x", inicio: "x", fecha: null, faltan: ["mat", "lab", "z"] };
    const i = leerInicio({ ...base, cirugia: { ...cirugia, estado: "espera" } }, true, ninguna)!;
    expect(i.cirugia).toEqual({
      estado: "espera",
      fecha: null,
      hora: null,
      llamar: false,
      pide: true,
      faltan: ["lab", "mat"],
      vencidos: [],
      pidio: false,
    });
    const puesta = { ...cirugia, estado: "con_fecha", fecha: "2027-01-06", hora: "08:00" };
    expect(leerInicio({ ...base, cirugia: puesta }, true, ninguna)!.cirugia?.hora).toBe("08:00");
  });

  it("su paciente en piso: lo que ya está, lo que falta y la hora del último cambio", () => {
    const piso = {
      actualizado: "2026-12-28 07:40",
      estado: "espera",
      ya: ["rx", "z"],
      fecha: null,
    };
    const de = (x: object) => leerInicio({ ...base, piso: { ...piso, ...x } }, true, ninguna)!.piso;
    expect(de({ faltan: ["mat", "don", "lab"], cama: "12", medico: "Dr. Prueba" })).toEqual({
      aviso: null,
      medico: "Dr. Prueba",
      egreso: null,
      completo: false,
      incompleto: false,
      faltan: ["lab", "don", "mat"],
      valoraciones: [],
      va: {
        estado: "espera",
        actualizado: "hoy, 7:40",
        ya: ["rx"],
        listo: false,
        fecha: null,
        hora: null,
      },
    });
    expect(de({ faltan: [], listo: true })?.va?.listo).toBe(true);
    // La valoración de otro servicio, con su nombre.
    const conInt = de({ faltan: ["int", "lab"], valoraciones: ["Cardiología", null] })!;
    expect(renglonesDeFaltas(conInt.faltan, conInt.valoraciones)).toEqual([
      "Estudios de laboratorio",
      "Valoración por Cardiología",
      "Valoración por otro servicio",
    ]);
    expect(renglonesDeFaltas(["int"])).toEqual(["Valoración por otro servicio"]);
    expect(de({ actualizado: "2026-12-26 18:05" })?.va?.actualizado).toBe("el 26 dic, 18:05");
    expect(de({ fecha: "2027-01-06", hora: "13:30" })?.va?.hora).toBe("13:30");
  });

  it("lo que se dice de su estancia; quien se fue grave, como si no apareciera", () => {
    const de = (piso: object) => leerInicio({ ...base, piso }, true, ninguna)!.piso;
    expect(de({ estado: null, aviso: "delicado" })).toMatchObject({ aviso: "delicado", va: null });
    expect(de({ estado: null, aviso: "egreso", egreso: "2026-12-29" })?.egreso).toBe("2026-12-29");
    expect(de({ estado: null, aviso: "lo que sea" })?.aviso).toBeNull();
  });

  it("el turno, solo con el QR de hoy y si queda", () => {
    const casa = leerInicio(base, false, ninguna)!;
    expect([casa.haySuTurno, casa.sinTurno]).toEqual([false, expect.stringContaining("con el QR")]);
    const lleno = leerInicio({ ...base, dados: base.cupo, quedan: 0 }, true, ninguna)!;
    expect(lleno.haySuTurno).toBe(false);
    expect(lleno.sinTurno).toBe("Por hoy ya no hay turnos. Regrese mañana desde las 8:00.");
    const temprano = leerInicio({ ...base, abre: true }, true, ninguna)!;
    expect(temprano.haySuTurno).toBe(false);
    expect(temprano.sinTurno).toContain("Vuelva a las 8:00");
  });

  it("se encontró y no tiene nada pendiente: solo si no hay cirugía ni ingreso que decir", () => {
    const de = (x: object) =>
      leerInicio({ ...base, conocido: true, ...x }, true, ninguna)!.sinPendientes;
    expect(de({ cirugia: null, piso: null })).toBe(true);
    expect(de({ cirugia: null, piso: { aviso: "egreso" } })).toBe(false);
    expect(de({ cirugia: { estado: "espera" }, piso: null })).toBe(false);
    expect(de({ cirugia: null, piso: null, conocido: false })).toBe(false);
  });

  it("con el mensaje general no hay turno", () => {
    for (const conQr of [true, false]) {
      const i = leerInicio({ ...base, general: true }, conQr, ninguna)!;
      expect([i.mensaje, i.haySuTurno, i.sinTurno]).toEqual([
        SIN_INFORMACION,
        false,
        SIN_INFORMACION,
      ]);
    }
  });

  it("con el mensaje general, si puede ser otra persona, sí saca turno", () => {
    const i = leerInicio({ ...base, general: true, con_turno: true }, true, ninguna)!;
    expect([i.mensaje, i.haySuTurno, i.sinTurno]).toEqual([SIN_INFORMACION, true, null]);
    const lejos = leerInicio({ ...base, general: true, con_turno: true }, false, ninguna)!;
    expect([lejos.haySuTurno, lejos.sinTurno === SIN_INFORMACION]).toEqual([false, false]);
  });

  it("cuántos van antes", () => {
    expect([0, 1, 3].map(antesDeUsted)).toEqual(["Es el siguiente", "1 persona", "3 personas"]);
  });
});

it("lo que llega de fuera entra con su forma o no entra", () => {
  expect(leerPeticion(null)).toBeNull();
  expect(leerPeticion({ que: "borrar", token: "x" })).toBeNull();
  expect(leerPeticion({ que: "escribir", token: 1, texto: {}, conTurno: "sí" })).toEqual({
    que: "escribir",
    token: "",
    sesion: null,
    texto: "",
    conTurno: false,
  });
  expect(leerPeticion({ que: "queja", token: "x", medico: 3, texto: "a" })).toMatchObject({
    medico: "",
    texto: "a",
  });
  expect(leerPeticion({ que: "quiero", token: "x", persona: "y" })).toEqual({
    que: "quiero",
    token: "x",
    sesion: null,
  });
  expect(leerPeticion({ que: "turno", token: "x", opcion: "queja" })).toBeTruthy();
  expect(leerPeticion({ que: "turno", token: "x", opcion: "piso" })).toBeTruthy();
  expect(leerPeticion({ que: "turno", token: "x", opcion: "otra" })).toBeNull();
});

it("su ruta", () => {
  expect(["/atencion/x", "/atencion", "/atenciones"].map(esRutaPaciente)).toEqual([
    true,
    true,
    false,
  ]);
  const base = { token: "", sesion: null };
  expect(leerPeticion({ que: "turno", opcion: "otra" })).toBeNull();
  expect(leerPeticion({ que: "turno", opcion: "pago" })).toEqual({
    ...base,
    que: "turno",
    opcion: "pago",
  });
  expect(leerPeticion({ que: "comprobante", tipo: "pago", datos: {} })).toBeNull();
  expect(leerPeticion({ que: "comprobante", tipo: "st2", datos: { medico: "m", de: 3 } })).toEqual({
    ...base,
    que: "comprobante",
    tipo: "st2",
    datos: { medico: "m", detalle: "", empresa: "", de: "", a: "" },
  });
});
