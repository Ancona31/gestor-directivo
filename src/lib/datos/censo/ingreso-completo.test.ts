import { describe, expect, it } from "vitest";
import type { ClienteSupabase } from "@/lib/datos/cookies";
import { datosEnBlanco, type DatosEmbudoIngreso } from "@/lib/dominio/censo/ingreso";
import { confirmarIngresoCompleto, type ClavesIngreso } from "./ingreso-completo";

type ErrorBase = { code?: string; message: string; hint?: string; details?: string };

/** Cliente falso: anota cada llamada a la base en orden y responde lo que se le indique por RPC. */
function clienteFalso(rpcs: Record<string, { data?: unknown; error?: ErrorBase }> = {}) {
  const llamadas: string[] = [];
  const args: Record<string, unknown> = {};
  const consulta = (tabla: string) => {
    llamadas.push(`from:${tabla}`);
    const q: Record<string, unknown> = {};
    for (const m of ["select", "eq", "limit"]) q[m] = () => q;
    q.maybeSingle = async () => ({ data: null, error: null });
    return q;
  };
  const cliente = {
    from: consulta,
    schema: () => ({
      rpc: async (nombre: string, a: unknown) => {
        llamadas.push(`rpc:${nombre}`);
        args[nombre] = a;
        const r = rpcs[nombre] ?? {};
        return { data: r.data ?? null, error: r.error ?? null };
      },
    }),
  } as unknown as ClienteSupabase;
  return { cliente, llamadas, args };
}

const uuid = (n: number) => `00000000-0000-4000-8000-00000000000${n}`;
const claves: ClavesIngreso = {
  ingreso: uuid(1),
  bateria: uuid(2),
  hbpq: uuid(3),
  vpo: uuid(4),
  vpa: uuid(5),
};
const ESTANCIA = uuid(9);
const ingresoCreado = {
  data: {
    estancia_id: ESTANCIA,
    paciente_id: uuid(8),
    resultado: "creada",
    medico_tratante_id: null,
    reingreso_de_id: null,
    reingreso_dias: null,
    requiere_protocolo: false,
    estado: "recien_ingresado",
  },
};

const datos = (extra: Partial<DatosEmbudoIngreso> = {}): DatosEmbudoIngreso => ({
  ...datosEnBlanco(
    "urgencias",
    { siguienteRol: { id: "m1", nombre: "Dr. Prueba Uno" }, yo: null },
    new Date("2026-11-29T15:00:00Z"),
  ),
  nombre: "Paciente Prueba 20",
  nss: "9900000012",
  agregado: "2F1990OR",
  dx: { cie10: "S72.0", texto: "Fractura del cuello del fémur", admiteLado: true, mayor: true },
  lado: "derecho",
  complemento: "Fractura de cuello femoral derecho",
  ligables: [],
  ...extra,
});

/** Un ingreso por urgencias con algo por hacer después: reasignar el tratante. */
const conPasos = () =>
  datos({
    dx: {
      cie10: "T14.2",
      texto: "Fractura de región no especificada del cuerpo",
      admiteLado: false,
      mayor: false,
    },
    lado: null,
    medico: { id: "m2", nombre: "Dr. Prueba Dos", fuente: "manual" },
  });
const LLAMADAS_CON_PASOS = [
  "rpc:config_censo",
  "rpc:fn_ingresar_paciente",
  "rpc:fn_reasignar_medico_tratante",
  "from:estancias",
];
const HECHOS_CON_PASOS = ["reasignar"];

