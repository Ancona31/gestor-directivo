import { describe, expect, it } from "vitest";
import {
  avisosEnLista,
  etiquetaSolicitud,
  MOTIVOS_NO_AUTORIZAR_TEXTO,
  senalDeBloqueo,
  senalDeCirugia,
  textoResultadoExtemporaneo,
} from "./extemporanea";
import { MOTIVOS_NO_AUTORIZAR } from "@/lib/datos/quirofano/mesa/operaciones";

describe("lo extemporáneo de la mesa", () => {
  it("la señal del chip: rayado + aro ámbar si algo espera; nada si no", () => {
    expect(senalDeCirugia({ porAutorizar: null })).toBeNull();
    expect(senalDeCirugia({ porAutorizar: "apartar" })).toEqual({
      variante: "por_autorizar",
      flecha: false,
      texto: "Apartado después del cierre · por autorizar",
    });
    expect(senalDeCirugia({ porAutorizar: "liberar" })?.variante).toBe("por_autorizar");
  });

  it("el lugar que dejó un movimiento queda bloqueado con la flecha y a dónde pidió ir", () => {
    expect(senalDeBloqueo({ bloqueo: null })).toBeNull();
    const s = senalDeBloqueo(
      { bloqueo: { programacionId: "p", duracionMin: 120 } },
      { fecha: "2027-01-12", turno: "matutino", sala: "Sala 4" },
    );
    expect(s).toEqual({
      variante: "bloqueado",
      flecha: true,
      texto: "Pidió moverse a Sala 4 · mar 12 · su lugar se guarda hasta que se autorice",
    });
  });

  it("la etiqueta de cada solicitud de la bandeja", () => {
    expect(
      etiquetaSolicitud({ accion: "mover", de: "Sala 2 · lun 11 · TM", a: "Sala 4 · mar 12 · TM" }),
    ).toBe("Mover de Sala 2 · lun 11 · TM a Sala 4 · mar 12 · TM");
    expect(etiquetaSolicitud({ accion: "liberar", de: "Sala 2 · lun 11 · TM", a: null })).toBe(
      "Liberar Sala 2 · lun 11 · TM",
    );
    expect(etiquetaSolicitud({ accion: "apartar", de: null, a: "Sala 1 · mié 13 · TV" })).toBe(
      "Apartar Sala 1 · mié 13 · TV",
    );
  });

  it("los motivos de «No autorizar» son los de la base", () => {
    expect(MOTIVOS_NO_AUTORIZAR_TEXTO.map((m) => m.motivo)).toEqual([...MOTIVOS_NO_AUTORIZAR]);
  });

  it("lo que se le dice al jefe según lo que contestó la base", () => {
    expect(textoResultadoExtemporaneo("liberar", { porAutorizar: true })).toBe(
      "Pediste liberarlo: queda por autorizar.",
    );
    expect(textoResultadoExtemporaneo("liberar", { porAutorizar: false })).toBe("Lugar liberado.");
  });

  it("el aviso de liberar la programación ni va en la lista ni cuenta: sale arriba de la mesa", () => {
    const aviso = (tipo: string) => ({
      id: tipo,
      tipo,
      titulo: tipo,
      cuerpo: null,
      creadoEn: "",
      solicitudId: null,
      porAutorizar: false,
    });
    expect(avisosEnLista([aviso("mesa_oficial"), aviso("otro")]).map((a) => a.tipo)).toEqual([
      "otro",
    ]);
    expect(avisosEnLista([aviso("mesa_oficial")])).toEqual([]);
  });
});
