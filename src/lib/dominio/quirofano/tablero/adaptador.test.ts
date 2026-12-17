import { describe, expect, it } from "vitest";
import { ZONA_HORARIA } from "../../fechas";
import { TURNOS_DE_FABRICA } from "../tiempo";
import type { FilaColaExterna } from "../solicitud-externa";
import {
  adaptarTablero,
  REGLAS_EXTERNA_DE_FABRICA,
  type CirugiaBd,
  type PacientePisoBd,
  type TableroBd,
  type SuspendidaBd,
} from "./adaptador";
import { claveTramo, evaluarSoltar, tramosDelDia, ventanaEnSala } from "./ocupacion";

const S1 = "11111111-1111-1111-1111-111111111111";
const S2 = "22222222-2222-2222-2222-222222222222";

/** Una fila de `app.cola_externa` (Q2B, 0890/0904). */
const filaExterna = (o: Partial<FilaColaExterna> = {}): FilaColaExterna => ({
  id: "c1",
  solicitud_id: "s1",
  version: 1,
  paciente_id: "pa1",
  paciente: "Externa Prueba",
  edad: 40,
  nss: "4316207758",
  agregado: "1M1985OR",
  diagnostico: "Fractura de radio",
  diagnostico_cie10: "S525",
  procedimiento: "Reducción abierta",
  procedimiento_cie9: "79.32",
  procedimiento_id: null,
  mandada_por_id: "m1",
  mandada_por: "Dra. Prueba Uno",
  enviada_el: "2026-12-01",
  enviada_en: "2026-12-01T16:00:00Z",
  prioritaria: true,
  ruta: "ambulatoria",
  incapacidad_tipo: "RT",
  incapacidad_inicio: "2026-08-01",
  dias_incapacidad: 130,
  prolongada: true,
  laboratorios_fecha: "2026-11-20",
  vpo_fecha: "2026-11-01",
  vpa_fecha: "2026-12-01",
  vence_punto: "laboratorios",
  vence_el: "2027-02-20",
  vence_en_dias: 70,
  vigencia: "vigente",
  archivos: 1,
  requiere_material: true,
  material_nombre: "Placa de radio",
  material_estado: "solicitado",
  sangre_paquetes: null,
  sangre_tipo: null,
  espera_dias_habiles: 8,
  espera_semaforo: "verde",
  orden_sugerido: 1,
  posicion: null,
  ...o,
});

const cirugia = (o: Partial<CirugiaBd> = {}): CirugiaBd => ({
  id: "p1",
  cirugia_id: "c1",
  version: 3,
  sala_id: S1,
  sala: "Sala 1",
  sala_propia: true,
  fecha: "2026-12-15",
  turno: "matutino",
  inicio: "2026-12-15T14:00:00Z",
  fin: "2026-12-15T16:00:00Z",
  inicio_min: 480,
  duracion_min: 120,
  estado: "programada",
  origen: "piso",
  estancia_id: "e1",
  paciente: "Paciente Prueba Uno",
  nss: "9000000045",
  agregado: "1M1980OR",
  edad: 46,
  diagnostico: "Fractura de cadera",
  diagnostico_cie10: "S72.0",
  procedimiento: "Hemiartroplastia",
  procedimiento_cie9: "81.52",
  cirujano_id: "m1",
  cirujano: "Dr. Prueba Uno",
  cama: "201",
  dias_estancia: 3,
  mandada_por: null,
  material: { nombre: "DHS", estado: "confirmado", detalle: "Confirmado el 12/12 10:00" },
  sangre: { paquetes: 2, tipo: "O-" },
  notas: null,
  nombre: "15 de diciembre, turno matutino, primera hora",
  ultimo_lote: null,
  ...o,
});

