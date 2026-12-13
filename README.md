# NIDO

Listas, notas y medidas. Abrir, apuntar, guardar y seguir con tu día.
App web instalable en el móvil, con datos en Supabase y alojada en GitHub Pages.

## Qué hay en la carpeta

| Archivo | Para qué sirve |
|---|---|
| `index.html` | La app |
| `cloud.js` | Conexión con Supabase: inicio de sesión, datos, fotos y notas compartidas |
| `config.js` | **Aquí pegas la URL y la clave de tu Supabase** |
| `supabase/schema.sql` | La base de datos. Se ejecuta una vez en Supabase |
| `manifest.webmanifest`, `icons/`, `favicon.ico` | Icono y nombre al instalarla en el móvil |
| `sw.js` | Hace que la app abra sin conexión |
| `vendor/` | Librerías incluidas (Supabase y DOMPurify), para no depender de terceros |

## 1. Preparar Supabase (5 min)

> Ya está hecho en el proyecto **FINANZAS LOS POLLOS** y `config.js` ya tiene sus datos. Solo falta el punto 2 de esta sección (Redirect URLs) cuando tengas la dirección de GitHub Pages.


Puedes usar un proyecto que ya tengas (por ejemplo el de Finanzas): todo lo de NIDO lleva el prefijo
`nido_` (tablas `nido_items`, `nido_profiles`, `nido_note_shares` y almacenamiento `nido-photos`),
así que no toca nada de lo que ya hay. Si prefieres un proyecto nuevo y el plan gratuito no te deja crearlo, pausa o borra uno que no uses.

1. Entra en tu proyecto → **SQL Editor → New query**, pega todo `supabase/schema.sql` y pulsa **Run** («Success»).
2. **Authentication → URL Configuration → Redirect URLs → Add URL**: añade la dirección de tu GitHub Pages
   (por ejemplo `https://tuusuario.github.io/nido/`). Si el proyecto lo comparte otra app, **no cambies el Site URL**.
3. **Authentication → Sign In / Providers → Email → Confirm email**: si está activado, cada persona recibirá un email
   para confirmar su cuenta antes de entrar. Ojo: este ajuste afecta a todas las apps del proyecto.
4. **Project Settings → API** (o **Data API**): copia la **Project URL** y la clave **anon public** (o *publishable*).

Las cuentas son del proyecto: si ya tienes cuenta en otra app del mismo proyecto, entra en NIDO con el mismo email y contraseña.

## 2. Conectar la app

Abre `config.js` y pega los dos valores:

```js
window.NIDO_CONFIG = {
  SUPABASE_URL: 'https://xxxxxxxx.supabase.co',
  SUPABASE_ANON_KEY: 'eyJhbGciOi...'
};
```

La clave *anon* puede estar en un repositorio público: la seguridad la dan los permisos del `schema.sql`
(cada persona solo ve lo suyo). **Nunca** pegues la clave *service_role* o *secret*.

## 3. Subir a GitHub Pages

1. Crea un repositorio (por ejemplo `nido`) y sube **todo el contenido de esta carpeta** (no la carpeta en sí):
   `index.html` tiene que quedar en la raíz del repositorio.
2. En el repositorio: **Settings → Pages → Build and deployment → Deploy from a branch → main / (root) → Save**.
3. En un minuto estará en `https://tuusuario.github.io/nido/`.

## 4. Instalar en el móvil

- **Android (Chrome):** abre la dirección → menú ⋮ → **Añadir a pantalla de inicio / Instalar app**.
- **iPhone (Safari):** abre la dirección → botón Compartir → **Añadir a pantalla de inicio**.

## 5. Pasar tus datos desde la versión de Claude

1. En NIDO dentro de Claude: **Ajustes → Descargar copia** (se descarga un `.json`).
2. En la nueva NIDO de GitHub, entra con tu cuenta → **Ajustes → Restaurar** → elige ese archivo.

Se pasan listas, tareas, notas, medidas, secciones de compras y ajustes.
Las **fotos** subidas en la versión de Claude no se pueden pasar (están guardadas dentro de Claude): habría que volver a subirlas.

## Notas compartidas

- Cada persona crea su propia cuenta en NIDO (por ejemplo Elena con su email).
- Dentro de una nota, botón **Compartir** (icono de tres puntos unidos) → escribe el email de la otra persona.
- Esa persona verá un aviso al entrar en la app y la nota aparecerá en **Notas → Compartidas contigo** (solo lectura).
- Desde el mismo botón ves si ya la ha visto y puedes dejar de compartirla.

## Actualizar la app más adelante

Si cambias algún archivo, abre `sw.js` y sube el número de `VERSION` (por ejemplo `nido-v2`),
para que los móviles descarguen la versión nueva.
