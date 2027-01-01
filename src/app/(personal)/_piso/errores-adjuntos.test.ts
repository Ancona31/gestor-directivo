import { describe, expect, it } from "vitest";
import { diagnosticarAdjunto, pasoDeError } from "./errores-adjuntos";

describe("diagnosticarAdjunto", () => {
  it("el paso sale del prefijo del error", () => {
    expect(pasoDeError("No se pudo reservar el adjunto: x", "lectura")).toBe("reserva");
    expect(pasoDeError("Storage no firmó la subida: x", "reserva")).toBe("firma");
    expect(pasoDeError("fn_confirmar_archivo falló: x", "lectura")).toBe("confirmacion");
    expect(pasoDeError("El archivo no está en Storage: x", "lectura")).toBe("confirmacion");
    expect(pasoDeError("otra cosa", "confirmacion")).toBe("confirmacion");
  });

  it("un permiso que le falta a la base no se le achaca a la sesión", () => {
    const d = diagnosticarAdjunto(
      "fn_confirmar_archivo falló: permission denied for table objects",
      "confirmacion",
    );
    expect(d.error).not.toMatch(/Tu sesión/);
    expect(d.error).toMatch(/le falta un permiso/);
    expect(d.error).toMatch(/ref\.: confirmacion · 42501/);
  });

  it("la sesión que ya no captura es sesión vencida", () => {
    const d = diagnosticarAdjunto(
      "No se pudo reservar el adjunto: Sin sesión con permiso de captura",
      "reserva",
    );
    expect(d.sesionVencida).toBe(true);
  });

  it("Storage que niega la firma dice el paso", () => {
    const d = diagnosticarAdjunto(
      "Storage no firmó la subida: new row violates row-level security policy",
      "reserva",
    );
    expect(d.paso).toBe("firma");
    expect(d.error).toMatch(/Storage no aceptó/);
  });

  it("cuota y genérico", () => {
    const c = diagnosticarAdjunto(
      "No se pudo reservar el adjunto: Este internamiento llegó al límite de adjuntos (30 archivos, 60 MB)",
      "reserva",
    );
    expect(c.cuota).toBe(true);
    expect(c.error).toBe("Este internamiento llegó al límite de adjuntos (30 archivos, 60 MB)");
    expect(diagnosticarAdjunto("fetch failed", "reserva").error).toMatch(/ref\.: reserva · \?/);
    // El tope en 24 horas (1541): mismo aviso, y la foto se puede reintentar.
    const t = diagnosticarAdjunto(
      "No se pudo reservar el adjunto: Demasiados archivos seguidos; espera un poco",
      "reserva",
    );
    expect(t.cuota).toBeUndefined();
    expect(t.error).toMatch(/vuelve a intentarlo\. \(ref\.: reserva · 54000\)/);
  });
});
