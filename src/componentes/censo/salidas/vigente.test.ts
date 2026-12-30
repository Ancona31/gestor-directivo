import { describe, expect, it } from "vitest";
import { firmaDe, vigenteValido, type Vigente } from "@/lib/dominio/censo";
import { loQueCambio, memoriaDeLoVisto } from "./vigente";

const base: Vigente = {
  cama: { cama: "301", ajena: false },
  estado: { estado: "en_evolucion", motivo: null },
  grave: { grave: false, motivo: null },
  pendientes: ["a"],
  hoy: null,
  valoracion: null,
  decisiones: null,
};
const TODOS = ["cama", "estado", "grave", "pendientes"] as const;

describe("lo de «Completar protocolo»", () => {
  const con = (x: Partial<Vigente>): Vigente => ({
    cama: { cama: "301", ajena: false },
    estado: { estado: "recien_ingresado", motivo: null },
    grave: { grave: false, motivo: null },
    pendientes: [],
    hoy: null,
    valoracion: null,
    decisiones: null,
    vpo: null,
    vpa: null,
    labs: { valores: {}, pedido: "por_pedir" },
    estudios: [{ id: "e", tipo: "ecg" }],
    ...x,
  });
  const dice = (x: Partial<Vigente>) =>
    loQueCambio(con({}), con(x), ["vpo", "vpa", "labs", "estudios"]).map((y) => [
      y.titulo,
      y.ahora,
    ]);
  it("dice lo que hay ahora", () => {
    expect(dice({})).toEqual([]);
    const v = { id: "v", resultado: "apto_con_recomendaciones" as const, nota: "Ayuno" };
    expect(dice({ vpo: v })).toEqual([
      ["Ya contestaron la VPO", "Ahora: Apto con recomendaciones · Ayuno"],
    ]);
    const labs = { valores: { hb: { id: "l", valor: 9.4 } }, pedido: null };
    expect(dice({ labs, estudios: [] })).toEqual([
      ["Cambiaron sus laboratorios", "Ahora: Hb 9.4"],
      ["Cambiaron sus estudios", "Ahora: ninguno pendiente"],
    ]);
    expect(dice({ estudios: [{ id: "e", tipo: "ecg", pedido: true }] })).toEqual([
      ["Cambiaron sus estudios", "Ahora: faltan Electrocardiograma (ya se pidió)"],
    ]);
    expect(dice({ labs: { valores: {}, pedido: "pedidos" } })).toEqual([
      ["Cambiaron sus laboratorios", "Ahora: ya se pidieron"],
    ]);
  });
  it("va y vuelve del borrador", () => {
    const v = con({});
    expect(vigenteValido(JSON.parse(JSON.stringify(v)))).toEqual(v);
  });
});

