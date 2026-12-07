# Deploy del frontend (Heroku)

El frontend Angular se publica en **Heroku** junto con el backend, en la misma app
(`odell-dashboard-api`). Netlify se dio de baja el 2026-12-06.

URL única: https://odell-dashboard-api-bf200c02a0c9.herokuapp.com/

## Cómo se publica

Con OK de Isaías, siguiendo el orden de `.claude/rules/git-y-deploy.md`:

```bash
git push origin HEAD:main
git push heroku HEAD:main
```

Heroku corre `heroku-postbuild` (`package.json` de la raíz): compila el backend y después
`npm run build:prod --prefix frontend`. El backend sirve `frontend/dist/frontend/browser`.

## URL de la API en el build

`npm run build:prod` corre `scripts/prepare-env.mjs production`, que genera `environment.prod.ts`
con la variable **`API_URL`**. Si no está definida, usa la API de Heroku
(`PROD_API_DEFAULT` en `prepare-env.mjs`).

## Login con Google

En `*.herokuapp.com` el front usa su propio host como `authDomain` y el backend reenvía
`/__/auth/*` y `/__/firebase/*` a Firebase (`backend/src/common/firebase-auth-proxy.ts`).
Por eso el cliente OAuth web del proyecto `dashboard-odell-2` en Google Cloud tiene cargados:

- Origen autorizado: `https://odell-dashboard-api-bf200c02a0c9.herokuapp.com`
- URI de redirección: `https://odell-dashboard-api-bf200c02a0c9.herokuapp.com/__/auth/handler`

Si cambia el dominio, hay que agregar los nuevos ahí; si no, Google responde `redirect_uri_mismatch`.

## Verificar

1. `heroku releases -a odell-dashboard-api`: la versión nueva aparece arriba.
2. Abrir la URL y entrar con Google.
3. En DevTools → Network, las peticiones van a `/api` del mismo dominio.

## Firebase Hosting (no se usa)

El proyecto `dashboard-odell-2` quedó sin contenido en Hosting (da 404). `firebase.json` y
`.firebaserc` son restos del esquema anterior y no se usan para publicar.

Esto no afecta a **Firebase Storage** ni a **Firebase Auth** del mismo proyecto: siguen en uso
(archivos subidos, login). Ver `docs/FIREBASE.md`.

## Archivos relevantes

| Archivo | Rol |
|---------|-----|
| `package.json` (raíz) | `heroku-postbuild` compila backend y frontend |
| `frontend/scripts/prepare-env.mjs` | Genera los `environment*.ts` con `API_URL` |
| `frontend/angular.json` | `fileReplacements` → environment de producción |
| `backend/src/common/firebase-auth-proxy.ts` | Reenvía el login de Google a Firebase |
