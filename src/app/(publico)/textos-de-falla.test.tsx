import { isValidElement, Suspense, type ReactElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { SIN_LEER, TEXTO_SIN_COMPROBAR } from "@/lib/acceso/sin-comprobar";

/**
 * Las pantallas: la falla de lectura se dice; «no sirve», «no recibe» o «no administras» solo si se
 * leyó. Un `?motivo=` puesto a mano solo elige un aviso fijo.
 */

const mock = vi.hoisted(() => ({
  instalacion: vi.fn(),
  hospital: vi.fn(),
  registro: vi.fn(),
  contexto: vi.fn(),
}));
vi.mock("next/server", async (o) => ({
  ...(await o<object>()),
  connection: async () => undefined,
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }), redirect: vi.fn() }));
vi.mock("next/headers", () => ({ headers: async () => new Headers(), cookies: vi.fn() }));
vi.mock("@/lib/servidor/instalacion", () => ({ consultarInstalacion: mock.instalacion }));
vi.mock("@/lib/servidor/hospital", () => ({ hospitalDeEsteEquipo: mock.hospital }));
vi.mock("@/lib/servidor/enlace-registro", () => ({ pantallaDeRegistro: mock.registro }));
vi.mock("@/lib/datos/acceso", async (o) => ({
  ...(await o<object>()),
  contextoAcceso: mock.contexto,
}));
vi.mock("@/app/(personal)/jefatura/datos", () => ({
  jefeDeLaPeticion: async () => ({ cliente: {} }),
}));
vi.mock("@/app/(personal)/configuracion/personas/_personas/datos", () => ({
  leerEsperan: async () => 0,
}));
vi.mock("@/app/(personal)/configuracion/personas/_personas/PantallaPersonas", () => ({
  PantallaPersonas: ({ children }: { children: ReactNode }) => children,
}));
vi.mock("@/app/(personal)/configuracion/_comun/piezas", () => ({
  PaginaDelJefe: ({ children }: { children: ReactNode }) => children,
}));

import PaginaColegiada from "../(personal)/configuracion/personas/colegiada/page";
import PaginaEntrada from "./entrada/page";
import PaginaInstalar from "./instalar/[token]/page";
import PaginaRegistro from "./registro/page";
import SinAcceso from "./sin-acceso/page";

/** Espera los componentes async del servidor (que aquí cuelgan de Suspense o de otro async). */
async function resolver(nodo: ReactNode): Promise<ReactNode> {
  if (Array.isArray(nodo)) return Promise.all(nodo.map(resolver));
  if (!isValidElement(nodo)) return nodo;
  const e = nodo as ReactElement<{ children?: ReactNode }>;
  if (typeof e.type === "function" && e.type.constructor.name === "AsyncFunction")
    return resolver(await (e.type as (p: unknown) => Promise<ReactNode>)(e.props));
  const hijos = await resolver(e.props.children);
  if (e.type === Suspense) return hijos;
  return { ...e, props: { ...e.props, children: hijos } } as ReactNode;
}
const texto = async (nodo: ReactNode) =>
  renderToStaticMarkup(<>{await resolver(nodo)}</>).replace(/<[^>]+>/g, " ");
const con = (motivo?: string | string[]) =>
  ({ searchParams: Promise.resolve(motivo === undefined ? {} : { motivo }) }) as never;

beforeEach(() => {
  mock.hospital.mockResolvedValue(null);
  mock.registro.mockResolvedValue({ invitacion: null, solicitud: null, servicios: [] });
});

describe("/sin-acceso", () => {
  const PIDE = "Pide el enlace a tu jefe de servicio";
  it("con el motivo de la falla, lo dice; no afirma que el enlace exista", async () => {
    const t = await texto(SinAcceso(con(SIN_LEER)));
    expect(t).toContain(TEXTO_SIN_COMPROBAR);
    expect(t).not.toContain(PIDE);
  });
  it("si el enlace pudo quedar usado, no lo da por bueno ni por perdido", async () => {
    expect(await texto(SinAcceso(con("sin_saber")))).toContain("No sabemos si se terminó");
  });
  it.each([undefined, "", "otro", "<b>hola</b>", "sin_leer2", ["sin_leer", "x"]])(
    "motivo %j: la página de siempre, sin repetir lo que venga",
    async (motivo) => {
      const t = await texto(SinAcceso(con(motivo)));
      expect(t).toContain(PIDE);
      expect(t).not.toMatch(/hola|otro|sin_leer/);
    },
  );
});

