import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  accionProtocolo,
  hechoProtocolo,
  iniciarProtocoloALaVista,
  leyendaRenglon,
  marcadosDe,
  porPedir,
  propuestaDesdeBase,
  RENGLONES_PROTOCOLO,
  textoBotonProtocolo,
  type RenglonProtocolo,
} from "./protocolo-inicio";

const SQL = readFileSync(
  path.join(process.cwd(), "supabase/migrations/0510_iniciar_protocolo_quirurgico.sql"),
  "utf8",
);

// Mérida (UTC-6): 4 dic 2026, 10:00.
const ahora = new Date("2026-12-04T16:00:00Z");

const base = {
  estancia_id: "e1",
  en_protocolo: false,
  estado: "en_evolucion",
  operado: false,
  renglones: [
    {
      tipo: "labs_prequirurgicos",
      estado: "ya_tiene",
      marcado: false,
      desde: "2026-12-04T03:52:00Z",
    },
    { tipo: "ecg", estado: "falta", marcado: true },
    {
      tipo: "rx_torax",
      estado: "abierto",
      marcado: false,
      desde: "2026-12-04T14:10:00Z",
      pendiente_id: "p1",
    },
    { tipo: "rx_lesion", estado: "falta", marcado: true },
    // 0598: la VPA la pide la regla a todos; la VPO es la que puede no pedirse.
    { tipo: "vpo", estado: "no_la_pide", marcado: false, detalle: { edad: "45" } },
    {
      tipo: "vpa",
      estado: "ya_tiene",
      marcado: false,
      desde: "2026-12-02",
      detalle: { resultado: "apto", valoro: "Anestesiología" },
    },
    { tipo: "material_osteosintesis", estado: "opcional", marcado: false },
    { tipo: "cafe", estado: "falta", marcado: true },
  ],
};

describe("«Iniciar protocolo quirúrgico» (0510)", () => {
  it("los renglones son los de la base, en su orden", () => {
    const cuerpo = SQL.slice(SQL.indexOf("function app.protocolo_renglones()"));
    const enBase = [...cuerpo.slice(0, cuerpo.indexOf("$$;")).matchAll(/'(\w+)'/g)].map(
      (m) => m[1],
    );
    expect([...RENGLONES_PROTOCOLO]).toEqual(enBase);
  });

  it("lee la propuesta de la base y descarta lo desconocido", () => {
    const p = propuestaDesdeBase(base);
    expect(p.renglones.map((r) => r.tipo)).not.toContain("cafe");
    expect(p.renglones.find((r) => r.tipo === "vpa")?.resultado).toBe("apto");
    expect(p.renglones.find((r) => r.tipo === "vpo")?.edadRegla).toBe(45);
    expect(p.renglones.find((r) => r.tipo === "rx_torax")?.pendienteId).toBe("p1");
  });

  it("marcado lo que falta; lo ya pedido nunca se vuelve a pedir", () => {
    const p = propuestaDesdeBase(base);
    const m = marcadosDe(p);
    expect([...m].sort()).toEqual(["ecg", "rx_lesion"]);
    m.add("rx_torax");
    m.add("vpo");
    m.delete("rx_lesion");
    expect(porPedir(p, m)).toEqual(["ecg", "vpo"]);
    expect(textoBotonProtocolo("iniciar", 2)).toBe("Iniciar protocolo · 2");
    expect(textoBotonProtocolo("volver", 0)).toBe("Volver a pedir");
  });

  it("la leyenda dice qué tiene y desde cuándo", () => {
    const p = propuestaDesdeBase(base);
    const r = (t: string) => p.renglones.find((x) => x.tipo === t) as RenglonProtocolo;
    expect(leyendaRenglon(r("labs_prequirurgicos"), ahora)).toBe("Ya tiene · ayer 21:52");
    expect(leyendaRenglon(r("rx_torax"), ahora)).toBe("Ya pedido · hoy 08:10 · no se duplica");
    expect(leyendaRenglon(r("vpa"), ahora)).toBe("Ya tiene: apto · antier");
    expect(leyendaRenglon(r("vpo"), ahora)).toBe(
      "La regla no la pide (45 años o menos, sin crónicas anotadas)",
    );
    expect(leyendaRenglon(r("ecg"), ahora)).toBe("Falta");
    expect(
      leyendaRenglon(
        { ...r("labs_prequirurgicos"), estado: "vencido", vencidos: ["hb", "tp"] },
        ahora,
      ),
    ).toBe("Vencidos: Hb, TP · ayer 21:52");
  });

  it("«Iniciar» para quien está en evolución o sin protocolo; si no, «Volver a pedir»", () => {
    expect(accionProtocolo({ requiere_protocolo: false, estado: "recien_ingresado" })).toBe(
      "iniciar",
    );
    expect(accionProtocolo({ requiere_protocolo: true, estado: "en_evolucion" })).toBe("iniciar");
    expect(accionProtocolo({ requiere_protocolo: true, estado: "recien_ingresado" })).toBe(
      "volver",
    );
    expect(accionProtocolo({ estado: "programado" })).toBe("volver");
  });

  it("a la vista solo para el que está en evolución sin operarse y sin protocolo abierto", () => {
    const f = { requiere_protocolo: false, estado: "en_evolucion" as const, pendientes: [] };
    expect(iniciarProtocoloALaVista(f)).toBe(true);
    expect(iniciarProtocoloALaVista({ ...f, pendientes: [{ tipo: "vpo" }] })).toBe(false);
    expect(iniciarProtocoloALaVista({ ...f, cirugia: { estado: "realizada" } })).toBe(false);
    expect(iniciarProtocoloALaVista({ ...f, estado: "listo_para_alta" })).toBe(false);
  });

  it("lo hecho dice qué se pidió", () => {
    expect(hechoProtocolo("iniciar", ["ecg", "vpo"], "Paciente Uno")).toEqual({
      titulo: "Protocolo quirúrgico iniciado",
      detalle: "Paciente Uno · 2 pendientes: Electrocardiograma, valoración preoperatoria (VPO)",
    });
    expect(hechoProtocolo("volver", [], "Paciente Uno").titulo).toBe("Ya estaba todo pedido");
  });
});