const tablero = (o: Partial<TableroBd> = {}): TableroBd => ({
  hoy: "2026-12-11",
  zona: ZONA_HORARIA,
  desde: "2026-12-07",
  hasta: "2027-02-07",
  servicio: "Ortopedia",
  servicio_hospital: { id: "h1", abreviatura: "ORT", color: 0 },
  estrenado: true,
  puede_programar: true,
  preparacion_min: 45,
  turnos: [...TURNOS_DE_FABRICA],
  salas: [
    {
      id: S1,
      nombre: "Sala 1",
      orden: 1,
      turnos: ["matutino", "vespertino", "nocturno"],
      fin_de_semana: true,
    },
  ],
  tramos: [
    { sala_id: S1, fecha: "2026-12-15", turno: "matutino" },
    { sala_id: S1, fecha: "2026-12-15", turno: "vespertino" },
  ],
  cerrados: { "2026-12-20": "Fumigación" },
  festivos: { "2026-12-25": "Navidad" },
  cirugias: [
    cirugia(),
    cirugia({ id: "p2", sala_id: S2, sala: "Sala 5", sala_propia: false, estado: "propuesta" }),
  ],
  cirujanos: [
    { id: "m0", nombre: "Jefe Prueba" },
    { id: "m1", nombre: "Dr. Prueba Uno" },
  ],
  ausencias: [{ personal_id: "m1", desde: "2026-12-14", hasta: "2026-12-18", tipo: "vacaciones" }],
  ...o,
});

const piso = (o: Partial<PacientePisoBd> = {}): PacientePisoBd => ({
  estancia_id: "e2",
  cirugia_id: null,
  version: 4,
  paciente: "Paciente Prueba Dos",
  nss: "9000000052",
  agregado: "1F1950OR",
  edad: 76,
  cama: "204",
  dias_estancia: 5,
  ingreso_en: "2026-12-06T10:00:00Z",
  reloj: { nombre: "Cadera", horas: 30.5, horas_amarillo: 24, horas_rojo: 48 },
  diagnostico: "Fractura de cadera",
  diagnostico_cie10: "S72.0",
  procedimiento: "",
  procedimiento_cie9: "",
  tratante_id: "m1",
  tratante: "Dr. Prueba Uno",
  material: {
    requiere: true,
    solicitado: true,
    nombre: "DHS",
    estado: "solicitado",
    en: "2026-12-10T15:00:00Z",
    por: "Residente Seis",
  },
  sangre: null,
  tipo_sangre: "A+",
  avisos: ["Plaquetas 132 mil, menor de 150 mil"],
  sin_protocolo: null,
  detenido: null,
  posicion: null,
  ...o,
});

