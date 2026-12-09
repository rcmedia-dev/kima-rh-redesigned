use tauri::{Manager, Runtime};
use tauri_plugin_sql::{Migration, MigrationKind};

#[tauri::command]
fn write_file(path: String, data: Vec<u8>) -> Result<(), String> {
  std::fs::write(path, data).map_err(|error| error.to_string())
}

#[tauri::command]
fn read_file(path: String) -> Result<Vec<u8>, String> {
  std::fs::read(path).map_err(|error| error.to_string())
}

/// Nome de ficheiro seguro: só letras, dígitos, ponto, hífen e underscore.
fn safe_segment(value: &str) -> String {
  value
    .chars()
    .filter(|c| c.is_ascii_alphanumeric() || matches!(c, '.' | '-' | '_'))
    .collect()
}

/// Guarda uma imagem em `<app_data>/media/<folder>/<file_name>` e devolve o caminho.
#[tauri::command]
fn save_media<R: Runtime>(
  app: tauri::AppHandle<R>,
  folder: String,
  file_name: String,
  data: Vec<u8>,
) -> Result<String, String> {
  let folder = safe_segment(&folder);
  let file_name = safe_segment(&file_name);
  if folder.is_empty() || file_name.is_empty() {
    return Err("Nome de ficheiro inválido.".to_string());
  }

  let directory = app
    .path()
    .app_data_dir()
    .map_err(|error| error.to_string())?
    .join("media")
    .join(folder);

  std::fs::create_dir_all(&directory).map_err(|error| error.to_string())?;
  let path = directory.join(file_name);
  std::fs::write(&path, data).map_err(|error| error.to_string())?;
  Ok(path.to_string_lossy().to_string())
}

/// Apaga uma imagem. Caminhos inexistentes são ignorados.
#[tauri::command]
fn delete_media(path: String) -> Result<(), String> {
  match std::fs::remove_file(&path) {
    Ok(()) => Ok(()),
    Err(error) if error.kind() == std::io::ErrorKind::NotFound => Ok(()),
    Err(error) => Err(error.to_string()),
  }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
  let migrations = vec![
    Migration {
      version: 1,
      description: "create_initial_tables",
      sql: include_str!("../migrations/0001_init.sql"),
      kind: MigrationKind::Up,
    },
    Migration {
      version: 2,
      description: "add_payroll_period",
      sql: include_str!("../migrations/0002_payroll_period.sql"),
      kind: MigrationKind::Up,
    },
    Migration {
      version: 3,
      description: "add_phase1_columns",
      sql: include_str!("../migrations/0003_phase1_columns.sql"),
      kind: MigrationKind::Up,
    },
    Migration {
      version: 4,
      description: "add_payroll_calculation",
      sql: include_str!("../migrations/0004_payroll_calculation.sql"),
      kind: MigrationKind::Up,
    },
  ];

  tauri::Builder::default()
    .plugin(tauri_plugin_dialog::init())
    .plugin(
      tauri_plugin_sql::Builder::default()
        .add_migrations("sqlite:kima.db", migrations)
        .build(),
    )
    .invoke_handler(tauri::generate_handler![
      write_file,
      read_file,
      save_media,
      delete_media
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
    })
    .run(tauri::generate_context!())
    .expect("error while building tauri application");
}
