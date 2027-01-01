import { beforeEach, describe, expect, it, vi } from "vitest";
import type { PeticionDelPaciente } from "@/lib/dominio/atencion-paciente";
import { digitoVerificadorCurp } from "@/lib/dominio/curp";
import { generarNssDePrueba } from "@/lib/dominio/nss";

const rpc = vi.fn();
vi.mock("./cliente", () => ({ clientePrivilegiado: () => ({ schema: () => ({ rpc }) }) }));
const direcciones: string[] = [];
vi.mock("@/lib/pdf/trazo-qr", () => ({
  trazoQR: (url: string) => (direcciones.push(url), { lado: 1, d: url }),
}));
const { atenderAlPaciente, delAparato, qrDelDia } = await import("./entrada-del-paciente");

const CANAL = "11111111-1111-4111-8111-111111111111";
const OTRO = "22222222-2222-4222-8222-222222222222";
const PERSONA = "33333333-3333-4333-8333-333333333333";
const HOY = "2026-12-28";
const CURP = `XAAX900101HYNXXX0${digitoVerificadorCurp("XAAX900101HYNXXX0")}`;
const datos = {
  nombre: "María Prueba Sol",
  afiliacion: generarNssDePrueba(1),
  curp: CURP,
};

/** La base: qué canal abre y en qué día está. */
let base = { id: CANAL, hoy: HOY };
const llamadas = (nombre: string) => rpc.mock.calls.filter(([n]) => n === nombre).map(([, a]) => a);

async function delQr(id: string, dia: string) {
  base = { ...base, id };
  await qrDelDia("\\x00", dia, "https://ejemplo.mx/");
  const url = new URL(direcciones.at(-1)!);
  return { token: url.pathname.split("/")[2], sello: url.searchParams.get("t") };
}
const APARATO = "a".repeat(43);
const pedir = (p: PeticionDelPaciente, aparato = APARATO) =>
  atenderAlPaciente(p, "10.0.0.1", aparato);
async function entrar(token: string, sello: string | null) {
  const { sesion } = await pedir({ que: "abrir", token, sesion: null, sello });
  return pedir({ que: "entrar", token, sesion, datos });
}
const conTurno = () => llamadas("atencion_escribir").at(-1).p_con_turno;

