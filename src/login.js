import './style.css';
import './login.css';
import { currentAccount, logout, requestLoginCode, verifyLoginCode } from './cloud.js';

const icons = import.meta.glob('/node_modules/lucide-static/icons/{sprout,mail,arrow-left}.svg', { eager: true, query: '?raw', import: 'default' });
const icon = name => icons[`/node_modules/lucide-static/icons/${name}.svg`] || '';
const root = document.querySelector('#login');
// Après connexion, on revient à l'arbre ouvert (uniquement une adresse de Rameau).
const back = (() => {
  const target = new URLSearchParams(location.search).get('retour') || '/';
  return target.startsWith('/') && !target.startsWith('//') ? target : '/';
})();
let email = '';

function shell(content) {
  root.innerHTML = `<div class="login-card">
    <a class="brand" href="/"><div class="brand-icon">${icon('sprout')}</div><span>Rameau<span class="brand-dot">.</span></span></a>
    ${content}
  </div>`;
}

function emailStep(message = '') {
  shell(`<h1>Connexion</h1>
    <p>Saisis ton adresse email : tu recevras un code à six chiffres pour te connecter. Pas de mot de passe. Un compte est créé à la première connexion.</p>
    <form id="email-form" novalidate>
      <label for="email">Adresse email</label>
      <input id="email" name="email" type="email" autocomplete="email" inputmode="email" required value="">
      <p class="login-error" role="alert"></p>
      <button class="import" type="submit">${icon('mail')} Recevoir un code</button>
    </form>
    <a class="login-back" href="/">${icon('arrow-left')} Continuer sans compte</a>`);
  const form = root.querySelector('#email-form');
  const input = form.elements.email;
  input.value = email;
  form.querySelector('.login-error').textContent = message;
  input.focus();
  form.addEventListener('submit', async event => {
    event.preventDefault();
    const button = form.querySelector('button');
    const error = form.querySelector('.login-error');
    email = input.value.trim();
    if (!email) return void (error.textContent = 'Saisis ton adresse email.');
    button.disabled = true;
    error.textContent = '';
    try {
      await requestLoginCode(email);
      codeStep();
    } catch (failure) {
      error.textContent = failure.message;
      button.disabled = false;
    }
  });
}

function codeStep() {
  shell(`<h1>Vérifie tes emails</h1>
    <p>Un code a été envoyé à <strong class="login-email"></strong>. Il est valable 10 minutes.</p>
    <form id="code-form" novalidate>
      <label for="code">Code de connexion</label>
      <input id="code" name="code" class="login-code" autocomplete="one-time-code" inputmode="numeric" pattern="[0-9]*" maxlength="6" required>
      <p class="login-error" role="alert"></p>
      <button class="import" type="submit">Se connecter</button>
    </form>
    <div class="login-links">
      <button type="button" class="link-button" id="other-email">${icon('arrow-left')} Changer d’adresse</button>
      <button type="button" class="link-button" id="resend">Renvoyer un code</button>
    </div>`);
  root.querySelector('.login-email').textContent = email;
  const form = root.querySelector('#code-form');
  const input = form.elements.code;
  const error = form.querySelector('.login-error');
  input.focus();
  const submit = async () => {
    const button = form.querySelector('button');
    if (button.disabled) return;
    button.disabled = true;
    error.textContent = '';
    try {
      await verifyLoginCode(email, input.value);
      location.assign(back);
    } catch (failure) {
      error.textContent = failure.message;
      button.disabled = false;
      input.select();
    }
  };
  input.addEventListener('input', () => {
    input.value = input.value.replace(/\D/g, '').slice(0, 6);
    if (input.value.length === 6) submit();
  });
  form.addEventListener('submit', event => {
    event.preventDefault();
    submit();
  });
  root.querySelector('#other-email').addEventListener('click', () => emailStep());
  root.querySelector('#resend').addEventListener('click', async event => {
    event.currentTarget.disabled = true;
    try {
      await requestLoginCode(email);
      error.textContent = 'Un nouveau code a été envoyé.';
    } catch (failure) {
      error.textContent = failure.message;
    }
    event.target.disabled = false;
  });
}

function signedIn(account) {
  shell(`<h1>Tu es connecté</h1>
    <p>Compte : <strong class="login-email"></strong></p>
    <div class="login-actions">
      <a class="import" href="${back}">Ouvrir mes arbres</a>
      <button type="button" class="secondary" id="logout">Se déconnecter</button>
    </div>`);
  root.querySelector('.login-email').textContent = account.email;
  root.querySelector('#logout').addEventListener('click', async () => {
    try { await logout(); } catch { /* The session is dropped either way on the next visit. */ }
    emailStep();
  });
}

const account = await currentAccount();
if (account) signedIn(account);
else emailStep();
