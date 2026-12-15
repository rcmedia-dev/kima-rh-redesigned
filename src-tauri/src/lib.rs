use tauri::{Manager, Runtime};
use tauri_plugin_sql::{Migration, MigrationKind};
use regex::Regex;
use std::collections::HashMap;
use std::time::Duration;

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

// ── Consulta de NIF no Portal do Contribuinte (AGT) ──────────────────────────

const AGT_URL: &str =
  "https://portaldocontribuinte.minfin.gov.ao/consultar-headNifId-do-contribuinte";
const AGT_USER_AGENT: &str =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36";

/// Dados de um contribuinte devolvidos pelo Portal do Contribuinte da AGT.
#[derive(Debug, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AgtCompany {
  pub nif: String,
  pub name: String,
  pub tipo: String,
  pub estado: String,
  pub inadimplente: String,
  pub regime_iva: String,
  pub residente_fiscal: bool,
  pub residente_label: String,
}

fn decode_entities(input: &str) -> String {
  input
    .replace("&nbsp;", " ")
    .replace("&quot;", "\"")
    .replace("&#39;", "'")
    .replace("&apos;", "'")
    .replace("&lt;", "<")
    .replace("&gt;", ">")
    .replace("&amp;", "&")
}

fn strip_html(input: &str) -> String {
  let comment_re = Regex::new(r"(?s)<!--.*?-->").unwrap();
  let tag_re = Regex::new(r"(?s)<[^>]+>").unwrap();
  let without_comments = comment_re.replace_all(input, "");
  let without_tags = tag_re.replace_all(&without_comments, "");
  decode_entities(without_tags.trim()).trim().to_string()
}

/// Extrai os campos do HTML devolvido em `<update id="showpanelNIF">`.
fn parse_agt_panel(panel: &str) -> Result<AgtCompany, String> {
  let label_re = Regex::new(r"(?is)<label([^>]*)>(.*?)</label>").unwrap();
  let mut fields: HashMap<String, String> = HashMap::new();
  let mut residente_label = String::new();
  let mut pending: Option<String> = None;

  for capture in label_re.captures_iter(panel) {
    let attrs = capture.get(1).map(|m| m.as_str()).unwrap_or("");
    let inner = capture.get(2).map(|m| m.as_str()).unwrap_or("");
    let text = strip_html(inner);

    if attrs.to_ascii_lowercase().contains("bold") {
      pending = Some(text.trim_end_matches(':').trim().to_string());
    } else if let Some(field) = pending.take() {
      if text.is_empty() {
        pending = Some(field);
        continue;
      }
      if field.is_empty() {
        // Último bloco: label de valor "Residente Fiscal" / "Não Residente".
        residente_label = text;
      } else {
        fields.insert(field.to_ascii_lowercase(), text);
      }
    }
  }

  let get = |needle: &str| -> String {
    fields
      .iter()
      .find(|(key, _)| key.contains(needle))
      .map(|(_, value)| value.clone())
      .unwrap_or_default()
  };

  let nif = get("nif");
  let name = get("nome");
  if name.is_empty() {
    return Err(
      "NIF não encontrado na base de dados da AGT. Verifique o número introduzido.".to_string(),
    );
  }

  let residente_lower = residente_label.to_lowercase();
  let residente_fiscal = residente_lower.contains("residente fiscal")
    || (residente_lower.contains("residente")
      && !residente_lower.contains("não residente")
      && !residente_lower.contains("nao residente"));

  Ok(AgtCompany {
    nif,
    name,
    tipo: get("tipo"),
    estado: get("estado"),
    inadimplente: get("inadimplente"),
    regime_iva: get("regime"),
    residente_fiscal,
    residente_label,
  })
}