describe("lo que cambió desde que se abrió el embudo", () => {
  it("con un envío sin respuesta, no dice que fue otra persona", () => {
    const hoy = { id: "h", valor: "mejoro" as const, texto: null };
    const titulo = (quiza: boolean) =>
      loQueCambio(base, { ...base, hoy }, ["hoy"], quiza)[0].titulo;
    expect(titulo(false)).toBe("Ya lo actualizaron");
    expect(titulo(true)).toBe("Ya está actualizado");
  });

  it("nada, o sin saber cómo está: no avisa", () => {
    expect(loQueCambio(base, structuredClone(base), TODOS)).toEqual([]);
    expect(loQueCambio(null, base, TODOS)).toEqual([]);
    expect(loQueCambio(base, null, TODOS)).toEqual([]);
  });
  it("dice lo de ahora, nunca lo de antes", () => {
    const r = loQueCambio(
      base,
      {
        cama: { cama: "377", ajena: false },
        estado: { estado: "alta_demorada", motivo: "Sin familiar" },
        grave: { grave: true, motivo: "Sepsis" },
        pendientes: ["a", "b"],
        hoy: { id: "h", valor: "empeoro", texto: "Fiebre" },
        valoracion: { id: "v", quien: "Medicina interna", respuesta: "no_apto", motivo: "Anemia" },
        decisiones: [
          { id: "d2", tipo: "vpo", decision: null },
          { id: "d1", tipo: "vpo", decision: "revalorar_asi" },
        ],
      },
      [...TODOS, "hoy", "valoracion", "decisiones"],
    );
    expect(r.map((x) => [x.titulo, x.ahora])).toEqual([
      ["Ya lo cambiaron de cama", "Ahora: 377"],
      ["Ya cambió su estado", "Ahora: Alta demorada · Sin familiar"],
      ["Ya cambiaron si está grave", "Ahora: Grave: Sepsis"],
      ["Cambiaron sus pendientes", "Ahora: 2 abiertos"],
      ["Ya lo actualizaron", "Ahora: Empeoró · Fiebre"],
      ["Ya contestaron esta valoración", "Ahora: Medicina interna · No apta · Anemia"],
      ["Ya se decidió", "Ahora: VPO · Se pide la revaloración así"],
    ]);
    expect(JSON.stringify(r)).not.toContain("301");
  });
  it("si requiere cirugía y material; un borrador de antes, que no lo trae, no avisa", () => {
    const abierta = { ...base, cirugia: null, material: null };
    const contestada = { ...base, cirugia: false, material: true };
    const datos = ["cirugia", "material"] as const;
    expect(loQueCambio(abierta, contestada, datos).map((x) => [x.titulo, x.ahora])).toEqual([
      ["Ya contestaron si requiere cirugía", "Ahora: No requiere cirugía"],
      ["Ya contestaron si requiere material", "Ahora: Sí requiere material"],
    ]);
    expect(loQueCambio(abierta, { ...abierta }, datos)).toEqual([]);
    expect(loQueCambio(base, contestada, datos)).toEqual([]);
    expect(vigenteValido(structuredClone(abierta))).toEqual(abierta);
    expect(vigenteValido(structuredClone(base))).toEqual(base);
  });
  it("los mismos pendientes en otro orden no son un cambio", () => {
    const dos = { ...base, pendientes: ["a", "b"] };
    const reacomodados = { ...base, pendientes: ["b", "a"] };
    expect(loQueCambio(dos, reacomodados, ["pendientes"])).toEqual([]);
    expect(firmaDe(dos, "pendientes")).toBe(firmaDe(reacomodados, "pendientes"));
    expect(loQueCambio(dos, { ...base, pendientes: ["a", "c"] }, ["pendientes"])).toHaveLength(1);
  });
  it("solo de lo que le importa a ese embudo", () => {
    expect(loQueCambio(base, { ...base, pendientes: [] }, ["cama"])).toEqual([]);
    expect(loQueCambio(base, { ...base, pendientes: [] }, ["pendientes"])[0].ahora).toBe(
      "Ahora: ninguno abierto",
    );
  });
});

describe("qué versión ya se vio", () => {
  const lectura = (firma: string) => ({ vigente: { ...base }, firma });
  it("sin cambios se guarda; con uno sin ver, no, por más que se toque, hasta que se vio", () => {
    const m = memoriaDeLoVisto(lectura("1"));
    m.llego(lectura("1"));
    expect(m.sinVer()).toBeNull();
    m.llego(lectura("2"));
    expect(m.sinVer()).toBe("cambio");
    m.avisar();
    expect(m.porVer()).toBe(true);
    expect(m.sinVer()).toBe("cambio");
    m.seVio();
    expect(m.porVer()).toBe(false);
    expect(m.sinVer()).toBeNull();
  });
  it("tras un rechazo de la base, lo que llega cuenta cuando se vio; otro cambio después se dice", () => {
    const m = memoriaDeLoVisto(lectura("1"));
    m.avisar();
    m.llego(lectura("2"));
    expect(m.sinVer()).toBe("cambio");
    m.seVio();
    expect(m.sinVer()).toBeNull();
    m.llego(lectura("3"));
    expect(m.sinVer()).toBe("cambio");
  });
  it("lo que la base dice al guardar: si la pantalla no lo ha enseñado, no; ya visto, sí; y si cambia otra vez, no", () => {
    const m = memoriaDeLoVisto(lectura("1"));
    expect(m.sinVer("1")).toBeNull();
    expect(m.sinVer("2")).toBe("cambio");
    // La pantalla sigue con lo de antes: haberla visto no alcanza.
    m.seVio();
    expect(m.sinVer("2")).toBe("cambio");
    m.llego(lectura("2"));
    m.seVio();
    expect(m.sinVer("2")).toBeNull();
    expect(m.sinVer("3")).toBe("cambio");
  });
  it("un borrador se compara con lo que se veía; si no lo trae, no se sabe", () => {
    const m = memoriaDeLoVisto(lectura("2"));
    m.retomar(lectura("1"));
    expect(m.sinVer()).toBe("cambio");
    m.retomar(null);
    expect(m.sinVer()).toBe("no_se_sabe");
    m.seVio();
    expect(m.sinVer()).toBeNull();
  });
  it("lo guardado con el borrador se lee entero o no se usa", () => {
    expect(vigenteValido(JSON.parse(JSON.stringify(base)))).toEqual(base);
    for (const x of [undefined, null, {}, { ...base, pendientes: undefined }, { ...base, cama: 1 }])
      expect(vigenteValido(x)).toBeNull();
  });
});
