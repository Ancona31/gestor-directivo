// Caso sembrado: cada import de aquí debe disparar la regla fuera de las rutas permitidas.
import { clienteServicio } from "@/lib/servidor/privilegiado";
import { canjearToken } from "@/lib/servidor/privilegiado/acceso";
import { otro } from "../../lib/servidor/privilegiado/acceso";
export { reexportado } from "../servidor/privilegiado";

export async function usar() {
  const dinamico = await import("@/lib/servidor/privilegiado/tareas");
  const viejo = require("../lib/servidor/privilegiado");
  return [clienteServicio, canjearToken, otro, dinamico, viejo];
}
