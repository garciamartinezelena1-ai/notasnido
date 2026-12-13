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

## 1. Crear la base de datos en Supabase (5 min)

1. Entra en [supabase.com](https://supabase.com) y crea un proyecto nuevo (por ejemplo «nido»).
2. Ve a **SQL Editor → New query**, pega todo el contenido de `supabase/schema.sql` y pulsa **Run**.
   Debe terminar en «Success». Esto crea las tablas, los permisos, el almacenamiento de fotos y el tiempo real.
3. Ve a **Authentication → Sign In / Providers → Email**:
   - Para empezar más fácil, desactiva **Confirm email** (así se entra nada más crear la cuenta).
   - Si lo dejas activado, cada persona recibirá un email para confirmar antes de entrar.
4. Ve a **Authentication → URL Configuration** y en **Site URL** pon la dirección de tu GitHub Pages
   (por ejemplo `https://tuusuario.github.io/nido/`).
5. Ve a **Project Settings → API** (o **Data API**) y copia:
   - **Project URL**
   - La clave **anon public** (a veces llamada *publishable*).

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
