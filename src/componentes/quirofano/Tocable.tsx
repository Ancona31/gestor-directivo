import type { ComponentProps } from "react";

/** Una cirugía que se toca. `quieta` (una copia guardada): se ve igual, pero no es un botón. */
export function Tocable({ quieta, ...p }: ComponentProps<"button"> & { quieta?: boolean }) {
  if (!quieta) return <button type="button" {...p} />;
  const quieto = { ...p, onClick: undefined, type: undefined } as ComponentProps<"div">;
  return <div role="group" data-quieta="" {...quieto} />;
}