describe("adaptarTablero", () => {
  it("la incapacidad de las ya programadas (0965): RT/EG con su inicio; sin dato, ninguna", () => {
    const a = adaptarTablero(
      tablero({
        cirugias: [
          cirugia({ incapacidad_tipo: "RT", incapacidad_inicio: "2026-08-01", prolongada: true }),
          cirugia({
            id: "p2",
            origen: "piso",
            incapacidad_tipo: "EG",
            incapacidad_inicio: "2026-12-01",
          }),
          cirugia({ id: "p3", incapacidad_tipo: null, incapacidad_inicio: null }),
          cirugia({ id: "p4" }),
        ],
      }),
      [],
      [],
    );
    expect(a.cirugias.map((c) => c.incapacidad)).toEqual([
      { tipo: "RT", inicio: "2026-08-01" },
      { tipo: "EG", inicio: "2026-12-01" },
      null,
      null,
    ]);
  });

  it("«En sala colegiada» con datos reales (E4B): autorizada, cambio de la colegiada, compromisos y laboratorios", () => {
    const a = adaptarTablero(
      tablero({
        zona: "UTC",
        cirugias: [
          cirugia({
            id: "c1",
            sala_propia: false,
            sala: "Sala 5",
            estado: "programada",
            autorizada: true,
            cambio_colegiada: {
              de: "15 de diciembre 09:00",
              a: "16 de diciembre 10:00",
              quien: "Dra. Moderadora",
              cuando: "2026-12-10T19:30:00Z",
              posterior: true,
            },
            compromisos: [
              { texto: "Material listo", para_fecha: "2026-12-16", responsable: "Almacén" },
            ],
          }),
          cirugia({ id: "c2", origen: "piso", labs_alterados: ["Corregir Hb 9.5, menor de 10"] }),
          cirugia({ id: "c3", labs_alterados: [] }),
        ],
      }),
      [],
      [],
    );
    const [c1, c2, c3] = a.cirugias;
    expect(c1.estado).toBe("autorizada");
    expect(c1.cambioEnColegiada).toMatchObject({
      de: "15 de diciembre 09:00",
      a: "16 de diciembre 10:00",
      quien: "Dra. Moderadora",
      posterior: true,
    });
    expect(c1.cambioEnColegiada?.cuando).toMatch(/10 dic/);
    expect(c1.compromisos).toEqual([
      { texto: "Material listo", paraFecha: "2026-12-16", responsable: "Almacén" },
    ]);
    expect(c2.labsAlterados).toEqual(["Corregir Hb 9.5, menor de 10"]);
    expect(c3.labsAlterados).toBeNull();
  });

  it("la cola de Piso trae los laboratorios alterados y su programar lleva la confirmación (0960)", () => {
    const a = adaptarTablero(
      tablero(),
      [piso({ estancia_id: "e9", labs_alterados: ["Glucosa 210 mg/dL, mayor de 190"] })],
      [],
    );
    expect(a.colas.piso[0].labsAlterados).toEqual(["Glucosa 210 mg/dL, mayor de 190"]);
    expect(a.referencias.get("e9")).toEqual({
      origen: "piso",
      estanciaId: "e9",
      sinProtocolo: true,
    });
  });

  it("convierte el contexto: tramos del servicio, cerrados, festivos y ausencias", () => {
    const a = adaptarTablero(tablero(), [], []);
    expect(a.contexto.hoy).toBe("2026-12-11");
    expect(a.contexto.tramos?.has(claveTramo(S1, "2026-12-15", "matutino"))).toBe(true);
    expect(a.contexto.tramos?.has(claveTramo(S1, "2026-12-15", "nocturno"))).toBe(false);
    expect(a.contexto.sinQuirofano).toEqual({ "2026-12-20": "Fumigación" });
    expect(a.contexto.festivos["2026-12-25"]).toBe("Navidad");
    expect(a.contexto.cirujanos).toEqual(["Jefe Prueba", "Dr. Prueba Uno"]);
    expect(a.contexto.ausenciaDe?.("Dr. Prueba Uno", "2026-12-15")).toBe(
      "Está de vacaciones ese día",
    );
    expect(a.contexto.ausenciaDe?.("Dr. Prueba Uno", "2026-12-19")).toBeNull();
    expect(a.contexto.ausenciaDe?.("Jefe Prueba", "2026-12-15")).toBeNull();
    expect(a.cirujanoId("Dr. Prueba Uno")).toBe("m1");
    expect(a.cirujanoId("Nadie")).toBeNull();
  });

  it("las cirugías de sala colegiada van aparte (sin sala del servicio)", () => {
    const a = adaptarTablero(tablero(), [], []);
    const [propia, colegiada] = a.cirugias;
    expect(propia.salaId).toBe(S1);
    expect(propia.material).toEqual({
      nombre: "DHS",
      estado: "confirmado",
      detalle: "Confirmado el 12/12 10:00",
    });
    expect(propia.sangre).toEqual({ paquetes: 2, tipo: "O-" });
    expect(propia.version).toBe(3);
    expect(colegiada.salaId).toBeNull();
    expect(colegiada.salaColegiada).toBe("Sala 5");
    expect(colegiada.estado).toBe("propuesta");
  });

  it("la cola de Piso: material, reloj, avisos, tipo de sangre del expediente, sin protocolo y detenidos", () => {
    const a = adaptarTablero(
      tablero(),
      [
        piso(),
        piso({
          estancia_id: "e3",
          material: {
            requiere: true,
            solicitado: false,
            nombre: "Material a medida",
            estado: "solicitado",
          },
          detenido: { titulo: "Falta pedir el material", detalle: "Pídelo", por_material: true },
          tipo_sangre: null,
          reloj: null,
          sin_protocolo: {
            motivo: "Urgencia",
            quien: "Jefe Prueba",
            cuando: "2026-12-10T12:00:00Z",
            falta: ["Falta VPA"],
          },
          posicion: 1,
        }),
      ],
      [],
    );
    const [p2, p3] = a.colas.piso;
    expect(p2.id).toBe("e2");
    expect(p2.cirujano).toBe("Dr. Prueba Uno");
    expect(p2.relojCaderaHoras).toBe(30.5);
    expect(p2.material?.estado).toBe("solicitado");
    expect(p2.material?.detalle).toContain("Lo pidió Residente Seis");
    expect(p2.requiereMaterial).toBe(false);
    expect(p2.tipoSangreExpediente).toBe("A+");
    expect(p2.avisos).toEqual(["Plaquetas 132 mil, menor de 150 mil"]);
    expect(p3.requiereMaterial).toBe(true);
    expect(p3.material).toBeNull();
    // 0980: sin la respuesta de Piso es «sin contestar» (null).
    expect(p2.materialRespuesta).toBeNull();
    expect(p3.detenido).toEqual({
      titulo: "Falta pedir el material",
      detalle: "Pídelo",
      porMaterial: true,
    });
    expect(p3.sinProtocolo?.falta).toEqual(["Falta VPA"]);
    expect(a.referencias.get("e3")).toEqual({
      origen: "piso",
      estanciaId: "e3",
      sinProtocolo: true,
    });
    expect(a.acomodo.piso).toEqual(["e3"]);
    expect(a.acomodo.externa).toBeNull();
    expect(a.colas.suspendidas).toEqual([]);
  });

  it("la cola de Piso lleva lo que contestó «¿Requiere material?» (0980)", () => {
    const a = adaptarTablero(
      tablero(),
      [
        piso({ estancia_id: "n", material: null, material_respuesta: false }),
        piso({ estancia_id: "s", material: null, material_respuesta: null }),
      ],
      [],
    );
    expect(a.colas.piso.map((p) => [p.id, p.materialRespuesta, p.requiereMaterial])).toEqual([
      ["n", false, false],
      ["s", null, false],
    ]);
  });

  it("la cola de consulta externa (forma de app.cola_externa) usa el id de la cirugía", () => {
    const a = adaptarTablero(tablero(), [], [filaExterna({ id: "c9", posicion: 2 })]);
    const p = a.colas.externa[0];
    expect(p.id).toBe("c9");
    expect(p.origen).toBe("externa");
    expect(p.incapacidad).toEqual({ tipo: "RT", inicio: "2026-08-01" });
    expect(p.protocolo).toEqual({
      laboratorios: "2026-11-20",
      vpo: "2026-11-01",
      vpa: "2026-12-01",
    });
    expect(p.mandadaPor).toBe("Dra. Prueba Uno");
    expect(p.material).toEqual({ nombre: "Placa de radio", estado: "solicitado" });
    expect(a.referencias.get("c9")).toEqual({ origen: "externa", cirugiaId: "c9" });
    expect(a.acomodo.externa).toEqual(["c9"]);
    // Sin acomodo a mano vale el sugerido.
    expect(adaptarTablero(tablero(), [], [filaExterna({ id: "c9" })]).acomodo.externa).toBeNull();
  });

  it("la suspendida (app.cola_suspendidas) vuelve con su causa y se reprograma por su cirugía", () => {
    const fila: SuspendidaBd = {
      cirugia_id: "cx7",
      origen: "externa",
      estancia_id: null,
      paciente: "Paciente Suspendida",
      nss: "9000000105",
      agregado: "1M1985OR",
      edad: 41,
      cama: null,
      dias_estancia: null,
      diagnostico: "Fractura de radio",
      diagnostico_cie10: "S52.3",
      procedimiento: "RAFI de radio",
      procedimiento_cie9: "79.32",
      cirujano: "Dr. Prueba",
      material: null,
      sangre: null,
      tipo_sangre: "O+",
      suspension: {
        fecha: "2026-12-11",
        lugar: "Sala 1 · 11 de diciembre · 13:00",
        causa_texto: "Material · falta de insumos",
        que_falta: "Llegan las brocas el lunes",
        reprogramable: true,
        motivo: null,
      },
    };
    const a = adaptarTablero(tablero(), [], [], undefined, [fila]);
    expect(a.colas.suspendidas).toHaveLength(1);
    expect(a.colas.suspendidas[0]).toMatchObject({
      id: "cx7",
      origen: "externa",
      tipoSangreExpediente: "O+",
      suspension: {
        fecha: "2026-12-11",
        causa: "Material · falta de insumos",
        falta: "Llegan las brocas el lunes",
        reprogramable: true,
      },
    });
    expect(a.referencias.get("cx7")).toEqual({ origen: "suspendida", cirugiaId: "cx7" });
    // De Piso y ya no lista: no se reprograma; se dice por qué.
    const b = adaptarTablero(tablero(), [], [], undefined, [
      {
        ...fila,
        origen: "piso",
        cama: "301",
        dias_estancia: 4,
        suspension: {
          ...fila.suspension,
          que_falta: null,
          reprogramable: false,
          motivo: "Todavía no está listo para programar",
        },
      },
    ]);
    expect(b.colas.suspendidas[0].suspension).toMatchObject({
      reprogramable: false,
      falta: "Todavía no está listo para programar",
    });
  });

  it("las vigencias, la espera y «prolongada» son las del servicio (de fábrica sin ellas)", () => {
    expect(adaptarTablero(tablero(), [], []).contexto).toMatchObject({
      vigencias: REGLAS_EXTERNA_DE_FABRICA.vigencias,
      esperaDiasHabiles: 20,
      prolongadaDias: 100,
    });
    const a = adaptarTablero(tablero(), [], [], {
      vigencias: { vpo: 4, vpa: 2, laboratorios: 1 },
      espera: 30,
      prolongada: 100,
    });
    expect(a.contexto.vigencias).toEqual({ vpo: 4, vpa: 2, laboratorios: 1 });
    expect(a.contexto.esperaDiasHabiles).toBe(30);
  });
});

