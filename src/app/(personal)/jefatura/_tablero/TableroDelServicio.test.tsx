import { readFileSync, existsSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import type { DatosTableroServicio } from "../datos-tablero-servicio";
import { eventosDeCirugias } from "@/lib/dominio/calendario-servicio/fuentes";
import { ingresosDeLaGuardia } from "@/lib/dominio/calendario-servicio/ingresos";

/**
 * El tablero del servicio es un componente de SERVIDOR. Un módulo "use client" solo le presta
 * componentes: cualquier otra cosa que importe de ahí (una función, una constante) es, del lado del
 * servidor, una referencia de cliente que truena al usarse («Attempted to call X() from the server
 * but X is on the client», CI del primer arranque). Aquí cada módulo "use client" que importa el
 * tablero se simula como lo ve el servidor: sus componentes se pintan; lo demás truena igual que
 * en Next. Datos ficticios.
 */
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh() {}, push() {}, replace() {}, prefetch() {} }),
  usePathname: () => "/jefatura",
  useSearchParams: () => new URLSearchParams(),
}));

function referenciaDeCliente(nombre: string) {
  const truena = () => {
    throw new Error(
      `Attempted to call ${nombre}() from the server but ${nombre} is on the client.`,
    );
  };
  return new Proxy(truena, { apply: truena, get: truena });
}

/** Lo que el servidor ve de un módulo "use client": componentes sí; lo demás, referencia. */
async function comoLoVeElServidor(original: () => Promise<Record<string, unknown>>) {
  const m = await original();
  return Object.fromEntries(
    Object.entries(m).map(([k, v]) => [k, /^[A-Z][a-z]/.test(k) ? v : referenciaDeCliente(k)]),
  );
}

vi.mock("../../_piso/AvisoDatosPrueba", comoLoVeElServidor);
vi.mock("../../_piso/GuardiaSinEntregar", comoLoVeElServidor);
vi.mock("../../_piso/Series", comoLoVeElServidor);
vi.mock("../_componentes/AvisosAcceso", comoLoVeElServidor);
vi.mock("../_componentes/FallaLectura", comoLoVeElServidor);
vi.mock("../_componentes/ImprimirReporteDelPiso", comoLoVeElServidor);
vi.mock("../_componentes/MisPrioritarios", comoLoVeElServidor);
vi.mock("./Calendario", comoLoVeElServidor);
vi.mock("./IngresosDeLaGuardia", comoLoVeElServidor);
vi.mock("./PideTuDecision", comoLoVeElServidor);
const SIMULADOS = [
  "../../_piso/AvisoDatosPrueba",
  "../../_piso/GuardiaSinEntregar",
  "../../_piso/Series",
  "../_componentes/AvisosAcceso",
  "../_componentes/FallaLectura",
  "../_componentes/ImprimirReporteDelPiso",
  "../_componentes/MisPrioritarios",
  "./Calendario",
  "./IngresosDeLaGuardia",
  "./PideTuDecision",
];

const { TableroDelServicio } = await import("./TableroDelServicio");

const AHORA = "2026-12-17T16:00:00.000Z";

/** Servicio recién instalado: nada configurado, nada pendiente (lo que ve el primer arranque). */
function vacio(): Omit<DatosTableroServicio, "huellaEnVivo"> {
  return {
    servicio: "Servicio de Prueba",
    generadoEn: AHORA,
    hoy: "2026-12-17",
    ahoraMin: 600,
    cifras: {
      decision: { total: 0, vencidas: 0 },
      cirugiasHoy: null,
      porProgramar: { piso: 0, externa: 0, suspendidas: 0 },
      ingresos: ingresosDeLaGuardia({ ingresos: [], ahora: AHORA }),
    },
    calendario: { eventos: [], salas: [], guardias: {}, resumenHoy: "" },
    decisiones: [],
    entrega: null,
    accesos: {
      avisos: [],
      solicitudes: [],
      otros: [],
      cirugias: [],
      completas: [],
      pinesSinAviso: [],
      total: 0,
      pinesBloqueados: 0,
      dispositivosNuevos: 0,
    },
    prioritarios: {
      generadoEn: AHORA,
      realertaMin: 60,
      sinTomarMin: 15,
      yo: null,
      soyResidente: false,
      activos: [],
      avisos: [],
      delDia: [],
      mes: { n: 0, medianaMin: null },
    },
    piso: {
      tablero: null,
      graves: [],
      salen: { altas: 0, prealtas: 0, detenidas: 0 },
      reloj: null,
      detenidas: null,
    },
    administrativo: {
      guardia: null,
      sinRol: true,
      ausentesHoy: { n: 0, detalle: "" },
      turnos: { total: 0, atendidos: 0 },
      accesosPorAutorizar: 0,
      terminanRotacion: 0,
    },
    fallas: { guardia: false, censo: false, hoy: false, accesos: false },
  };
}

