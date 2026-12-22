// Fenêtres de connexion, d'inscription et de sécurité du compte.
// host: { icon(name), html(text), back() → adresse où revenir, changed() → la fenêtre a changé d'écran }
import { locale, t, tn } from './i18n.js';
import { reportError } from './error-report.js';
import { renderSVG } from 'uqr';
import {
  addPasskey, changePassword, disableTotp, emailCodeUrl, enableTotp, minPasswordLength, normalizeEmail, passkeysSupported,
  readSecurity, removePasskey, renewRecoveryCodes, sendSecondFactor, signIn, signInWithPasskey, signOutOthers, signUp, startTotp,
} from './account.js';

const authApps = t`Ente Auth, Google Authenticator, Microsoft Authenticator…`;

export function createAuth({ icon, html, back, changed }) {
  const dialog = document.createElement('dialog');
  dialog.id = 'auth-dialog';
  dialog.className = 'small-sheet auth-dialog';
  dialog.setAttribute('aria-labelledby', 'auth-title');
  const security = document.createElement('dialog');
  security.id = 'security-dialog';
  security.className = 'small-sheet auth-dialog security-dialog';
  security.setAttribute('aria-labelledby', 'security-title');
  document.body.append(dialog, security);

  let mode = 'signin';
  let email = '';
  let pendingToken = null;
  let busy = false;
  let afterSignup = false;
  // The page loads again, signed in. Assigning the current address would only follow its #.
  const finish = () => {
    const target = back();
    if (target === location.pathname + location.search + location.hash) location.reload();
    else location.replace(target);
  };

  const header = (title, id = 'auth-title', closer = 'data-close') => `<header class="editor-head"><div class="editor-heading"><h2 id="${id}">${title}</h2></div>
    <button class="icon-button" type="button" ${closer} aria-label="${t`Fermer`}">${icon('x')}</button></header>`;
  // A window is a fixed title over a body that scrolls.
  const fill = (where, head, body) => { where.innerHTML = `${head}<div class="sheet-body">${body}</div>`; };
  const passwordField = (name, label, autocomplete, hint = '') => `<label class="auth-field"><span>${label}</span>
    <span class="auth-password"><input name="${name}" type="password" autocomplete="${autocomplete}" required ${autocomplete === 'new-password' ? `minlength="${minPasswordLength}"` : ''} maxlength="200">
    <button type="button" class="auth-reveal" data-reveal aria-label="${t`Afficher le mot de passe`}" title="${t`Afficher le mot de passe`}">${icon('eye')}</button></span>
    ${hint ? `<small>${hint}</small>` : ''}</label>`;
  const emailField = () => `<label class="auth-field"><span>${t`Adresse email`}</span>
    <input name="email" type="email" autocomplete="username" required maxlength="254" value="${html(email)}" placeholder="${t`toi@exemple.fr`}"></label>`;
  const error = () => '<p class="auth-error" role="alert" hidden></p>';

  function render() {
    if (mode === 'code') {
      fill(dialog, header(t`Code de vérification`), `<p>${t`Ton compte est protégé par une double authentification. Ouvre ton application (${authApps}) et saisis le code à 6 chiffres affiché pour Rameau.`}</p>
        <form class="auth-form" data-form="code" novalidate>
          <label class="auth-field"><span data-code-label>${t`Code à 6 chiffres`}</span>
            <input name="code" class="auth-code" inputmode="numeric" autocomplete="one-time-code" maxlength="9" required placeholder="123 456"></label>
          ${error()}
          <button class="import auth-submit" type="submit">${icon('shield-check')} ${t`Valider`}</button>
        </form>
        <p class="auth-alt"><button type="button" class="link-button" data-recovery>${t`Téléphone perdu ? Utiliser un code de secours`}</button></p>`);
    } else if (mode === 'welcome') {
      fill(dialog, header(t`Bienvenue !`), `<p class="auth-lead">${icon('circle-check')} ${t`Ton compte est créé. Tes arbres seront enregistrés en ligne et te suivront sur tous tes appareils.`}</p>
        ${passkeysSupported() ? `<div class="auth-offer">
          <div>${icon('fingerprint')}<span><strong>${t`Se connecter sans mot de passe`}</strong> ${t`Avec Touch ID, Face ID ou le code de ton ordinateur, grâce à une passkey.`}</span></div>
          <button type="button" class="secondary" data-add-passkey>${t`Créer une passkey`}</button></div>` : ''}
        <div class="auth-offer">
          <div>${icon('mail-check')}<span><strong>${t`Voir les arbres qu’on partage avec toi`}</strong> ${t`Confirme ton adresse une fois avec un code reçu par email.`}</span></div>
          <a class="secondary" href="${html(emailCodeUrl(back()))}">${t`Confirmer`}</a></div>
        ${error()}
        <div class="auth-actions"><button type="button" class="import" data-finish>${t`C’est parti`}</button></div>`);
    } else {
      const signup = mode === 'signup';
      fill(dialog, header(signup ? t`Créer un compte` : t`Se connecter`), `<div class="mode-switch" role="group" aria-label="${t`Compte`}">
          <button type="button" aria-pressed="${!signup}" data-mode="signin">${t`J’ai un compte`}</button>
          <button type="button" aria-pressed="${signup}" data-mode="signup">${t`Je suis nouveau`}</button>
        </div>
        <form class="auth-form" data-form="${mode}" novalidate>
          ${emailField()}
          ${signup ? passwordField('password', t`Choisis un mot de passe`, 'new-password', t`${minPasswordLength} caractères au moins. Une petite phrase est facile à retenir.`)
            : passwordField('password', t`Mot de passe`, 'current-password')}
          ${error()}
          <button class="import auth-submit" type="submit">${signup ? t`${icon('user-plus')} Créer mon compte` : t`${icon('log-in')} Se connecter`}</button>
        </form>
        ${!signup && passkeysSupported() ? `<div class="auth-or"><span>${t`ou`}</span></div>
          <button type="button" class="secondary auth-passkey" data-passkey>${icon('fingerprint')} ${t`Avec une passkey (Touch ID, Face ID…)`}</button>` : ''}
        <p class="auth-alt">${signup
          ? t`Tes arbres sont enregistrés en ligne. Tu peux les partager avec ta famille.`
          : `<a href="${html(emailCodeUrl(back()))}" data-email-code>${t`Mot de passe oublié ? Recevoir un code par email`}</a>`}</p>`);
    }
  }

  function showError(where, message, action) {
    const line = where.querySelector('.auth-error');
    if (!line) return;
    line.innerHTML = `${icon('circle-alert')}<span>${html(message)}${action ? ` <a href="${html(action.href)}">${html(action.label)}</a>` : ''}</span>`;
    line.hidden = false;
  }

  async function run(where, button, action) {
    if (busy) return;
    busy = true;
    const label = button?.innerHTML;
    if (button) {
      button.disabled = true;
      button.classList.add('is-busy');
    }
    where.querySelector('.auth-error')?.setAttribute('hidden', '');
    try {
      await action();
    } catch (failure) {
      reportError(failure, 'account');
      if (failure.reason === 'cancelled') return;
      const claim = failure.reason === 'claim' ? { href: emailCodeUrl(back()), label: t`Recevoir un code` } : null;
      if (failure.reason === 'exists') {
        mode = 'signin';
        render();
        changed();
        showError(dialog, failure.message);
        dialog.querySelector('input[name="password"]')?.focus();
        return;
      }
      if (failure.reason === 'expired') {
        mode = 'signin';
        render();
      }
      showError(where, failure.message, claim);
    } finally {
      busy = false;
      if (button?.isConnected) {
        button.disabled = false;
        button.classList.remove('is-busy');
        button.innerHTML = label;
      }
    }
  }

  dialog.addEventListener('click', event => {
    const target = event.target.closest('button, a');
    if (!target) return;
    if (target.hasAttribute('data-close')) dialog.close();
    if (target.dataset.mode) {
      email = dialog.querySelector('input[name="email"]')?.value ?? email;
      mode = target.dataset.mode;
      render();
      changed();
      dialog.querySelector(email ? 'input[name="password"]' : 'input[name="email"]')?.focus();
    }
    if (target.hasAttribute('data-reveal')) reveal(target);
    if (target.hasAttribute('data-recovery')) {
      const input = dialog.querySelector('input[name="code"]');
      input.inputMode = 'text';
      input.placeholder = 'abcd-efgh';
      input.value = '';
      dialog.querySelector('[data-code-label]').textContent = t`Code de secours`;
      target.parentElement.hidden = true;
      input.focus();
    }
    if (target.hasAttribute('data-passkey')) run(dialog, target, async () => {
      await signInWithPasskey();
      finish();
    });
    if (target.hasAttribute('data-add-passkey')) run(dialog, target, async () => {
      await addPasskey();
      target.closest('.auth-offer').innerHTML = `<div>${icon('circle-check')}<span><strong>${t`Passkey créée`}</strong> ${t`La prochaine fois, choisis « Avec une passkey ».`}</span></div>`;
    });
    if (target.hasAttribute('data-finish')) finish();
  });

  dialog.addEventListener('close', () => {
    if (afterSignup) finish();
  });

  dialog.addEventListener('submit', event => {
    event.preventDefault();
    const form = event.target;
    const button = form.querySelector('[type="submit"]');
    const fields = form.elements;
    if (form.dataset.form === 'code') {
      const code = fields.code.value.trim();
      if (!code) return showError(form, t`Saisis le code.`);
      return run(form, button, async () => {
        await sendSecondFactor(pendingToken, code);
        finish();
      });
    }
    email = normalizeEmail(fields.email.value);
    const password = fields.password.value;
    if (!fields.email.checkValidity() || !email) return showError(form, t`Saisis une adresse email valide.`);
    if (!password) return showError(form, t`Saisis ton mot de passe.`);
    if (form.dataset.form === 'signup') {
      if (password.length < minPasswordLength) return showError(form, t`Le mot de passe doit faire ${minPasswordLength} caractères au moins.`);
      return run(form, button, async () => {
        button.textContent = t`Création du compte…`;
        await signUp(email, password);
        afterSignup = true;
        mode = 'welcome';
        render();
      });
    }
    return run(form, button, async () => {
      button.textContent = t`Connexion…`;
      const result = await signIn(email, password);
      if (result.mfa) {
        pendingToken = result.mfa;
        mode = 'code';
        render();
        dialog.querySelector('input[name="code"]').focus();
        return;
      }
      finish();
    });
  });

  function reveal(button) {
    const input = button.parentElement.querySelector('input');
    const shown = input.type === 'text';
    input.type = shown ? 'password' : 'text';
    button.innerHTML = icon(shown ? 'eye' : 'eye-off');
    button.setAttribute('aria-label', shown ? t`Afficher le mot de passe` : t`Masquer le mot de passe`);
    button.title = button.getAttribute('aria-label');
  }

  function open(nextMode = 'signin', token = null) {
    mode = nextMode;
    pendingToken = token;
    render();
    if (!dialog.open) dialog.showModal();
    dialog.querySelector(nextMode === 'code' ? 'input[name="code"]' : 'input[name="email"]')?.focus();
  }

  // --- Sécurité du compte -----------------------------------------------------

  let state = null;
  let notice = null;
  let totpSetup = null;
  let recoveryCodes = null;
  let editingPassword = false;

  const section = (symbol, title, body) => `<section class="security-section"><h3>${icon(symbol)} ${title}</h3>${body}</section>`;
  const dateText = time => new Date(time).toLocaleDateString(locale, { day: 'numeric', month: 'long', year: 'numeric' });

  function renderSecurity() {
    if (!state) {
      fill(security, header(t`Sécurité du compte`, 'security-title'), `<p>${t`Chargement…`}</p>${error()}`);
      return;
    }
    const noticeLine = notice ? `<p class="tool-notice ${notice.error ? 'is-error' : ''}" role="status">${html(notice.text)}</p>` : '';
    if (recoveryCodes) {
      fill(security, header(t`Codes de secours`, 'security-title', 'data-codes-done'), `<p class="auth-lead">${icon('key-round')} ${t`Garde ces codes en lieu sûr, par exemple imprimés ou dans ton gestionnaire de mots de passe. Chacun remplace une fois le code de ton application, si tu perds ton téléphone.`}</p>
        <ol class="recovery-codes">${recoveryCodes.map(code => `<li><code>${html(code)}</code></li>`).join('')}</ol>
        <div class="auth-actions">
          <button type="button" class="secondary" data-copy-codes>${icon('copy')} ${t`Copier`}</button>
          <button type="button" class="secondary" data-download-codes>${icon('download')} ${t`Télécharger`}</button>
          <button type="button" class="import" data-codes-done>${t`C’est noté`}</button>
        </div>`);
      return;
    }
    if (totpSetup) {
      fill(security, header(t`Double authentification`, 'security-title', 'data-cancel-totp'), `<ol class="totp-steps">
          <li>${t`Installe une application de codes si tu n’en as pas : ${authApps}`}</li>
          <li>${t`Dans l’application, ajoute un compte et scanne ce QR code.`}
            <div class="totp-qr">${renderSVG(totpSetup.uri, { border: 1 })}</div>
            <small>${t`Pas de caméra ? Saisis cette clé :`} <code class="totp-secret">${html(totpSetup.secret.match(/.{1,4}/g).join(' '))}</code></small></li>
          <li>${t`Saisis le code à 6 chiffres affiché par l’application.`}</li>
        </ol>
        <form class="auth-form" data-form="totp-enable" novalidate>
          <input name="code" class="auth-code" inputmode="numeric" autocomplete="one-time-code" maxlength="7" required placeholder="123 456" aria-label="${t`Code à 6 chiffres`}">
          ${error()}
          <div class="auth-actions"><button type="button" class="secondary" data-cancel-totp>${t`Annuler`}</button><button type="submit" class="import">${t`Activer`}</button></div>
        </form>`);
      return;
    }
    const passkeys = state.passkeys.map(key => `<li><span><strong>${html(key.name)}</strong>
        <small>${t`Ajoutée le ${dateText(key.createdAt)}`}${key.usedAt ? ` · ${t`utilisée le ${dateText(key.usedAt)}`}` : ''}</small></span>
        <button type="button" class="secondary" data-remove-passkey="${html(key.id)}">${t`Retirer`}</button></li>`).join('');
    const needsCurrent = state.password && !state.resetAllowed;
    fill(security, header(t`Sécurité du compte`, 'security-title'), `${noticeLine}
      ${section(state.verified ? 'badge-check' : 'mail', t`Adresse email`, `<p class="security-email"><strong>${html(state.email)}</strong>
        ${state.verified ? `<span class="security-ok">${t`Confirmée`}</span>` : `<span class="security-warn">${t`Pas encore confirmée`}</span>`}</p>
        ${state.verified ? '' : `<p>${t`Confirme-la avec un code reçu par email pour voir les arbres que ta famille partage avec toi.`}</p>
          <a class="secondary" href="${html(emailCodeUrl(back()))}">${icon('mail-check')} ${t`Recevoir un code`}</a>`}`)}
      ${section('lock-keyhole', t`Mot de passe`, needsCurrent && !editingPassword
        ? `<p>${t`Tu te connectes avec ton adresse et ton mot de passe.`}</p><button type="button" class="secondary" data-edit-password>${icon('pencil')} ${t`Changer le mot de passe`}</button>`
        : `<form class="auth-form" data-form="password" novalidate>
        <input type="email" name="email" autocomplete="username" value="${html(state.email)}" hidden>
        ${needsCurrent ? passwordField('current', t`Mot de passe actuel`, 'current-password') : ''}
        ${passwordField('password', state.password ? t`Nouveau mot de passe` : t`Choisis un mot de passe`, 'new-password', t`${minPasswordLength} caractères au moins.`)}
        ${error()}
        <button type="submit" class="import">${state.password ? t`Changer le mot de passe` : t`Enregistrer le mot de passe`}</button></form>`)}
      ${passkeysSupported() || passkeys ? section('fingerprint', t`Passkeys`, `<p>${t`Connecte-toi d’un geste, avec Touch ID, Face ID ou le code de ton appareil. Rien à retenir, et impossible à voler par un faux site.`}</p>
        ${passkeys ? `<ul class="share-list">${passkeys}</ul>` : ''}
        ${passkeysSupported() ? `<button type="button" class="secondary" data-security-add-passkey>${icon('plus')} ${t`Ajouter une passkey sur cet appareil`}</button>` : ''}`) : ''}
      ${section('shield-check', t`Double authentification`, state.totp
        ? `<p><span class="security-ok">${t`Activée`}</span> ${t`Un code de ton application est demandé après le mot de passe.`} ${tn(state.recoveryLeft, 'Il te reste {n} code de secours.', 'Il te reste {n} codes de secours.')}</p>
          <form class="auth-form security-inline" data-form="totp-manage" novalidate>
            <input name="code" class="auth-code" autocomplete="one-time-code" maxlength="9" placeholder="${t`Code actuel`}" aria-label="${t`Code de l’application ou code de secours`}">
            <button type="submit" class="secondary" name="action" value="recovery">${t`Nouveaux codes de secours`}</button>
            <button type="submit" class="danger" name="action" value="disable">${t`Désactiver`}</button>
            ${error()}
          </form>`
        : `<p>${t`Après le mot de passe, un code à 6 chiffres affiché par une application (${authApps}) est demandé. Même avec ton mot de passe, personne n’entre sans ton téléphone.`}</p>
          <button type="button" class="secondary" data-start-totp>${icon('smartphone')} ${t`Activer`}</button>`)}
      ${state.otherSessions ? section('monitor-smartphone', t`Appareils`, `<p>${tn(state.otherSessions, 'Ton compte est ouvert sur {n} autre appareil.', 'Ton compte est ouvert sur {n} autres appareils.')} ${t`Chaque appareil reste connecté un mois après sa dernière visite.`}</p>
        <button type="button" class="secondary" data-sign-out-others>${icon('log-out')} ${t`Déconnecter les autres appareils`}</button>`) : ''}
      ${error()}`);
  }

  async function refresh(action) {
    try {
      state = await action();
    } catch (failure) {
      reportError(failure, 'account');
      if (failure.reason === 'cancelled') return;
      notice = { text: failure.message, error: true };
    }
    renderSecurity();
  }

  security.addEventListener('click', event => {
    const target = event.target.closest('button, a');
    if (!target) return;
    if (target.hasAttribute('data-close')) security.close();
    if (target.hasAttribute('data-reveal')) reveal(target);
    if (target.hasAttribute('data-edit-password')) {
      editingPassword = true;
      renderSecurity();
      security.querySelector('input[name="current"]')?.focus();
    }
    if (target.hasAttribute('data-cancel-totp')) {
      totpSetup = null;
      renderSecurity();
    }
    if (target.hasAttribute('data-codes-done')) {
      recoveryCodes = null;
      refresh(readSecurity);
    }
    if (target.hasAttribute('data-copy-codes')) {
      navigator.clipboard?.writeText(recoveryCodes.join('\n')).then(() => { target.innerHTML = t`${icon('check')} Copiés`; }, () => {});
    }
    if (target.hasAttribute('data-download-codes')) {
      const text = t`Codes de secours Rameau pour ${state.email}\nChaque code sert une fois.\n\n${recoveryCodes.join('\n')}\n`;
      const link = document.createElement('a');
      link.href = URL.createObjectURL(new Blob([text], { type: 'text/plain;charset=utf-8' }));
      link.download = t`rameau-codes-de-secours.txt`;
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 1000);
    }
    if (target.hasAttribute('data-security-add-passkey')) {
      notice = null;
      run(security, target, async () => {
        state = await addPasskey();
        notice = { text: t`Passkey ajoutée. La prochaine fois, choisis « Avec une passkey ».` };
        renderSecurity();
      });
    }
    if (target.dataset.removePasskey) {
      notice = { text: t`Passkey retirée de ton compte. Tu peux aussi l’effacer des réglages de ton appareil.` };
      refresh(() => removePasskey(target.dataset.removePasskey));
    }
    if (target.hasAttribute('data-start-totp')) run(security, target, async () => {
      totpSetup = await startTotp();
      renderSecurity();
      security.querySelector('input[name="code"]').focus();
    });
    if (target.hasAttribute('data-sign-out-others')) {
      notice = { text: t`Les autres appareils sont déconnectés.` };
      refresh(signOutOthers);
    }
  });

  security.addEventListener('submit', event => {
    event.preventDefault();
    const form = event.target;
    const fields = form.elements;
    const button = event.submitter ?? form.querySelector('[type="submit"]');
    notice = null;
    if (form.dataset.form === 'password') {
      const password = fields.password.value;
      if (password.length < minPasswordLength) return showError(form, t`Le mot de passe doit faire ${minPasswordLength} caractères au moins.`);
      if (fields.current && !fields.current.value) return showError(form, t`Indique ton mot de passe actuel.`);
      return run(form, button, async () => {
        button.textContent = t`Enregistrement…`;
        state = await changePassword(state.email, password, fields.current?.value);
        editingPassword = false;
        notice = { text: t`Mot de passe enregistré. Tes autres appareils sont déconnectés.` };
        renderSecurity();
      });
    }
    const code = fields.code.value.trim();
    if (!code) return showError(form, t`Saisis le code affiché par ton application.`);
    if (form.dataset.form === 'totp-enable') return run(form, button, async () => {
      recoveryCodes = (await enableTotp(code)).codes;
      totpSetup = null;
      notice = { text: t`Double authentification activée.` };
      renderSecurity();
    });
    if (button.value === 'recovery') return run(form, button, async () => {
      recoveryCodes = (await renewRecoveryCodes(code)).codes;
      renderSecurity();
    });
    return run(form, button, async () => {
      state = await disableTotp(code);
      notice = { text: t`Double authentification désactivée.` };
      renderSecurity();
    });
  });

  security.addEventListener('close', () => {
    editingPassword = false;
    totpSetup = null;
    recoveryCodes = null;
  });

  async function openSecurity(message = null) {
    notice = message;
    state = null;
    renderSecurity();
    if (!security.open) security.showModal();
    await refresh(readSecurity);
    if (state && (!state.password || state.resetAllowed)) security.querySelector('input[name="password"]')?.focus();
  }

  /**
   * Steps reached through a link (?compte=…), such as coming back from the email code.
   * Takes the step out of the address, and returns what to run once the page is in place.
   */
  function readReturn() {
    const params = new URLSearchParams(location.search);
    const step = params.get('compte');
    if (!step) return null;
    params.delete('compte');
    const query = params.toString();
    history.replaceState(history.state, '', location.pathname + (query ? `?${query}` : '') + location.hash);
    const steps = {
      connexion: () => open('signin'),
      inscription: () => open('signup'),
      code: () => open('code'),
      'mot-de-passe': () => openSecurity({ text: t`Adresse confirmée. Choisis un mot de passe : la prochaine fois, tu te connecteras sans code.` }),
      'nouveau-mot-de-passe': () => openSecurity({ text: t`Tu es connecté. Si tu as oublié ton mot de passe, choisis-en un nouveau ci-dessous.` }),
      'adresse-confirmee': () => openSecurity({ text: t`Adresse confirmée. Les arbres partagés avec toi sont dans le menu des arbres.` }),
      'autre-adresse': () => openSecurity({ text: t`Le code reçu correspond à une autre adresse que celle de ton compte. Rien n’a changé.`, error: true }),
    };
    return Object.hasOwn(steps, step) ? steps[step] : null;
  }

  return { dialog, security, open, openSecurity, readReturn, signingUp: () => mode === 'signup' };
}
