import type { ReactNode } from "react";
import { renderToStaticMarkup as pintar } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { ZonaDeLaUnidad } from "@/componentes/ui";

// La tarjeta se monta en un portal; aquí basta con lo que lleva dentro.
vi.mock("@/componentes/ui/TarjetaModal", () => ({
  TarjetaModal: ({ abierto, children }: { abierto: boolean; children: ReactNode }) =>
    abierto ? <div>{children}</div> : null,
}));

import { ChoqueNoRequiere } from "@/componentes/material";
import type { Choque } from "@/lib/dominio/guardado";
import { ChoqueDeRespuesta } from "./ChoqueDeRespuesta";

/** Como en la app: todo va dentro de la hora del hospital. */
const renderToStaticMarkup = (que: ReactNode) =>
  pintar(<ZonaDeLaUnidad zona="America/Tijuana">{que}</ZonaDeLaUnidad>);

const nada = () => {};
const choque = (ahora: unknown, nombre: string, tipo: string): Choque => ({
  tipo: "cambio",
  datos: [{ dato: "x", ahora, por: { nombre, tipo, grado: null, tu: false }, en: null }],
});
const deEmpresa = (abierto: boolean, notaJunta: string | null = null) =>
  renderToStaticMarkup(
    <ChoqueDeRespuesta
      escrito={{
        choque: choque("No tenemos: Placa", "Rosa Ficticia", "proveedor"),
        tuyo: "Tenemos: Placa",
        alAbrir: "Al abrir estaba sin contestar",
        notaJunta,
      }}
      abierto={abierto}
      paciente="Ficticio Uno"
      zona="America/Tijuana"
      guardando={false}
      alPoner={nada}
      alJuntar={nada}
      alDejar={nada}
      alCerrar={nada}
    />,
  );

describe("tarjetas de choque de Material", () => {
  it("proveedor: qué hay, quién, lo suyo y las dos salidas", () => {
    const html = deEmpresa(true);
    for (const t of [
      "Tu empresa ya contestó",
      "Ficticio Uno",
      "No tenemos: Placa",
      "Ficticia",
      "Tenemos: Placa",
      "Sin guardar. Al abrir estaba sin contestar",
      "Dejar lo de ahora",
      "Poner lo mío",
    ])
      expect(html).toContain(t);
    expect(html).not.toContain("Guardar los dos");
    expect(deEmpresa(true, "A\nB")).toContain("Guardar los dos");
    expect(deEmpresa(false)).toBe("");
  });
  it("«No requiere»: dice quién contestó que sí", () => {
    const html = renderToStaticMarkup(
      <ChoqueNoRequiere
        choque={choque(true, "Beto Ríos", "residente")}
        paciente="Ana Prueba"
        sinContestar
        guardando={false}
        alPoner={nada}
        alCerrar={nada}
      />,
    );
    for (const t of [
      "Ya contestaron que sí requiere",
      "Material · Ana Prueba",
      ">Sí requiere<",
      ">No requiere<",
      "Al abrir estaba sin contestar",
      "Dejar «Sí requiere»",
      "Poner «No requiere»",
    ])
      expect(html).toContain(t);
  });
});