describe("ingreso completo (sin pantalla)", () => {
  it("sin complemento diagnóstico: rechaza sin llamar a la base", async () => {
    const { cliente, llamadas } = clienteFalso();
    const r = await confirmarIngresoCompleto(cliente, "servicio-1", {
      claves,
      datos: datos({ complemento: "  " }),
    });
    expect(r).toEqual({ ok: false, codigo: "dato", error: "Falta el complemento diagnóstico." });
    expect(llamadas).toEqual([]);
  });

  it("1137: sin código CIE-10 rechaza sin llamar a la base", async () => {
    const { cliente, llamadas } = clienteFalso();
    const r = await confirmarIngresoCompleto(cliente, "servicio-1", {
      claves,
      datos: datos({ dx: null, lado: null }),
    });
    expect(r).toEqual({
      ok: false,
      codigo: "dato",
      error: "Falta el código CIE-10 del diagnóstico: búscalo y elígelo.",
    });
    expect(llamadas).toEqual([]);
  });

  it("NSS con el verificador equivocado: avisa sin llamar a la base", async () => {
    const { cliente, llamadas } = clienteFalso();
    const r = await confirmarIngresoCompleto(cliente, "servicio-1", {
      claves,
      datos: datos({ nss: "99000000120" }),
    });
    expect(r).toEqual({
      ok: false,
      codigo: "dato",
      error: "El dígito verificador no coincide; revisa el número.",
    });
    expect(llamadas).toEqual([]);
  });

  it("NSS de menos de 10 dígitos: rechaza sin llamar a la base", async () => {
    const { cliente, llamadas } = clienteFalso();
    const r = await confirmarIngresoCompleto(cliente, "servicio-1", {
      claves,
      datos: datos({ nss: "990000001" }),
    });
    expect(r).toMatchObject({ ok: false, codigo: "dato", error: "El NSS lleva 10 dígitos." });
    expect(llamadas).toEqual([]);
  });

  it("NSS de 11 con el verificador correcto (y con guiones): a la base van solo los 10", async () => {
    const { cliente, args } = clienteFalso({ fn_ingresar_paciente: ingresoCreado });
    const r = await confirmarIngresoCompleto(cliente, "servicio-1", {
      claves,
      datos: datos({ nss: "9900-0000-12-7" }),
    });
    expect(r.ok).toBe(true);
    expect(args.fn_ingresar_paciente).toMatchObject({ p_nss: "9900000012" });
  });

  it("claves incompletas: rechaza sin llamar a la base", async () => {
    const { cliente, llamadas } = clienteFalso();
    const r = await confirmarIngresoCompleto(cliente, "servicio-1", {
      claves: { ...claves, vpo: "no-es-uuid" },
      datos: datos(),
    });
    expect(r).toEqual({
      ok: false,
      codigo: "dato",
      error: "El envío llegó incompleto. Intenta de nuevo.",
    });
    expect(llamadas).toEqual([]);
  });

  it("ingreso mínimo: configuración, ingreso y lectura del estado, en orden", async () => {
    const { cliente, llamadas, args } = clienteFalso({ fn_ingresar_paciente: ingresoCreado });
    const r = await confirmarIngresoCompleto(cliente, "servicio-1", { claves, datos: datos() });
    expect(llamadas).toEqual(["rpc:config_censo", "rpc:fn_ingresar_paciente", "from:estancias"]);
    expect(args.config_censo).toEqual({ servicio: "servicio-1" });
    expect(args.fn_ingresar_paciente).toMatchObject({
      p_clave_idempotencia: claves.ingreso,
      p_via_ingreso: "urgencias",
      p_nss: "9900000012",
    });
    expect(r).toEqual({
      ok: true,
      valor: {
        estanciaId: ESTANCIA,
        resultado: "creada",
        estado: "recien_ingresado",
        hechos: [],
        bateriaId: null,
        avisos: [],
        estudios: {},
      },
    });
  });

  it("1129: con fotos deja listo el pendiente de la lesión y lo devuelve; no lo marca hecho", async () => {
    const PEND = uuid(7);
    const { cliente, llamadas, args } = clienteFalso({
      fn_ingresar_paciente: ingresoCreado,
      fn_preparar_estudio_de_imagen: {
        data: { pendiente_id: PEND, estado: "abierto", estancia_id: ESTANCIA, momento: "lesion" },
      },
    });
    const r = await confirmarIngresoCompleto(cliente, "servicio-1", {
      claves,
      datos: datos({
        estudioLesion: { decision: "fotos", vistas: [{ vista: "ap", modalidad: "rx" }] },
      }),
    });
    expect(llamadas).toContain("rpc:fn_preparar_estudio_de_imagen");
    expect(llamadas).not.toContain("rpc:fn_cerrar_estudio_de_imagen");
    expect(args.fn_preparar_estudio_de_imagen).toEqual({
      p_tipo: "rx_lesion",
      p_estancia: ESTANCIA,
    });
    expect(r.ok && r.valor.estudios).toEqual({ lesion: PEND });
    // El reintento lo vuelve a pedir (es el mismo pendiente) para subir las fotos.
    expect(r.ok && r.valor.hechos).not.toContain("estudio:lesion");
  });

  it("1129: sin estudio lo decide en la base con su motivo; si falla, el ingreso queda y avisa", async () => {
    const PEND = uuid(7);
    const ok = clienteFalso({
      fn_ingresar_paciente: ingresoCreado,
      fn_preparar_estudio_de_imagen: {
        data: { pendiente_id: PEND, estado: "abierto", estancia_id: ESTANCIA },
      },
      fn_cerrar_estudio_de_imagen: { data: { pendiente_id: PEND, estado: "abierto" } },
    });
    const sinEstudio = datos({
      estudioLesion: { decision: "sin_estudio", motivo: "otro", texto: "Se fue la luz" },
    });
    const r = await confirmarIngresoCompleto(ok.cliente, "servicio-1", {
      claves,
      datos: sinEstudio,
    });
    expect(ok.args.fn_cerrar_estudio_de_imagen).toEqual({
      p_pendiente: PEND,
      p_decision: "sin_estudio",
      p_motivo: "otro",
      p_texto: "Se fue la luz",
    });
    expect(r.ok && r.valor.hechos).toContain("estudio:lesion");

    const falla = clienteFalso({
      fn_ingresar_paciente: ingresoCreado,
      fn_preparar_estudio_de_imagen: {
        error: { code: "P0001", message: "El paciente ya egresó del censo" },
      },
    });
    const r2 = await confirmarIngresoCompleto(falla.cliente, "servicio-1", {
      claves,
      datos: sinEstudio,
    });
    expect(r2.ok).toBe(true);
    expect(r2.ok && r2.valor.avisos?.[0]).toMatch(/estudio de la lesión/);
  });

  it("1502: si otra persona ya contestó la valoración, no se tapa, se avisa y el ingreso termina", async () => {
    const choque = {
      code: "PT409",
      message: "Otra persona ya lo cambió",
      hint: "dato_cambio",
      details: JSON.stringify({ datos: [{ dato: "vpo", ahora: null }] }),
    };
    const conVpo = datos({
      agregado: "2F1940OR",
      estudios: ["vpo"],
      vpo: "apto",
    });
    const { cliente, args } = clienteFalso({
      fn_ingresar_paciente: ingresoCreado,
      fn_capturar_valoracion: { error: choque },
    });
    const r = await confirmarIngresoCompleto(cliente, "servicio-1", { claves, datos: conVpo });
    expect(args.fn_capturar_valoracion).toMatchObject({ p_visto: { vpo: null } });
    expect(r.ok && r.valor.avisos).toEqual([
      "No se guardó la VPO: otra persona ya la contestó. Revísala en la ficha.",
    ]);
    expect(r.ok && r.valor.hechos).toContain("valoracion:vpo");
  });

  it("con pasos posteriores: los hace en el orden del plan y los devuelve como hechos", async () => {
    const { cliente, llamadas, args } = clienteFalso({ fn_ingresar_paciente: ingresoCreado });
    const r = await confirmarIngresoCompleto(cliente, "servicio-1", { claves, datos: conPasos() });
    expect(llamadas).toEqual(LLAMADAS_CON_PASOS);
    expect(args.fn_reasignar_medico_tratante).toBeDefined();
    expect(r.ok && r.valor.hechos).toEqual(HECHOS_CON_PASOS);
  });

  it("reintento: lo ya hecho se salta", async () => {
    const { cliente, llamadas } = clienteFalso({ fn_ingresar_paciente: ingresoCreado });
    const r = await confirmarIngresoCompleto(cliente, "servicio-1", {
      claves,
      datos: conPasos(),
      hechos: HECHOS_CON_PASOS,
    });
    expect(llamadas).toEqual(["rpc:config_censo", "rpc:fn_ingresar_paciente", "from:estancias"]);
    expect(r.ok && r.valor.hechos).toEqual(HECHOS_CON_PASOS);
  });

  it("ya internado: no hace nada más", async () => {
    const { cliente, llamadas } = clienteFalso({
      fn_ingresar_paciente: { data: { ...ingresoCreado.data, resultado: "ya_internado" } },
    });
    const r = await confirmarIngresoCompleto(cliente, "servicio-1", { claves, datos: datos() });
    expect(llamadas).toEqual(["rpc:config_censo", "rpc:fn_ingresar_paciente"]);
    expect(r).toEqual({
      ok: true,
      valor: {
        estanciaId: ESTANCIA,
        resultado: "ya_internado",
        estado: "recien_ingresado",
        hechos: [],
      },
    });
  });

  it("error de la base al ingresar: se traduce con su código y mensaje", async () => {
    const con = (error: ErrorBase) =>
      confirmarIngresoCompleto(clienteFalso({ fn_ingresar_paciente: { error } }).cliente, "s", {
        claves,
        datos: datos(),
      });
    expect(
      await con({ code: "23505", message: "La cama 12 ya está ocupada.", hint: "cama_ocupada" }),
    ).toEqual({
      ok: false,
      codigo: "dato",
      error: "La cama 12 ya está ocupada.",
      parcial: undefined,
    });
    // El cirujano que no suplía ese día: dice qué dato es, para regresar a su pregunta.
    expect(
      await con({
        code: "22023",
        message: "Ese médico no suplía ese día: elige a otro",
        hint: "cirujano",
      }),
    ).toEqual({
      ok: false,
      codigo: "dato",
      error: "Ese médico no suplía ese día: elige a otro",
      campo: "cirujano",
      parcial: undefined,
    });
    expect(await con({ code: "P0001", message: "No se puede." })).toMatchObject({
      ok: false,
      codigo: "regla",
      error: "No se puede.",
    });
    expect(await con({ code: "42501", message: "Sin permiso." })).toMatchObject({
      ok: false,
      codigo: "sesion",
      error: expect.stringContaining("Tu sesión terminó."),
    });
  });

  it("1504: el agregado no se pudo cambiar: da el aviso, no ingresa a nadie y se repite con lo mismo", async () => {
    const conAgregadoNuevo = datos({
      conocido: {
        nombre: "Paciente Prueba 20",
        nss: "9900000012",
        agregado: "2F1990OR",
        sexo: "F",
        fechaNacimiento: null,
        egresoEn: null,
        dias: null,
      },
      agregadoNuevo: "2F1990PE",
      actualizarAgregado: true,
    });
    const escrito = structuredClone(conAgregadoNuevo);
    const avisos: ErrorBase[] = [
      // El otro paciente es del mismo servicio.
      {
        code: "23505",
        message:
          "Ya hay otro paciente con ese NSS y ese agregado: si es la misma persona, elígela de la lista",
      },
      // Es de otro servicio.
      {
        code: "22023",
        message: "No se pudo cambiar el agregado. Revisa el NSS y el agregado en su credencial.",
      },
    ];
    for (const error of avisos) {
      const { cliente, llamadas } = clienteFalso({ fn_actualizar_agregado: { error } });
      const r = await confirmarIngresoCompleto(cliente, "servicio-1", {
        claves,
        datos: conAgregadoNuevo,
      });
      expect(r).toMatchObject({ ok: false, codigo: "dato", error: error.message });
      expect(r.ok ? null : r.parcial).toBeUndefined();
      expect(llamadas).toEqual(["rpc:config_censo", "rpc:fn_actualizar_agregado"]);
    }
    // Lo escrito sigue igual: corregido en la base, el mismo envío entra.
    expect(conAgregadoNuevo).toEqual(escrito);
    const { cliente, args } = clienteFalso({ fn_ingresar_paciente: ingresoCreado });
    const r = await confirmarIngresoCompleto(cliente, "servicio-1", {
      claves,
      datos: conAgregadoNuevo,
    });
    expect(r.ok).toBe(true);
    expect(args.fn_actualizar_agregado).toMatchObject({
      p_clave_idempotencia: claves.ingreso,
      p_agregado: "2F1990OR",
      p_agregado_nuevo: "2F1990PE",
    });
  });

  it("falla a medias: devuelve lo parcial para reintentar", async () => {
    const { cliente } = clienteFalso({
      fn_ingresar_paciente: ingresoCreado,
      fn_reasignar_medico_tratante: { error: { code: "P0001", message: "Regla de prueba." } },
    });
    const r = await confirmarIngresoCompleto(cliente, "servicio-1", { claves, datos: conPasos() });
    expect(r).toMatchObject({
      ok: false,
      codigo: "regla",
      error: "Regla de prueba.",
      parcial: { estanciaId: ESTANCIA, hechos: [] },
    });
  });

  it("1474: el material va con lo que se veía y su clave; si otra persona ya contestó, se avisa y no se cambia", async () => {
    const material = uuid(6);
    const conMaterial = datos({ material: "si" });
    const envio = { claves: { ...claves, material }, datos: conMaterial };
    const bien = clienteFalso({ fn_ingresar_paciente: ingresoCreado });
    expect(await confirmarIngresoCompleto(bien.cliente, "servicio-1", envio)).toMatchObject({
      ok: true,
      valor: { hechos: expect.arrayContaining(["material"]), avisos: [] },
    });
    expect(bien.args.fn_requiere_material).toEqual({
      p_estancia: ESTANCIA,
      p_requiere: true,
      p_visto: { material: null },
      p_clave: material,
    });

    const choca = clienteFalso({
      fn_ingresar_paciente: ingresoCreado,
      fn_requiere_material: {
        error: {
          code: "PT409",
          message: "Alguien lo cambió",
          hint: "dato_cambio",
          details: JSON.stringify({
            datos: [
              {
                dato: "material",
                ahora: false,
                por: { nombre: "Beto Ficticio", tipo: "residente", grado: "R3", tu: false },
                en: "2026-12-26T12:00:00Z",
              },
            ],
          }),
        },
      },
    });
    expect(await confirmarIngresoCompleto(choca.cliente, "servicio-1", envio)).toMatchObject({
      ok: true,
      valor: { avisos: [expect.stringMatching(/^No requiere material: R3 .*No se cambió\.$/)] },
    });
  });
});