describe("tramos de la base en el tablero", () => {
  const a = adaptarTablero(tablero(), [], []);
  const sala = a.salas[0];

  it("solo los tramos del servicio tienen ventana", () => {
    expect(ventanaEnSala(a.contexto, sala, "2026-12-15", "matutino")).not.toBeNull();
    expect(ventanaEnSala(a.contexto, sala, "2026-12-15", "nocturno")).toBeNull();
    expect(ventanaEnSala(a.contexto, sala, "2026-12-16", "matutino")).toBeNull();
    expect(tramosDelDia(a.contexto, a.salas, "2026-12-15").map((t) => t.turno)).toEqual([
      "matutino",
      "vespertino",
    ]);
  });

  it("sin tramos (la muestra) vale lo que dice la sala", () => {
    const { tramos: _sinTramos, ...ctx } = a.contexto;
    void _sinTramos;
    expect(ventanaEnSala(ctx, sala, "2026-12-16", "nocturno")).not.toBeNull();
  });

  it("no se suelta en un turno que no es del servicio", () => {
    const r = evaluarSoltar(
      a.contexto,
      a.salas,
      a.cirugias,
      { tipo: "hueco", fecha: "2026-12-15", salaId: S1, turno: "nocturno", inicioMin: 1260 },
      { tipo: "paciente" },
      () => "",
    );
    expect(r.ok).toBe(false);
  });
});