fn fetch_agt_company(nif: &str) -> Result<AgtCompany, String> {
  let client = reqwest::blocking::Client::builder()
    .user_agent(AGT_USER_AGENT)
    .cookie_store(true)
    // O portal da AGT não envia a cadeia de certificados completa; sem isto a
    // validação TLS falha em praticamente todos os sistemas.
    .danger_accept_invalid_certs(true)
    .timeout(Duration::from_secs(30))
    .build()
    .map_err(|error| format!("Não foi possível criar o cliente HTTP: {error}"))?;

  let page = client
    .get(AGT_URL)
    .header(
      "Accept",
      "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
    )
    .header("Accept-Language", "pt-PT,pt;q=0.9,en;q=0.8")
    .send()
    .map_err(|error| format!("Não foi possível abrir o Portal do Contribuinte: {error}"))?
    .text()
    .map_err(|error| format!("Resposta inválida do Portal do Contribuinte: {error}"))?;

  let nif_field_re = Regex::new(r#"name="([^"]*:txtNIFNumber)""#).unwrap();
  let nif_field = nif_field_re
    .captures(&page)
    .and_then(|capture| capture.get(1))
    .map(|m| m.as_str().to_string())
    .ok_or_else(|| "Não foi possível localizar o formulário de consulta da AGT.".to_string())?;

  let form_id = nif_field
    .split(':')
    .next()
    .unwrap_or("j_id_2x")
    .to_string();

  let form_start = page
    .find(&format!("<form id=\"{form_id}\""))
    .ok_or_else(|| "Não foi possível localizar o formulário de consulta da AGT.".to_string())?;
  let form_end = page[form_start..]
    .find("</form>")
    .map(|offset| form_start + offset)
    .ok_or_else(|| "Formulário de consulta da AGT incompleto.".to_string())?;
  let form_block = &page[form_start..form_end];

  let view_state_re = Regex::new(r#"name="javax\.faces\.ViewState"[^>]*value="([^"]*)""#).unwrap();
  let view_state = view_state_re
    .captures(form_block)
    .and_then(|capture| capture.get(1))
    .map(|m| decode_entities(m.as_str()))
    .ok_or_else(|| "Sessão da AGT inválida. Tente novamente.".to_string())?;

  let button_re = Regex::new(r#"<button[^>]*name="([^"]+)"[^>]*>"#).unwrap();
  let source = button_re
    .captures(form_block)
    .and_then(|capture| capture.get(1))
    .map(|m| m.as_str().to_string())
    .unwrap_or_else(|| format!("{form_id}:j_id_34"));

  let render_re = Regex::new(r#"u:&quot;([^&]+)&quot;"#).unwrap();
  let render = render_re
    .captures(form_block)
    .and_then(|capture| capture.get(1))
    .map(|m| m.as_str().to_string())
    .unwrap_or_else(|| "showpanelNIF".to_string());

  let params: Vec<(String, String)> = vec![
    ("javax.faces.partial.ajax".into(), "true".into()),
    ("javax.faces.source".into(), source.clone()),
    ("javax.faces.partial.execute".into(), form_id.clone()),
    ("javax.faces.partial.render".into(), render.clone()),
    (source.clone(), source.clone()),
    (nif_field, nif.to_string()),
    (format!("{form_id}_SUBMIT"), "1".into()),
    ("javax.faces.ViewState".into(), view_state),
  ];

  let response = client
    .post(AGT_URL)
    .header("Accept", "application/xml, text/xml, */*; q=0.01")
    .header("Accept-Language", "pt-PT,pt;q=0.9,en;q=0.8")
    .header(
      "Content-Type",
      "application/x-www-form-urlencoded; charset=UTF-8",
    )
    .header("Faces-Request", "partial/ajax")
    .header("X-Requested-With", "XMLHttpRequest")
    .header("Origin", "https://portaldocontribuinte.minfin.gov.ao")
    .header("Referer", AGT_URL)
    .form(&params)
    .send()
    .map_err(|error| format!("Não foi possível consultar a AGT: {error}"))?;

  let status = response.status();
  let body = response
    .text()
    .map_err(|error| format!("Resposta inválida da AGT: {error}"))?;

  if !status.is_success() {
    return Err(format!(
      "O Portal do Contribuinte respondeu com o estado {}.",
      status.as_u16()
    ));
  }

  let update_re = Regex::new(&format!(
    r#"(?is)<update id="{}"><!\[CDATA\[(.*?)\]\]></update>"#,
    regex::escape(&render)
  ))
  .unwrap();

  let panel = update_re
    .captures(&body)
    .and_then(|capture| capture.get(1))
    .map(|m| m.as_str())
    .ok_or_else(|| {
      "Não foi possível obter os dados da empresa junto da AGT. Verifique o NIF.".to_string()
    })?;

  parse_agt_panel(panel)
}

/// Consulta um NIF no Portal do Contribuinte (AGT Angola) e devolve os dados.
#[tauri::command]
async fn consultar_nif_agt(nif: String) -> Result<AgtCompany, String> {
  let nif = nif.trim().to_string();
  if nif.is_empty() {
    return Err("Indique o NIF a consultar.".to_string());
  }
  if nif.len() != 10 || !nif.chars().all(|c| c.is_ascii_digit()) {
    return Err("O NIF da empresa deve ter 10 dígitos.".to_string());
  }
  if !nif.starts_with('5') {
    return Err("O NIF de empresa deve começar por 5.".to_string());
  }

  tauri::async_runtime::spawn_blocking(move || fetch_agt_company(&nif))
    .await
    .map_err(|error| format!("Falha ao consultar a AGT: {error}"))?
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
    Migration {
      version: 5,
      description: "add_employee_allowance_bonus",
      sql: include_str!("../migrations/0005_employee_fields.sql"),
      kind: MigrationKind::Up,
    },
    Migration {
      version: 6,
      description: "add_employee_extra_allowances",
      sql: include_str!("../migrations/0006_employee_extra_allowances.sql"),
      kind: MigrationKind::Up,
    },

  let builder = tauri::Builder::default()
    .plugin(tauri_plugin_dialog::init())
    .plugin(
      tauri_plugin_sql::Builder::default()
        .add_migrations("sqlite:kima.db", migrations)
        .build(),
    );

  // O updater não suporta Android/iOS; a dependência também é só de desktop.
  #[cfg(not(any(target_os = "android", target_os = "ios")))]
  let builder = builder
    .plugin(tauri_plugin_updater::Builder::new().build())
    .plugin(tauri_plugin_process::init());

  builder
    .invoke_handler(tauri::generate_handler![
      write_file,
      read_file,
      save_media,
      delete_media,
      consultar_nif_agt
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

