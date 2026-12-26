"use client";

import { useState } from "react";
import { ChoqueNoRequiere } from "@/componentes/material";
import { SIN_CONEXION } from "@/componentes/material/fuentes";
import { useVisto } from "@/componentes/ui";
import type { RequiereVisto } from "@/lib/datos/material/pedido";
import type { Choque, Visto } from "@/lib/dominio/guardado";
import { esViejo } from "@/lib/material/guardado";
import { requiereSegun, type EstadoPedido } from "@/lib/material/pedido";
import { loQueSeManda } from "@/lib/material/repetir";
import { siFallaLaAccion } from "@/lib/navegacion/acciones";
import { noRequiereMaterial } from "./acciones";

/**
 * «No requiere», con lo que la pantalla enseñaba al tocarlo. Si otra persona contestó después que sí, no
 * se guarda: `tarjeta` dice quién y cuándo, y deja elegir. `alTerminar`: se guardó, o se dejó lo que hay;
 * quien lo usa vuelve a leer lo suyo.
 */
export function useNoRequiere({
  estanciaId,
  estado,
  paciente,
  alTerminar,
}: {
  estanciaId: string | null;
  /** null: todavía no se lee. */
  estado: EstadoPedido | null;
  paciente: string;
  alTerminar: () => void;
}) {
  // Es un solo toque, sin nada que escribir: lo visto es lo que dice la tarjeta en ese momento.
  const { visto, clave, trasChoque, guardado } = useVisto<RequiereVisto>(
    estanciaId && estado && `${estanciaId}:${estado}`,
    { requiere_material: estado && requiereSegun(estado) },
  );
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [choque, setChoque] = useState<Choque | null>(null);

  async function guardar(loVisto: Visto<RequiereVisto>, tras: Choque | null = null) {
    if (!estanciaId || ocupado) return;
    setOcupado(true);
    setError(null);
    const r = await noRequiereMaterial(
      estanciaId,
      loVisto,
      clave(loQueSeManda(false, loVisto, tras)),
    ).catch(siFallaLaAccion(SIN_CONEXION));
    setOcupado(false);
    const otra = !r.ok && "choque" in r && r.choque ? r.choque : null;
    setChoque(otra);
    if (r.ok) {
      // Clave nueva para la siguiente vez: volver a decirlo después de un «Sí» ya no es repetir.
      guardado({ requiere_material: false });
      alTerminar();
    }
    if (!r.ok && !otra) setError(r.error);
    if (esViejo(r)) {
      // Otra persona lo cambió y no se sabe qué (protección apagada): se relee, y decirlo otra vez ya es otro guardado.
      guardado(loVisto);
      alTerminar();
    }
  }

  return {
    noRequerir: () => void guardar(visto),
    ocupado,
    error,
    tarjeta: (
      <ChoqueNoRequiere
        choque={choque}
        paciente={paciente}
        sinContestar={visto.requiere_material === null}
        guardando={ocupado}
        alPoner={() => choque && void guardar(trasChoque(choque), choque)}
        alCerrar={() => {
          if (ocupado) return;
          setChoque(null);
          alTerminar();
        }}
      />
    ),
  };
}
