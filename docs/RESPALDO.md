# Respaldo diario de la base

## Qué se guarda y qué no

- Se guardan **todas las tablas** de la base MySQL (pedidos, presupuestos, clientes, productos, insumos,
  caja, usuarios, ajustes, etc.). Una tabla nueva en el esquema entra sola.
- **No entran las fotos ni los archivos subidos** (viven en Firebase Storage aparte), ni las variables de
  entorno o claves de Heroku.

Cada copia va comprimida y cifrada (AES-256-GCM) al bucket de Firebase Storage ya conectado, sin enlace
público:

| Carpeta | Nombre | Quedan |
|---------|--------|--------|
| `backups/daily/` | `odell-AAAA-MM-DD.bin` | las 30 más nuevas |
| `backups/monthly/` | `odell-AAAA-MM.bin` (primera copia del mes) | las 12 más nuevas |

Corre a las 3:30 (hora argentina) y, si el servidor estaba reiniciando, al arrancar. Solo en producción y
con la clave cargada. Después de subirla se baja, se descifra y se comparan las cantidades; recién ahí se
borran las viejas. Si falla, llega un email (como mucho uno por día; necesita las variables de avisos).

Las reglas de Firebase Storage no deben permitir leer `backups/` desde el cliente (las recomendadas en
`docs/FIREBASE.md` solo abren `products/`).

## La clave

Generarla una sola vez:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
```

Cargarla en Heroku como `BACKUP_ENCRYPTION_KEY` y **guardar otra copia fuera de Heroku** (gestor de
contraseñas). Sin esa clave las copias no se pueden abrir: no hay forma de recuperarla. Si se cambia,
conservar la anterior mientras existan copias hechas con ella.

## Restaurar

La restauración solo escribe en `RESTORE_DATABASE_URL`, que tiene que ser una base **vacía** y distinta de
`DATABASE_URL`. Nunca borra ni pisa nada. Usar el mismo código (mismo esquema) que hizo la copia o uno
más nuevo.

1. Crear una base vacía:

   ```sql
   CREATE DATABASE odell_restore CHARACTER SET utf8mb4;
   ```

2. Crear el esquema en esa base (desde `backend/`, en Git Bash). Ojo: `prisma db push` usa `DATABASE_URL`,
   así que se la pasa solo para este comando. Revisar que apunte a la base vacía.

   ```bash
   DATABASE_URL="mysql://usuario:clave@127.0.0.1:3306/odell_restore" npx prisma db push
   ```

3. Elegir la copia: bajarla desde Firebase Console → Storage → `backups/`, o usar `--from-storage`
   (necesita `FIREBASE_SERVICE_ACCOUNT_PATH` o `FIREBASE_SERVICE_ACCOUNT_JSON` y, si no es el bucket por
   defecto, `FIREBASE_STORAGE_BUCKET`).

4. Cargar `BACKUP_ENCRYPTION_KEY` y `RESTORE_DATABASE_URL` en `backend/.env` y correr:

   ```bash
   npm run backup:restore -- --from-storage backups/daily/odell-2026-12-27.bin
   # o con un archivo local
   npm run backup:restore -- ../odell-2026-12-27.bin
   ```

5. Muestra las filas restauradas por tabla. Si algo no coincide, falla y no deja nada a medias.

6. Para usar esa base, apuntar la app a ella (cambiar `DATABASE_URL`).

## Probarlo

Sin tocar producción, con la base local:

```bash
cd backend
npm run backup:create -- ../prueba.bin     # copia cifrada de DATABASE_URL; no toca Firebase
# crear odell_restore y su esquema (pasos 1 y 2), cargar RESTORE_DATABASE_URL
npm run backup:restore -- ../prueba.bin
```

Después borrar `prueba.bin` y la base de prueba. Conviene repetir la prueba con una copia real de
producción cada tanto: una copia que nunca se restauró no está probada.