describe("/instalar/[token]", () => {
  const pagina = () => texto(PaginaInstalar({ params: Promise.resolve({ token: "x" }) } as never));
  it("sin poder leerlo / ya no sirve", async () => {
    mock.instalacion.mockResolvedValue(SIN_LEER);
    const t = await pagina();
    expect(t).toContain("No pudimos revisar tu enlace. Vuelve a intentarlo.");
    expect(t).not.toContain("ya no sirve");
    mock.instalacion.mockResolvedValue(null);
    expect(await pagina()).toContain("Este enlace ya no sirve");
  });
});

describe("/entrada", () => {
  const SIN = "No pudimos leer tu hospital. Vuelve a intentarlo.";
  const ABRE = "Abre la dirección de tu hospital";
  it("el hospital que recuerda, sin poder leerlo", async () => {
    mock.hospital.mockResolvedValue(SIN_LEER);
    const t = await texto(PaginaEntrada(con()));
    expect(t).toContain(SIN);
    expect(t).not.toContain(ABRE);
  });
  it("la dirección que abrió, sin poder leerla: también si recuerda otro hospital", async () => {
    expect(await texto(PaginaEntrada(con(SIN_LEER)))).toContain(SIN);
    mock.hospital.mockResolvedValue({ codigo: "hgz-a", nombre: "Hospital de Prueba" });
    const t = await texto(PaginaEntrada(con(SIN_LEER)));
    expect(t).toContain(SIN);
    expect(t).toContain("Hospital de Prueba");
  });
  it("sin hospital de verdad, o con él: lo de siempre", async () => {
    const t = await texto(PaginaEntrada(con()));
    expect(t).toContain(ABRE);
    expect(t).not.toContain(SIN);
    mock.hospital.mockResolvedValue({ codigo: "hgz-a", nombre: "Hospital de Prueba" });
    expect(await texto(PaginaEntrada(con("otro")))).not.toContain(SIN);
  });
});

describe("/registro", () => {
  const SIN = "No pudimos revisar este enlace. Vuelve a intentarlo.";
  const NO_RECIBE = "Este enlace no está recibiendo solicitudes";
  const invitacion = {
    hospital: "Hospital de Prueba",
    servicio: "Servicio de Prueba",
    recibe: true,
    lleno: false,
    hospitalCodigo: null,
  };
  it("sin poder leer (lo recordado o lo que abrió)", async () => {
    mock.registro.mockResolvedValueOnce(SIN_LEER);
    for (const p of [con(), con(SIN_LEER)]) {
      const t = await texto(PaginaRegistro(p));
      expect(t).toContain(SIN);
      expect(t).not.toMatch(/no está recibiendo|Pídele a tu jefatura/);
    }
  });
  it("abrió uno que no se pudo leer y recuerda otro: el aviso y lo de siempre", async () => {
    mock.registro.mockResolvedValue({ invitacion, solicitud: null, servicios: [] });
    const t = await texto(PaginaRegistro(con(SIN_LEER)));
    expect(t).toContain(SIN);
    expect(t).toContain("Pide tu acceso");
  });
  it("de verdad no recibe: lo de siempre", async () => {
    const t = await texto(PaginaRegistro(con()));
    expect(t).toContain(NO_RECIBE);
    expect(t).not.toContain(SIN);
  });
  it("autorizada, sin poder leer su hospital", async () => {
    const solicitud = {
      estado: "autorizada",
      nombre: "Ana Ruiz",
      categoria: "residente",
      grado: "R1",
      rotante: false,
      creadaEn: "2026-12-01T12:00:00Z",
      resueltaEn: null,
      persona: { ref: "p", nombre: "Ana Ruiz", grupo: "residente", detalle: null },
    };
    mock.registro.mockResolvedValue({ invitacion, solicitud, servicios: [] });
    mock.hospital.mockResolvedValue(SIN_LEER);
    expect(await texto(PaginaRegistro(con()))).toContain("No pudimos leer tu hospital");
    mock.hospital.mockResolvedValue(null);
    expect(await texto(PaginaRegistro(con()))).toContain("Abre la dirección de tu hospital");
  });
});

describe("Personas y acceso › Colegiada", () => {
  it("sin poder leer quién es / de verdad no la administra", async () => {
    mock.contexto.mockRejectedValueOnce(new Error("red"));
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const t = await texto(PaginaColegiada());
    expect(t).toContain(TEXTO_SIN_COMPROBAR);
    expect(t).not.toContain("sus moderadores");
    mock.contexto.mockResolvedValue(null);
    expect(await texto(PaginaColegiada())).toContain("La colegiada la administran sus moderadores");
  });
});
