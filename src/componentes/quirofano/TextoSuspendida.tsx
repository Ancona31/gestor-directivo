const PALABRA = "Suspendida";

/** Un renglón que empieza con «Suspendida»: solo esa palabra, en rojo, para que no pase desapercibida en la lista. */
export function TextoSuspendida({ texto }: { texto: string }) {
  if (!texto.startsWith(PALABRA)) return texto;
  return (
    <>
      <span className="text-rojo-texto" data-acento="">
        {PALABRA}
      </span>
      {texto.slice(PALABRA.length)}
    </>
  );
}
