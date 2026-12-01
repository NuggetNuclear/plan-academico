# Formulario de ayuda

En **Ayuda › Escríbeme: dudas, ideas o errores** hay un formulario dentro de la app (`src/views/ayuda/Sugerencias.tsx`) que guarda el mensaje en Firestore. Los errores se reportan por el mismo formulario, con el tipo «Error u otro».

## Qué recoge el formulario

| Campo | Regla |
|---|---|
| `tipo` | `duda`, `idea` u `otro` (en pantalla, «Error u otro») |
| `mensaje` | 10 a 2.000 caracteres, obligatorio (se guarda sin espacios al inicio ni al final) |
| `correo` | Opcional (cadena vacía si no viene), máx. 120, solo para responder |
| `creado` | `serverTimestamp()` |

Nada más: ni la cuenta de Google aunque haya sesión, ni datos académicos, ni capturas.

## Cómo funciona

- `src/sugerencias/validar.ts` valida en el navegador (con tests).
- `src/sugerencias/enviar.ts` reutiliza el Firebase de la sincronización (`cargarFirebase` de `src/sync/useSync.ts`) y hace un `addDoc` en `sugerencias`, con 15 s de tope y sin reintentos. Si falla, el texto se conserva en el formulario.
- `firestore.rules` repite las reglas: solo `create` con exactamente esos cuatro campos, `tipo` válido, largos dentro del rango y `creado == request.time`. Nadie puede leer, editar ni borrar desde la web.
- El formulario solo aparece si están las variables `VITE_FIREBASE_*` (las mismas de la sincronización). Sin ellas, la sección avisa que el formulario no está disponible.

**Contra abuso:** campo trampa oculto (si viene lleno, se descarta en silencio) y 60 s de espera entre envíos en el mismo navegador. Ambos se pueden saltar con una petición directa, así que el límite real son las reglas (tamaño máximo por documento) y lo que se configure en Firebase.

## Para activarlo

1. Publicar `firestore.rules` (Firebase console › Firestore › Reglas, o `firebase deploy --only firestore:rules`).
2. Recomendado: activar **App Check** con reCAPTCHA Enterprise para Firestore, y una **alerta de presupuesto** en el proyecto, para que un ataque de spam no genere cobros.
3. Leer los mensajes en Firebase console › Firestore › `sugerencias`. Mostrar el texto siempre como texto plano si algún día se usa en otro panel.

## Retención

La política de privacidad dice que los mensajes se borran a los 12 meses o antes si la persona lo pide. Hoy el borrado es manual desde la consola; se puede automatizar con una política TTL de Firestore sobre un campo de expiración.

## Pendiente / fuera de alcance

Respuestas desde la app, adjuntos, rate limit en servidor (requeriría App Check o una función propia) y un panel de administración.
