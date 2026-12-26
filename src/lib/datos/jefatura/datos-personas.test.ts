import { describe, expect, it, vi } from "vitest";
import type { ClienteSupabase } from "@/lib/datos/cookies";
import { elegirTipoHospital } from "@/lib/datos/tipo-hospital";
import { congelar } from "@/lib/dominio/guardado";
import { CATALOGOS_FABRICA } from "@/lib/dominio/formatos";
import { guardarCatalogos } from "@/lib/servidor/formatos";
import { configurarIdentidad, ErrorIdentidad } from "@/lib/servidor/identidad";
import {
  guardarDatosDeColegiada,
  guardarDatosDeProveedor,
  guardarTelefono,
} from "./datos-personas";

/** Qué se manda a la base, qué se devuelve y cómo llega un choque. Datos ficticios. */

type Respuesta = {
  data?: unknown;
  error?: { code?: string; message?: string; hint?: string; details?: string } | null;
};

function cliente(respuestas: Record<string, Respuesta>) {
  const rpc = vi.fn(async (nombre: string, args?: unknown) => {
    void args;
    return { data: null, error: null, ...respuestas[nombre] };
  });
  return { c: { schema: () => ({ rpc }) } as unknown as ClienteSupabase, rpc };
}
const choca = (dato: string, ahora: unknown): Respuesta => ({
  error: {
    code: "PT409",
    message: "x",
    hint: "dato_cambio",
    details: JSON.stringify({
      datos: [
        {
          dato,
          ahora,
          por: { nombre: "Ana Ficticia", tipo: "jefe", grado: null, tu: false },
          en: "2026-12-26T16:42:00Z",
        },
      ],
    }),
  },
});

describe("datos de la colegiada", () => {
  const visto = congelar({
    nombre: "Eva Peres",
    grupo: "colegiada_medico" as const,
    servicio_origen: null,
  });

  it("manda solo lo que cambió, limpio, con lo visto y la clave", async () => {
    const { c, rpc } = cliente({});
    const r = await guardarDatosDeColegiada(
      c,
      "p1",
      { nombre: " Eva  Pérez " },
      { visto, clave: "k1" },
    );
    expect(rpc).toHaveBeenCalledWith("fn_cambiar_datos_colegiada", {
      p_persona: "p1",
      p_nombre: "Eva Pérez",
      p_grupo: null,
      p_servicio_origen_nombre: null,
      p_visto: visto,
      p_clave: "k1",
    });
    expect(r).toEqual({ resultado: { ok: true, valor: undefined }, refrescar: true });
    await guardarDatosDeColegiada(c, "p1", { servicioOrigen: " " }, { visto, clave: "k2" });
    expect(rpc.mock.calls[1][1]).toMatchObject({ p_nombre: null, p_servicio_origen_nombre: "" });
  });
  it("lo que no es válido no llega a la base, y el permiso se dice", async () => {
    const { c, rpc } = cliente({ fn_cambiar_datos_colegiada: { error: { code: "42501" } } });
    expect((await guardarDatosDeColegiada(c, "p1", { nombre: "Al" })).resultado).toEqual({
      ok: false,
      error: "El nombre lleva de 3 a 200 letras.",
    });
    expect(rpc).not.toHaveBeenCalled();
    expect((await guardarDatosDeColegiada(c, "p1", { nombre: "Alma" })).resultado).toEqual({
      ok: false,
      error: "Solo el moderador de la colegiada, para alguien de su colegiada.",
    });
  });
  it("el choque llega con quién y cuándo, y se refresca lo que se ve", async () => {
    const { c } = cliente({ fn_cambiar_datos_colegiada: choca("nombre", "Eva Paz") });
    const r = await guardarDatosDeColegiada(
      c,
      "p1",
      { nombre: "Eva Pérez" },
      { visto, clave: "k" },
    );
    expect(r.refrescar).toBe(true);
    expect(r.resultado).toMatchObject({
      ok: false,
      choque: {
        tipo: "cambio",
        datos: [{ dato: "nombre", ahora: "Eva Paz", por: { nombre: "Ana Ficticia" } }],
      },
    });
  });
});

describe("datos de un proveedor", () => {
  it("sin tocar la empresa, no la manda; tocándola, va con su liga", async () => {
    const visto = congelar({ nombre: "Luis Uno", empresa: { nombre: "Vieja", referencia: null } });
    const { c, rpc } = cliente({ empresas_proveedoras: { data: [] } });
    await guardarDatosDeProveedor(c, "p1", { nombre: "Luis Dos" }, { visto, clave: "k1" });
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(rpc.mock.calls[0][1]).toEqual({
      p_persona: "p1",
      p_nombre: "Luis Dos",
      p_empresa_nombre: null,
      p_referencia: null,
      p_visto: visto,
      p_clave: "k1",
    });
    await guardarDatosDeProveedor(c, "p1", { empresa: { nombre: "Nueva", referencia: null } });
    expect(rpc.mock.lastCall?.[1]).toMatchObject({
      p_nombre: null,
      p_empresa_nombre: "Nueva",
      p_referencia: "",
    });
  });
});

