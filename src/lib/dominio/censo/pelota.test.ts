import { describe, expect, it } from "vitest";
import type { NodoHilo } from "./hilo";
import {
  compararPelotas,
  lineaDePelota,
  pelotaDelPaciente,
  totalDePelota,
  type PacienteConPelota,
} from "./pelota";

const AHORA = "2026-12-10T12:00:00Z";

const madre = (x: Partial<NodoHilo>): NodoHilo => ({
  pendienteId: "m",
  estanciaId: "e",
  tipo: "vpo",
  madre: true,
  madreId: "m",
  madreTipo: "vpo",
  nivel: 0,
  padreId: null,
  fase: "espera",
  quien: "Medicina interna",
  dueno: "Medicina interna",
  pelota: null,
  ultima: null,
  espera: [],
  vueltas: [],
  pedidoPor: null,
  valora: false,
  nacioEn: "2026-12-01T12:00:00Z",
  ...x,
});

const pend = (x: Partial<PacienteConPelota["pendientes"][number]>) => ({
  id: "p",
  tipo: "labs_prequirurgicos" as const,
  descripcion: null,
  creado_en: "2026-12-09T12:00:00Z",
  nacio_en: "2026-12-09T12:00:00Z",
  solicitud: null,
  hilo: null,
  ...x,
});

