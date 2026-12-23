"use client";

import { useRouter } from "next/navigation";
import { useCallback, useTransition } from "react";

/**
 * Vuelve a leer la pantalla por detrás, ya confirmado el cambio: lo que sale del pedido fuera de su
 * tarjeta (el pendiente que cerró la base, la lista de urgencias). En una transición: nada se desmonta.
 */
export function useReleerPantalla(): () => void {
  const router = useRouter();
  const [, iniciar] = useTransition();
  return useCallback(() => iniciar(() => router.refresh()), [router]);
}