describe("teléfono", () => {
  const visto = congelar({ telefono: null });

  it("guarda y devuelve el tapado", async () => {
    const { c, rpc } = cliente({ fn_poner_telefono: { data: "···· 0101" } });
    const r = await guardarTelefono(c, "p1", "999 555 0101", { visto, clave: "k" });
    expect(r.resultado).toEqual({ ok: true, valor: "···· 0101" });
    expect(rpc.mock.calls[0][1]).toMatchObject({ p_telefono: "9995550101", p_visto: visto });
  });
  it("en un choque, lo de ahora se lee aparte con el permiso de siempre", async () => {
    const { c, rpc } = cliente({
      fn_poner_telefono: choca("telefono", "···· 0102"),
      telefono_de: { data: "9995550102" },
    });
    const r = await guardarTelefono(c, "p1", "9995550101", { visto, clave: "k" });
    expect(rpc).toHaveBeenLastCalledWith("telefono_de", { p_persona: "p1" });
    expect(r.resultado).toMatchObject({
      choque: { datos: [{ ahora: "9995550102", por: { nombre: "Ana Ficticia" } }] },
    });
  });
  it("si no se pudo leer, se dice sin tarjeta: nunca se compara con el tapado", async () => {
    const { c } = cliente({
      fn_poner_telefono: choca("telefono", "···· 0102"),
      telefono_de: { error: { code: "42501" } },
    });
    const r = await guardarTelefono(c, "p1", "9995550101", { visto, clave: "k" });
    expect(r.refrescar).toBe(true);
    expect(r.resultado).not.toHaveProperty("choque");
  });
  it("el de otra persona del servicio se dice", async () => {
    const { c } = cliente({ fn_poner_telefono: { error: { code: "23505" } } });
    expect((await guardarTelefono(c, "p1", "9995550101")).resultado).toEqual({
      ok: false,
      error: "Ese teléfono ya es de otra persona del servicio.",
    });
  });
});

describe("configuración del hospital", () => {
  it("identidad: el formulario y lo visto van limpios igual", async () => {
    const { c, rpc } = cliente({ fn_configurar_identidad: { data: {} } });
    const visto = congelar({
      instituciones: ["Instituto", ""],
      unidad: "",
      delegacion: null,
      ciudad: " Uno ",
    });
    await configurarIdentidad(
      c,
      { instituciones: ["Instituto"], ciudad: "Dos" },
      { visto, clave: "k" },
    );
    const nada = { instituciones: ["Instituto"], unidad: null, delegacion: null };
    expect(rpc).toHaveBeenCalledWith("fn_configurar_identidad", {
      p_identidad: { ...nada, ciudad: "Dos" },
      p_visto: { ...nada, ciudad: "Uno" },
      p_clave: "k",
    });
  });
  it("identidad: el choque viaja en el error", async () => {
    const { c } = cliente({ fn_configurar_identidad: choca("ciudad", "Tres") });
    const e = await configurarIdentidad(c, {}).catch((x: unknown) => x);
    expect(e).toBeInstanceOf(ErrorIdentidad);
    expect((e as ErrorIdentidad).choque).toMatchObject({
      datos: [{ dato: "ciudad", ahora: "Tres" }],
    });
  });
  it("formatos: null es de fábrica, y solo abre marcado lo que está en la lista corta", async () => {
    const { c, rpc } = cliente({ fn_configurar_formatos: { data: CATALOGOS_FABRICA } });
    const visto = congelar({
      ...CATALOGOS_FABRICA,
      laboratorio: ["Uno"],
      prequirurgicos: ["Uno", "Dos"],
    });
    const r = await guardarCatalogos(c, null, { visto, clave: "k" });
    expect(rpc).toHaveBeenCalledWith("fn_configurar_formatos", {
      p_config: null,
      p_visto: { ...CATALOGOS_FABRICA, laboratorio: ["Uno"], prequirurgicos: ["Uno"] },
      p_clave: "k",
    });
    expect(r.resultado).toEqual({ ok: true, valor: CATALOGOS_FABRICA });
  });
  it("tipo de hospital: devuelve la espera que se retiró, y deshacer la manda", async () => {
    const { c, rpc } = cliente({
      fn_elegir_tipo_hospital: { data: { tipo: "hgz", nivel: 2, espera_antes: 7 } },
    });
    const visto = congelar({ tipo: null, espera: 7 });
    expect((await elegirTipoHospital(c, "hgz", { visto, clave: "k" })).resultado).toMatchObject({
      ok: true,
      valor: { tipo: "hgz", esperaAntes: 7 },
    });
    expect(rpc.mock.calls[0][1]).toEqual({
      p_tipo: "hgz",
      p_visto: visto,
      p_clave: "k",
      p_espera: undefined,
    });
    const dejado = congelar({ tipo: "hgz" as const, espera: null });
    await elegirTipoHospital(c, null, { visto: dejado, clave: "k2", espera: 7 });
    expect(rpc.mock.calls[1][1]).toEqual({
      p_tipo: null,
      p_visto: dejado,
      p_clave: "k2",
      p_espera: 7,
    });
  });
});
