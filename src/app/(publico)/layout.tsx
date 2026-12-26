import { Suspense, type ReactNode } from "react";
import { PestanaSinSesion } from "@/app/CuidaPestana";

/** Las entradas y lo que se abre sin sesión: solo cuida que no quede a la vista lo de quien estaba. */
export default function LayoutPublico({ children }: { children: ReactNode }) {
  return (
    <>
      {children}
      <Suspense fallback={null}>
        <PestanaSinSesion />
      </Suspense>
    </>
  );
}
