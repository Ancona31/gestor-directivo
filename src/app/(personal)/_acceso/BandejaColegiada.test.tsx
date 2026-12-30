import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ZonaDeLaUnidad } from "@/componentes/ui";

// La bandeja del moderador (1101): lee con la sesión de quien mira, sin props; sin moderador o sin
// nada que mostrar no pinta nada. Datos ficticios.
const rpc = vi.fn();
vi.mock("@/lib/datos/servidor", () => ({
  clienteServidor: async () => ({ schema: () => ({ rpc }) }),
}));
vi.mock("../jefatura/accesos/acciones-registro", () => ({
  autorizarSolicitudes: vi.fn(),
  rechazarSolicitudes: vi.fn(),
  autorizarSolicitudesColegiada: vi.fn(),
  rechazarSolicitudesColegiada: vi.fn(),
}));

const { BandejaColegiada } = await import("./BandejaColegiada");

const fila = {
  id: "00000000-0000-0000-0000-000000000001",
  nombre: "Andrea Poot Chan",
  categoria: "colegiada_medico",
  grado: null,
  rotante: false,
  estado: "pendiente",
  creada_en: new Date().toISOString(),
  resuelta_en: null,
  parecido_nombre: null,
  parecido_tipo: null,
  parecido_desde: null,
  parecido_es_solicitud: null,
  servicio_hospital: "Anestesiología",
};

async function pinta() {
  const el = await BandejaColegiada();
  return el
    ? renderToStaticMarkup(<ZonaDeLaUnidad zona="America/Mexico_City">{el}</ZonaDeLaUnidad>)
    : "";
}

describe("BandejaColegiada", () => {
  beforeEach(() => rpc.mockReset());

  it("pide solo sus solicitudes (sin parámetros: la unidad sale de la sesión)", async () => {
    rpc.mockResolvedValue({ data: [fila], error: null });
    const html = await pinta();
    expect(rpc).toHaveBeenCalledWith("solicitudes_de_mi_colegiada");
    expect(html).toContain("Andrea Poot Chan");
    expect(html).toContain("Médico · Anestesiología");
    expect(html).toContain("Autorizar a Andrea Poot Chan");
    expect(html).toContain("data-bandeja-colegiada");
    // El moderador no tiene el filtro de la jefatura (solo ve la colegiada).
    expect(html).not.toContain("Residentes");
  });

  it("la que va aparte lo dice sin decir por qué, y no entra en «Autorizar a todos»", async () => {
    const otras = ["2", "3"].map((id) => ({ ...fila, id, nombre: `Persona ${id}`, aparte: false }));
    rpc.mockResolvedValue({ data: [{ ...fila, aparte: true }, ...otras], error: null });
    const html = await pinta();
    expect(html.match(/Revísala por separado/g)).toHaveLength(1);
    expect(html).not.toContain("Se parece a");
    expect(html).toMatch(/Autorizar a todos.*\(.*2.*\)/);
  });

  it("sin moderador (42501) o sin nada que mostrar, nada", async () => {
    rpc.mockResolvedValue({ data: null, error: { code: "42501", message: "Solo el moderador" } });
    expect(await pinta()).toBe("");
    rpc.mockResolvedValue({ data: [], error: null });
    expect(await pinta()).toBe("");
  });
});
