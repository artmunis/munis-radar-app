/* Separate web-only adapter. Shared root app.js is intentionally unchanged.
 * No credential or session storage, no service worker, no Telegram SDK. */
(() => {
  "use strict";
  window.RADAR_CONFIG = {...(window.RADAR_CONFIG || {}), browserLogin: true};
  const $ = id => document.getElementById(id);
  const form = $("browserLogin"), key = $("browserKey"), submit = $("browserSubmit");
  // The shared app handles button click; this preserves normal form/Enter/autofill behavior,
  // prevents native navigation, and does not send the key to the static hosting site.
  form.addEventListener("submit", event => {
    event.preventDefault();
    if (key.value && !submit.disabled) submit.click();
  });
  const status = $("authMessage");
  const browserCopy = () => {
    const value = status.textContent;
    let msg = value;
    if (value.includes("Сессия доступа завершена")) msg = "Сессия истекла. Введи приватный ключ снова. Монитор продолжает работать независимо.";
    else if (value.includes("Нет доступа") || value.includes("401")) msg = "Не удалось войти. Проверь ключ владельца или его настройку на сервере.";
    else if (value.includes("Вход через Telegram") || value.includes("Открой Radar через")) msg = "Войди по приватному ключу владельца.";
    if (msg !== value) status.textContent = msg;
  };
  const observer = new MutationObserver(browserCopy);
  observer.observe(status, {childList: true, characterData: true, subtree: true});
  browserCopy();
  const standalone = window.matchMedia?.("(display-mode: standalone)")?.matches || navigator.standalone === true;
  if (standalone) {
    document.documentElement.classList.add("standalone");
    $("webInstallStatus").textContent = "Radar уже открыт как отдельное приложение.";
    document.querySelector(".web-install-hint").hidden = true;
  }
})();
