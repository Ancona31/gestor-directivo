import { solicitudDeFila } from "@/lib/acceso/registro";
import { clienteServidor } from "@/lib/datos/servidor";
import { BandejaColegiadaCliente } from "./BandejaColegiadaCliente";

/**
 * Bandeja de solicitudes de la colegiada para el MODERADOR (registro con enlace, segunda entrega,
 * 1101): las de «Médico de otra especialidad u otro servicio» y «Asistente de la colegiada» que
 * llegaron por el enlace de cualquier servicio de su unidad, con «Autorizar» y «No autorizar» de un
 * toque (5 s para deshacer). La jefatura del enlace las ve también en su bandeja; vale lo que haga
 * el primero.
 *
 * Autocontenida y sin props: lee con la sesión de quien mira (app.solicitudes_de_mi_colegiada, que
 * toma la unidad de app.exigir_moderador()) y, si no modera o no hay nada que mostrar, no pinta
 * nada. Del cliente solo salen ids de solicitudes; la base vuelve a comprobar que son de su unidad.
 * Para montarla (Quirófano, en /colegiada): `<BandejaColegiada />` dentro de un Suspense.
 */
export async function BandejaColegiada() {
  const cliente = await clienteServidor();
  const { data, error } = await cliente.schema("app").rpc("solicitudes_de_mi_colegiada");
  if (error || !data?.length) return null;
  return (
    <BandejaColegiadaCliente
      solicitudes={data.map(solicitudDeFila)}
      generadoEn={new Date().toISOString()}
    />
  );
}
