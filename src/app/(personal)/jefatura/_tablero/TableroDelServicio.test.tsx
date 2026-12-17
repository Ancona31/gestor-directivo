import { readFileSync, existsSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import type { DatosTableroServicio } from "../datos-tablero-servicio";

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
      urgencias: { total: 0, sinCerrar: 0 },
    },
    calendario: { eventos: [], salas: [], guardias: {}, resumenHoy: "" },
    decisiones: [],
    entrega: null,
    accesos: {
      avisos: [],
      solicitudes: [],
      otros: [],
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

  it("sin la lectura de prioritarios: dice que no se pudo, sin resumen", () => {
    const html = renderToStaticMarkup(
      <TableroDelServicio d={{ ...vacio(), prioritarios: null }} />,
    );
    expect(html).not.toContain("data-resumen-prioritarios");
    expect(html).toContain("data-prioritarios-tablero");
  });
});
