import { CircleAlert, Send } from "lucide-react";
import { useState } from "react";
import { enviarSugerencia, sugerenciasDisponible } from "../../sugerencias/enviar";
import { MAX_CORREO, MAX_MENSAJE, TIPOS, validarSugerencia, type TipoSugerencia } from "../../sugerencias/validar";
import { toast } from "../../store/ui";
import { Aviso, Boton, Campo, Segmentado } from "../../ui/primitives";

const enlace = "font-semibold text-accent hover:underline";

export function Sugerencias() {
  // Sin Firebase configurado no hay dónde guardar los mensajes.
  if (!sugerenciasDisponible) return <p>El formulario de contacto no está disponible en esta versión de la app.</p>;
  return <FormularioSugerencias />;
}

function FormularioSugerencias() {
  const [tipo, setTipo] = useState<TipoSugerencia>("duda");
  const [mensaje, setMensaje] = useState("");
  const [correo, setCorreo] = useState("");
  // Campo trampa: invisible para personas, los bots que rellenan todo lo completan.
  const [trampa, setTrampa] = useState("");
  const [tocado, setTocado] = useState({ mensaje: false, correo: false });
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const errores = validarSugerencia({ tipo, mensaje, correo });

  function limpiar() {
    setMensaje("");
    setCorreo("");
    setTocado({ mensaje: false, correo: false });
  }

  async function enviar(e: React.FormEvent) {
    e.preventDefault();
    setTocado({ mensaje: true, correo: true });
    if (errores.mensaje || errores.correo || enviando) return;
    setError(null);
    if (trampa) {
      limpiar();
      return;
    }
    setEnviando(true);
    const motivo = await enviarSugerencia({ tipo, mensaje, correo });
    setEnviando(false);
    if (motivo) return setError(motivo);
    toast(correo.trim() ? "¡Gracias! Me llegó tu mensaje y te respondo a tu correo." : "¡Gracias! Me llegó tu mensaje.");
    limpiar();
  }

  return (
    <form onSubmit={enviar} className="space-y-4" noValidate>
      <p>
        ¿Tienes una duda, una idea o algo no funciona como debería? Escríbeme aquí. Si es un error, cuéntame qué pasó y cómo repetirlo, y elige <strong>Error u otro</strong>. Si quieres que te responda, deja tu correo.
      </p>

      <Campo etiqueta="Tipo de mensaje">
        <Segmentado etiqueta="Tipo de mensaje" opciones={TIPOS.map((t) => ({ valor: t.valor, etiqueta: t.etiqueta }))} valor={tipo} onChange={setTipo} />
      </Campo>

      <Campo
        etiqueta="Mensaje"
        htmlFor="sug-mensaje"
        ayuda={
          <span className="flex justify-between gap-3">
            <span className={tocado.mensaje && errores.mensaje ? "text-danger" : ""}>{tocado.mensaje && errores.mensaje ? errores.mensaje : "Mientras más concreto, mejor."}</span>
            <span>
              {mensaje.length}/{MAX_MENSAJE}
            </span>
          </span>
        }
      >
        <textarea
          id="sug-mensaje"
          className="input min-h-28 resize-y"
          rows={4}
          maxLength={MAX_MENSAJE}
          value={mensaje}
          onChange={(e) => setMensaje(e.target.value)}
          onBlur={() => setTocado((t) => ({ ...t, mensaje: true }))}
          aria-invalid={tocado.mensaje && !!errores.mensaje}
          placeholder={tipo === "idea" ? "Ej.: me gustaría ver el PPA de cada año en Estadísticas…" : "Ej.: ¿cómo registro un ramo que convalidé?"}
        />
      </Campo>

      <Campo etiqueta="Correo (opcional)" htmlFor="sug-correo" ayuda={tocado.correo && errores.correo ? <span className="text-danger">{errores.correo}</span> : "Solo para responderte. No lo uso para nada más."}>
        <input
          id="sug-correo"
          type="email"
          className="input sm:max-w-sm"
          maxLength={MAX_CORREO}
          autoComplete="email"
          value={correo}
          onChange={(e) => setCorreo(e.target.value)}
          onBlur={() => setTocado((t) => ({ ...t, correo: true }))}
          aria-invalid={tocado.correo && !!errores.correo}
        />
      </Campo>

      <div aria-hidden="true" className="absolute -left-[9999px] h-0 overflow-hidden">
        <label htmlFor="sug-web">Sitio web</label>
        <input id="sug-web" type="text" tabIndex={-1} autoComplete="off" value={trampa} onChange={(e) => setTrampa(e.target.value)} />
      </div>

      {error && (
        <Aviso tono="danger" icono={<CircleAlert />}>
          <span role="alert">{error}</span>
        </Aviso>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <Boton variante="primario" type="submit" disabled={enviando} icono={<Send className="size-4" />}>
          {enviando ? "Enviando…" : "Enviar"}
        </Boton>
        <p className="text-[12px] text-fg-3">
          Al enviar aceptas los{" "}
          <a className={enlace} href="./terminos.html">
            términos
          </a>{" "}
          y la{" "}
          <a className={enlace} href="./privacidad.html">
            política de privacidad
          </a>
          . No incluyas notas ni datos personales que no quieras compartir.
        </p>
      </div>
    </form>
  );
}
