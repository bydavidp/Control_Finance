# App de iOS sin Mac

La misma app, empaquetada con [Capacitor](https://capacitorjs.com/) como app nativa. GitHub la compila en un Mac y tú la firmas e instalas desde Windows con tu Apple ID gratuito.

## 1. Descargar la app

1. Abre [Actions → App de iOS](https://github.com/bydavidp/Control_Finance/actions/workflows/ios.yml).
2. Entra en la última ejecución con marca verde.
3. En **Artifacts**, descarga **ControlFinance-ipa** (necesitas haber iniciado sesión en GitHub).
4. Descomprime el `.zip`: dentro está `ControlFinance.ipa`.

Cada cambio en `app/` genera una versión nueva. Los archivos se conservan 30 días; para crear otro, usa **Run workflow**.

## 2. Instalarla desde Windows

Con [Sideloadly](https://sideloadly.io/):

1. Instala Sideloadly y las versiones de **iTunes e iCloud de la web de Apple** (no las de Microsoft Store), como indica su página.
2. Conecta el iPhone por USB y pulsa **Confiar**.
3. Arrastra `ControlFinance.ipa`, escribe tu Apple ID y pulsa **Start**.
4. En el iPhone: **Ajustes → General → VPN y gestión de dispositivos → tu Apple ID → Confiar**.
5. Activa **Ajustes → Privacidad y seguridad → Modo desarrollador** y reinicia.

Sideloadly no es de Apple y le das tu Apple ID para firmar. Si prefieres no usar el tuyo, crea uno aparte solo para esto.

## Límites del Apple ID gratuito

- La app **caduca a los 7 días**. Reinstálala encima, con el mismo Apple ID y sin borrarla, para conservar los datos.
- Máximo 3 apps instaladas así por dispositivo.
- Sin App Store, TestFlight ni notificaciones push.

## Tus datos

Inicia sesión con la misma cuenta que usas en la web y tus movimientos se sincronizan. Los presupuestos y recurrentes también, si ya ejecutaste `supabase/schema.sql` en su versión 0.4.

El PIN y el tema se configuran aparte en cada app.

## Diferencias con la versión web

- Exportar abre la hoja de compartir de iOS (Archivos, Correo, WhatsApp…).
- El enlace para recuperar la contraseña abre la versión web. Crea allí la contraseña y luego entra en la app.
- Los cambios no llegan solos: hay que instalar la versión nueva.

## Para desarrollar

```bash
cd app
npm install
npm run build:ios    # compila la web y la copia a ios/ (requiere Node 24)
```

El proyecto de Xcode está en `app/ios/App/App.xcodeproj`. Lo propio de iOS en TypeScript está en `app/src/native.ts`. El workflow también abre la app en el simulador y guarda una captura (**captura-simulador**).