describe("la suspendida del paciente (1528)", () => {
  const CX = uuid(7);
  const fila = (extra: object = {}) => ({
    cirugia_id: CX,
    version: 3,
    origen: "externa",
    para: "operarse",
    suspendida: { fecha: "2026-01-12", causa: "Falta de insumos", falta_material: true, ...extra },
  });
  const con = (d: Partial<DatosEmbudoIngreso>, ligables: { data?: unknown; error?: ErrorBase }) => {
    const c = clienteFalso({
      fn_ingresar_paciente: ingresoCreado,
      cirugias_ligables: ligables,
      fn_ligar_cirugia: { data: { estado_paciente: "recien_ingresado" } },
    });
    return confirmarIngresoCompleto(c.cliente, "s1", { claves, datos: datos(d) }).then((r) => ({
      r,
      ...c,
    }));
  };

  it("si no se alcanzó a leer y trae una, no ingresa: la manda preguntar", async () => {
    const { r, llamadas } = await con({ ligables: null }, { data: [fila()] });
    expect(r).toMatchObject({ ok: false, ligables: [{ cirugiaId: CX }] });
    expect(llamadas).toEqual(["rpc:cirugias_ligables"]);
  });
  it("si tampoco se puede leer al confirmar, el ingreso no se detiene", async () => {
    const { r } = await con({ ligables: null }, { error: { message: "sin red" } });
    expect(r.ok).toBe(true);
  });
  it("ya leída, no se vuelve a pedir", async () => {
    const { r, llamadas } = await con({ ligables: [] }, {});
    expect(r.ok).toBe(true);
    expect(llamadas).not.toContain("rpc:cirugias_ligables");
  });
  it("elegida en un borrador: se liga aunque no se haya vuelto a leer", async () => {
    for (const lista of [{ data: [fila()] }, { data: [] }, { error: { message: "sin red" } }]) {
      const { r, args } = await con({ ligables: undefined, ligarSuspendida: CX }, lista);
      expect(r.ok).toBe(true);
      expect(args.fn_ligar_cirugia).toMatchObject({ p_cirugia: CX, p_estancia: ESTANCIA });
    }
  });
  it("el «No» del material se guarda después de ligar, también en su cirugía", async () => {
    const { llamadas, args } = await con(
      { ligables: undefined, ligarSuspendida: CX, preq: "si", material: "no" },
      { data: [fila()] },
    );
    expect(llamadas.filter((x) => /ligar_|material/.test(x))).toEqual([
      "rpc:fn_ligar_cirugia",
      "rpc:fn_requiere_material",
      "rpc:fn_material_no_requiere",
    ]);
    expect(args.fn_material_no_requiere).toMatchObject({ p_visto: { requiere_material: true } });
  });
  /** Un reintento tras recargar: ya ligada, no sale en la lista. */
  const reintento = async (
    rpcs: Parameters<typeof clienteFalso>[0],
    hechos: string[],
    d: Partial<DatosEmbudoIngreso> = {},
  ) => {
    const c = clienteFalso({ fn_ingresar_paciente: ingresoCreado, ...rpcs });
    const r = await confirmarIngresoCompleto(c.cliente, "s1", {
      claves: { ...claves, material: uuid(6) },
      datos: datos({
        ligables: undefined,
        ligarSuspendida: CX,
        preq: "si",
        material: "no",
        ...d,
      }),
      hechos,
    });
    return { r, ...c };
  };
  const choque = (ahora: boolean) => ({
    error: {
      code: "PT409",
      message: "Alguien lo cambió",
      hint: "dato_cambio",
      details: JSON.stringify({ datos: [{ dato: "material", ahora, por: null }] }),
    },
  });

  it("al reintentar ya ligada, sin salir en la lista, el «No» sigue siendo también de ella", async () => {
    for (const lista of [{ data: [] }, { error: { message: "sin red" } }]) {
      const { r, llamadas } = await reintento({ cirugias_ligables: lista }, [`ligar:${CX}`]);
      expect(r.ok).toBe(true);
      expect(llamadas).toContain("rpc:fn_material_no_requiere");
    }
  });
  it("con el material ya pedido, el ingreso termina y lo avisa; otra regla sí lo detiene", async () => {
    const con = (message: string, hint?: string) =>
      reintento(
        {
          cirugias_ligables: { data: [] },
          fn_requiere_material: { error: { code: "P0001", message, hint } },
        },
        [`ligar:${CX}`],
      );
    expect((await con("El material ya se pidió", "estado")).r).toMatchObject({
      ok: true,
      valor: { avisos: ["El material ya se pidió. No se cambió."] },
    });
    expect((await con("El paciente ya egresó del censo")).r).toMatchObject({
      ok: false,
      error: "El paciente ya egresó del censo",
    });
  });
  it("si otra persona contestó otra cosa mientras tanto, se respeta en el paciente y en su cirugía", async () => {
    const { r, llamadas } = await reintento({ fn_requiere_material: choque(true) }, []);
    expect(r).toMatchObject({
      ok: true,
      valor: { avisos: [expect.stringMatching(/No se cambió\.$/)] },
    });
    expect(llamadas).not.toContain("rpc:fn_material_no_requiere");
  });
  it("la clave del material es siempre de la misma operación: el reintento que ya liga no choca con ella", async () => {
    const antes = await reintento({ fn_ligar_cirugia: { error: { message: "sin red" } } }, []);
    const luego = await reintento({}, []);
    expect(antes.args.fn_requiere_material).toEqual(luego.args.fn_requiere_material);
    expect(antes.llamadas).not.toContain("rpc:fn_material_no_requiere");
    expect(luego.args.fn_material_no_requiere).not.toHaveProperty("p_clave");
  });
  it("ingresó sin saber que trae una y falló después: al reintentar la pregunta, y el «No» ya guardado vale para ella", async () => {
    const hechos = ["material"];
    const falta = await reintento({ cirugias_ligables: { data: [fila()] } }, hechos, {
      ligarSuspendida: undefined,
    });
    expect(falta.r).toMatchObject({ ok: false, ligables: [{ cirugiaId: CX }] });
    expect(falta.llamadas).toEqual(["rpc:cirugias_ligables"]);
    const { r, args } = await reintento({ cirugias_ligables: { data: [fila()] } }, hechos);
    expect(r.ok).toBe(true);
    expect(args.fn_material_no_requiere).toEqual({
      p_estancia: ESTANCIA,
      p_visto: { requiere_material: true },
    });
  });
});
