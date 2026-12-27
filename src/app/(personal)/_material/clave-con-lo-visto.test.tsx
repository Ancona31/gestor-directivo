import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, expect, it, vi } from "vitest";

const envios = vi.hoisted(() => ({
  botones: [] as { textoCargando?: string; onClick?: () => void }[],
  claves: [] as unknown[],
  guardar: vi.fn(async () => ({ ok: true as const, valor: undefined, estado: "confirmado" })),
}));
// Sin navegador no hay transiciones: se corre de una vez.
vi.mock("react", async (original) => ({
  ...(await original<object>()),
  useTransition: () => [false, (f: () => void) => f()],
}));
vi.mock("@/componentes/ui", async (original) => ({
  ...(await original<object>()),
  Boton: (p: (typeof envios.botones)[number]) => {
    envios.botones.push(p);
    return null;
  },
  useVisto: (_: string | null, visto: object) => ({
    visto,
    clave: (envio: unknown) => {
      envios.claves.push(envio);
      return "clave";
    },
    trasChoque: () => visto,
    guardado: () => visto,
  }),
}));
vi.mock("./acciones", () => ({ noRequiereMaterial: envios.guardar }));

import { DetalleCirugia } from "@/app/(personal)/proveedor/DetalleCirugia";
import { marcasDe, type SolicitudDelProveedor } from "@/lib/material/proveedor";
import { useNoRequiere } from "./useNoRequiere";

const nada = () => {};
beforeEach(() => {
  envios.botones.length = 0;
  envios.claves.length = 0;
});

it("«No requiere»: la clave contra repetidos lleva lo visto", () => {
  let tocar = nada;
  function Ficha() {
    tocar = useNoRequiere({
      estanciaId: "e1",
      estado: "falta_pedir",
      paciente: "Ficticio Uno",
      alTerminar: nada,
    }).noRequerir;
    return null;
  }
  renderToStaticMarkup(<Ficha />);
  tocar();
  expect(envios.claves).toEqual([
    expect.objectContaining({ envio: false, visto: { requiere_material: true } }),
  ]);
});

it("respuesta del proveedor: la clave contra repetidos lleva lo visto", () => {
  const s: SolicitudDelProveedor = {
    id: "s1",
    paciente: "Ficticio Uno",
    nss: "",
    agregado: "",
    diagnostico: "",
    medico: "",
    fecha: "2026-12-30",
    urgencia: false,
    turno: null,
    respondible: true,
    contestaHasta: "2026-12-29",
    estado: "por_confirmar",
    observaciones: null,
    nota: "",
    opcionesEnTotal: 1,
    opciones: [
      {
        id: "o1",
        orden: 1,
        nombre: "Placa de prueba",
        renglones: [
          {
            id: "k1",
            tipo: "pieza",
            nombre: "Placa",
            claves: [{ id: "k1", clave: "060.000.0001", estado: "pendiente" }],
            cantidad: 1,
            complemento: null,
            contestado: false,
            marcado: true,
          },
        ],
      },
    ],
  } as unknown as SolicitudDelProveedor;
  renderToStaticMarkup(
    <DetalleCirugia
      s={s}
      dia={{ hoy: "2026-12-26", tope: "2027-01-26", zona: "America/Tijuana" }}
      marcas={marcasDe(s)}
      abierto="s1"
      mensaje={null}
      alMarcar={nada}
      alRegresar={nada}
      confirmar={async () => ({ ok: true, estado: "confirmado" })}
      alContestar={nada}
      alDejar={nada}
    />,
  );
  envios.botones.find((b) => b.textoCargando)?.onClick?.();
  expect(envios.claves).toEqual([
    expect.objectContaining({
      envio: expect.objectContaining({ solicitudId: "s1", tengo: ["k1"] }),
      visto: { k1: "pendiente", nota: null },
    }),
  ]);
});