describe("la entrada del paciente (1439)", () => {
  beforeEach(() => {
    base = { id: CANAL, hoy: HOY };
    direcciones.length = 0;
    vi.stubEnv("ACCESO_PIMIENTA", Buffer.alloc(32, 7).toString("base64"));
    vi.stubEnv("ACCESO_PIMIENTA_ANTERIOR", "");
    rpc.mockReset();
    rpc.mockImplementation(async (nombre: string) => ({
      error: null,
      data: {
        atencion_canal_de_la_tele: { id: base.id },
        atencion_canal: { estado: "abierta", ...base, hospital: "H", servicio: "S" },
        atencion_entrar: { persona: PERSONA },
        atencion_inicio: { nombre: datos.nombre, telefono: "0014", hoy: base.hoy, quedan: 0 },
        atencion_contacto: { estado: "listo" },
        atencion_escribir: { estado: "listo", turno: 3 },
        atencion_turno_incapacidad: { estado: "listo", turno: 4 },
        atencion_turno_queja: { estado: "listo", turno: 5 },
        atencion_comprobante: { estado: "listo" },
        atencion_queja: { estado: "listo", id: OTRO },
        atencion_su_queja: { id: OTRO, anio: 2026, numero: 7, medico: "Dr. P" },
        atencion_cambio_de_medico: { estado: "listo" },
      }[nombre],
    }));
    return () => {
      vi.useRealTimers();
      vi.unstubAllEnvs();
    };
  });

  it("la dirección es fija; lo que cambia cada día es el sello, y a la base no va la dirección", async () => {
    const [hoy, manana] = [await delQr(CANAL, HOY), await delQr(CANAL, "2026-12-29")];
    expect(hoy.token).toBe(manana.token);
    expect(hoy.sello).not.toBe(manana.sello);
    await pedir({ que: "abrir", ...hoy, sesion: null });
    expect(JSON.stringify(rpc.mock.calls)).not.toContain(hoy.token);
  });

  it("el turno sale solo con el QR de hoy: ni desde la dirección fija ni con el de ayer", async () => {
    const hoy = await delQr(CANAL, HOY);
    const ayer = await delQr(CANAL, "2026-12-27");
    for (const [sello, sale] of [
      [hoy.sello, true],
      [ayer.sello, false],
      ["inventado", false],
      [null, false],
    ] as const) {
      const { sesion } = await entrar(hoy.token, sello);
      await pedir({
        que: "escribir",
        token: hoy.token,
        sesion,
        texto: "Una duda",
        conTurno: true,
      });
      expect(conTurno()).toBe(sale);
    }
  });

  it("si ya no está en piso, vuelve a leer cómo va, sin pedirle su teléfono", async () => {
    const { token, sello } = await delQr(CANAL, HOY);
    const { sesion } = await entrar(token, sello);
    const siempre = rpc.getMockImplementation()!;
    rpc.mockImplementation(async (nombre: string) =>
      nombre === "atencion_turno_piso" ? { data: null, error: { code: "22023" } } : siempre(nombre),
    );
    const { lo } = await pedir({ que: "turno", token, sesion, opcion: "piso" });
    expect(lo).toMatchObject({ estado: "abierta", inicio: { telefono: "0014" } });
    expect(lo).not.toHaveProperty("error");
  });

  it("quien dejó la pestaña abierta de un día para otro ya no saca turno", async () => {
    const { token, sello } = await delQr(CANAL, HOY);
    const { sesion } = await entrar(token, sello);
    base = { ...base, hoy: "2026-12-29" };
    await pedir({ que: "escribir", token, sesion, texto: "Una duda", conTurno: true });
    expect(conTurno()).toBe(false);
  });

  it("una sesión cambiada, vencida o de otra dirección no deja hacer nada", async () => {
    vi.useFakeTimers({ now: new Date("2026-12-28T15:00:00Z") });
    const { token, sello } = await delQr(CANAL, HOY);
    const { sesion } = await entrar(token, sello);
    const [cuerpo, firma] = sesion!.split(".");
    const otra = Buffer.from(
      JSON.stringify({ persona: OTRO, dia: HOY, vence: Date.now() + 9e6 }),
    ).toString("base64url");
    const intentar = async (s: string | null) => {
      const r = await pedir({
        que: "contacto",
        token,
        sesion: s,
        telefono: "5500000014",
        correo: "",
      });
      return r.hecho === true;
    };
    expect(await intentar(sesion)).toBe(true);
    for (const s of [null, "", "a.b", `${otra}.${firma}`, `${cuerpo}.x`, `${sesion}.x`])
      expect(await intentar(s)).toBe(false);
    base = { ...base, id: OTRO };
    expect(await intentar(sesion)).toBe(false);
    base = { ...base, id: CANAL };
    vi.advanceTimersByTime(3 * 60 * 60_000 + 1);
    expect(await intentar(sesion)).toBe(false);
    expect(llamadas("atencion_contacto").every((a) => a.p_persona === PERSONA)).toBe(true);
  });

  it("enseña el número que escribió, también al recargar; al corregirlo queda el nuevo", async () => {
    const { token, sello } = await delQr(CANAL, HOY);
    const { sesion } = await entrar(token, sello);
    rpc.mockClear();
    const otra = await pedir({ que: "abrir", token, sesion, sello: null });
    expect(otra.lo).toMatchObject({ inicio: { afiliacion: datos.afiliacion } });
    // Recargar vuelve a leer y no cuenta como otra entrada.
    expect([llamadas("atencion_inicio").length, llamadas("atencion_entrar").length]).toEqual([
      1, 0,
    ]);
    const nuevos = { ...datos, afiliacion: ` ${datos.afiliacion} ` };
    rpc.mockClear();
    const bien = await pedir({ que: "entrar", token, sesion: otra.sesion, datos: nuevos });
    expect(llamadas("atencion_entrar")).toHaveLength(1);
    expect(bien.lo).toMatchObject({ inicio: { conQr: true, afiliacion: datos.afiliacion } });
    // La CURP no va en la sesión.
    expect(Buffer.from(bien.sesion!.split(".")[0], "base64url").toString()).not.toContain(
      datos.curp,
    );
  });

  it("lo que no pasa la revisión no llega a la base, y al esperar lo dice", async () => {
    const { token, sello } = await delQr(CANAL, HOY);
    const { sesion } = await entrar(token, sello);
    const mal = await pedir({ que: "entrar", token, sesion, datos: { ...datos, curp: "X" } });
    expect(mal.error).toBeTruthy();
    // Al corregir, si no se pudo se queda con los que ya tenía.
    expect(mal.lo).toMatchObject({ inicio: { afiliacion: datos.afiliacion } });
    const corto = { que: "contacto", token, sesion, telefono: "55", correo: "" } as const;
    expect((await pedir(corto)).error).toBeTruthy();
    expect(llamadas("atencion_entrar")).toHaveLength(1);
    expect(llamadas("atencion_contacto")).toHaveLength(0);
    rpc.mockImplementationOnce(rpc.getMockImplementation()!);
    rpc.mockImplementationOnce(async () => ({ data: { estado: "espera" }, error: null }));
    const mucho = await pedir({ ...corto, telefono: "5500000014" });
    expect([mucho.hecho, mucho.error]).toEqual([undefined, expect.stringContaining("más tarde")]);
  });

  it("Incapacidad: el turno también solo con el QR de hoy; el comprobante, desde cualquier lado", async () => {
    const { token, sello } = await delQr(CANAL, HOY);
    const comprobante = {
      que: "comprobante",
      token,
      tipo: "st2",
      datos: { medico: OTRO, detalle: "", empresa: "", de: "", a: "" },
    } as const;
    const casa = (await entrar(token, null)).sesion;
    await pedir({ que: "turno", token, sesion: casa, opcion: "pago" });
    expect(llamadas("atencion_turno_incapacidad")).toHaveLength(0);
    expect((await pedir({ ...comprobante, sesion: casa })).hecho).toBe(true);
    const [c] = llamadas("atencion_comprobante");
    expect(c).toMatchObject({ p_persona: PERSONA, p_tipo: "st2", p_de: null, p_a: null });
    expect(c.p_hash).toMatch(/^\\x[0-9a-f]{64}$/);

    const { sesion } = await entrar(token, sello);
    expect((await pedir({ que: "turno", token, sesion, opcion: "pago" })).hecho).toBe(true);
    // Sin quién es, o a medias, no llega a la base.
    await pedir({ ...comprobante, sesion: null });
    await pedir({ ...comprobante, sesion, tipo: "error" });
    expect(llamadas("atencion_comprobante")).toHaveLength(1);
  });

  it("el que ya tiene se corrige con su mismo id; si llegó otro a la vez, se corrige ese", async () => {
    const { token } = await delQr(CANAL, HOY);
    const { sesion } = await entrar(token, null);
    const suyos: string[] = [];
    const deBase = rpc.getMockImplementation()!;
    rpc.mockImplementation(async (nombre: string, a) => {
      if (nombre === "atencion_inicio") {
        const { data } = await deBase(nombre);
        const comprobantes = suyos.map((id) => ({ id, tipo: "st2", version_clave: 1 }));
        return { error: null, data: { ...data, comprobantes } };
      }
      if (nombre === "atencion_comprobante" && a.p_id !== OTRO) {
        suyos.push(OTRO);
        return { error: null, data: { estado: "otro" } };
      }
      return deBase(nombre);
    });
    const datos = { medico: OTRO, detalle: "", empresa: "", de: "", a: "" };
    const r = await pedir({ que: "comprobante", token, sesion, tipo: "st2", datos });
    expect(r.hecho).toBe(true);
    expect(llamadas("atencion_comprobante").at(-1).p_id).toBe(OTRO);
    await pedir({ que: "comprobante", token, sesion, tipo: "st2", datos });
    expect(llamadas("atencion_comprobante")).toHaveLength(3);
  });

  it("Queja: el servidor dice con el QR de qué día llegó y la base decide", async () => {
    const { token, sello } = await delQr(CANAL, HOY);
    const ayer = await delQr(CANAL, "2026-12-27");
    const queja = { que: "queja", token, medico: OTRO, texto: "No me explicó" } as const;
    const dia = () => llamadas("atencion_queja").at(-1).p_dia;
    const deBase = rpc.getMockImplementation()!;
    const con = (data: object) =>
      rpc.mockImplementation(async (n: string) =>
        n === "atencion_queja" ? { data, error: null } : deBase(n),
      );
    // Ni la dirección fija ni la que se guardó de ayer.
    con({ estado: "qr" });
    for (const viejo of [null, ayer.sello, "inventado"]) {
      const r = await pedir({ ...queja, sesion: (await entrar(token, viejo)).sesion });
      expect([dia(), r.hecho, r.error]).toEqual([
        null,
        undefined,
        expect.stringContaining("QR de hoy"),
      ]);
      expect(r.lo).toMatchObject({ inicio: { queja: null } });
    }
    // La página que se quedó abierta desde ayer: va con su día, no con el de hoy.
    const abierta = (await entrar(token, sello)).sesion;
    base = { ...base, hoy: "2026-12-29" };
    expect((await pedir({ ...queja, sesion: abierta })).error).toContain("QR de hoy");
    expect(dia()).toBe(HOY);
    base = { ...base, hoy: HOY };
    con({ estado: "ya" });
    expect((await pedir({ ...queja, sesion: abierta })).error).toContain("Hoy ya recibimos");
  });

  it("Queja: su turno y el cambio son de la que mandó, sin decirle el folio", async () => {
    const { token, sello } = await delQr(CANAL, HOY);
    const queja = { que: "queja", token, medico: OTRO, texto: "No me explicó" } as const;
    const cambio = { que: "cambio", token, texto: "Quiero otra opinión" } as const;
    const { sesion: sala } = await entrar(token, sello);
    await pedir({ ...cambio, sesion: sala });
    await pedir({ que: "turno", token, sesion: sala, opcion: "queja" });
    await pedir({ ...queja, sesion: null });
    for (const nada of ["atencion_cambio_de_medico", "atencion_turno_queja", "atencion_queja"])
      expect(llamadas(nada)).toEqual([]);

    const r = await pedir({ ...queja, sesion: sala });
    expect(r.hecho).toBe(true);
    expect(llamadas("atencion_queja")).toMatchObject([
      { p_persona: PERSONA, p_medico: OTRO, p_dia: HOY, p_ip: "10.0.0.1" },
    ]);
    const suya = (x: typeof r) => (x.lo.estado === "abierta" ? x.lo.inicio?.queja : undefined);
    expect(suya(r)).toEqual({ medico: "Dr. P", cambio: false, solicitud: null });
    const { sesion } = r;
    await pedir({ que: "turno", token, sesion, opcion: "queja" });
    expect(llamadas("atencion_turno_queja")).toMatchObject([{ p_queja: OTRO }]);
    expect(llamadas("atencion_turno_incapacidad")).toHaveLength(0);
    expect((await pedir({ ...cambio, sesion })).hecho).toBe(true);
    const [c] = llamadas("atencion_cambio_de_medico");
    expect(c).toMatchObject({ p_persona: PERSONA, p_queja: OTRO });
    expect(c.p_hash).toMatch(/^\\x[0-9a-f]{64}$/);

    // Sigue en esa pestaña, hasta que entre otra persona o con el QR de otro día.
    const abrir = { que: "abrir", token, sesion } as const;
    expect(suya(await pedir({ ...abrir, sello: null }))).toBeTruthy();
    expect(suya(await pedir({ ...abrir, sello }))).toBeTruthy();
    expect(suya(await pedir({ que: "entrar", token, sesion, datos }))).toBeTruthy();
    const siempre = rpc.getMockImplementation()!;
    rpc.mockImplementation(async (nombre: string) =>
      nombre === "atencion_entrar" ? { data: { persona: OTRO }, error: null } : siempre(nombre),
    );
    expect(suya(await pedir({ que: "entrar", token, sesion, datos }))).toBeNull();
    base = { ...base, hoy: "2026-12-29" };
    const manana = await delQr(CANAL, "2026-12-29");
    expect(suya(await pedir({ ...abrir, sello: manana.sello }))).toBeNull();
  });

  it("cada aparato tiene su valor; a la base va solo su huella", async () => {
    const { token } = await delQr(CANAL, HOY);
    const otro = delAparato(undefined);
    expect([delAparato(otro), delAparato(APARATO)]).toEqual([otro, APARATO]);
    for (const malo of ["", "corto", `${APARATO}a`, `${"a".repeat(42)}=`])
      expect(delAparato(malo)).toMatch(/^[\w-]{43}$/);
    expect(delAparato("corto")).not.toBe(delAparato("corto"));
    for (const x of [APARATO, APARATO, otro])
      await pedir({ que: "entrar", token, sesion: null, datos }, x);
    const huellas = llamadas("atencion_entrar").map((a) => a.p_aparato);
    expect(huellas[0]).toMatch(/^\\x[0-9a-f]{64}$/);
    expect(huellas[1]).toBe(huellas[0]);
    expect(huellas[2]).not.toBe(huellas[0]);
    expect(JSON.stringify(rpc.mock.calls)).not.toContain(APARATO);
  });

  describe("apagada por la jefatura (1526)", () => {
    const APAGADA = { data: { estado: "apagada" }, error: null };
    /** Se apaga al llegar a esa función; lo demás de la base, como contesta apagada. */
    const seApagaEn = (cual: string) => {
      const siempre = rpc.getMockImplementation()!;
      let apagada = false;
      rpc.mockImplementation(async (nombre: string) => {
        apagada ||= nombre === cual;
        if (!apagada) return siempre(nombre);
        return ["atencion_canal", "atencion_entrar"].includes(nombre)
          ? APAGADA
          : { data: null, error: null };
      });
    };

    it("no lee ni guarda nada, y su sesión sigue para cuando se encienda", async () => {
      const { token, sello } = await delQr(CANAL, HOY);
      const { sesion } = await entrar(token, sello);
      const siempre = rpc.getMockImplementation()!;
      seApagaEn("atencion_canal");
      rpc.mockClear();
      const con = { token, sesion };
      for (const p of [
        { ...con, que: "abrir", sello },
        { ...con, que: "entrar", datos },
        { ...con, que: "escribir", texto: "Una duda", conTurno: true },
        { ...con, que: "turno", opcion: "piso" },
        { ...con, que: "fecha" },
      ] as const)
        expect(await pedir(p)).toEqual({ sesion, lo: { estado: "apagada" } });
      expect(new Set(rpc.mock.calls.map(([n]) => n))).toEqual(new Set(["atencion_canal"]));
      rpc.mockImplementation(siempre);
      const vuelve = await pedir({ ...con, que: "abrir", sello: null });
      expect(vuelve.lo).toMatchObject({ inicio: { nombre: datos.nombre, conQr: true } });
    });

    it("si se apaga a medio paso, lo dice y no lo regresa a sus datos", async () => {
      const { token, sello } = await delQr(CANAL, HOY);
      const { sesion } = await entrar(token, sello);
      const siempre = rpc.getMockImplementation()!;
      for (const [cual, p] of [
        ["atencion_inicio", { que: "abrir", sello: null }],
        ["atencion_escribir", { que: "escribir", texto: "Una duda", conTurno: false }],
        ["atencion_entrar", { que: "entrar", datos }],
      ] as const) {
        rpc.mockImplementation(siempre);
        seApagaEn(cual);
        expect(await pedir({ ...p, token, sesion })).toEqual({
          sesion,
          lo: { estado: "apagada" },
        });
      }
    });

    it("la tele se queda sin QR", async () => {
      rpc.mockResolvedValue({ data: null, error: null });
      expect(await qrDelDia("\\x00", HOY, "https://ejemplo.mx")).toBeNull();
    });
  });

  it("una dirección con otra forma no llega a la base; sin la clave del servidor no hay QR", async () => {
    const r = await pedir({ que: "abrir", token: "corto", sesion: null, sello: null });
    expect(r.lo).toEqual({ estado: "no_disponible" });
    vi.stubEnv("ACCESO_PIMIENTA", "");
    expect(await qrDelDia("\\x00", HOY, "https://ejemplo.mx")).toBeNull();
    expect(rpc).not.toHaveBeenCalled();
  });
});
