"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import type { FaseMesa } from "@/lib/dominio/quirofano/mesa/tipos";
import { fallaDeAccionCallada } from "@/lib/navegacion/acciones";
import { llegueAccion } from "@/lib/servidor/quirofano/mesa/mesa";

/**
 * Quien abre la junta durante la sesión queda presente solo («En la app · HH:MM»); si el moderador
 * lo quitó, la base no lo vuelve a marcar. La mesa (P1) hace lo mismo al montarse.
 */
export function LlegaALaJunta({ cicloId, fase }: { cicloId: string | null; fase: FaseMesa }) {
  const router = useRouter();
  useEffect(() => {
    if (!cicloId || fase !== "en_sesion") return;
    let vivo = true;
    void llegueAccion({ cicloId })
      .catch(fallaDeAccionCallada)
      .then((r) => {
        if (vivo && r?.ok && r.presente) router.refresh();
      });
    return () => {
      vivo = false;
    };
  }, [cicloId, fase, router]);
  return null;
}