describe("pelota a la vista (entrega 6)", () => {
  it("la interconsulta que detiene (1507): nos toca pedirla; ya pedida, la tiene el servicio", () => {
    const protocolo = {
      motivos: [
        {
          clave: "falta_valoracion",
          nivel: "amarillo",
          texto: "Falta valoración de Cardiología",
          pendiente_id: "i",
        },
      ],
    };
    const i = pend({ id: "i", tipo: "interconsulta", descripcion: "Cardiología" });
    expect(pelotaDelPaciente({ pendientes: [i], protocolo }, AHORA)?.pelota).toBe("residente");
    const solicitud = { desde: "2026-12-07T12:00:00Z" } as (typeof i)["solicitud"];
    expect(pelotaDelPaciente({ pendientes: [{ ...i, solicitud }], protocolo }, AHORA)?.texto).toBe(
      "Lo tiene Cardiología · 3 días",
    );
    // La que no detiene (una de seguimiento) no cuenta.
    expect(pelotaDelPaciente({ pendientes: [i], protocolo: { motivos: [] } }, AHORA)).toBeNull();
  });

  it("la de la VPO viva la dice la base: interconsultante, con su tiempo y el total", () => {
    const p = pelotaDelPaciente(
      {
        pendientes: [
          pend({
            id: "m",
            tipo: "vpo",
            hilo: madre({
              fase: "revisar",
              quien: "Cardiología",
              pelota: {
                pelota: "interconsultante",
                quien: "Cardiología",
                desde: "2026-12-07T12:00:00Z",
              },
            }),
          }),
        ],
      },
      AHORA,
    )!;
    expect(p).toMatchObject({
      pelota: "interconsultante",
      grupo: "Esperando interconsultante",
      quien: "Cardiología",
      texto: "Lo tiene Cardiología · 3 días",
      detalle: "VPO con Cardiología",
      tipo: "vpo",
      pendienteId: "m",
    });
    expect(lineaDePelota(p, AHORA)).toBe("Lo tiene Cardiología · hace 3 días");
    expect(totalDePelota(p, AHORA)).toBe("lleva 9 días en total");
  });

  it("gana la que pide actuar: jefatura antes que nosotros, nosotros antes que el estudio", () => {
    const f: PacienteConPelota = {
      pendientes: [
        pend({ id: "lab", solicitud: null }),
        pend({
          id: "m",
          tipo: "vpo",
          hilo: madre({
            fase: "jefatura",
            pelota: { pelota: "jefatura", quien: "Jefatura", desde: "2026-12-09T12:00:00Z" },
          }),
        }),
      ],
    };
    expect(pelotaDelPaciente(f, AHORA)).toMatchObject({
      pelota: "jefatura",
      grupo: "Decisión de jefatura",
      texto: "Decide la jefatura · 1 día",
      detalle: "VPO: no es candidato a cirugía",
    });
    const sinJefe = { pendientes: [f.pendientes[0]!] };
    expect(pelotaDelPaciente(sinJefe, AHORA)).toMatchObject({
      pelota: "residente",
      grupo: "Falta que pidamos",
      texto: "Nos toca · 1 día",
      pendienteId: "lab",
    });
  });

  it("lo del protocolo ya pedido espera al estudio desde la solicitud", () => {
    const p = pelotaDelPaciente(
      {
        pendientes: [
          pend({
            id: "ecg",
            tipo: "ecg",
            solicitud: {
              modo: "impresa",
              folio: 131,
              formato: "servicios",
              formatoEmitidoId: null,
              desde: "2026-12-10T07:00:00Z",
              por: null,
            },
          }),
        ],
      },
      AHORA,
    )!;
    expect(p.pelota).toBe("estudio");
    expect(p.desde).toBe("2026-12-10T07:00:00Z");
    expect(p.texto).toBe("Esperando: electrocardiograma · 5 h");
  });

  it("el estudio del hilo dice para qué valoración es; el paciente que debe mejorar", () => {
    const eco = pelotaDelPaciente(
      {
        pendientes: [
          pend({
            id: "m",
            tipo: "vpo",
            hilo: madre({
              pelota: { pelota: "estudio", quien: "Ecocardiograma", desde: "2026-12-08T12:00:00Z" },
            }),
          }),
        ],
      },
      AHORA,
    )!;
    expect(eco.detalle).toBe("ecocardiograma, para la VPO");
    expect(eco.texto).toBe("Esperando: ecocardiograma · 2 días");
    const pac = pelotaDelPaciente(
      {
        pendientes: [
          pend({
            id: "m",
            tipo: "vpa",
            hilo: madre({
              madreTipo: "vpa",
              pelota: { pelota: "paciente", quien: "El paciente", desde: "2026-12-07T12:00:00Z" },
            }),
          }),
        ],
      },
      AHORA,
    )!;
    expect(pac).toMatchObject({ grupo: "Esperando al paciente", tipo: "vpa" });
    expect(pac.texto).toBe("El paciente · debe mejorar · 3 días");
  });

  it("lo que cuelga del hilo no cuenta aparte; lo que no es del protocolo, tampoco", () => {
    const f: PacienteConPelota = {
      pendientes: [
        pend({ id: "h", tipo: "lab_especial", hilo: madre({ madre: false, pendienteId: "h" }) }),
        pend({ id: "o", tipo: "otro", descripcion: "Curación" }),
      ],
    };
    expect(pelotaDelPaciente(f, AHORA)).toBeNull();
  });

  it("piel o infección espera al paciente; ya operado, nadie tiene la pelota", () => {
    const det = {
      id: "d",
      motivo: "piel_infeccion" as const,
      texto: "Flictenas",
      desde: "2026-12-09T12:00:00Z",
      por: null,
      pendiente_id: "pd",
      bloquea: true,
      puede_deshacer: false,
    };
    expect(
      pelotaDelPaciente({ pendientes: [], programar: { detenciones: [det] } }, AHORA),
    ).toMatchObject({
      pelota: "paciente",
      detalle: "Piel o infección en el sitio: Flictenas",
    });
    // Material no lo saca de Listos: no es pelota de nadie.
    expect(
      pelotaDelPaciente(
        {
          pendientes: [],
          programar: { detenciones: [{ ...det, motivo: "material", bloquea: false }] },
        },
        AHORA,
      ),
    ).toBeNull();
    expect(
      pelotaDelPaciente({ pendientes: [pend({})], cirugia: { estado: "realizada" } }, AHORA),
    ).toBeNull();
  });

  it("ordena pacientes: grupo y luego el más viejo", () => {
    const xs = [
      { pelota: "estudio" as const, desde: "2026-12-01T00:00:00Z" },
      { pelota: "residente" as const, desde: "2026-12-05T00:00:00Z" },
      { pelota: "residente" as const, desde: "2026-12-02T00:00:00Z" },
      { pelota: "jefatura" as const, desde: null },
    ];
    expect(
      [...xs].sort(compararPelotas).map((x) => `${x.pelota}:${x.desde?.slice(8, 10) ?? "-"}`),
    ).toEqual(["jefatura:-", "residente:02", "residente:05", "estudio:01"]);
  });
});
