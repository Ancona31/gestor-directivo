import { NOMBRE_PRODUCTO } from "@/lib/marca";

export default function Inicio() {
  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-2 p-6 text-center">
      <h1 className="text-2xl font-semibold tracking-tight">{NOMBRE_PRODUCTO}</h1>
      <p className="text-sm opacity-70">Plataforma en construcción · datos de prueba</p>
    </main>
  );
}
