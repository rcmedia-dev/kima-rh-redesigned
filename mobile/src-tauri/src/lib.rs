/// Entry point partilhado por desktop, Android e iOS.
///
/// O app do colaborador não tem código nativo próprio além da ponte de push
/// (OneSignal). Toda a lógica está na UI React e fala com o Appwrite
/// diretamente. O Tauri empacota a app.
#[cfg(target_os = "android")]
use tauri::Manager;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {

    let builder = tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![
            onesignal_login,
            onesignal_logout
        ])
        .setup(|app| {
            if cfg!(debug_assertions) {
                app.handle().plugin(
                    tauri_plugin_log::Builder::default()
                        .level(log::LevelFilter::Info)
                        .build(),
                )?;
            }
            Ok(())
        });

    #[cfg(target_os = "android")]
    let builder = builder.plugin(onesignal::init());

    builder
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}

/// Ponte mínima com o SDK nativo da OneSignal (ver `OneSignalPlugin.kt`).
/// O identificador externo é o ID de utilizador do Appwrite, para que a
/// função `push-notify` consiga dirigir o push ao colaborador certo.
#[cfg(target_os = "android")]
mod onesignal {
    use serde::Serialize;
    use tauri::plugin::{Builder, PluginHandle, TauriPlugin};
    use tauri::{Manager, Runtime};

    #[derive(Serialize)]
    #[serde(rename_all = "camelCase")]
    pub struct LoginArgs<'a> {
        pub user_id: &'a str,
    }

    pub struct OneSignal<R: Runtime>(pub PluginHandle<R>);

    pub fn init<R: Runtime>() -> TauriPlugin<R> {
        Builder::new("onesignal")
            .setup(|app, api| {
                let handle = api
                    .register_android_plugin("com.kima.rh.colaborador", "OneSignalPlugin")?;
                app.manage(OneSignal(handle));
                Ok(())
            })
            .build()
    }
}

/// Associa o dispositivo à conta Appwrite (push dirigido ao colaborador).
#[tauri::command]
async fn onesignal_login(app: tauri::AppHandle, user_id: String) -> Result<(), String> {
    #[cfg(target_os = "android")]
    {
        let handle = app.state::<onesignal::OneSignal<tauri::Wry>>();
        handle
            .0
            .run_mobile_plugin_async::<serde_json::Value>(
                "login",
                onesignal::LoginArgs {
                    user_id: &user_id,
                },
            )
            .await
            .map(|_| ())
            .map_err(|error| error.to_string())
    }

    #[cfg(not(target_os = "android"))]
    {
        let _ = (app, user_id);
        Ok(())
    }
}

/// Deixa de enviar pushes para este dispositivo (logout).
#[tauri::command]
async fn onesignal_logout(app: tauri::AppHandle) -> Result<(), String> {
    #[cfg(target_os = "android")]
    {
        let handle = app.state::<onesignal::OneSignal<tauri::Wry>>();
        handle
            .0
            .run_mobile_plugin_async::<serde_json::Value>("logout", ())
            .await
            .map(|_| ())
            .map_err(|error| error.to_string())
    }

    #[cfg(not(target_os = "android"))]
    {
        let _ = app;
        Ok(())
    }
}
