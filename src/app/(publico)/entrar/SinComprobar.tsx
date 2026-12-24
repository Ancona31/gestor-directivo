import { Aviso, clasesBoton } from "@/componentes/ui";

/** No se pudo leer la cuenta: se dice y se repite aquí mismo (enlace vacío: esta misma dirección). */
export function SinComprobar({ texto }: { texto: string }) {
  return (
    <div className="flex flex-col gap-4">
      <Aviso tono="atencion">{texto}</Aviso>
      <a
        href=""
        className={clasesBoton({ variante: "primario", tamano: "grande", ancho: "completo" })}
      >
        Reintentar
      </a>
    </div>
  );
}
