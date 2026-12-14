(function () {
  "use strict";
  var splash = document.getElementById("startup-splash");
  var root = document.getElementById("root");
  var message = document.getElementById("startup-message");
  var retry = document.getElementById("startup-retry");
  if (!splash || !root || !message || !retry) return;
  var finished = false;

  // Mesmo tema salvo, sem esperar pelo bundle principal e sem depender de rede.
  try {
    var settings = JSON.parse(window.localStorage.getItem("earthtranslate.settings") || "{}");
    var themes = ["earth", "dracula", "nord", "monokai", "one-dark", "solarized-dark"];
    if (settings && themes.indexOf(settings.theme) >= 0) {
      splash.setAttribute("data-theme", settings.theme);
    }
  } catch (_) {
    // Preferências inacessíveis ou inválidas: manter o visual padrão.
  }

  function showFailure(text) {
    if (finished) return;
    message.textContent = text;
    retry.hidden = false;
    splash.setAttribute("aria-busy", "false");
    splash.classList.add("startup-failed");
  }

  function handleError() {
    showFailure("Não foi possível iniciar a interface. Tente novamente.");
  }

  function finish() {
    if (finished) return;
    finished = true;
    window.clearTimeout(watchdog);
    window.removeEventListener("error", handleError, true);
    window.removeEventListener("unhandledrejection", handleError);
    window.removeEventListener("earthtranslate:ui-ready", finish);
    root.removeAttribute("inert");
    root.removeAttribute("aria-hidden");
    splash.setAttribute("aria-hidden", "true");
    splash.setAttribute("aria-busy", "false");
    splash.classList.add("is-ready");
    window.setTimeout(function () { splash.remove(); }, 180);
  }

  retry.addEventListener("click", function () { window.location.reload(); });
  window.addEventListener("error", handleError, true);
  window.addEventListener("unhandledrejection", handleError);
  window.addEventListener("earthtranslate:ui-ready", finish);
  var watchdog = window.setTimeout(function () {
    showFailure("A inicialização está demorando mais que o esperado. Você pode tentar novamente.");
  }, 15000);
})();
