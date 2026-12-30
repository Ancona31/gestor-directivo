import { telefonoVisible } from "@/lib/dominio/quirofano/solicitud-externa";

/**
 * Los teléfonos de contacto del paciente en el detalle de su solicitud (Ángel, 30-dic): se tocan para llamar. Es un renglón de una
 * `dl`; las solicitudes de antes de 1490 no traen ninguno y el renglón no sale.
 */
export function TelefonosContacto({
  telefonos,
  claseTitulo,
  claseDato,
}: {
  telefonos: string[];
  claseTitulo?: string;
  claseDato?: string;
}) {
  if (!telefonos.length) return null;
  return (
    <>
      <dt className={claseTitulo}>{telefonos.length > 1 ? "Teléfonos" : "Teléfono"}</dt>
      <dd className={claseDato} data-telefonos="">
        {/* Si no caben juntos, el segundo baja lo suficiente para que su área de toque no tape al primero. */}
        <span className="flex flex-wrap gap-x-1 gap-y-6">
          {telefonos.map((t, i) => (
            <span key={t} className="whitespace-nowrap">
              {/* En el celular se toca en 44 px de alto sin que el renglón crezca. */}
              <a
                href={`tel:${t}`}
                className="relative inline-block text-acento before:absolute before:-inset-x-1 before:-inset-y-3 before:content-['']"
              >
                {telefonoVisible(t)}
              </a>
              {i < telefonos.length - 1 ? " · " : null}
            </span>
          ))}
        </span>
      </dd>
    </>
  );
}
