const KEYRING_SERVICE: &str = "com.earthtranslate.desktop";
const KEYRING_ERROR: &str = "Não foi possível acessar o cofre de chaves do sistema. Verifique se ele está disponível e desbloqueado.";

#[derive(Clone)]
pub struct CredentialStore;

impl CredentialStore {
    pub fn load(&self, provider: &str) -> Result<Option<String>, String> {
        let Some(account) = provider_account(provider) else {
            return Ok(None);
        };
        match entry(account)?.get_password() {
            Ok(key) if !key.trim().is_empty() => Ok(Some(key)),
            Ok(_) | Err(keyring::Error::NoEntry) => Ok(None),
            Err(_) => Err(KEYRING_ERROR.into()),
        }
    }

    pub fn save(&self, provider: &str, key: &str) -> Result<(), String> {
        let account = provider_account(provider)
            .ok_or("O provedor selecionado não usa chave de API ou não é suportado.")?;
        let key = key.trim();
        if key.is_empty() {
            return Err("Informe uma chave de API para salvá-la.".into());
        }
        entry(account)?.set_password(key).map_err(|_| KEYRING_ERROR.into())
    }
}

fn provider_account(provider: &str) -> Option<&'static str> {
    match provider {
        "googlecloud" => Some("translation-api-key-googlecloud"),
        "libretranslate" => Some("translation-api-key-libretranslate"),
        _ => None,
    }
}

fn entry(account: &str) -> Result<keyring::Entry, String> {
    keyring::Entry::new(KEYRING_SERVICE, account).map_err(|_| KEYRING_ERROR.into())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn providers_use_separate_accounts_and_invalid_inputs_do_not_access_the_keyring() {
        assert_ne!(provider_account("libretranslate"), provider_account("googlecloud"));
        assert_eq!(CredentialStore.load("mymemory"), Ok(None));
        assert!(CredentialStore.save("mymemory", "amostra").is_err());
        assert!(CredentialStore.save("googlecloud", " ").is_err());
    }
}
