use std::{fs, path::PathBuf};

use rusqlite::{params, Connection, OptionalExtension};

const DATABASE_ERROR: &str = "Não foi possível acessar o banco local de chaves de API.";

#[derive(Clone)]
pub struct CredentialStore {
    directory: PathBuf,
}

impl CredentialStore {
    pub fn new(directory: PathBuf) -> Self {
        Self { directory }
    }

    fn open(&self) -> Result<Connection, String> {
        fs::create_dir_all(&self.directory).map_err(|_| DATABASE_ERROR)?;
        let database = Connection::open(self.directory.join("credentials.sqlite3"))
            .map_err(|_| DATABASE_ERROR)?;
        database
            .execute_batch(
                "CREATE TABLE IF NOT EXISTS translation_api_keys (
                    provider TEXT PRIMARY KEY NOT NULL,
                    encrypted_key BLOB NOT NULL
                );",
            )
            .map_err(|_| DATABASE_ERROR)?;
        Ok(database)
    }

    pub fn load(&self, provider: &str) -> Result<Option<String>, String> {
        self.load_with_legacy(provider, read_legacy_key)
    }

    fn load_with_legacy(
        &self,
        provider: &str,
        read_legacy: impl Fn(&str) -> Result<Option<String>, String>,
    ) -> Result<Option<String>, String> {
        let Some(legacy_users) = legacy_users(provider) else {
            return Ok(None);
        };
        let database = self.open()?;
        if let Some(key) = load_key(&database, provider)? {
            return Ok(Some(key));
        }

        for user in legacy_users {
            if let Some(key) = read_legacy(user)? {
                let encrypted = protect(provider, key.trim().as_bytes())?;
                // Outra instância pode ter salvo uma chave nova durante a migração.
                database
                    .execute(
                        "INSERT INTO translation_api_keys (provider, encrypted_key) VALUES (?1, ?2)
                         ON CONFLICT(provider) DO NOTHING",
                        params![provider, encrypted],
                    )
                    .map_err(|_| DATABASE_ERROR)?;
                return load_key(&database, provider);
            }
        }
        Ok(None)
    }

    pub fn save(&self, provider: &str, key: &str) -> Result<(), String> {
        if legacy_users(provider).is_none() {
            return Err("O provedor selecionado não usa chave de API ou não é suportado.".into());
        }
        let key = key.trim();
        if key.is_empty() {
            return Err("Informe uma chave de API para salvá-la.".into());
        }
        let encrypted = protect(provider, key.as_bytes())?;
        self.open()?
            .execute(
                "INSERT INTO translation_api_keys (provider, encrypted_key) VALUES (?1, ?2)
                 ON CONFLICT(provider) DO UPDATE SET encrypted_key = excluded.encrypted_key",
                params![provider, encrypted],
            )
            .map_err(|_| DATABASE_ERROR)?;
        Ok(())
    }
}

fn legacy_users(provider: &str) -> Option<&'static [&'static str]> {
    match provider {
        "googlecloud" => Some(&["translation-api-key-googlecloud"]),
        "libretranslate" => Some(&["translation-api-key-libretranslate", "translation-api-key"]),
        _ => None,
    }
}

#[cfg(windows)]
fn read_legacy_key(user: &str) -> Result<Option<String>, String> {
    let error = "Não foi possível ler a chave antiga no Gerenciador de Credenciais do Windows.";
    let entry = keyring::Entry::new("EarthTranslate", user).map_err(|_| error)?;
    match entry.get_password() {
        Ok(key) if !key.trim().is_empty() => Ok(Some(key)),
        Ok(_) | Err(keyring::Error::NoEntry) => Ok(None),
        Err(_) => Err(error.into()),
    }
}

#[cfg(not(windows))]
fn read_legacy_key(_: &str) -> Result<Option<String>, String> {
    Ok(None)
}

fn load_key(database: &Connection, provider: &str) -> Result<Option<String>, String> {
    let encrypted: Option<Vec<u8>> = database
        .query_row(
            "SELECT encrypted_key FROM translation_api_keys WHERE provider = ?1",
            [provider],
            |row| row.get(0),
        )
        .optional()
        .map_err(|_| DATABASE_ERROR)?;
    encrypted.map(|key| unprotect(provider, &key)).transpose()
}

fn protect(provider: &str, key: &[u8]) -> Result<Vec<u8>, String> {
    dpapi(provider, key, true)
}

fn unprotect(provider: &str, key: &[u8]) -> Result<String, String> {
    let bytes = dpapi(provider, key, false)?;
    String::from_utf8(bytes).map_err(|_| "A chave de API salva tem formato inválido.".into())
}

