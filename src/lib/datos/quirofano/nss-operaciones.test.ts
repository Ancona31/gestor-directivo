import { describe, expect, it, vi } from "vitest";
import type { ClienteSupabase } from "@/lib/datos/cookies";
import { digitoVerificadorNss } from "@/lib/dominio/nss";
import type { CargaSolicitud } from "@/lib/dominio/quirofano/solicitud-externa";
import type { CargaUrgencia } from "@/lib/dominio/quirofano/urgencias";
import { anotarPendiente } from "./colegiada-pendientes-operaciones";
import { cortaParaLaBase, type CirugiaCorta } from "./colegiada-tablero-operaciones";
import { enviarSolicitud } from "./solicitud-externa-operaciones";
import { registrarUrgencia } from "./urgencias-operaciones";

/**
 * Regla única del NSS de Quirófano, del lado del servidor: con el 11.º (verificador bueno), a la
 * base llegan solo los 10, antes de llamar a cualquier función SQL.
 */

const ID = "11111111-1111-4111-8111-111111111111";
const DIEZ = "9800001121"; // ficticio
const ONCE = DIEZ + digitoVerificadorNss(DIEZ);

function clienteFalso() {
  const rpc = vi.fn(async (nombre: string, args: unknown) => ({
    data: { nombre, args, id: ID },
    error: null,
  }));
  const cliente = { schema: () => ({ rpc }) } as unknown as ClienteSupabase;
  return { cliente, rpc };
}

const corta: CirugiaCorta = {
  paciente: "Paciente Ficticio",
  nss: ONCE,
  agregado: "1F1980OR",
  edad: 46,
  diagnosticoCie10: "M17.1",
  diagnostico: "Gonartrosis",
  procedimientoCie9: "81.54",
  procedimiento: "PTR",
  cirujano: "Dr. Ficticio",
  duracionMin: 120,
  material: false,
  materialTexto: "",
  sangre: null,
};

describe("NSS de 11 → 10 antes de la base", () => {
  it("formulario corto de la colegiada y «Anotar cirugía»", async () => {
    expect(cortaParaLaBase(corta)?.nss).toBe(DIEZ);
    expect(cortaParaLaBase({ ...corta, nss: `${DIEZ.slice(0, 4)}-${DIEZ.slice(4)}` })?.nss).toBe(
      DIEZ,
    );
    const { cliente, rpc } = clienteFalso();
    await anotarPendiente(cliente, { datos: corta, clave: ID });
    expect(rpc.mock.calls[0]?.[0]).toBe("fn_anotar_pendiente");
    expect((rpc.mock.calls[0]?.[1] as { p_datos: { nss: string } }).p_datos.nss).toBe(DIEZ);
  });

  it("solicitud de consulta externa", async () => {
    const { cliente, rpc } = clienteFalso();
    const carga = {
      p_paciente: {
        nss: ONCE,
        agregado: "1F1980OR",
        nombre: "Paciente Ficticio",
        edad: 46,
        telefono: "9990000001",
        telefono_2: null,
      },
      p_cirugia: { diagnostico_texto: "Fractura ficticia", procedimiento_texto: "RAFI ficticia" },
      p_protocolo: {},
    } as unknown as CargaSolicitud;
    await enviarSolicitud(cliente, carga, ID);
    expect(rpc.mock.calls[0]?.[0]).toBe("fn_solicitar_externa");
    expect((rpc.mock.calls[0]?.[1] as { p_paciente: { nss: string } }).p_paciente.nss).toBe(DIEZ);
  });

  it("urgencias (paciente nuevo); sin NSS o del censo, igual que antes", async () => {
    const nuevo = clienteFalso();
    const carga = {
      p_paciente: { nombre: "Paciente Ficticio", edad: 46, sexo: "F", nss: ONCE, agregado: null },
      p_datos: { diagnostico_texto: "Fractura ficticia", procedimiento_texto: "RAFI ficticia" },
    } as unknown as CargaUrgencia;
    await registrarUrgencia(nuevo.cliente, carga, ID);
    expect(nuevo.rpc.mock.calls[0]?.[0]).toBe("fn_solicitar_urgencia");
    expect((nuevo.rpc.mock.calls[0]?.[1] as { p_paciente: { nss: string } }).p_paciente.nss).toBe(
      DIEZ,
    );

    const censo = clienteFalso();
    const delCenso = {
      p_paciente: { estancia_id: ID },
      p_datos: { diagnostico_texto: "Fractura ficticia", procedimiento_texto: "RAFI ficticia" },
    } as unknown as CargaUrgencia;
    await registrarUrgencia(censo.cliente, delCenso, ID);
    expect((censo.rpc.mock.calls[0]?.[1] as { p_paciente: unknown }).p_paciente).toEqual({
      estancia_id: ID,
    });
  });
});
