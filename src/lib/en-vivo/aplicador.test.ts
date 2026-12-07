import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  crearAplicador,
  subirVersiones,
  versionDe,
  VERSIONES_INICIALES,
  type Lote,
} from "./aplicador";
import { escribiendoAhora } from "@/lib/navegacion/momento-seguro";

const A = "0b0e0a0c-0000-4000-8000-00000000000a";
const B = "0b0e0a0c-0000-4000-8000-00000000000b";

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

function armar(inicial: { visible?: boolean; seguro?: boolean } = {}) {
  const estado = { visible: inicial.visible ?? true, seguro: inicial.seguro ?? true };
  const lotes: Lote[] = [];
  const ap = crearAplicador({
    visible: () => estado.visible,
    seguro: () => estado.seguro,
    aplicar: (l) => lotes.push(l),
  });
  return { estado, lotes, ap };
}

describe("cuándo se aplican los datos frescos", () => {
  it("visible y en momento seguro: aplica en el acto los pacientes anotados, una vez", () => {
    const { lotes, ap } = armar();
    ap.anotar(A);
    ap.anotar(B);
    ap.anotar(A);
    ap.intentar();
    expect(lotes).toHaveLength(1);
    expect([...(lotes[0] as ReadonlySet<string>)].sort()).toEqual([A, B]);
    expect(ap.pendiente()).toBe(false);
    ap.intentar();
    expect(lotes).toHaveLength(1);
  });

  it("un aviso sin paciente aplica a todos", () => {
    const { lotes, ap } = armar();
    ap.anotar(A);
    ap.anotar(null);
    ap.intentar();
    expect(lotes).toEqual(["todos"]);
  });

  it("mientras no es momento seguro (escribe, hoja abierta, envío) no se mueve; al terminar, sí", () => {
    const { estado, lotes, ap } = armar({ seguro: false });
    ap.anotar(A);
    ap.intentar();
    vi.advanceTimersByTime(5_000);
    expect(lotes).toHaveLength(0);
    expect(ap.pendiente()).toBe(true);
    // Llega otro aviso mientras tanto: se junta con el primero.
    ap.anotar(B);
    estado.seguro = true;
    vi.advanceTimersByTime(1_000);
    expect(lotes).toHaveLength(1);
    expect([...(lotes[0] as ReadonlySet<string>)].sort()).toEqual([A, B]);
  });

  it("con la pestaña oculta se pausa (ni reintentos) y se pone al día al volver", () => {
    const { estado, lotes, ap } = armar({ visible: false });
    ap.anotar(A);
    ap.intentar();
    vi.advanceTimersByTime(60_000);
    expect(lotes).toHaveLength(0);
    expect(vi.getTimerCount()).toBe(0);
    estado.visible = true;
    ap.intentar();
    expect(lotes).toHaveLength(1);
  });

  it("sin nada anotado no hace nada; cancelar suelta lo anotado y los relojes", () => {
    const { estado, lotes, ap } = armar();
    ap.intentar();
    expect(lotes).toHaveLength(0);
    estado.seguro = false;
    ap.anotar(A);
    ap.intentar();
    ap.cancelar();
    estado.seguro = true;
    vi.advanceTimersByTime(5_000);
    expect(lotes).toHaveLength(0);
    expect(ap.pendiente()).toBe(false);
  });

  it("solo «espera» lo que ya se intentó: lo que la ráfaga aún junta no se adelanta", () => {
    const { estado, lotes, ap } = armar({ seguro: false });
    ap.anotar(A);
    // Anotado, pero la ráfaga no ha llamado a intentar: soltar el foco no debe adelantarlo.
    expect(ap.pendiente()).toBe(true);
    expect(ap.esperando()).toBe(false);
    ap.intentar();
    expect(ap.esperando()).toBe(true);
    estado.seguro = true;
    ap.intentar();
    expect(lotes).toHaveLength(1);
    expect(ap.esperando()).toBe(false);
    // Oculta también cuenta como espera (al volver, se intenta en el acto).
    estado.visible = false;
    ap.anotar(B);
    ap.intentar();
    expect(ap.esperando()).toBe(true);
  });
});

describe("versiones por paciente (la ficha de otro no se recarga)", () => {
  it("sube solo la de los pacientes del lote", () => {
    const v1 = subirVersiones(VERSIONES_INICIALES, new Set([A]));
    expect(versionDe(v1, A)).toBe(1);
    expect(versionDe(v1, B)).toBe(0);
    expect(subirVersiones(v1, new Set())).toBe(v1);
  });

  it("«todos» sube la de cualquiera", () => {
    const v1 = subirVersiones(subirVersiones(VERSIONES_INICIALES, new Set([A])), "todos");
    expect(versionDe(v1, A)).toBe(2);
    expect(versionDe(v1, B)).toBe(1);
    expect(versionDe(v1, null)).toBe(1);
  });
});

describe("texto mientras se escribe (el matiz del en vivo)", () => {
  it("cuenta con el foco o si se tecleó hace un momento; un borrador olvidado no congela", () => {
    expect(escribiendoAhora(true, undefined, 10_000, 3_000)).toBe(true);
    expect(escribiendoAhora(false, 9_000, 10_000, 3_000)).toBe(true);
    expect(escribiendoAhora(false, 6_000, 10_000, 3_000)).toBe(false);
    expect(escribiendoAhora(false, undefined, 10_000, 3_000)).toBe(false);
  });
});