#[cfg(windows)]
fn dpapi(provider: &str, bytes: &[u8], encrypt: bool) -> Result<Vec<u8>, String> {
    use std::{ptr, slice};
    use windows_sys::Win32::{
        Foundation::LocalFree,
        Security::Cryptography::{
            CryptProtectData, CryptUnprotectData, CRYPTPROTECT_UI_FORBIDDEN, CRYPT_INTEGER_BLOB,
        },
    };

    // Vincula o valor ao provedor e à conta do Windows, sem manter uma chave mestra no app.
    let context = format!("EarthTranslate:translation-api-key:{provider}");
    let input = CRYPT_INTEGER_BLOB {
        cbData: u32::try_from(bytes.len()).map_err(|_| "A chave de API é grande demais.")?,
        pbData: bytes.as_ptr().cast_mut(),
    };
    let entropy = CRYPT_INTEGER_BLOB {
        cbData: context.len() as u32,
        pbData: context.as_ptr().cast_mut(),
    };
    let mut output = CRYPT_INTEGER_BLOB::default();
    // As entradas permanecem válidas durante a chamada; o Windows aloca a saída.
    let success = unsafe {
        if encrypt {
            CryptProtectData(
                &input,
                ptr::null(),
                &entropy,
                ptr::null(),
                ptr::null(),
                CRYPTPROTECT_UI_FORBIDDEN,
                &mut output,
            )
        } else {
            CryptUnprotectData(
                &input,
                ptr::null_mut(),
                &entropy,
                ptr::null(),
                ptr::null(),
                CRYPTPROTECT_UI_FORBIDDEN,
                &mut output,
            )
        }
    };
    if success == 0 || output.pbData.is_null() {
        return Err(if encrypt {
            "O Windows não conseguiu criptografar a chave de API para este usuário."
        } else {
            "O Windows não conseguiu ler a chave de API salva. Cadastre a chave novamente."
        }
        .into());
    }
    // Em caso de sucesso, o Windows devolve um buffer de cbData bytes liberado por LocalFree.
    let result = unsafe {
        let data = slice::from_raw_parts(output.pbData, output.cbData as usize).to_vec();
        LocalFree(output.pbData.cast());
        data
    };
    Ok(result)
}

#[cfg(not(windows))]
fn dpapi(_: &str, _: &[u8], _: bool) -> Result<Vec<u8>, String> {
    Err("O armazenamento seguro de chaves de API requer Windows.".into())
}

#[cfg(all(test, windows))]
mod tests {
    use super::*;
    use tempfile::tempdir;

    #[test]
    fn persists_only_ciphertext_and_keeps_providers_separate_after_reopen() {
        let directory = tempdir().unwrap();
        let google_sample = "amostra de teste um";
        let libre_sample = "amostra de teste dois";
        let store = CredentialStore::new(directory.path().to_path_buf());
        store
            .save("googlecloud", &format!(" {google_sample} "))
            .unwrap();
        store.save("libretranslate", libre_sample).unwrap();
        drop(store);

        let reopened = CredentialStore::new(directory.path().to_path_buf());
        assert_eq!(
            reopened.load("googlecloud").unwrap().as_deref(),
            Some(google_sample)
        );
        assert_eq!(
            reopened.load("libretranslate").unwrap().as_deref(),
            Some(libre_sample)
        );
        reopened.save("googlecloud", "amostra substituta").unwrap();
        assert_eq!(
            reopened.load("googlecloud").unwrap().as_deref(),
            Some("amostra substituta")
        );
        assert_eq!(
            reopened.load("libretranslate").unwrap().as_deref(),
            Some(libre_sample)
        );
        assert_eq!(reopened.load("mymemory").unwrap(), None);
        let file = fs::read(directory.path().join("credentials.sqlite3")).unwrap();
        for sample in [google_sample, libre_sample, "amostra substituta"] {
            assert!(!file
                .windows(sample.len())
                .any(|bytes| bytes == sample.as_bytes()));
        }
    }

    #[test]
    fn imports_a_legacy_key_and_never_overwrites_a_concurrent_save() {
        let directory = tempdir().unwrap();
        let store = CredentialStore::new(directory.path().to_path_buf());

        let imported = store
            .load_with_legacy("libretranslate", |user| {
                Ok((user == "translation-api-key").then(|| "amostra antiga".to_string()))
            })
            .unwrap();
        assert_eq!(imported.as_deref(), Some("amostra antiga"));
        let local = store
            .load_with_legacy("libretranslate", |_| {
                panic!("A chave local tem prioridade.")
            })
            .unwrap();
        assert_eq!(local, imported);

        let saved = store
            .load_with_legacy("googlecloud", |user| {
                assert_eq!(user, "translation-api-key-googlecloud");
                store.save("googlecloud", "amostra nova").unwrap();
                Ok(Some("amostra anterior".into()))
            })
            .unwrap();
        assert_eq!(saved.as_deref(), Some("amostra nova"));
    }

    #[test]
    fn distinguishes_missing_keys_from_invalid_ciphertext_and_allows_replacement() {
        let directory = tempdir().unwrap();
        let store = CredentialStore::new(directory.path().to_path_buf());
        assert!(store
            .load_with_legacy("googlecloud", |_| Ok(None))
            .unwrap()
            .is_none());
        let database = store.open().unwrap();
        let wrong_provider = protect("libretranslate", b"amostra de outro provedor").unwrap();
        database
            .execute(
                "INSERT INTO translation_api_keys VALUES ('googlecloud', ?1)",
                [wrong_provider],
            )
            .unwrap();
        assert!(store
            .load_with_legacy("googlecloud", |_| panic!(
                "Não importar após erro de leitura."
            ))
            .is_err());
        store.save("googlecloud", "amostra corrigida").unwrap();
        assert_eq!(
            store.load("googlecloud").unwrap().as_deref(),
            Some("amostra corrigida")
        );
    }

    #[test]
    fn rejects_invalid_input_and_reports_storage_failure() {
        let directory = tempdir().unwrap();
        let store = CredentialStore::new(directory.path().to_path_buf());
        assert!(store.save("mymemory", "amostra").is_err());
        assert!(store.save("googlecloud", " ").is_err());
        assert!(!directory.path().join("credentials.sqlite3").exists());
        let blocked = directory.path().join("blocked");
        fs::write(&blocked, []).unwrap();
        let blocked = CredentialStore::new(blocked);
        assert_eq!(
            blocked.save("googlecloud", "amostra").unwrap_err(),
            DATABASE_ERROR
        );
        assert_eq!(blocked.load("googlecloud").unwrap_err(), DATABASE_ERROR);
    }
}
