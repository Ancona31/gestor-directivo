import { describe, expect, it } from "vitest";
import {
  detalleDeEntrega,
  estaEntregado,
  porQueSeMuestra,
  resumenEntregas,
  type EstadoEntrega,
} from "./resultado-envio";

const de = (...estados: EstadoEntrega[]) => estados.map((estado) => ({ estado }));

describe("«Enviados» (maqueta 1A y 1B)", () => {
  it("mixto: entregados y faltan", () => {
    expect(
      resumenEntregas(de("entregado", "entregado", "sin_telegram", "sin_telefono", "sin_telefono")),
    ).toMatchObject({
      titulo: "5 personas agregadas",
      detalle: "2 códigos entregados por Telegram. 3 faltan por entregar.",
      tono: "verde",
      reintentar: false,
      sinSaldo: false,
      entregados: 2,
      faltan: 3,
    });
  });

  it("sin enviar (o sin Telegram configurado): nada alarmante", () => {
    expect(resumenEntregas(de("no_pedido", "sin_telefono"))).toMatchObject({
      titulo: "2 personas agregadas",
      detalle: "Ningún código se ha entregado todavía.",
      tono: "verde",
    });
    expect(resumenEntregas(de("no_configurado")).titulo).toBe("1 persona agregada");
  });

  it("Telegram no respondió o sin saldo (1B)", () => {
    expect(resumenEntregas(de("fallo", "fallo", "sin_telefono"))).toMatchObject({
      detalle: "No pudimos enviar los códigos por Telegram.",
      tono: "naranja",
      reintentar: true,
    });
    expect(resumenEntregas(de("sin_saldo", "sin_saldo"))).toMatchObject({
      tono: "naranja",
      sinSaldo: true,
      reintentar: false,
    });
  });

  it("los que compartiste tú cuentan como entregados", () => {
    expect(resumenEntregas(de("entregado", "compartido", "pendiente")).detalle).toBe(
      "1 código entregado por Telegram. 1 lo compartiste tú. 1 falta por entregar.",
    );
    expect(estaEntregado("compartido")).toBe(true);
    expect(estaEntregado("pendiente")).toBe(false);
  });

  it("el renglón de cada persona", () => {
    expect(detalleDeEntrega({ estado: "entregado", telefono: "9995550101" }, "10:42")).toBe(
      "Por Telegram ·\u00a010:42",
    );
    expect(detalleDeEntrega({ estado: "sin_telegram", telefono: "9995550103" }, "10:42")).toBe(
      "Ese número no tiene Telegram",
    );
    expect(detalleDeEntrega({ estado: "sin_telefono", telefono: null }, "10:42")).toBe(
      "Sin teléfono",
    );
    expect(detalleDeEntrega({ estado: "fallo", telefono: "9995550101" }, "10:42")).toBe(
      "999 555 0101",
    );
    expect(detalleDeEntrega({ estado: "compartido", telefono: null }, "10:45")).toBe(
      "Lo compartiste tú ·\u00a010:45",
    );
  });

  it("«Entregar códigos a los N que faltan»: cuenta códigos nuevos y usa el teléfono tapado", () => {
    expect(resumenEntregas(de("entregado", "no_configurado"), { nuevos: true }).titulo).toBe(
      "2 códigos nuevos",
    );
    expect(resumenEntregas(de("no_configurado"), { nuevos: true }).titulo).toBe("1 código nuevo");
    expect(
      detalleDeEntrega(
        { estado: "no_configurado", telefono: null, telefonoTapado: "···· 0134" },
        "10:42",
      ),
    ).toBe("···· 0134");
  });

  it("por qué se muestra el código (4A «Sin Telegram»)", () => {
    expect(porQueSeMuestra("fallo")).toBe("No se pudo entregar por Telegram.");
    expect(porQueSeMuestra("sin_telefono")).toBe("No tiene teléfono guardado.");
  });

  it("no se pudo leer su teléfono: se dice y se puede reintentar; no es «sin teléfono»", () => {
    const texto = "No se pudo leer su teléfono. Vuelve a intentarlo.";
    expect(detalleDeEntrega({ estado: "telefono_sin_leer", telefono: null }, "10:42")).toBe(texto);
    expect(porQueSeMuestra("telefono_sin_leer")).toBe(texto);
    expect(resumenEntregas(de("telefono_sin_leer"))).toMatchObject({
      tono: "verde",
      reintentar: true,
    });
    expect(resumenEntregas(de("sin_telefono")).reintentar).toBe(false);
  });
});