describe("TableroDelServicio del lado del servidor", () => {
  it("simula todos los módulos «use client» que importa el tablero", () => {
    const aqui = dirname(fileURLToPath(import.meta.url));
    const fuente = readFileSync(resolve(aqui, "TableroDelServicio.tsx"), "utf8");
    const relativos = [...fuente.matchAll(/^import\s+(?!type\b)[^;]*?from\s+"(\.[^"]+)"/gm)].map(
      (m) => m[1],
    );
    const deCliente = relativos.filter((r) => {
      const archivo = [".tsx", ".ts"].map((e) => resolve(aqui, r + e)).find((a) => existsSync(a));
      return archivo && /^\s*["']use client["']/.test(readFileSync(archivo, "utf8"));
    });
    expect(deCliente.sort()).toEqual([...SIMULADOS].sort());
  });

  it("servicio vacío: pinta el tablero sin llamar nada del cliente", () => {
    const html = renderToStaticMarkup(<TableroDelServicio d={vacio()} />);
    expect(html).toContain("Tablero del servicio</h1>");
    expect(html).toMatch(/data-cifra="graves"[^]*?Ninguno/);
    expect(html).toContain("Sin rol de guardias: la guardia de hoy se ve cuando lo configures.");
    expect(html).toMatch(/data-resumen-prioritarios=""[^>]*>al corriente</);
  });

  it("«Cirugías hoy»: las suspendidas se dicen aparte y no suman; si no se leyó, lo dice", () => {
    const mosaico = (cirugiasHoy: DatosTableroServicio["cifras"]["cirugiasHoy"]) => {
      const d = vacio();
      const html = renderToStaticMarkup(
        <TableroDelServicio d={{ ...d, cifras: { ...d.cifras, cirugiasHoy } }} />,
      );
      return /data-kpi="cirugias-hoy"[^]*?<\/a>/.exec(html)![0].replace(/<[^>]*>/g, "|");
    };
    expect(mosaico({ total: 5, realizadas: 3, porOperar: 2, suspendidas: 1 })).toMatch(
      /\|5\|.*3 realizadas · 2 por operar · 1 suspendida/,
    );
    expect(mosaico({ total: 0, realizadas: 0, porOperar: 0, suspendidas: 1 })).toMatch(
      /\|0\|.*ninguna realizada · 1 suspendida/,
    );
    expect(mosaico(null)).toContain("No se pudo leer");
  });

  it("ingresos de la guardia previa y de la actual, y una cirugía que dice qué se opera", () => {
    // 10:00 del 17 en la zona de fábrica (UTC−6): previa = 16 07:00 → 17 07:00; actual = desde 17 07:00.
    const ingresos = ingresosDeLaGuardia({
      ahora: AHORA,
      guardias: { "2026-12-16": "B", "2026-12-17": "C" },
      ingresos: [
        {
          estancia_id: "e1",
          nombre: "Paciente Prueba Uno",
          cama: "301",
          ingreso_en: "2026-12-16T20:00:00Z",
        },
        {
          estancia_id: "e2",
          nombre: "Paciente Prueba Dos",
          cama: null,
          ingreso_en: "2026-12-17T08:30:00Z",
        },
        {
          estancia_id: "e3",
          nombre: "Paciente Prueba Tres",
          cama: "305",
          ingreso_en: "2026-12-17T14:00:00Z",
        },
      ],
    });
    const eventos = eventosDeCirugias({
      hoy: "2026-12-17",
      publicados: new Set(["2026-12-17"]),
      cirugias: [
        {
          id: "p1",
          cirugia_id: "c1",
          sala: "Sala 3",
          sala_propia: true,
          fecha: "2026-12-17",
          inicio_min: 480,
          duracion_min: 90,
          estado: "programada",
          origen: "piso",
          paciente: "Paciente Prueba Uno",
          procedimiento: "RAFI de tobillo derecho",
          cirujano_id: null,
          cirujano: "Dr. Prueba",
          cama: "301",
          material: null,
        },
      ],
    });
    const d = vacio();
    const html = renderToStaticMarkup(
      <TableroDelServicio
        d={{
          ...d,
          cifras: { ...d.cifras, ingresos },
          calendario: { ...d.calendario, eventos, salas: ["Sala 3"] },
        }}
      />,
    );
    expect(html).not.toContain('data-kpi="urgencias"');
    expect(html).not.toContain("Urgencias de la guardia");
    expect(html).not.toContain('data-carril="urgencias"');
    expect(html).toMatch(/data-kpi="ingresos"[^]*?Ingresos de la guardia/);
    expect(html).toMatch(/>2<\/span><span[^>]*>B · previa</);
    expect(html).toMatch(/>1<\/span><span[^>]*>C · actual</);
    expect(html).toContain("Guardia B (previa) 2, Guardia C (actual) 1");
    expect(html).toContain("08:00 · RAFI de tobillo derecho · Por operar · Cama 301");
  });

  it("sin la lectura de prioritarios: dice que no se pudo, sin resumen", () => {
    const html = renderToStaticMarkup(
      <TableroDelServicio d={{ ...vacio(), prioritarios: null }} />,
    );
    expect(html).not.toContain("data-resumen-prioritarios");
    expect(html).toContain("data-prioritarios-tablero");
  });
});
