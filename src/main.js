import { language, languages, listText, locale, t, tn } from './i18n.js';
import { browserLanguage, saveLanguage, savedLanguage } from './language.js';
import { demo } from './demo.js';
import { branchNeighbors, initialBranch, visibleBranch } from './branch.js';
import { associationRole, buildProject, formatGedcomDate, formatPlace, gedcomFieldLabel, isClockTime, isDisproven, nameKey, namedRoles, parseGedcom, readableCode } from './gedcom.js';
import { exportCsv } from './csv-export.js';
import { hasConfidential, shareableCopy } from './share-export.js';
import { ancestorLives } from './ancestor-lives.js';
import { cardDetailZoom, cardWidth, layoutTree, paintTree } from './tree.js';
import { emptyTree, exportGedcom } from './person-editor.js';
import { dateInputText } from './person-form.js';
import { createPersonEditor } from './person-editor-view.js';
import { eventChildren, eventLabel, familyEventLabel, hasContent, visibleEvents } from './events.js';
import { profileSections } from './profile-sections.js';
import { familyOverview, planLink } from './kinship.js';
import { relativePrefill, saveEditedPerson } from './family-draft.js';
import { deleteLocalTree, listLocalTrees, loadLocalTree, renameLocalTree, saveLocalTree } from './local-trees.js';
import { ConflictError, addCloudRelative, createCloudTree, currentAccount, deleteCloudTree, downloadFile, extractAct, forgetAccount, grantPerson, isCloudId, listCloudChanges, listCloudTrees, listShares, loadCloudChange, loadCloudTree, removeFile, renameCloudTree, revokePerson, saveCloudTree, searchDeaths, shareTree, signInUrl, transcribeAct, unshareTree, uploadFile } from './cloud.js';
import { createActReader } from './act-view.js';
import { createAuth } from './auth-view.js';
import { emailCodeUrl, signOutAccount } from './account.js';
import { addMedia, mediaFolder, mediaItems, portraitChoices, portraitOf, storedName, storedNames } from './media.js';
import { deleteFile, forgetTree, readFile, writeFile } from './media-store.js';
import { at as homeMapYear, homeMarkup } from './home.js';
import { createHomeMap } from './home-map.js';
import { neighbour, shortcutFor, shortcutHelp } from './shortcuts.js';
import { setMarkup } from './markup.js';
import { createMedia } from './media-view.js';
import { createPortrait } from './portrait-view.js';
import { createMenu } from './menu.js';
import { appInstalled, installHint, onInstallChange, promptInstall, startServiceWorker } from './install.js';
import { writeZip } from './zip.js';
import { describeChange, diffRecords, revertChange } from './history.js';
import { addLocalChange, listLocalChanges, loadLocalChange } from './local-history.js';
import { createMergeDialog } from './merge-view.js';
import { createImportDialog, issuesMarkup } from './import-view.js';
import { filesToStore } from './tree-import.js';
import { createTools } from './tools-view.js';
import { settleAddress } from './move.js';
import { takeFile } from './handoff.js';
import { createNavigation } from './navigation.js';
import { draftTree, exampleTree, formatRoute } from './router.js';
import { findRelationship } from './relationship.js';
import { ancestorFan, ancestorTree, fanLimit } from './ancestor-chart.js';
import { ancestorSlots, formatNumber, sosaNumbers } from './sosa.js';
import { createPrinting } from './print-view.js';
import { timelineMarkup } from './timeline-view.js';
import { bindTouchNavigation } from './touch-navigation.js';
import { reportError } from './error-report.js';
import { searchLinks, searchSites, searchable } from './online-search.js';
import { completeFromSoldier } from './soldiers.js';
import { paperDate, paperUrl, pressSearch, searchPress } from './press.js';
import { canFindDeath, completeFromDeath, deathQuery, readDeaths } from './deaths.js';
import { news, newsRead, unreadNews } from './news.js';
import { matchRanges, searchPeople, searchTerms } from './person-search.js';
import { attachEditorSuggestions, buildSuggestionIndex, searchSuggestions } from './editor-suggestions.js';

const icons = import.meta.glob('/node_modules/lucide-static/icons/{languages,sprout,check,search,settings-2,network,file-text,upload,locate-fixed,download,pencil,user-plus,minus,plus,maximize,minimize,chart-no-axes-gantt,x,chevron-down,chevron-right,unlink,trash-2,user,calendar,briefcase,heart,sticky-note,database,share-2,circle-user-round,log-in,log-out,cloud,eye,hard-drive,monitor-smartphone,users,wifi-off,mail,file-up,cake,gem,flower-2,baby,waypoints,list-checks,history,wrench,arrow-left-right,chevron-left,image,star,file-archive,file-spreadsheet,monitor-down,circle-alert,circle-check,triangle-alert,printer,git-fork,fan,list,list-ordered,list-tree,chart-no-axes-column,arrow-left,arrow-up-down,merge,link,undo-2,redo-2,scan-text,arrow-right,keyboard,key-round,fingerprint,shield-check,smartphone,eye-off,copy,lock-keyhole,mail-check,badge-check,crop,camera,image-plus,external-link,sparkles}.svg', { eager: true, query: '?raw', import: 'default' });
const icon = name => icons[`/node_modules/lucide-static/icons/${name}.svg`] || '';
const html = value => String(value ?? '').replace(/[&<>"']/g, char =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
const normalize = text => text.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLocaleLowerCase('fr');
const peopleCount = count => tn(count, '{n} personne', '{n} personnes');
const mayComplete = count => tn(count, 'tu peux compléter {n} fiche', 'tu peux compléter {n} fiches');
const fields = {
  dates: [t`Années de vie`, p => p.birth && p.death ? `${p.birth} – ${p.death}` : p.birth ? ({ M: t`Né en ${p.birth}`, F: t`Née en ${p.birth}` })[p.sex] ?? t`Né(e) en ${p.birth}` : p.death ? t`Décès en ${p.death}` : ''],
  place: [t`Lieu de naissance`, p => p.place],
  job: [t`Profession`, p => p.job],
  residence: [t`Résidence`, p => p.residence],
  sex: [t`Sexe`, p => ({ M: t`Masculin`, F: t`Féminin`, X: t`Autre`, U: t`Inconnu` })[p.sex] || p.sex],
};
const defaultFields = ['dates'];
const preferenceKeys = {
  fields: 'rameau-fields',
  legacyFields: 'geneal-fields',
  legacySidebar: 'rameau-sidebar-collapsed',
  ancestorChart: 'rameau-ancestor-chart',
  onlineSearch: 'rameau-online-search',
};
let preferences = [...defaultFields];
try {
  const saved = JSON.parse(localStorage.getItem(preferenceKeys.fields) ?? localStorage.getItem(preferenceKeys.legacyFields));
  if (Array.isArray(saved)) preferences = saved.filter(field => Object.hasOwn(fields, field));
} catch { /* Local storage may be unavailable. */ }
/** The sites offered on each profile; none until the visitor chooses. */
let onlineSites = [];
try {
  const saved = JSON.parse(localStorage.getItem(preferenceKeys.onlineSearch));
  if (Array.isArray(saved)) onlineSites = saved.filter(site => Object.hasOwn(searchSites, site));
} catch { /* Local storage may be unavailable. */ }

document.querySelector('#app').innerHTML = `
  <header class="topbar">
    <a class="brand" href="/bienvenue" title="${t`Accueil`}"><span class="brand-icon">${icon('sprout')}</span><span>Rameau<span class="brand-dot">.</span></span></a>
    <div class="tree-switcher">
      <button id="tree-button" class="tree-button" type="button" aria-haspopup="menu" aria-expanded="false" aria-controls="tree-menu" title="${t`Changer d’arbre, partager, importer ou exporter`}">
        ${icon('file-text')}<span class="tree-button-text"><span id="filename"></span><small id="tree-status"></small></span>${icon('chevron-down')}
      </button>
      <div id="tree-menu" class="menu" role="menu" aria-label="${t`Arbres et fichiers`}" hidden></div>
    </div>
    <div class="search-wrap"><label class="search">${icon('search')}<input id="search" type="search" aria-label="${t`Rechercher par nom ou prénom`}" role="combobox" aria-autocomplete="list" aria-expanded="false" aria-controls="results" placeholder="${t`Rechercher un nom, un prénom…`}" autocomplete="off"><kbd>/</kbd></label><div id="results" hidden></div></div>
    <input id="file" type="file" accept=".ged,.gedcom,.zip,.gdz,text/plain,application/zip" hidden>
    <input id="act-file" type="file" accept="image/*,application/pdf" multiple hidden>
    <input id="media-file" type="file" accept="image/*,application/pdf" multiple hidden>
    <nav class="topbar-actions" aria-label="${t`Outils, ajout et compte`}">
      <button id="tools" class="quiet" type="button">${icon('wrench')} <span>${t`Outils`}</span><b id="tools-badge" hidden></b></button>
      <button id="new-person" class="import" type="button" aria-label="${t`Ajouter une personne`}" title="${t`Ajouter une personne`}">${icon('user-plus')} <span>${t`Ajouter`}</span></button>
      <a id="sign-in" class="secondary" href="/api/auth/login">${t`Se connecter`}</a>
      <div class="account-switcher">
        <button id="account" type="button" aria-haspopup="menu" aria-expanded="false" aria-controls="account-menu"></button>
        <div id="account-menu" class="menu" role="menu" aria-label="${t`Compte et réglages`}" hidden></div>
      </div>
    </nav>
  </header>
    <main>
      <div class="tree-header">
        <div class="active-person">
          <h1><button id="open-active" type="button" title="${t`Ouvrir la fiche`}"><span id="active-name"></span></button></h1>
          <button id="edit-active" class="icon-button" type="button" title="${t`Modifier la fiche`}">${icon('pencil')}</button>
          <p id="active-details"></p>
        </div>
        <div class="view-switch" role="group" aria-label="${t`Vue de l’arbre`}">
          <button id="branch-view" type="button" aria-pressed="true">${t`Proches`}</button>
          <button id="ancestor-view" type="button" aria-pressed="false">${t`Ancêtres`}</button>
          <button id="full-view" type="button" aria-pressed="false">${t`Tout l’arbre`}</button>
        </div>
      </div>
      <p id="file-status" role="status"></p>
      <div id="import-notice" role="status" hidden></div>
      <div id="act-strip" hidden></div>
      <div class="viewport" id="viewport" aria-label="${t`Arbre généalogique interactif`}">
        <canvas aria-hidden="true"></canvas>
        <div class="cards"></div>
        <div class="chart" hidden></div>
        <p class="chart-empty" hidden><span></span><button id="chart-add" class="import" type="button">${t`Ajouter un parent`}</button></p>
        <div class="ancestor-bar" role="group" aria-label="${t`Vue des ancêtres`}" hidden>
          <div class="view-switch">
            <button id="chart-tree" type="button">${icon('git-fork')} ${t`Arbre`}</button>
            <button id="chart-fan" type="button">${icon('fan')} ${t`Éventail`}</button>
            <button id="chart-lives" type="button">${icon('chart-no-axes-gantt')} ${t`Frise|ancêtres`}</button>
          </div>
          <div class="generation-stepper">
            <button id="fewer-generations" type="button" aria-label="${t`Moins de générations`}" title="${t`Moins de générations`}">${icon('minus')}</button>
            <span id="generation-count" aria-live="polite"></span>
            <button id="more-generations" type="button" aria-label="${t`Plus de générations`}" title="${t`Plus de générations`}">${icon('plus')}</button>
          </div>
          <button id="sosa-root" type="button"></button>
        </div>
        <div class="fullscreen-search" hidden></div>
        <div class="legend"><span><i></i> ${t`Filiation`}</span><span><i></i> ${t`Couple / coparents`}</span></div>
        <p class="tree-hint"><span class="touchpad-hint">${t`Clique sur une personne pour ouvrir sa fiche. Fais glisser pour te déplacer.`}</span><span class="touch-hint">${t`Touche une personne pour ouvrir sa fiche. Fais glisser pour te déplacer.`}</span></p>
        <div class="zoom" role="group" aria-label="${t`Contrôles de l’arbre`}">
          <button type="button" id="out" title="${t`Dézoomer`}" aria-label="${t`Dézoomer`}">${icon('minus')}</button>
          <button type="button" id="in" title="${t`Zoomer`}" aria-label="${t`Zoomer`}">${icon('plus')}</button>
          <button type="button" id="fit" title="${t`Recentrer l’arbre`}" aria-label="${t`Recentrer l’arbre`}">${icon('locate-fixed')} <span>${t`Recentrer`}</span></button>
          <button type="button" id="fullscreen" title="${t`Plein écran`}" aria-label="${t`Plein écran`}">${icon('maximize')} <span class="wide-label">${t`Plein écran`}</span></button>
        </div>
      </div>
    </main>
  <dialog id="tools-dialog" class="person-sheet" aria-labelledby="tools-title">
    <header class="editor-head">
      <h2 id="tools-title">${t`Outils`}</h2>
      <nav class="editor-tabs" aria-label="${t`Outils`}"></nav>
      <button class="icon-button" type="button" data-close aria-label="${t`Fermer`}">${icon('x')}</button>
    </header>
    <div class="editor-body tool-body"></div>
  </dialog>
  <dialog id="merge-dialog" class="person-sheet" aria-labelledby="merge-title">
    <header class="editor-head">
      <div class="editor-heading"><h2 id="merge-title">${t`Fusionner deux fiches`}</h2></div>
      <button class="icon-button" type="button" data-close aria-label="${t`Fermer`}">${icon('x')}</button>
    </header>
    <div class="editor-body tool-body merge-body"></div>
    <footer class="editor-foot">
      <p id="merge-error" role="alert"></p>
      <div class="editor-foot-row">
        <p id="merge-status"></p>
        <div class="editor-buttons">
          <button class="secondary" type="button" data-close>${t`Annuler`}</button>
          <button id="merge-confirm" class="import" type="button">${t`Fusionner`}</button>
        </div>
      </div>
    </footer>
  </dialog>
  <dialog id="person-profile" class="person-sheet" aria-labelledby="profile-title">
    <header class="editor-head">
      <button id="profile-photo" type="button"><span id="profile-avatar" class="avatar neutral" aria-hidden="true"></span><span class="photo-mark" aria-hidden="true">${icon('camera')}</span></button>
      <div class="editor-heading">
        <h2 id="profile-title"></h2>
        <p id="profile-meta" class="sheet-meta"></p>
        <p id="profile-confidential" class="confidential-mark" title="${t`Cachée aux personnes avec qui tu partages l’arbre`}" hidden>${icon('eye-off')} ${t`Confidentielle`}</p>
      </div>
      <button id="profile-center" class="secondary" type="button" aria-label="${t`Centrer l’arbre sur cette personne`}" title="${t`Centrer l’arbre sur cette personne`}">${icon('network')} <span>${t`Centrer l’arbre`}</span></button>
      <button id="profile-kinship" class="secondary" type="button" aria-label="${t`Chercher un lien de parenté avec cette personne`}" title="${t`Chercher un lien de parenté avec cette personne`}">${icon('waypoints')} <span>${t`Parenté`}</span></button>
      <div class="mode-switch" role="group" aria-label="${t`Mode de la fiche`}">
        <button id="profile-read" type="button" aria-pressed="true" title="${t`Consulter la fiche`}">${icon('eye')} <span>${t`Consulter`}</span></button>
        <button id="profile-timeline" type="button" aria-pressed="false" title="${t`Frise chronologique`}">${icon('history')} <span>${t`Frise`}</span></button>
        <button id="profile-edit" type="button" aria-pressed="false">${icon('pencil')} <span>${t`Modifier`}</span></button>
      </div>
      <button id="close-profile" class="icon-button" type="button" aria-label="${t`Fermer`}">${icon('x')}</button>
    </header>
    <p id="profile-status" role="alert"></p>
    <div class="editor-body profile-body" tabindex="0" aria-label="${t`Contenu de la fiche`}"></div>
  </dialog>
  <dialog id="person-editor" class="person-sheet" aria-labelledby="editor-title">
    <form id="person-form" novalidate>
      <header class="editor-head">
        <span id="editor-avatar" class="avatar neutral" aria-hidden="true"></span>
        <div class="editor-heading">
          <p id="editor-eyebrow"></p>
          <h2 id="editor-title"></h2>
          <p id="editor-context" class="sheet-meta" hidden></p>
        </div>
        <button id="editor-from-act" class="secondary" type="button" title="${t`Lire un acte en photo ou en PDF`}">${icon('scan-text')} <span>${t`Depuis un acte`}</span></button>
        <div id="editor-mode" class="mode-switch" role="group" aria-label="${t`Mode de la fiche`}">
          <button id="view-person" type="button" aria-pressed="false">${icon('eye')} <span>${t`Consulter`}</span></button>
          <button type="button" aria-pressed="true">${icon('pencil')} <span>${t`Modifier`}</span></button>
        </div>
        <button id="close-editor" class="icon-button" type="button" aria-label="${t`Fermer`}">${icon('x')}</button>
      </header>
      <nav class="editor-tabs" aria-label="${t`Sections de la fiche`}"></nav>
      <div class="editor-body"></div>
      <footer class="editor-foot">
        <p id="editor-error" role="alert"></p>
        <div class="editor-foot-row">
          <p id="editor-status" role="status"></p>
          <div class="editor-buttons">
            <button id="cancel-editor" class="secondary" type="button">${t`Annuler`}</button>
            <button id="save-person" class="import" type="submit">${t`Enregistrer`}</button>
          </div>
          <div class="editor-confirm" role="group" aria-label="${t`Modifications non enregistrées`}" hidden>
            <span>${t`Abandonner les modifications ?`}</span>
            <button id="keep-editing" class="secondary" type="button">${t`Continuer`}</button>
            <button id="discard-editor" class="danger" type="button">${t`Abandonner`}</button>
          </div>
        </div>
      </footer>
    </form>
    <ul id="editor-suggestions" role="listbox" aria-label="${t`Suggestions de l’arbre`}" hidden></ul>
  </dialog>
  <dialog id="act-dialog" class="person-sheet" aria-labelledby="act-title">
    <header class="editor-head">
      <div class="editor-heading"><h2 id="act-title">${t`Compléter l’arbre avec un acte`}</h2></div>
      <button id="act-minimize" class="secondary" type="button" title="${t`Continuer dans l’arbre pendant ce temps`}" hidden>${icon('minus')} <span>${t`Réduire`}</span></button>
      <button class="icon-button" type="button" data-close aria-label="${t`Fermer`}">${icon('x')}</button>
    </header>
    <div class="editor-body act-body"></div>
    <footer class="editor-foot">
      <p id="act-error" role="alert"></p>
      <div class="editor-foot-row">
        <div class="act-options"></div>
        <div class="editor-buttons">
          <button id="act-cancel" class="secondary" type="button" data-close>${t`Annuler`}</button>
          <button id="act-save" class="import" type="button">${t`Ajouter à l’arbre`}</button>
        </div>
        <div class="editor-confirm" role="group" aria-label="${t`Lecture non enregistrée`}" hidden>
          <span>${t`Abandonner cette lecture ?`}</span>
          <button class="secondary" type="button" data-keep>${t`Continuer`}</button>
          <button class="danger" type="button" data-close>${t`Abandonner`}</button>
        </div>
      </div>
    </footer>
  </dialog>
  <dialog id="import-dialog" class="small-sheet" aria-labelledby="import-title">
    <header class="editor-head">
      <div class="editor-heading"><h2 id="import-title">${t`Importer un fichier`}</h2></div>
      <button class="icon-button" type="button" data-close aria-label="${t`Fermer`}">${icon('x')}</button>
    </header>
    <div class="sheet-body import-body"></div>
    <footer class="editor-foot">
      <p id="import-error" class="form-error" role="alert"></p>
      <div class="editor-buttons">
        <button class="secondary" type="button" data-close>${t`Annuler`}</button>
        <button id="import-confirm" class="import" type="button"></button>
      </div>
    </footer>
  </dialog>
  <div id="drop-hint" popover="manual">${icon('scan-text')}<strong>${t`Dépose ton fichier`}</strong><span>${t`Un acte en photo ou en PDF pour compléter l’arbre, ou un fichier GEDCOM à importer`}</span></div>
  <dialog id="print-dialog" class="person-sheet" aria-labelledby="print-title">
    <header class="editor-head">
      <div class="editor-heading"><h2 id="print-title">${t`Imprimer`}</h2></div>
      <button class="icon-button" type="button" data-close aria-label="${t`Fermer`}">${icon('x')}</button>
    </header>
    <div class="editor-body print-body"></div>
    <footer class="editor-foot editor-foot-row">
      <p class="print-help">${t`Pour un PDF, choisis « Enregistrer au format PDF » comme imprimante dans la fenêtre suivante.`}</p>
      <div class="editor-buttons"><button class="secondary" type="button" data-close>${t`Annuler`}</button><button class="import" type="button" data-print>${icon('printer')} ${t`Imprimer ou PDF`}</button></div>
    </footer>
  </dialog>
  <dialog id="media-dialog" aria-label="${t`Photo ou document`}"></dialog>
  <dialog id="portrait-dialog" class="small-sheet" aria-labelledby="portrait-title"></dialog>
  <dialog id="rename-dialog" class="small-sheet" aria-labelledby="rename-title">
    <header class="editor-head">
      <div class="editor-heading"><h2 id="rename-title">${t`Modifier l’arbre`}</h2></div>
      <button id="close-rename" class="icon-button" type="button" aria-label="${t`Fermer`}">${icon('x')}</button>
    </header>
    <form id="rename-form" class="sheet-body">
      <div class="field"><label for="rename-name">${t`Nom de l’arbre`}</label><input id="rename-name" type="text" maxlength="200" autocomplete="off" required></div>
      <p id="rename-about" class="sheet-meta"></p>
    </form>
    <div id="delete-warning" class="sheet-body" hidden></div>
    <p id="rename-error" class="form-error" role="alert"></p>
    <footer class="editor-foot">
      <div id="rename-actions" class="editor-foot-row">
        <button id="delete-tree" class="delete-link" type="button">${icon('trash-2')} ${t`Supprimer l’arbre…`}</button>
        <div class="editor-buttons">
          <button id="cancel-rename" class="secondary" type="button">${t`Annuler`}</button>
          <button id="save-rename" class="import" type="submit" form="rename-form">${t`Enregistrer`}</button>
        </div>
      </div>
      <div id="delete-actions" class="editor-buttons" hidden>
        <button id="keep-tree" class="secondary" type="button">${t`Garder l’arbre`}</button>
        <button id="confirm-delete" class="danger" type="button">${t`Supprimer`}</button>
      </div>
    </footer>
  </dialog>
  <dialog id="export-dialog" class="small-sheet" aria-labelledby="export-title">
    <header class="editor-head">
      <div class="editor-heading"><h2 id="export-title">${t`Exporter`}</h2><p id="export-tree-name" class="sheet-meta"></p></div>
      <button class="icon-button" type="button" data-close aria-label="${t`Fermer`}">${icon('x')}</button>
    </header>
    <div id="export-choices" class="sheet-body"></div>
  </dialog>
  <dialog id="share-dialog" class="small-sheet" aria-labelledby="share-title">
    <header class="editor-head">
      <div class="editor-heading"><h2 id="share-title">${t`Partager`}</h2><p id="share-tree-name" class="sheet-meta"></p></div>
      <button id="close-share" class="icon-button" type="button" aria-label="${t`Fermer`}">${icon('x')}</button>
    </header>
    <div class="sheet-body">
      <p id="share-error" class="form-error" role="alert"></p>
      <section class="sheet-section">
        <div class="section-title">${icon('eye')}<h3>${t`Lecture seule`}</h3></div>
        <p>${t`Ces personnes voient l’arbre et peuvent l’exporter, sans le modifier. Elles se connectent avec l’adresse indiquée.`}</p>
        <p id="share-confidential" hidden>${t`Les données marquées confidentielles dans cet arbre leur sont cachées.`}</p>
        <form id="share-form" class="share-form">
          <input name="email" type="email" autocomplete="off" placeholder="${t`adresse@exemple.fr`}" aria-label="${t`Adresse email à ajouter`}" required>
          <button class="import" type="submit">${t`Partager`}</button>
        </form>
        <ul id="share-readers" class="share-list"></ul>
      </section>
      <section class="sheet-section">
        <div class="section-title">${icon('pencil')}<h3>${t`Écriture sur une fiche`}</h3></div>
        <p id="grant-help"></p>
        <form id="grant-form" class="share-form">
          <input name="email" type="email" autocomplete="off" list="share-emails" placeholder="${t`adresse@exemple.fr`}" aria-label="${t`Adresse email autorisée sur cette fiche`}" required>
          <datalist id="share-emails"></datalist>
          <button class="import" type="submit">${t`Autoriser`}</button>
        </form>
        <ul id="share-grants" class="share-list"></ul>
      </section>
    </div>
  </dialog>
  ${homeMarkup(icon)}
  <dialog id="settings-dialog" class="small-sheet" tabindex="-1" aria-labelledby="settings-title">
    <header class="editor-head">
      <div class="editor-heading"><h2 id="settings-title">${t`Réglages`}</h2></div>
      <button class="icon-button" type="button" data-close aria-label="${t`Fermer`}">${icon('x')}</button>
    </header>
    <div class="sheet-body">
      <section class="sheet-section">
        <div class="section-title">${icon('user')}<h3>${t`Fiches dans l’arbre`}</h3></div>
        <p>${t`Choisis ce qui s’affiche sous le nom de chaque personne.`}</p>
        <div class="card-setting">
          <div id="choices" role="group" aria-label="${t`Fiches dans l’arbre`}"></div>
          <div id="card-preview" aria-hidden="true"></div>
        </div>
      </section>
      <section id="online-search" class="sheet-section">
        <div class="section-title">${icon('search')}<h3>${t`Recherche en ligne`}</h3></div>
        <p>${t`Ajoute ces recherches à chaque fiche, avec le nom, les dates et le lieu déjà remplis. Rien n’est envoyé avant ton clic.`}</p>
        <div id="search-sites" role="group" aria-label="${t`Recherche en ligne`}"></div>
      </section>
      <section class="sheet-section setting-row">
        <div class="section-title">${icon('languages')}<h3>${t`Langue`}</h3></div>
        <div id="languages" class="segmented" role="radiogroup" aria-label="${t`Langue`}">${Object.entries(languages).map(([code, name]) =>
    `<label lang="${code}"><input type="radio" name="language" value="${code}"${code === language ? ' checked' : ''}><span>${name}</span></label>`).join('')}</div>
      </section>
      <section id="install-app" class="sheet-section" hidden>
        <div class="section-title">${icon('monitor-down')}<h3>${t`Application`}</h3></div>
        <p id="install-text"></p>
        <button id="install" type="button" class="secondary">${t`Installer Rameau`}</button>
      </section>
    </div>
    <footer class="editor-foot">
      <p id="settings-status" role="status"></p>
      <div class="editor-buttons">
        <button id="reset-settings" type="button">${icon('undo-2')} ${t`Réinitialiser`}</button>
        <button class="import" type="button" data-close>${t`Terminé`}</button>
      </div>
    </footer>
  </dialog>
  <dialog id="news-dialog" class="small-sheet" tabindex="-1" aria-labelledby="news-title">
    <header class="editor-head">
      <div class="editor-heading"><h2 id="news-title">${t`Du nouveau dans Rameau`}</h2></div>
      <button class="icon-button" type="button" data-close aria-label="${t`Fermer`}">${icon('x')}</button>
    </header>
    <div class="sheet-body">${news.map(item => `<article class="news-item">
      <time datetime="${item.date}">${new Date(`${item.date}T12:00`).toLocaleDateString(locale, { day: 'numeric', month: 'long', year: 'numeric' })}</time>
      <h3>${item.title}</h3><p>${item.text}</p>
      ${item.points ? `<ul>${item.points.map(([name, what]) => `<li><strong>${name}</strong>${what}</li>`).join('')}</ul>` : ''}${item.more ? `<p>${item.more}</p>` : ''}
      ${item.actions ? `<div class="news-actions">${item.actions.map(({ settings, tool, label }, index) => `<button type="button" class="${index ? 'secondary' : 'import'}" ${settings
    ? `data-news-settings="${settings}">${icon('settings-2')}` : `data-news-tool="${tool}">${icon('search')}`} ${label}</button>`).join('')}</div>` : ''}
    </article>`).join('')}</div>
  </dialog>
  <dialog id="shortcuts-dialog" class="small-sheet" tabindex="-1" aria-labelledby="shortcuts-title">
    <header class="editor-head">
      <div class="editor-heading"><h2 id="shortcuts-title">${t`Raccourcis clavier`}</h2></div>
      <button class="icon-button" type="button" data-close aria-label="${t`Fermer`}">${icon('x')}</button>
    </header>
    <div class="sheet-body shortcut-groups">${shortcutHelp.map(([title, rows]) => `<section><h3>${title}</h3><dl>${rows.map(([keys, text]) =>
      `<div><dt>${text}</dt><dd>${keys.map(key => `<kbd>${key === 'Ctrl' && /Mac|iPhone|iPad/.test(navigator.platform) ? '⌘' : key}</kbd>`).join('')}</dd></div>`).join('')}</dl></section>`).join('')}</div>
  </dialog>`;

const $ = selector => document.querySelector(selector);
const viewport = $('#viewport');
const newsDialog = $('#news-dialog');
const canvas = $('canvas');
const cards = $('.cards');
const search = $('#search');
const results = $('#results');
const searchWrap = search.closest('.search-wrap');
const searchHome = searchWrap.parentElement;
const searchNeighbor = searchWrap.nextElementSibling;
const fullscreenSearch = $('.fullscreen-search');
const dialog = $('#settings-dialog');
const editor = $('#person-editor');
const profileDialog = $('#person-profile');
const profileBody = $('.profile-body');
const treeButton = $('#tree-button');
const treeMenu = $('#tree-menu');
let editing = null;
let savingPerson = false;
let activeTree = null;
let sourceName = '';
let demoActive = true;
let storingImport = false;
let account = null;

// A shared tree is read-only, except for the profiles its owner opened to this account:
// on those, parents and children can be added.
// Offline, online trees are read from the copy kept on this device.
const canEdit = () => !activeTree?.cloud || (activeTree.role === 'owner' && !activeTree.offline);
const grantedRoles = new Set(['parent', 'child']);
const canAddRelative = (id, role) => canEdit() || (grantedRoles.has(role) && !activeTree.offline && Boolean(activeTree?.nodes?.includes(id)));

function treeStatus() {
  if (!activeTree) return demoActive ? t`Exemple` : t`Pas encore enregistré`;
  if (!activeTree.cloud) return t`Enregistré sur cet appareil`;
  if (activeTree.offline) return t`Copie hors ligne · lecture seule`;
  if (activeTree.role === 'owner') return t`Enregistré dans ton compte`;
  const access = activeTree.nodes.length ? mayComplete(activeTree.nodes.length) : t`lecture seule`;
  return t`Partagé par ${activeTree.owner} · ${access}`;
}

function renderPermissions() {
  $('#tree-status').textContent = $('#tree-status').title = treeStatus();
  $('#profile-edit').hidden = !canEdit();
  $('#new-person').hidden = !canEdit();
  renderImportNotice();
}

// What the file just imported holds that could not be used, and what it brought to the open tree, until the notice is closed.
let importIssues = [];
let importedFiles = null;
// { name, added, completed, revision, session }
let addedFile = null;

/** Under the bar: an imported tree that is not saved yet, or what the last import did. */
function renderImportNotice() {
  const notice = $('#import-notice');
  const unsaved = !activeTree && !demoActive;
  notice.hidden = storingImport || !unsaved && !importIssues.length && !addedFile;
  notice.classList.toggle('is-done', !unsaved);
  if (notice.hidden) return void notice.replaceChildren();
  const open = Boolean(notice.querySelector('details')?.open);
  const close = `<button id="close-notice" class="icon-button" type="button" aria-label="${t`Fermer ce message`}">${icon('x')}</button>`;
  const counts = addedFile && listText([
    addedFile.added && tn(addedFile.added, '{n} personne ajoutée', '{n} personnes ajoutées'),
    addedFile.completed && tn(addedFile.completed, '{n} complétée', '{n} complétées'),
  ].filter(Boolean));
  notice.innerHTML = `<div class="notice-row">
      ${unsaved ? `<p><strong>${t`Importé, pas encore enregistré.`}</strong> <span>${t`Il disparaîtra si tu recharges la page.`}</span></p>
        <button id="save-import" class="import" type="button" ${readingImport ? 'disabled' : ''}>${t`Enregistrer cet arbre`}</button>`
    : addedFile ? `<p><strong>${t`« ${html(addedFile.name)} » est dans ton arbre.`}</strong> ${counts ? `${counts}.` : ''}</p>
        ${activeTree?.revision === addedFile.revision ? `<button id="undo-import" class="section-edit" type="button">${icon('undo-2')} ${t`Annuler l’ajout`}</button>` : ''}${close}`
      : `<p><strong>${t`Arbre importé et enregistré.`}</strong></p>${close}`}
    </div>
    ${issuesMarkup(importIssues, html, open)}`;
}
$('#import-notice').addEventListener('click', async event => {
  const button = event.target.closest('button');
  if (button?.id === 'close-notice') {
    importIssues = [];
    addedFile = null;
    renderImportNotice();
  }
  if (button?.id === 'undo-import') return undoImport(button);
  if (button?.id !== 'save-import' || savingPerson || readingImport) return;
  button.disabled = savingPerson = true;
  $('#file-status').textContent = '';
  try {
    await storeProject(data, sourceName);
    treeButton.focus({ preventScroll: true });
  } catch (error) {
    $('#file-status').textContent = error.message || t`Impossible d’enregistrer cet arbre.`;
    button.disabled = false;
  } finally {
    savingPerson = false;
  }
});

async function undoImport(button) {
  const { revision, name } = addedFile;
  button.disabled = true;
  try {
    await undoChange({ revision, action: 'import', subject: name });
    importIssues = [];
    addedFile = null;
    renderImportNotice();
    $('#file-status').textContent = t`L’ajout de « ${name} » est annulé.`;
  } catch (error) {
    reportError(error, 'history');
    button.disabled = false;
    $('#file-status').textContent = error.message || t`Impossible d’annuler cette modification.`;
  }
}

let data, layout, cardHeight, selected, focused, searchMatches, activeResult = -1;
let rootId, visible, mode = 'branch';
const branchDirections = {
  ancestors: [t`Parents`, t`Afficher les parents de`],
  descendants: [t`Enfants et partenaires`, t`Afficher les enfants et partenaires de`],
};
const mountedCards = new Map();
let view = { x: 0, y: 0, zoom: 1 };
let importVersion = 0;
let readingImport;

let treeKey;
function newTreeKey() {
  if (crypto.randomUUID) return crypto.randomUUID();
  return Array.from(crypto.getRandomValues(new Uint32Array(4)), value => value.toString(36)).join('-');
}

// Changes each time a tree is opened: an address of the same opening is still about it, even once it has been saved elsewhere.
let treeSession;
// Who the centred view starts from when the address does not say, and the two people whose link is shown, if any.
let homeRoot = null;
let pathEnds = null;

function setData(next, filename, isDemo, tree = null) {
  closeWindows();
  invalidateEditorSuggestions();
  data = next;
  treeKey = tree?.id ?? (isDemo ? 'demo' : newTreeKey());
  treeSession = newTreeKey();
  activeTree = tree;
  sourceName = filename;
  demoActive = isDemo;
  importIssues = [];
  importedFiles = null;
  addedFile = null;
  renderPermissions();
  media.reset();
  renderToolsBadge();
  selected = focused = null;
  search.value = '';
  showResults(false);
  $('#filename').textContent = filename;
  const first = [...data.people.values()].find(person => {
    const families = [...person.families];
    return families.some(family => family.children.has(person.id)) &&
      families.some(family => family.parents.has(person.id) && family.children.size);
  });
  homeRoot = first?.id ?? data.people.keys().next().value;
  setBranchRoot(homeRoot);
  syncProfile();
}

function setBranchRoot(id) {
  rootId = id;
  visible = initialBranch(data, id);
  setMode('branch');
}

function setMode(next) {
  mode = next;
  pathEnds = null;
  selected = focused = null;
  $('#branch-view').setAttribute('aria-pressed', mode === 'branch');
  $('#full-view').setAttribute('aria-pressed', mode === 'full');
  $('#ancestor-view').setAttribute('aria-pressed', mode === 'ancestors');
  rebuild();
  fit();
  navigation.sync();
}

function setAncestorRoot(id) {
  rootId = id;
  setMode('ancestors');
}

function rebuild() {
  if (mode === 'ancestors' && !data.people.has(rootId)) rootId = data.people.keys().next().value;
  $('.chart').hidden = $('.ancestor-bar').hidden = mode !== 'ancestors';
  $('.chart-empty').hidden = mode !== 'ancestors' || ancestorSlots(data, rootId).length > 1;
  viewport.classList.toggle('is-chart', mode === 'ancestors');
  if (mode === 'ancestors') return rebuildAncestors();
  $('.chart').replaceChildren();
  cardHeight = 88 + Math.max(0, preferences.length - 1) * 22;
  layout = layoutTree(mode === 'branch' ? visibleBranch(data, visible) : data, cardHeight);
  renderActivePerson();
  mountedCards.clear();
  cards.replaceChildren();
}

let ancestorChart = 'tree';
try {
  const kept = localStorage.getItem(preferenceKeys.ancestorChart);
  if (['fan', 'lives'].includes(kept)) ancestorChart = kept;
} catch { /* Browser storage is optional. */ }
const usualGenerations = 5;
let ancestorGenerations = usualGenerations;
let ancestorDepth = 1;

const mostGenerations = () => Math.min(ancestorDepth, ancestorChart === 'fan' ? fanLimit : ancestorDepth);

function rebuildAncestors() {
  ancestorDepth = Math.max(...ancestorSlots(data, rootId).map(slot => slot.generation));
  const generations = Math.min(ancestorGenerations, mostGenerations());
  layout = { tree: ancestorTree, fan: ancestorFan, lives: ancestorLives }[ancestorChart](data, rootId, generations);
  const chart = $('.chart');
  chart.innerHTML = `<svg width="${layout.width}" height="${layout.height}" viewBox="0 0 ${layout.width} ${layout.height}">${layout.svg}</svg>`;
  for (const name of ['tree', 'fan', 'lives']) $(`#chart-${name}`).setAttribute('aria-pressed', String(ancestorChart === name));
  $('#generation-count').innerHTML = `<span class="wide-label">${tn(generations, '{n} génération', '{n} générations')}</span><span class="narrow-label">${t`${generations} gén.`}</span>`;
  $('#fewer-generations').disabled = generations <= 2;
  $('#more-generations').disabled = generations >= mostGenerations();
  $('#more-generations').title = ancestorChart === 'fan' && ancestorDepth > fanLimit && generations === fanLimit
    ? t`L’éventail s’arrête à ${fanLimit} générations. L’arbre les montre toutes.` : t`Plus de générations`;
  const first = data.people.get(rootId);
  $('.chart-empty span').textContent = t`Les parents de ${first.name} ne sont pas encore dans l’arbre.`;
  $('#chart-add').hidden = !canEdit();
  const isRoot = sosaRoot() === rootId;
  $('#sosa-root').setAttribute('aria-pressed', String(isRoot));
  $('#sosa-root').innerHTML = isRoot ? `${icon('check')} <span class="wide-label">${t`Nº 1 de l’arbre`}</span><span class="narrow-label">${t`Nº 1`}</span>`
    : `<span class="wide-label">${t`Prendre comme Nº 1`}</span><span class="narrow-label">${t`Nº 1`}</span>`;
  $('#sosa-root').title = isRoot ? t`Les numéros Sosa de tout l’arbre partent de ${first.name}. Clique pour les retirer.`
    : t`Numéroter tout l’arbre (Sosa) à partir de ${first.name}`;
  renderActivePerson();
  mountedCards.clear();
  cards.replaceChildren();
}

function changeAncestorChart(change) {
  change();
  try { localStorage.setItem(preferenceKeys.ancestorChart, ancestorChart); } catch { /* Browser storage is optional. */ }
  rebuild();
  fit();
  navigation.sync();
}
for (const name of ['tree', 'fan', 'lives']) $(`#chart-${name}`).onclick = () => changeAncestorChart(() => { ancestorChart = name; });
$('#fewer-generations').onclick = () => changeAncestorChart(() => { ancestorGenerations = Math.max(2, Math.min(ancestorGenerations, mostGenerations()) - 1); });
$('#more-generations').onclick = () => changeAncestorChart(() => { ancestorGenerations = Math.min(ancestorGenerations, mostGenerations()) + 1; });
$('#sosa-root').onclick = () => {
  saveSosaRoot(sosaRoot() === rootId ? null : rootId);
  rebuild();
  draw();
};

// The person numbered 1, remembered per tree on this device.
const sosaKey = id => `rameau-sosa:${id}`;
const unsavedSosa = new Map();
function sosaRoot() {
  const id = activeTree?.id ?? treeKey;
  let root = unsavedSosa.get(id);
  if (root === undefined) {
    try { root = localStorage.getItem(sosaKey(id)); } catch { /* Browser storage is optional. */ }
  }
  return data.people.has(root) ? root : null;
}
function saveSosaRoot(person) {
  const id = activeTree?.id ?? treeKey;
  unsavedSosa.set(id, person);
  if (!activeTree) return;
  try {
    if (person) localStorage.setItem(sosaKey(id), person);
    else localStorage.removeItem(sosaKey(id));
  } catch { /* Kept until the page closes. */ }
}

let numbered = {};
/** Sosa numbers of the whole tree; empty until someone is chosen as number 1. */
function treeNumbers() {
  const root = sosaRoot();
  if (numbered.data !== data || numbered.root !== root) numbered = { data, root, numbers: root ? sosaNumbers(data, root) : new Map() };
  return numbered.numbers;
}
const sosaText = id => {
  const numbers = treeNumbers().get(id);
  return numbers ? t`Sosa ${numbers.slice(0, 3).map(formatNumber).join(', ')}${numbers.length > 3 ? '…' : ''}` : '';
};

function activePersonId() {
  return [selected, focused, rootId].find(id => data.people.has(id)) ?? null;
}

function renderActivePerson() {
  const person = data.people.get(activePersonId());
  $('#active-name').textContent = person?.name ?? sourceName;
  $('#open-active').disabled = !person;
  $('#edit-active').hidden = !person || !canEdit();
  if (person) $('#edit-active').setAttribute('aria-label', t`Modifier la fiche de ${person.name}`);
  $('#active-details').textContent = person ? [fields.dates[1](person), person.job, person.place].filter(Boolean).join(' · ') : '';
}

const familyEvents = new Set(['MARR', 'DIV', 'DIVF', 'ENGA', 'MARB', 'MARC', 'MARL', 'MARS', 'ANUL', 'EVEN', 'CENS', 'RESI']);
const familyReferences = new Set(['FAMC', 'FAMS']);
const familyMemberTags = new Set(['HUSB', 'WIFE', 'PART', 'CHIL']);
const compactFields = new Set(['DATE', 'TIME', '_HOR', 'AGE', 'SEX', 'PLAC', '_WGT', '_SIZ']);
// Shared notes and sources are written out wherever they are cited: a small file can unfold into a huge page.
const mostDetails = 500;
const deepestDetail = 12;
// The type of a text, and the date that only sorts an event, say nothing to a reader.
const silentTags = new Set(['MIME', 'SDATE']);
// What software records about a shared note, source or document rather than what it says.
const bookkeepingTags = new Set(['CHAN', 'CREA', 'UID', '_UID', 'EXID']);

function readableValue(text) {
  return text.trim().replace(/\r\n?/g, '\n').replace(/\n(?:[ \t]*\n){2,}/g, '\n\n');
}

const nameText = text => text.replace(/[/_]/g, ' ').replace(/ +/g, ' ').trim();

// Godparents and witnesses are written as plain names. Link one only when a single person
// has that name and was alive and old enough at the event, since names recur across generations.
function namedPerson(name, event) {
  const candidate = data.peopleByName.get(nameKey(name));
  const year = Number(eventChildren(event ?? { tag: '', children: [] }).find(child => child.tag === 'DATE')?.value.match(/\b\d{3,4}\b/g)?.at(-1));
  if (!candidate || !year || !candidate.birth) return null;
  if (Number(candidate.birth) > year - 10 || candidate.death && Number(candidate.death) < year) return null;
  return candidate;
}

// The content of a profile, in the same sections as the editor.
function profile(person, sections) {
  function personLink(relative, role = '') {
    return `<button type="button" class="person-link" data-jump="${html(relative.id)}">
      ${role ? `<span class="relative-role">${html(role)}</span>` : ''}
      <span class="relative-name">${html(relative.name)}<small>${html(fields.dates[1](relative))}</small></span>${icon('chevron-right')}
    </button>`;
  }

  const limit = { left: mostDetails, told: false };
  function details(nodes, parent = null, visited = new Set(), depth = 0) {
    const rows = [];
    for (const node of nodes) {
      if (limit.left <= 0 || depth > deepestDetail) {
        if (!limit.told) {
          limit.told = true;
          rows.push(`<div class="datum"><dd class="datum-value">${t`La suite n’est pas affichée ici, elle reste dans l’arbre et dans l’export.`}</dd></div>`);
        }
        break;
      }
      if (!hasContent(node) || silentTags.has(node.tag)) continue;
      limit.left--;
      const target = data.records.get(node.value);
      let relative = data.people.get(node.value);
      const familyReference = familyReferences.has(node.tag);
      const reference = target && !['INDI', 'FAM'].includes(target.tag) && !visited.has(target.id) ? target : null;
      let children = reference ? [...node.children, ...reference.children.filter(child => !bookkeepingTags.has(child.tag))] : node.children;
      let text = reference?.value || (reference ? '' : node.value);
      let label = gedcomFieldLabel(node, parent?.tag);
      if (familyReference) text = t`Famille non renseignée`;
      // A source known by its title alone reads on one line.
      const known = children.filter(hasContent);
      const titled = node.tag === 'SOUR' && reference && !text && known.length === 1 && known[0].tag === 'TITL' && !known[0].children.some(hasContent);
      if (titled) [text, children] = [known[0].value.trim(), []];
      if (node.tag === 'NAME') {
        text = nameText(text);
        // GIVN, SURN and SPFX only repeat the name when they match it.
        children = children.filter(child => !['GIVN', 'SURN', 'SPFX'].includes(child.tag) || !text.includes(nameText(child.value)));
      }
      if (node.tag === 'SEX') text = fields.sex[1]({ sex: text });
      if (node.tag === 'DATE') text = formatGedcomDate(text);
      if (node.tag === 'PLAC') text = formatPlace(text, data.placesReversed);
      if (node.tag === 'EVEN') label = eventLabel(node);
      if (node.tag === 'EVEN') children = children.filter(child => child.tag !== 'TYPE' || child.value.trim() !== label);
      if (!reference) text = readableCode({ tag: node.tag, value: text }, parent?.tag);
      // GEDCOM 7 cites someone or something without a record as @VOID@, and says who or what beside it.
      const nobody = node.value.trim() === '@VOID@';
      if (nobody && !familyReference) {
        text = node.tag === 'ASSO' ? children.find(child => child.tag === 'PHRASE')?.value || t`Personne non précisée` : '';
        if (node.tag === 'ASSO') children = children.filter(child => child.tag !== 'PHRASE');
        else if (!children.some(hasContent)) continue;
      }
      if (text === 'Y' && ['DEAT', 'BIRT', 'MARR', 'DIV'].includes(node.tag)) text = t`Oui`;
      if (namedRoles.has(node.tag) && !relative) relative = namedPerson(text, parent);
      if (node.tag === 'ASSO' && (relative || nobody)) {
        const role = children.find(child => ['RELA', 'ROLE'].includes(child.tag))?.value;
        if (role) label = associationRole(role);
        // The role becomes the label, and TYPE INDI only restates that the target is a person.
        children = children.filter(child => !(child.tag === 'TYPE' ? child.value.trim() === 'INDI' : ['RELA', 'ROLE'].includes(child.tag) && !child.children.length));
      }
      text = readableValue(text);
      const inline = (titled || compactFields.has(node.tag) || namedRoles.has(node.tag)) && text && !children.some(hasContent) && !relative;
      const file = node.tag === 'FILE' && storedName(text);
      const shownChildren = children.filter(child => hasContent(child) && !(file && child.tag === 'FORM'));
      if (file) text = '';
      rows.push(`<div class="datum${inline ? ' datum-inline' : ''}"><dt>${html(label)}</dt>
        ${relative && !familyReference ? `<dd>${personLink(relative)}</dd>` : file ? `<dd>${media.fileLink(file)}</dd>` : text ? `<dd class="datum-value">${html(text)}</dd>` : ''}
        ${shownChildren.length ? `<dd><dl>${details(shownChildren, node, reference ? new Set([...visited, reference.id]) : visited, depth + 1)}</dl></dd>` : ''}
      </div>`);
    }
    return rows.join('');
  }

  // GEDCOM 7 writes the time, and the words of the document, under the date.
  const isPlainDate = child => child.tag === 'DATE' && hasContent(child) &&
    child.children.every(detail => ['TIME', 'PHRASE'].includes(detail.tag) && !detail.children.length);
  function dateText(date, separateTime = '') {
    const detail = tag => date?.children.find(child => child.tag === tag)?.value.trim() ?? '';
    const written = date ? formatGedcomDate(date.value.trim()) : '';
    const time = separateTime || detail('TIME');
    const phrase = detail('PHRASE');
    return [written, time && (written ? t`à ${time}` : time), phrase && (written ? `(${t`« ${phrase} »`})` : t`« ${phrase} »`)].filter(Boolean).join(' ');
  }

  function lifeEvent(node, label = eventLabel(node)) {
    const children = eventChildren(node);
    const date = children.find(isPlainDate);
    const time = children.find(child => (child.tag === 'TIME' || child.tag === '_HOR' && isClockTime(child.value)) && !child.children.length);
    const place = children.find(child => child.tag === 'PLAC' && child.value.trim() && !child.children.length);
    const extra = children.filter(child => child !== date && child !== time && child !== place &&
      !(node.tag === 'EVEN' && child.tag === 'TYPE' && child.value.trim() === eventLabel(node)) &&
      // The name of a marriage says its kind.
      !(node.tag === 'MARR' && child.tag === 'TYPE' && !child.children.length));
    const when = dateText(date, time?.value.trim());
    return `<li class="life-event">
      <span class="life-label">${html(label)}</span>
      <div class="life-detail">${when ? `<div class="life-main">${html(when)}</div>` : ''}
      ${place ? `<div class="life-place datum-value">${html(formatPlace(place.value, data.placesReversed))}</div>` : ''}
      ${node.value.trim() && node.value.trim() !== 'Y' ? `<div class="life-place datum-value">${html(readableValue(node.value))}</div>` : ''}
      ${extra.some(hasContent) ? `<dl>${details(extra, node)}</dl>` : ''}</div>
    </li>`;
  }

  // A profession, a title, a home: the value comes first, with its date and place if any.
  function fact(node) {
    const date = node.children.find(isPlainDate);
    const place = node.children.find(child => child.tag === 'PLAC' && child.value.trim() && !child.children.length);
    const placeText = place && formatPlace(place.value, data.placesReversed);
    const value = readableValue(node.value) || placeText || '';
    const extra = node.children.filter(child => child !== date && child !== place);
    return `<li class="life-event">
      <span class="life-label">${html(gedcomFieldLabel(node))}</span>
      <div class="life-detail">${value ? `<div class="life-main datum-value">${html(value)}</div>` : ''}
      ${date ? `<div class="life-place">${html(dateText(date))}</div>` : ''}
      ${placeText && placeText !== value ? `<div class="life-place">${html(placeText)}</div>` : ''}
      ${extra.some(hasContent) ? `<dl>${details(extra, node)}</dl>` : ''}</div>
    </li>`;
  }

  const events = visibleEvents(sections.events);
  // Files of the gallery are not repeated among the sources, unless they carry other details such as notes.
  const inGallery = new Set(mediaItems(data, person).filter(item => item.complete).map(item => item.link));
  const sources = sections.sources.filter(node => !inGallery.has(node));
  // A link to a family that is missing from the file still says something about the person.
  const brokenLinks = person.node.children.filter(node => {
    if (!familyReferences.has(node.tag) || !hasContent(node)) return false;
    const family = data.families.get(node.value);
    if (family?.refuted.has(person.id)) return false;
    return !family?.[node.tag === 'FAMC' ? 'children' : 'parents'].has(person.id);
  });
  const other = [...sections.other, ...brokenLinks];
  // In a family of origin, the couple's own events (marriage, witnesses…) belong on the parents' profiles:
  // only what the file says about this person's filiation is shown here.
  const familyExtra = (family, couple) => {
    if (!family) return '';
    const nodes = couple ? family.node.children.filter(node => !familyMemberTags.has(node.tag)) : [];
    const links = person.node.children.filter(node => familyReferences.has(node.tag) && node.value === family.id &&
      family[node.tag === 'FAMC' ? 'children' : 'parents'].has(person.id));
    const occasions = visibleEvents(nodes.filter(node => familyEvents.has(node.tag)));
    const extra = [...nodes.filter(node => !familyEvents.has(node.tag)), ...links.flatMap(link => link.children)].filter(hasContent);
    return `${occasions.length ? `<ol class="life-events family-events">${occasions.map(node => lifeEvent(node, familyEventLabel(data, family, node))).join('')}</ol>` : ''}
      ${extra.length ? `<dl>${details(extra)}</dl>` : ''}`;
  };
  const member = (id, role) => `<div class="kin-row">${personLink(data.people.get(id), role)}</div>`;
  // Reading a profile changes nothing: links are made in « Modifier ». Guests who may only complete
  // this profile have no such mode, and find here what they can add.
  const slot = (role, family, label) => !canEdit() && canAddRelative(person.id, role)
    ? `<button type="button" class="kin-add" data-link="${role}" data-family="${html(family?.id ?? '')}">${icon('plus')} ${label}</button>` : '';
  const gendered = (id, female, male, other) => ({ F: female, M: male })[data.people.get(id).sex] ?? other;
  const { origins, unions } = familyOverview(data, person.id);
  const mayAdd = !canEdit() && canAddRelative(person.id, 'parent');
  const originGroups = (origins.length || !mayAdd ? origins : [{ family: null, parents: [], siblings: [] }]).map(({ family, parents, siblings }, index) => `
    <div class="family-group">
      <h4>${origins.length > 1 ? t`Famille d’origine ${index + 1}` : t`Parents et fratrie`}</h4>
      ${parents.length || mayAdd ? '' : `<p class="profile-empty">${t`Parents non renseignés`}</p>`}
      ${parents.map(id => member(id, gendered(id, t`Mère`, t`Père`, t`Parent`))).join('')}
      ${parents.length < 2 ? slot('parent', family, parents.length ? t`Ajouter l’autre parent` : t`Ajouter un parent`) : ''}
      ${familyExtra(family, false)}
      ${siblings.map(id => member(id, gendered(id, t`Sœur`, t`Frère`, t`Fratrie`))).join('')}
    </div>`).join('');
  // The file keeps these links to say that they are wrong: they are told, and drawn nowhere.
  const refutedGroups = person.node.children.filter(node => isDisproven(node) && data.families.get(node.value)?.refuted.has(person.id)).map(node => `
    <div class="family-group">
      <h4>${t`Filiation réfutée`}</h4>
      <p class="profile-empty">${t`Le fichier indique que ${html(person.name)} n’est pas l’enfant de cette famille.`}</p>
      ${[...data.families.get(node.value).parents].map(id => `<div class="kin-row">${personLink(data.people.get(id))}</div>`).join('')}
      <dl>${details(node.children.filter(child => child.tag !== 'STAT'))}</dl>
    </div>`).join('');
  const unionGroups = unions.map(({ family, partners, children }, index) => `
    <div class="family-group">
      <div class="union-head"><h4>${!partners.length ? t`Union, partenaire non renseigné` : unions.length > 1 ? t`Union ${index + 1}` : t`Union`}</h4>
        ${canEdit() ? `<button type="button" class="section-edit" data-edit-section="unions" data-union="${html(family.id)}" aria-label="${t`Modifier cette union`}">${icon('pencil')} ${t`Mariage`}</button>` : ''}</div>
      ${partners.map(id => member(id, t`Partenaire`)).join('')}
      ${familyExtra(family, true)}
      ${children.map(id => member(id, gendered(id, t`Fille`, t`Fils`, t`Enfant`))).join('')}
      ${slot('child', family, t`Ajouter un enfant`)}
    </div>`).join('');
  const familyActions = unions.length ? '' : slot('child', null, t`Ajouter un enfant`);
  const familyDetails = `${originGroups}${refutedGroups}${unionGroups}${!originGroups && !refutedGroups && !unionGroups && !familyActions
    ? `<p class="profile-empty">${t`Aucun parent, partenaire ni enfant pour l’instant.`}</p>` : ''}${familyActions ? `<div class="family-group family-actions">${familyActions}</div>` : ''}`;
  const section = (title, iconName, content, target, action = t`Modifier`) => `<section class="profile-section">
      <div class="section-title">${icon(iconName)}<h3>${title}</h3>${target && canEdit()
        ? `<button type="button" class="section-edit" data-edit-section="${target}" aria-label="${html(`${action} : ${title}`)}">${icon(action === t`Ajouter` ? 'plus' : 'pencil')} ${action}</button>` : ''}</div>
      <div class="profile-card">${content}</div>
    </section>`;
  const deaths = onlineSites.includes('deaths') && canFindDeath(data, person) ? deathMarkup(person) : '';
  const links = searchLinks(data, person, onlineSites);
  const linkable = searchable(person);
  const searches = {
    yes: () => links.length ? `<div class="search-links">${links.map(({ name, url }) =>
      `<a class="secondary" href="${html(url)}" target="_blank" rel="noopener noreferrer" aria-label="${html(t`Chercher ${person.name} sur ${name} (nouvel onglet)`)}">${name} ${icon('external-link')}</a>`).join('')}</div>` : '',
    living: () => deaths ? `<p class="profile-empty">${t`Les autres recherches s’ouvriront une fois son décès ajouté.`}</p>` : `<p class="profile-empty">${t`Pas de recherche pour une personne peut-être encore en vie. Si elle est décédée, ajoute son décès.`}</p>`,
    unnamed: () => `<p class="profile-empty">${t`Il faut un nom de famille pour lancer une recherche.`}</p>`,
  };
  const online = sections.confidential || !onlineSites.length ? '' : `${deaths}${onlineSites.some(site => !['deaths', 'press'].includes(site)) || onlineSites.includes('press') && linkable !== 'yes' ? searches[linkable]() : ''}${onlineSites.includes('press') && linkable === 'yes' ? pressMarkup(person) : ''}`;
  const onlineSearch = online && `<div class="profile-search">${section(t`Chercher en ligne`, 'search', online)}</div>`;
  const list = (nodes, render) => `<ol class="life-events">${nodes.map(node => render(node)).join('')}</ol>`;
  return `      ${events.length ? section(t`Événements`, 'calendar', list(events, node => lifeEvent(node)), 'life')
        : section(t`Événements`, 'calendar', `<p class="profile-empty">${t`Aucune date connue pour l’instant.`}</p>`, 'life', t`Ajouter`)}
      ${section(t`Famille`, 'users', familyDetails, origins.length || !unions.length ? 'family' : 'unions', origins.length || unions.length ? t`Modifier` : t`Ajouter`)}
      ${media.markup(person.id)}
      ${sections.facts.length ? section(t`Profession et parcours`, 'briefcase', list(sections.facts, fact), 'facts') : ''}
      ${sections.notes.length ? section(t`Notes`, 'sticky-note', `<dl class="profile-notes">${details(sections.notes)}</dl>`, 'notes') : ''}
      ${sources.length ? section(t`Sources et documents`, 'file-text', `<dl>${details(sources)}</dl>`, 'extras') : ''}
      ${other.length ? section(t`Autres informations`, 'database', `<dl>${details(other)}</dl>`, 'extras') : ''}
      ${onlineSearch}
      ${sections.technical.length ? `<details class="profile-technical"><summary>${t`Données techniques du fichier (${sections.technical.length})`}</summary><dl>${details(sections.technical)}</dl></details>` : ''}`;
}

// The last search in the file of deaths: { id, state: 'busy' | 'done' | 'failed', found, message }.
let deathSearch = null;

function deathMarkup(person) {
  if (!account) return `<div class="death-search"><p class="profile-empty">${t`Le fichier des décès se cherche en ligne : connecte-toi pour l’utiliser.`}</p>
    <button type="button" class="secondary" data-sign-in>${t`Se connecter`}</button></div>`;
  if (account.offline) return `<div class="death-search"><p class="profile-empty">${t`Tu es hors ligne : la recherche d’un décès attend le retour d’internet.`}</p></div>`;
  const current = deathSearch?.id === person.id ? deathSearch : null;
  if (current?.state === 'busy') return `<div class="death-search"><p class="profile-empty" role="status">${t`Recherche dans le fichier des décès…`}</p></div>`;
  const event = (label, { date, place }, more = '') => date || place
    ? `<small>${html([`${label} ${[date && formatGedcomDate(date), place].filter(Boolean).join(', ')}`, more].filter(Boolean).join(' · '))}</small>` : '';
  const nameOf = found => `${found.given} ${found.surname}`.trim();
  const results = current?.found?.map((found, index) => `<li>
      <span class="death-found"><strong>${html(nameOf(found))}</strong>
        ${event(t`Naissance :`, found.birth)}${event(t`Décès :`, found.death, Number.isFinite(found.death.age) ? tn(found.death.age, '{n} an', '{n} ans') : '')}
        ${found.sameBirth ? `<small class="death-same">${icon('check')} ${t`Même date de naissance`}</small>` : ''}</span>
      ${canEdit() ? `<button type="button" class="secondary" data-death="${index}" aria-label="${html(t`C’est cette personne : ${nameOf(found)}`)}">${t`C’est cette personne`}</button>` : ''}
    </li>`).join('');
  const status = current?.state === 'failed' ? current.message
    : current && !current.found.length ? t`Personne de ce nom et de cet âge parmi les décès déclarés en France depuis 1970.` : '';
  return `<div class="death-search">${results ? `<ol>${results}</ol>` : `${status ? `<p class="profile-empty" role="status">${html(status)}</p>` : ''}
    ${current?.state === 'done' ? '' : `<button type="button" class="secondary" data-find-death>${icon('search')} ${current ? t`Réessayer` : t`Chercher son décès`}</button>`}`}</div>`;
}

// The last search in the old newspapers: { id, search, state: 'busy' | 'done' | 'failed', total, papers, message }.
let paperSearch = null;

function pressMarkup(person) {
  const search = pressSearch(data, person);
  if (!search) return '';
  const current = paperSearch?.id === person.id ? paperSearch : null;
  const block = content => `<div class="death-search press-search">${content}</div>`;
  if (current?.state === 'busy') return block(`<p class="profile-empty" role="status">${t`Recherche dans la presse ancienne…`}</p>`);
  const button = (label, wide = false) => `<button type="button" class="secondary" data-find-press${wide ? '="wide"' : ''}>${icon('search')} ${label}</button>`;
  if (!current) return block(button(t`Chercher dans la presse ancienne`));
  if (current.state === 'failed') return block(`<p class="profile-empty" role="status">${html(current.message)}</p>${button(t`Réessayer`, !current.search.town)}`);
  const { names: [name], town, from, to } = current.search;
  const period = t`entre ${from} et ${to}`;
  const papers = current.papers.map(paper => `<li><span class="death-found"><strong>${html(paper.title)}</strong><small>${html(paperDate(paper.date))}</small>
      ${paper.parts ? `<small class="press-excerpt">« ${paper.parts.map(({ text, found }) => found ? `<mark>${html(text)}</mark>` : html(text)).join('')} »</small>` : ''}</span>
      <a class="secondary" href="${html(paperUrl(paper, name))}" target="_blank" rel="noopener noreferrer" aria-label="${html(t`Lire ${paper.title} sur Gallica (nouvel onglet)`)}">${t`Lire`} ${icon('external-link')}</a></li>`).join('');
  const intro = !papers ? town ? t`Aucun journal ne cite « ${name} » près de ${town}, ${period}.` : t`Aucun journal ne cite « ${name} », ${period}.`
    : `${town ? t`« ${name} » près de ${town}, ${period}.` : t`« ${name} », ${period}.`} ${t`Vérifie bien : il peut s’agir d’un homonyme.`}`;
  return block(`<p class="profile-empty" role="status">${html(intro)}</p>${papers ? `<ol>${papers}</ol>` : ''}
    ${current.total > current.papers.length ? `<p class="profile-empty">${html(tn(current.total, '{n} journal trouvé en tout, les premiers sont affichés.', '{n} journaux trouvés en tout, les premiers sont affichés.'))}</p>` : ''}
    ${town ? button(t`Chercher sans le lieu`, true) : ''}`);
}

async function searchPapers(wide) {
  const [project, person] = [data, data.people.get(selected)];
  const search = pressSearch(project, person);
  const request = paperSearch = { id: person.id, search: wide ? { ...search, town: '' } : search, state: 'busy' };
  syncProfile();
  try {
    Object.assign(request, await searchPress(request.search), { state: 'done' });
  } catch (error) {
    Object.assign(request, { state: 'failed', message: error.message });
  }
  if (paperSearch !== request) return;
  if (data !== project) paperSearch = null;
  if (selected === person.id && !showTimeline) syncProfile();
}

async function searchDeath() {
  const [project, person] = [data, data.people.get(selected)];
  const request = deathSearch = { id: person.id, state: 'busy' };
  syncProfile();
  try {
    Object.assign(request, { found: readDeaths(project, person, await searchDeaths(deathQuery(project, person))), state: 'done' });
  } catch (error) {
    reportError(error, 'person');
    Object.assign(request, { state: 'failed', message: error.message });
  }
  // The visitor may have moved on, or the tree changed.
  if (deathSearch !== request) return;
  if (data !== project) deathSearch = null;
  if (selected === person.id && !showTimeline) syncProfile();
}

async function useDeath(index) {
  const found = deathSearch?.id === selected && deathSearch.found?.[index];
  if (!found || savingPerson || !canEdit()) return;
  const id = selected;
  savingPerson = true;
  try {
    const { project } = completeFromDeath(data, id, found);
    await storeProject(project, sourceName, { action: 'edit', subject: project.people.get(id).name });
  } catch (error) {
    reportError(error, 'save');
    $('#profile-status').textContent = error.message;
    return;
  } finally {
    savingPerson = false;
  }
  deathSearch = null;
  rebuild();
  openPerson(id, true, false);
  $('#profile-status').textContent = t`Fiche complétée. Pour revenir en arrière, passe par l’historique de l’arbre.`;
  $('#profile-status').classList.add('is-progress');
}

function personMeta(person, { nickname, sex }) {
  return [nickname && `« ${nickname} »`, sex, fields.dates[1](person), sosaText(person.id)].filter(Boolean).join(' · ');
}

let showTimeline = false;
const timelineOptions = { relatives: true, context: true };
try { Object.assign(timelineOptions, JSON.parse(localStorage.getItem('rameau-timeline'))); } catch { /* Browser storage is optional. */ }

// Room for the strip: the window's content, less its padding and the strip's own margins.
function timelineWidth() {
  const style = getComputedStyle(profileBody);
  return Math.max(200, profileBody.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight) - 24);
}

function setTimeline(shown) {
  if (showTimeline === shown) return;
  showTimeline = shown;
  syncProfile();
  profileBody.scrollTop = 0;
  navigation.sync();
}

// Shows, refreshes or closes the profile window so that it matches the selected person.
function syncProfile() {
  const person = data.people.get(selected);
  if (!person || document.body.classList.contains('welcoming')) {
    if (profileDialog.open) profileDialog.close();
    return;
  }
  const sections = profileSections(person);
  const samePerson = profileDialog.open && profileDialog.dataset.person === person.id;
  const scroll = samePerson ? profileBody.scrollTop : 0;
  profileDialog.dataset.person = person.id;
  $('#profile-title').textContent = person.name;
  $('#profile-meta').textContent = personMeta(person, sections);
  $('#profile-confidential').hidden = !sections.confidential;
  $('#profile-avatar').textContent = person.initials;
  $('#profile-avatar').className = `avatar ${avatarTone(person)}`;
  $('#profile-status').textContent = '';
  $('#profile-status').classList.remove('is-progress');
  $('#profile-read').setAttribute('aria-pressed', String(!showTimeline));
  $('#profile-timeline').setAttribute('aria-pressed', String(showTimeline));
  setMarkup(profileBody, showTimeline
    ? timelineMarkup(data, person, { icon, html, ...timelineOptions, width: timelineWidth(), canEdit: canEdit() })
    : profile(person, sections));
  media.hydrate(profileBody);
  const pictured = media.showPortrait($('#profile-avatar'), person.id);
  const choosable = canChoosePortrait(person);
  const photo = $('#profile-photo');
  photo.disabled = !choosable && !pictured;
  photo.classList.toggle('can-choose', choosable);
  photo.title = !choosable ? pictured ? t`Voir la photo` : '' : pictured ? t`Changer ou recadrer la photo de profil` : t`Ajouter une photo de profil`;
  photo.setAttribute('aria-label', photo.title || t`Photo de profil`);
  if (!profileDialog.open) profileDialog.showModal();
  profileBody.scrollTop = scroll;
  if (!editor.open) profileBody.focus({ preventScroll: true });
}

const canChoosePortrait = person => canEdit() && (canStoreFiles() || portraitChoices(data, person).length > 0);

function closeProfile() {
  showTimeline = false;
  if (selected) openPerson(selected, false, false);
  // The tools window may be waiting underneath.
  tools.refresh();
}

const avatarTone = person => person.sex === 'F' ? 'rose' : person.sex === 'M' ? 'sage' : 'neutral';

function cardMarkup(person) {
  const meta = preferences.map(field => fields[field][1](person)).filter(Boolean);
  const sosa = sosaText(person.id);
  const controls = mode === 'branch' ? Object.entries(branchDirections).map(([direction, [label, action]]) => {
    const hidden = [...branchNeighbors(data, person.id, direction)].filter(id => !visible.has(id)).length;
    return hidden ? `<button type="button" class="branch-expand ${direction}" data-extend="${direction}"
      aria-label="${html(`${action} ${person.name}`)}" title="${html(`${action} ${person.name}`)}">${icon('plus')} ${label} <span>${hidden}</span></button>` : '';
  }).join('') : '';
  return `<button class="card-toggle" type="button" aria-haspopup="dialog" aria-label="${html(t`Ouvrir la fiche de ${person.name}`)}">
      <span class="avatar ${avatarTone(person)}">${html(person.initials)}</span>
      <span class="card-text"><strong>${html(person.name)}</strong>${meta.map(text => `<small>${html(text)}</small>`).join('')}</span>
      <span class="chevron">${icon('chevron-right')}</span>
    </button>${sosa ? `<span class="sosa-badge" title="${html(sosa)}">${html(formatNumber(treeNumbers().get(person.id)[0]))}</span>` : ''}${controls}`;
}

function renderVisibleCards() {
  const margin = 180 / view.zoom;
  const left = -view.x / view.zoom - margin;
  const top = -view.y / view.zoom - margin;
  const right = left + viewport.clientWidth / view.zoom + 2 * margin;
  const bottom = top + viewport.clientHeight / view.zoom + 2 * margin;
  const fragment = document.createDocumentFragment();
  for (const [id, { x, y }] of layout.positions) {
    const visible = view.zoom >= cardDetailZoom && x + cardWidth >= left && x <= right && y + cardHeight >= top && y <= bottom;
    const existing = mountedCards.get(id);
    if (!visible && id !== selected && id !== focused) {
      existing?.remove();
      mountedCards.delete(id);
      continue;
    }
    if (existing) continue;
    const card = document.createElement('article');
    card.dataset.person = id;
    card.className = 'person-card';
    card.style.left = `${x}px`;
    card.style.top = `${y}px`;
    card.style.setProperty('--card-height', `${cardHeight}px`);
    card.style.setProperty('--card-width', `${cardWidth}px`);
    mountedCards.set(id, card);
    updateCard(id);
    fragment.append(card);
  }
  cards.append(fragment);
}

function updateCard(id) {
  const card = mountedCards.get(id);
  if (!card) return;
  card.classList.toggle('focused', id === focused);
  card.classList.toggle('branch-root', mode === 'branch' && id === rootId);
  card.innerHTML = cardMarkup(data.people.get(id));
  media.showPortrait(card.querySelector('.avatar'), id);
}

function findPerson(id) {
  if (mode === 'branch' && id !== rootId) setBranchRoot(id);
  if (mode === 'ancestors' && !layout.positions.has(id)) setAncestorRoot(id);
  openPerson(id, true, mode !== 'branch');
}

function extendBranch(id, direction) {
  const before = layout.positions.get(id);
  const added = [...branchNeighbors(data, id, direction)].filter(relative => !visible.has(relative));
  if (!added.length) return;
  for (const relative of added) visible.add(relative);
  rebuild();
  const after = layout.positions.get(id);
  view.x += (before.x - after.x) * view.zoom;
  view.y += (before.y - after.y) * view.zoom;
  const points = added.map(relative => layout.positions.get(relative));
  const nearest = points.reduce((best, point) => Math.abs(point.x - after.x) < Math.abs(best.x - after.x) ? point : best);
  const targetX = (nearest.x + cardWidth / 2) * view.zoom + view.x;
  const targetY = (nearest.y + cardHeight / 2) * view.zoom + view.y;
  if (targetX < 40 || targetX > viewport.clientWidth - 40) {
    view.x = viewport.clientWidth / 2 - ((after.x + nearest.x + cardWidth) / 2) * view.zoom;
  }
  if (targetY < 48 || targetY > viewport.clientHeight - 55) {
    view.y = viewport.clientHeight / 2 - ((after.y + nearest.y + cardHeight) / 2) * view.zoom;
  }
  const availableX = viewport.clientWidth - layout.width * view.zoom - 24;
  if (availableX >= 24) view.x = Math.max(24, Math.min(view.x, availableX));
  const availableY = viewport.clientHeight - layout.height * view.zoom - 54;
  if (availableY >= 30) view.y = Math.max(30, Math.min(view.y, availableY));
  draw();
  const card = mountedCards.get(id);
  (card?.querySelector(`[data-extend="${direction}"]`) ?? card?.querySelector('.card-toggle'))?.focus({ preventScroll: true });
}

const calm = matchMedia('(prefers-reduced-motion: reduce)');

/** Moves the tree sideways in a short glide, given up as soon as something else moves the tree. */
function glide(distance) {
  if (calm.matches) {
    view.x += distance;
    return;
  }
  const { x: from, zoom } = view;
  const started = performance.now();
  let last = from;
  const step = now => {
    if (view.x !== last || view.zoom !== zoom) return;
    const progress = Math.min(1, Math.max(0, now - started) / 220);
    last = view.x = from + distance * (1 - (1 - progress) ** 3);
    draw();
    if (progress < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

/** The width of the tree left in sight beside an open record; all of it on a small screen, where the record covers everything. */
function roomBesideRecord() {
  const room = viewport.clientWidth - 640;
  return room < 320 ? viewport.clientWidth : room;
}

/** The record covers the right of the tree: a person it would hide moves just enough to stay in sight, when there is room. */
function keepBesideRecord({ x, width = cardWidth }) {
  const room = roomBesideRecord();
  if (room === viewport.clientWidth) return;
  const margin = 16;
  const left = view.x + x * view.zoom;
  const right = left + width * view.zoom;
  if (left < margin) glide(margin - left);
  else if (right > room - margin) glide(Math.max(room - margin - right, margin - left));
}

function openPerson(id, expanded, center) {
  const previous = new Set([selected, focused, id]);
  selected = expanded ? id : null;
  focused = id;
  for (const changed of previous) updateCard(changed);
  renderActivePerson();

  const position = layout.positions.get(id);
  if (center && position) {
    view.zoom = 1;
    const room = expanded ? roomBesideRecord() : viewport.clientWidth;
    view.x = (room - (position.width ?? cardWidth)) / 2 - position.x;
    view.y = viewport.clientHeight * 0.48 - position.y;
  } else if (expanded && position) keepBesideRecord(position);
  draw();
  syncProfile();
  if (!expanded) mountedCards.get(id)?.querySelector('.card-toggle')?.focus({ preventScroll: true });
  navigation.sync();
}

function draw() {
  cards.style.transform = `translate(${view.x}px, ${view.y}px) scale(${view.zoom})`;
  if (mode === 'ancestors') {
    const context = canvas.getContext('2d');
    context.resetTransform();
    context.clearRect(0, 0, canvas.width, canvas.height);
    $('.chart').style.transform = `translate(${view.x}px, ${view.y}px) scale(${view.zoom})`;
    for (const node of $('.chart').querySelectorAll('[data-chart-person]')) node.classList.toggle('is-focused', node.dataset.chartPerson === focused);
  } else {
    const familyIds = new Set([...(data.people.get(selected)?.families || [])].map(family => family.id));
    paintTree(canvas, layout, view, familyIds, cardHeight, treeColors());
    renderVisibleCards();
  }
}

// The lines of the tree are painted, so they do not follow the style sheet by themselves.
let paintColors = null;
function treeColors() {
  if (!paintColors) {
    const style = getComputedStyle(document.documentElement);
    paintColors = Object.fromEntries(['descent', 'union', 'far-card'].map(name => [name, style.getPropertyValue(`--${name}`).trim()]));
  }
  return paintColors;
}
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
  paintColors = null;
  scheduleDraw();
});

let pendingFrame = null;
function scheduleDraw() {
  if (pendingFrame !== null) return;
  pendingFrame = requestAnimationFrame(() => {
    pendingFrame = null;
    draw();
  });
}

function fit(closest = 0.85) {
  const width = viewport.clientWidth;
  const height = viewport.clientHeight;
  view.zoom = Math.min(1, Math.max(Number.EPSILON, Math.min((width - 48) / layout.width, (height - 110) / layout.height)));
  view.x = (width - layout.width * view.zoom) / 2;
  view.y = (height - layout.height * view.zoom) / 2 - 14;
  if (mode === 'branch' && view.zoom < closest) {
    const root = layout.positions.get(rootId);
    view.zoom = closest;
    view.x = width / 2 - (root.x + cardWidth / 2) * view.zoom;
    view.y = height / 2 - (root.y + cardHeight / 2) * view.zoom;
  }
  if (mode === 'ancestors') {
    const bar = $('.ancestor-bar').offsetHeight + 30;
    view.zoom = Math.min(1.4, (width - 32) / layout.width, (height - bar - 14) / layout.height);
    view.x = (width - layout.width * view.zoom) / 2;
    view.y = 14 + (height - bar - 14 - layout.height * view.zoom) / 2;
    if (ancestorChart === 'lives' && view.zoom < 0.8) {
      // The years do not fit: start from the root, with the parents on the left.
      const root = layout.positions.get(rootId);
      view.zoom = 0.9;
      view.x = Math.max(width - 16 - layout.width * view.zoom, Math.min(16, width * 0.45 - root.x * view.zoom));
      view.y = layout.height * view.zoom < height - bar ? (height - bar - layout.height * view.zoom) / 2 : (height - bar) / 2 - root.y * view.zoom;
    }
    if (ancestorChart === 'tree' && view.zoom < 0.7) {
      // Too many generations to read at once: start from the root, on the left.
      const root = layout.positions.get(rootId);
      view.zoom = 0.85;
      view.x = 16;
      view.y = height / 2 - (root.y + root.height / 2) * view.zoom;
    }
  }
  draw();
}

function zoom(multiplier, x = viewport.clientWidth / 2, y = viewport.clientHeight / 2) {
  const next = Math.max(Math.min(0.01, view.zoom), Math.min(2.5, view.zoom * multiplier));
  view.x = x - (x - view.x) * next / view.zoom;
  view.y = y - (y - view.y) * next / view.zoom;
  view.zoom = next;
  scheduleDraw();
}

$('#fit').onclick = () => fit();
$('#chart-add').onclick = () => openEditor(rootId, null, {}, 'family', { role: 'parent' });

const fullscreenButton = $('#fullscreen');
const outsideTree = document.querySelectorAll('.topbar, .tree-header');
let fullscreenFallback = false;
let switchingFullscreen = false;

function isTreeFullscreen() {
  return fullscreenFallback || document.fullscreenElement === viewport;
}

function updateFullscreen() {
  const active = isTreeFullscreen();
  viewport.classList.toggle('tree-fullscreen', active);
  viewport.classList.toggle('tree-fullscreen-fallback', fullscreenFallback);
  document.documentElement.classList.toggle('tree-scroll-lock', fullscreenFallback);
  if (active && searchWrap.parentElement !== fullscreenSearch) fullscreenSearch.append(searchWrap);
  if (!active && searchWrap.parentElement !== searchHome) searchHome.insertBefore(searchWrap, searchNeighbor);
  fullscreenSearch.hidden = !active;
  for (const element of outsideTree) element.inert = active;
  const label = active ? t`Quitter le plein écran` : t`Plein écran`;
  fullscreenButton.setAttribute('aria-label', label);
  fullscreenButton.title = label;
  fullscreenButton.innerHTML = `${icon(active ? 'minimize' : 'maximize')} <span class="wide-label">${active ? t`Quitter` : t`Plein écran`}</span>`;
}

fullscreenButton.addEventListener('click', async () => {
  if (switchingFullscreen) return;
  switchingFullscreen = true;
  try {
    if (fullscreenFallback) {
      fullscreenFallback = false;
    } else if (document.fullscreenElement === viewport) {
      await document.exitFullscreen();
    } else if (document.fullscreenEnabled && viewport.requestFullscreen) {
      try {
        await viewport.requestFullscreen();
      } catch {
        fullscreenFallback = true;
      }
    } else {
      fullscreenFallback = true;
    }
  } finally {
    switchingFullscreen = false;
    updateFullscreen();
    fullscreenButton.focus({ preventScroll: true });
  }
});
document.addEventListener('fullscreenchange', updateFullscreen);

$('#branch-view').onclick = () => {
  if (mode === 'branch') return;
  if (mode === 'ancestors') setBranchRoot(focused ?? rootId);
  else if (focused && focused !== rootId) setBranchRoot(focused);
  else setMode('branch');
};
$('#full-view').onclick = () => { if (mode !== 'full') setMode('full'); };
$('#ancestor-view').onclick = () => { if (mode !== 'ancestors') setAncestorRoot(activePersonId()); };
$('#in').onclick = () => zoom(1.2);
$('#out').onclick = () => zoom(1 / 1.2);
function zoomAtPointer(event, multiplier) {
  const rect = viewport.getBoundingClientRect();
  zoom(multiplier, event.clientX - rect.left - viewport.clientLeft,
    event.clientY - rect.top - viewport.clientTop);
}

function pan(dx, dy) {
  view.x += dx;
  view.y += dy;
  scheduleDraw();
}

const touch = bindTouchNavigation(viewport, {
  pan,
  zoom: (scale, clientX, clientY) => zoomAtPointer({ clientX, clientY }, scale),
});

let pinchScale = null;
viewport.addEventListener('wheel', event => {
  if (event.target.closest('.search-wrap') || (!event.ctrlKey && event.target.closest('.profile-content'))) return;
  event.preventDefault();
  const mode = event.deltaMode;
  const dx = event.deltaX * (mode === 1 ? 16 : mode === 2 ? viewport.clientWidth : 1);
  const dy = event.deltaY * (mode === 1 ? 16 : mode === 2 ? viewport.clientHeight : 1);
  if (event.ctrlKey) {
    if (pinchScale === null && !touch.active) zoomAtPointer(event, Math.exp(-dy * 0.004));
    return;
  }
  pan(-dx, -dy);
}, { passive: false });

// Safari reports a cumulative scale through native gesture events.
viewport.addEventListener('gesturestart', event => {
  event.preventDefault();
  if (!touch.active) pinchScale = 1;
}, { passive: false });
viewport.addEventListener('gesturechange', event => {
  if (touch.active || pinchScale === null || !Number.isFinite(event.scale) || event.scale <= 0) return;
  event.preventDefault();
  zoomAtPointer(event, event.scale / pinchScale);
  pinchScale = event.scale;
}, { passive: false });
viewport.addEventListener('gestureend', event => {
  if (pinchScale === null) return;
  event.preventDefault();
  pinchScale = null;
}, { passive: false });

let drag;
viewport.addEventListener('pointerdown', event => {
  if (event.pointerType === 'touch' || event.button !== 0 || event.target.closest('button, .person-card, .zoom, .legend, .ancestor-bar, .search-wrap')) return;
  drag = { x: event.clientX - view.x, y: event.clientY - view.y, id: event.pointerId };
  // A press on a person of the chart is a click until the pointer really moves.
  if (event.target.closest('[data-chart-person]')) {
    drag.from = { x: event.clientX, y: event.clientY };
    return;
  }
  viewport.setPointerCapture(event.pointerId);
  viewport.classList.add('dragging');
});
viewport.addEventListener('pointermove', event => {
  if (drag?.id !== event.pointerId) return;
  if (drag.from) {
    if (Math.hypot(event.clientX - drag.from.x, event.clientY - drag.from.y) < 5) return;
    drag.from = null;
    viewport.setPointerCapture(event.pointerId);
    viewport.classList.add('dragging');
  }
  view.x = event.clientX - drag.x;
  view.y = event.clientY - drag.y;
  scheduleDraw();
});
for (const name of ['pointerup', 'pointercancel', 'lostpointercapture']) {
  viewport.addEventListener(name, event => {
    if (drag?.id !== event.pointerId) return;
    drag = null;
    viewport.classList.remove('dragging');
  });
}
cards.addEventListener('click', event => {
  const extend = event.target.closest('[data-extend]');
  if (extend) return extendBranch(extend.closest('[data-person]').dataset.person, extend.dataset.extend);
  const toggle = event.target.closest('.card-toggle');
  if (toggle) openPerson(toggle.closest('[data-person]').dataset.person, true, false);
});

$('.chart').addEventListener('click', event => {
  const target = event.target.closest('[data-chart-person]');
  if (target) openPerson(target.dataset.chartPerson, true, false);
});
$('.chart').addEventListener('keydown', event => {
  const target = event.target.closest('[data-chart-person]');
  if (!target || !['Enter', ' '].includes(event.key)) return;
  event.preventDefault();
  openPerson(target.dataset.chartPerson, true, false);
});

profileDialog.addEventListener('click', event => {
  if (event.target === profileDialog) return closeProfile();
  const section = event.target.closest('[data-edit-section]');
  if (section) return openEditor(selected, null, {}, section.dataset.editSection, null, section.dataset.union);
  const link = event.target.closest('[data-link]');
  if (link) {
    const anchorId = selected;
    // On a shared profile, only new people can be added: linking existing ones would change other profiles.
    const request = { anchorId, role: link.dataset.link, familyId: link.dataset.family };
    const { error } = planLink(data, request);
    if (error) return void ($('#profile-status').textContent = error);
    return openEditor(null, request, relativePrefill(data, request));
  }
  if (event.target.closest('[data-sign-in]')) return void auth.open('signin');
  if (event.target.closest('[data-find-death]')) return void searchDeath();
  const press = event.target.closest('[data-find-press]');
  if (press) return void searchPapers(press.dataset.findPress === 'wide');
  const death = event.target.closest('[data-death]');
  if (death) return void useDeath(Number(death.dataset.death));
  const point = event.target.closest('[data-entries]');
  if (point) {
    for (const row of profileBody.querySelectorAll('.moment.is-found')) row.classList.remove('is-found');
    const moments = point.dataset.entries.split(' ').map(index => $(`#moment-${index}`));
    for (const row of moments) row.classList.add('is-found');
    moments[0].scrollIntoView({ block: 'center', behavior: 'smooth' });
    return;
  }
  if (event.target.closest('#profile-photo')) return canChoosePortrait(data.people.get(selected)) ? portrait.open() : media.openPortrait();
  if (event.target.closest('[data-media-add]')) return media.choose();
  const thumb = event.target.closest('[data-media]');
  if (thumb) return media.open(Number(thumb.dataset.media));
  const jump = event.target.closest('[data-jump]');
  if (jump) findPerson(jump.dataset.jump);
});
profileDialog.addEventListener('cancel', event => {
  event.preventDefault();
  if (!savingPerson) closeProfile();
});
$('#close-profile').onclick = closeProfile;
$('#profile-edit').onclick = () => openEditor(selected);
$('#profile-read').onclick = () => setTimeline(false);
$('#profile-timeline').onclick = () => setTimeline(true);
let timelineRoom = 0;
new ResizeObserver(() => {
  // The strip gathers its points according to the room it has.
  if (timelineRoom === profileBody.clientWidth) return;
  timelineRoom = profileBody.clientWidth;
  if (showTimeline && profileDialog.open && !editor.open) syncProfile();
}).observe(profileBody);
profileBody.addEventListener('change', event => {
  const option = event.target.dataset.timelineOption;
  if (!option) return;
  timelineOptions[option] = event.target.checked;
  try { localStorage.setItem('rameau-timeline', JSON.stringify(timelineOptions)); } catch { /* Browser storage is optional. */ }
  syncProfile();
  profileBody.querySelector(`[data-timeline-option="${option}"]`)?.focus({ preventScroll: true });
});
$('#profile-kinship').onclick = () => {
  const id = selected;
  closeProfile();
  tools.open('kinship', { a: id });
};
$('#profile-center').onclick = () => {
  tools.close();
  setBranchRoot(selected);
  syncProfile();
  mountedCards.get(rootId)?.querySelector('.card-toggle')?.focus({ preventScroll: true });
};

function setActiveResult(index) {
  const options = [...results.querySelectorAll('[role="option"]')];
  activeResult = options.length ? (index + options.length) % options.length : -1;
  options.forEach((option, at) => option.setAttribute('aria-selected', String(at === activeResult)));
  const active = options[activeResult];
  if (active) {
    search.setAttribute('aria-activedescendant', active.id);
    active.scrollIntoView({ block: 'nearest' });
  } else search.removeAttribute('aria-activedescendant');
}
function showResults(open) {
  results.hidden = !open;
  search.setAttribute('aria-expanded', String(open));
  if (!open) setActiveResult(-1);
}
function highlighted(text, query) {
  let out = '';
  let from = 0;
  for (const [start, end] of matchRanges(text, query)) {
    out += `${html(text.slice(from, start))}<mark>${html(text.slice(start, end))}</mark>`;
    from = end;
  }
  return out + html(text.slice(from));
}
function renderSearch() {
  const query = search.value;
  const { matches, total } = searchPeople(data.people.values(), query);
  searchMatches = matches;
  if (!searchTerms(query).length) return showResults(false);
  const rows = matches.map((person, index) => {
    const meta = [fields.dates[1](person), person.place].filter(Boolean).join(' · ');
    return `<li id="result-${index}" role="option" aria-selected="false" data-result="${html(person.id)}">
      <span class="avatar ${avatarTone(person)}" aria-hidden="true">${html(person.initials)}</span>
      <span class="result-text"><span class="result-name">${highlighted(person.name, query)}</span>${meta ? `<span class="result-meta">${html(meta)}</span>` : ''}</span>
    </li>`;
  }).join('');
  const more = total - matches.length;
  results.innerHTML = matches.length
    ? `<ul role="listbox" aria-label="${t`Personnes trouvées`}">${rows}</ul>${more > 0 ? `<p class="results-more">${tn(more, '{n} autre personne · précise ta recherche', '{n} autres personnes · précise ta recherche')}</p>` : ''}`
    : `<p class="results-empty">${t`Aucune personne ne correspond à « ${html(query.trim())} ».`}</p>`;
  for (const row of results.querySelectorAll('[data-result]')) media.showPortrait(row.querySelector('.avatar'), row.dataset.result);
  showResults(true);
  setActiveResult(matches.length ? 0 : -1);
}
search.addEventListener('input', renderSearch);
search.addEventListener('focus', () => { if (search.value.trim() && results.hidden) renderSearch(); });
function selectSearchResult(id) {
  search.value = data.people.get(id).name;
  showResults(false);
  search.blur();
  findPerson(id);
}

search.addEventListener('keydown', event => {
  if (event.isComposing || results.hidden) return;
  if (event.key === 'Enter' && searchMatches?.length) {
    event.preventDefault();
    selectSearchResult(searchMatches[Math.max(activeResult, 0)].id);
  }
  if (event.key === 'Escape') {
    event.preventDefault();
    event.stopPropagation();
    showResults(false);
  }
  if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
    event.preventDefault();
    setActiveResult(activeResult + (event.key === 'ArrowDown' ? 1 : -1));
  }
});
results.addEventListener('mousedown', event => event.preventDefault());
results.addEventListener('mousemove', event => {
  const option = event.target.closest('[role="option"]');
  if (option) setActiveResult([...results.querySelectorAll('[role="option"]')].indexOf(option));
});
results.addEventListener('click', event => {
  const result = event.target.closest('[data-result]');
  if (!result) return;
  selectSearchResult(result.dataset.result);
});
document.addEventListener('click', event => {
  const path = event.composedPath();
  if (!path.includes(searchWrap) && !path.includes(fullscreenButton)) showResults(false);
});
document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && fullscreenFallback && !document.querySelector('dialog[open]')) {
    event.preventDefault();
    fullscreenFallback = false;
    updateFullscreen();
    fullscreenButton.focus({ preventScroll: true });
    return;
  }
  if (event.defaultPrevented || event.isComposing || document.body.classList.contains('welcoming')) return;
  const typing = event.target.matches?.('input:not([type="checkbox"], [type="radio"]), textarea, select, [contenteditable]');
  const place = opened.length ? { [profileDialog.id]: 'person', 'tools-dialog': 'tools', [editor.id]: 'edit' }[opened.at(-1).element.id] ?? '' : 'tree';
  const action = shortcutFor(event, place, typing);
  // Arrows belong to the radio buttons and the scrolling areas that have the focus.
  if (!action || event.repeat && !['move', 'pan', 'zoomIn', 'zoomOut'].includes(action.name)) return;
  event.preventDefault();
  shortcuts[action.name](action.value);
});

const shortcuts = {
  help: () => openPlain(shortcutsDialog),
  search: () => search.focus(),
  trees: () => openTreeMenu(),
  new: () => canEdit() && openEditor(),
  open: () => openPerson(activePersonId(), true, false),
  edit: () => canEdit() && openEditor(activePersonId()),
  centred: () => $('#branch-view').click(),
  ancestors: () => $('#ancestor-view').click(),
  full: () => $('#full-view').click(),
  zoomIn: () => zoom(1.2),
  zoomOut: () => zoom(1 / 1.2),
  fit: () => fit(),
  fullscreen: () => fullscreenButton.click(),
  move: walk,
  pan: direction => pan(direction === 'left' ? 100 : direction === 'right' ? -100 : 0,
    direction === 'up' ? 100 : direction === 'down' ? -100 : 0),
  tool: tab => (tab !== 'history' || canEdit()) && tools.open(tab, tab === 'kinship' ? { a: activePersonId() } : null),
  save: () => $('#person-form').requestSubmit(),
  'person-edit': () => canEdit() && openEditor(selected),
  'person-timeline': () => setTimeline(!showTimeline),
  'person-centre': () => $('#profile-center').click(),
  'person-kinship': () => $('#profile-kinship').click(),
};

/** Moves to the next person with the arrows, unfolding the branch when the relative is not shown yet. */
function walk(direction) {
  const from = activePersonId();
  if (!from) return;
  if (!focused) return openPerson(from, false, false);
  const { origins, unions } = familyOverview(data, from);
  const family = {
    up: origins.flatMap(item => item.parents), down: unions.flatMap(item => item.children),
    side: [...unions.flatMap(item => item.partners), ...origins.flatMap(item => item.siblings)],
  };
  const chart = mode === 'ancestors' && ancestorChart === 'tree';
  const relatives = { up: chart ? [] : family.up, down: chart ? [] : family.down, left: chart ? family.down : family.side, right: chart ? family.up : family.side }[direction];
  if (mode === 'branch' && relatives.length && !relatives.some(id => layout.positions.has(id))) {
    if (direction === 'up') extendBranch(from, 'ancestors');
    if (direction === 'down') extendBranch(from, 'descendants');
  }
  const next = neighbour(layout.positions, from, direction, new Set(relatives));
  if (!next) return;
  openPerson(next, false, false);
  keepInView(next);
}

function keepInView(id) {
  const { x, y, width = cardWidth, height = cardHeight } = layout.positions.get(id);
  const [left, top] = [x * view.zoom + view.x, y * view.zoom + view.y];
  const margin = 60;
  const shift = (start, size, room) => start < margin ? margin - start : start + size > room - margin ? room - margin - start - size : 0;
  view.x += shift(left, width * view.zoom, viewport.clientWidth);
  view.y += shift(top, height * view.zoom, viewport.clientHeight);
  draw();
}

const fileInput = $('#file');
fileInput.addEventListener('change', () => {
  const [file] = fileInput.files;
  fileInput.value = '';
  if (!file) return;
  if (document.body.classList.contains('welcoming')) hideWelcome();
  importFile(file);
});

/** Reads a file, then asks whether it completes the open tree or opens on its own. The example is never completed. */
async function importFile(file) {
  if (storingImport || savingPerson) return;
  const current = ++importVersion;
  stopImportRead();
  const controller = new AbortController();
  readingImport = controller;
  renderImportNotice();
  const asks = !demoActive && canEdit();
  if (asks) {
    $('#file-status').textContent = '';
    importDialog.reading(file.name);
  } else {
    importDialog.close();
    $('#file-status').textContent = t`Lecture du fichier…`;
  }
  try {
    const result = await readImport(file, controller.signal);
    if (current !== importVersion) return;
    readingImport = null;
    const read = { ...result, name: file.name.replace(/\.(?:zip|gdz)$/i, '') };
    if (asks) {
      renderImportNotice();
      await importDialog.review(read);
    } else if (read.twins.length) {
      $('#file-status').textContent = '';
      await importDialog.review(read, true);
    } else await openImported(read);
  } catch (error) {
    if (current !== importVersion) return;
    reportError(error, 'import');
    if (asks) importDialog.fail(error);
    else $('#file-status').textContent = error.message || t`Impossible de lire ce fichier.`;
  } finally {
    if (readingImport === controller) stopImportRead();
  }
}

async function openImported({ name, project, files, issues }) {
  const current = ++importVersion;
  setData(project, name, false);
  rememberTree(null);
  $('#file-status').textContent = '';
  importIssues = issues;
  importedFiles = files.size ? files : null;
  renderImportNotice();
  // The account and archives with files are saved immediately. A plain local GED can be saved on request.
  if (!account && !files.size) return;
  $('#file-status').textContent = account ? t`Enregistrement dans ton compte…` : t`Enregistrement sur cet appareil…`;
  storingImport = true;
  renderImportNotice();
  try {
    const missed = await storeProject(project, name);
    if (current === importVersion && !missed) $('#file-status').textContent = '';
  } catch (error) {
    reportError(error, 'save');
    if (current === importVersion) $('#file-status').textContent = t`${error.message || t`Enregistrement impossible.`} L’arbre reste ouvert.`;
  } finally {
    storingImport = false;
    renderImportNotice();
  }
}

async function addImported({ name, files, issues }, { base, pairs }, { project, added, completed }) {
  if (savingPerson) throw new Error(t`Un enregistrement est déjà en cours.`);
  if (base !== data || !canEdit()) throw new Error(t`L’arbre a changé entre-temps. Importe à nouveau le fichier.`);
  savingPerson = true;
  const waiting = importedFiles;
  const fresh = filesToStore(base, project, files);
  if (fresh.size) importedFiles = new Map([...waiting ?? [], ...fresh]);
  try {
    await storeProject(project, sourceName, { action: 'import', subject: name });
  } catch (error) {
    importedFiles = waiting;
    throw error;
  } finally {
    savingPerson = false;
  }
  importIssues = issues;
  addedFile = { name, added: added.length, completed: completed.length, revision: activeTree.revision };
  // Without anyone in common, the newcomers have no link to the people on screen.
  if (!pairs.length && added.length) setBranchRoot(added[0]);
  else showChangedTree();
  renderImportNotice();
}

const importDialog = createImportDialog($('#import-dialog'), {
  icon, html, lifespan: fields.dates[1], getProject: () => data, treeName: () => sourceName.replace(/\.ged(?:com)?$/i, ''),
  unsaved: () => !activeTree, choose: () => fileInput.click(), openAsNew: openImported, add: addImported,
  cancel() {
    importVersion++;
    stopImportRead();
  },
});

function stopImportRead() {
  if (!readingImport) return;
  readingImport.abort();
  readingImport = null;
  renderImportNotice();
}

function readImport(file, signal) {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('./import-worker.js', import.meta.url), { type: 'module', name: language });
    const finish = (callback, value) => {
      signal.removeEventListener('abort', abort);
      worker.terminate();
      callback(value);
    };
    const abort = () => finish(reject, new DOMException(t`Import interrompu.`, 'AbortError'));
    signal.addEventListener('abort', abort, { once: true });
    worker.onmessage = ({ data: result }) => result.error ? finish(reject, new Error(result.error)) : finish(resolve, result);
    worker.onerror = () => finish(reject, new Error(t`Impossible de lancer la lecture du fichier.`));
    worker.onmessageerror = () => finish(reject, new Error(t`Impossible de récupérer le résultat de la lecture.`));
    worker.postMessage(file);
  });
}

function loadDemo() {
  if (storingImport) return;
  importVersion++;
  stopImportRead();
  $('#file-status').textContent = '';
  setData(parseGedcom(demo), t`Famille Moreau`, true);
}
const cardSample = { name: 'Lucie Bernard', initials: 'LB', sex: 'F', birth: '1931', death: '2014', place: 'Amboise', job: t`Institutrice`, residence: 'Tours' };
const choice = (value, label, checked, help = '') => `<label class="choice"><input type="checkbox" value="${value}"${checked ? ' checked' : ''}>
  <span>${label}${help && `<small>${help}</small>`}</span></label>`;
function renderSettings() {
  $('#choices').innerHTML = Object.entries(fields).map(([field, [label]]) => choice(field, label, preferences.includes(field))).join('');
  $('#search-sites').innerHTML = Object.entries(searchSites).map(([site, { name, help }]) => choice(site, name, onlineSites.includes(site), help)).join('');
  renderCardPreview();
}
function renderCardPreview() {
  $('#card-preview').innerHTML = `<span class="avatar ${avatarTone(cardSample)}">${cardSample.initials}</span>
    <span class="card-text"><strong>${cardSample.name}</strong>${preferences.map(field => `<small>${fields[field][1](cardSample)}</small>`).join('')}</span>`;
}
function changeLanguage(code) {
  saveLanguage(code);
  location.reload();
}
function openSettings(section) {
  $('#settings-status').textContent = '';
  renderSettings();
  renderInstall();
  openPlain(dialog);
  dialog.querySelector('.sheet-body').scrollTop = 0;
  if (!section) return;
  $(`#${section}`).scrollIntoView({ block: 'start' });
  $(`#${section} input`).focus({ preventScroll: true });
}
$('#choices').addEventListener('change', () => {
  $('#settings-status').textContent = '';
  preferences = [...$('#choices').querySelectorAll('input:checked')].map(input => input.value);
  try { localStorage.setItem(preferenceKeys.fields, JSON.stringify(preferences)); } catch { /* Browser storage is optional. */ }
  renderCardPreview();
  rebuild();
  draw();
});
$('#search-sites').addEventListener('change', () => {
  $('#settings-status').textContent = '';
  onlineSites = [...$('#search-sites').querySelectorAll('input:checked')].map(input => input.value);
  try { localStorage.setItem(preferenceKeys.onlineSearch, JSON.stringify(onlineSites)); } catch { /* Browser storage is optional. */ }
  syncProfile();
});
$('#languages').addEventListener('change', event => {
  if (!activeTree && !demoActive) {
    $(`#languages [value="${language}"]`).checked = true;
    $('#settings-status').textContent = t`Enregistre d’abord l’arbre importé : changer de langue recharge la page.`;
    return;
  }
  changeLanguage(event.target.value);
});
$('#reset-settings').addEventListener('click', () => {
  preferences = [...defaultFields];
  onlineSites = [];
  try {
    for (const key of Object.values(preferenceKeys)) localStorage.removeItem(key);
  } catch { /* Browser storage is optional. */ }
  renderSettings();
  rebuild();
  draw();
  syncProfile();
  $('#settings-status').textContent = t`Réglages réinitialisés.`;
});
function renderInstall() {
  const { text, button } = installHint();
  $('#install-app').hidden = appInstalled();
  $('#install-text').textContent = text;
  $('#install').hidden = !button;
}
onInstallChange(renderInstall);
$('#install').onclick = promptInstall;

function rememberTree(id) {
  try {
    if (id) localStorage.setItem('rameau-active-tree', id);
    else localStorage.removeItem('rameau-active-tree');
  } catch { /* Saved trees can still be opened from the list. */ }
}

async function fillTreeMenu() {
  let trees = [];
  let cloud = { owned: [], shared: [] };
  let cloudError = '';
  await Promise.all([
    listLocalTrees().then(list => { trees = list; }, () => { /* The example and import stay available. */ }),
    account && listCloudTrees().then(list => { cloud = list; }, error => { cloudError = error.message; }),
  ]);
  const names = [...trees, ...cloud.owned].map(tree => tree.name);
  const entry = (attrs, symbol, title, detail = '') => `<button type="button" role="menuitem" ${attrs}><span class="menu-check">${icon(symbol)}</span>
    <span class="menu-text"><strong>${title}</strong>${detail ? `<small>${detail}</small>` : ''}</span></button>`;
  const item = ({ attrs, checked, title, detail, edit = null }) => {
    const row = `<button type="button" role="menuitemradio" aria-checked="${checked}" ${attrs}>
      <span class="menu-check">${checked ? icon('check') : ''}</span>
      <span class="menu-text"><strong>${html(title)}</strong>${detail ? `<small>${html(detail)}</small>` : ''}</span>
    </button>`;
    const label = html(t`Modifier « ${title} »`);
    return edit === null ? row : `<div class="menu-row" role="none">${row}
      <button type="button" role="menuitem" class="menu-side" data-rename="${html(edit.id)}" data-name="${html(title)}" data-about="${html(edit.about ?? '')}" aria-label="${label}" title="${label}">${icon('pencil')}</button></div>`;
  };
  const treeItem = (tree, editable) => {
    const [people, changed] = treeFacts(tree);
    // The date only helps to tell two trees of the same name apart.
    const twin = names.filter(name => name === tree.name).length > 1;
    return item({
      attrs: `data-tree="${html(tree.id)}"`, checked: tree.id === activeTree?.id, title: tree.name,
      detail: [people, (twin || !people) && changed].filter(Boolean).join(' · '),
      edit: editable ? { id: tree.id, about: treeAbout(tree) } : null,
    });
  };
  const cloudRows = cloud.owned.map(tree => treeItem(tree, !cloud.offline));
  const sharedRows = cloud.shared.map(tree => item({
    attrs: `data-tree="${html(tree.id)}"`, checked: tree.id === activeTree?.id, title: tree.name,
    detail: [t`de ${tree.owner}`, tree.nodes ? mayComplete(tree.nodes) : t`lecture seule`].join(' · '),
  }));
  const rows = trees.map(tree => treeItem(tree, true));
  if (!activeTree && !demoActive) {
    (account ? cloudRows : rows).unshift(item({ attrs: 'disabled', checked: true, title: sourceName,
      detail: `${peopleCount(data.people.size)} · ${t`pas encore enregistré`}`, edit: canRename() ? { id: '' } : null }));
  }
  const label = text => `<p class="menu-label">${text}</p>`;
  const list = [];
  if (cloudError) list.push(`${label(t`Mes arbres`)}<p class="menu-empty">${html(cloudError)}</p>`);
  else if (cloudRows.length) list.push(label(cloud.offline ? t`Mes arbres · copies hors ligne` : t`Mes arbres`) + cloudRows.join(''));
  if (rows.length) list.push(label(account ? t`Sur cet appareil seulement` : t`Mes arbres`) + rows.join(''));
  if (sharedRows.length || cloud.waiting) {
    list.push(`${label(t`Partagés avec moi`)}${sharedRows.join('')}${cloud.waiting ? `<a role="menuitem" class="menu-link" href="${html(emailCodeUrl(backAddress()))}"><span class="menu-check">${icon('mail-check')}</span>
      <span class="menu-text"><strong>${tn(cloud.waiting, '{n} arbre t’attend', '{n} arbres t’attendent')}</strong><small>${cloud.waiting > 1 ? t`Confirme ton adresse avec un code reçu par email pour les ouvrir.` : t`Confirme ton adresse avec un code reçu par email pour l’ouvrir.`}</small></span></a>` : ''}`);
  }
  const actions = [
    canEdit() && entry('data-act', 'scan-text', t`Compléter avec un acte…`),
    activeTree && !activeTree.cloud && account && !account.offline && entry('data-upload', 'cloud', t`Copier dans mon compte`, t`Pour le retrouver partout et le partager.`),
    activeTree?.cloud && canEdit() && entry('data-share', 'share-2', t`Partager…`),
    entry('data-export', 'download', t`Exporter…`),
  ].filter(Boolean);
  // The example is not one of the trees shared by someone.
  treeMenu.innerHTML = `${list.join('')}${sharedRows.length || cloud.waiting ? '<hr>' : ''}
    ${item({ attrs: 'data-demo', checked: demoActive, title: t`Arbre d’exemple` })}
    ${entry('data-import', 'upload', t`Importer un fichier GEDCOM…`)}
    <hr>
    ${label(t`Dans « ${html(sourceName)} »`)}
    ${actions.join('')}`;
}
/** How many people a tree has, and when it changed. */
const treeFacts = tree => [tree.people ? peopleCount(tree.people) : '',
  t`modifié le ${new Date(tree.updatedAt).toLocaleString(locale, { dateStyle: 'short', timeStyle: 'short' })}`];
const treeAbout = tree => tree.updatedAt ? treeFacts(tree).filter(Boolean).join(' · ') : '';
const { open: openTreeMenu, close: closeTreeMenu } = createMenu(treeButton, treeMenu, fillTreeMenu);
treeMenu.addEventListener('click', event => {
  const choice = event.target.closest('button');
  if (!choice || choice.disabled || storingImport) return;
  closeTreeMenu();
  if (choice.dataset.tree && choice.dataset.tree !== activeTree?.id) openSavedTree(choice.dataset.tree);
  if (choice.hasAttribute('data-demo') && !demoActive) {
    loadDemo();
    rememberTree(null);
  }
  if (choice.hasAttribute('data-rename')) openRename(choice.dataset.rename, choice.dataset.name, choice.dataset.about);
  if (choice.hasAttribute('data-share')) openShares();
  if (choice.hasAttribute('data-import')) fileInput.click();
  if (choice.hasAttribute('data-act')) actReader.open();
  if (choice.hasAttribute('data-export')) openExport();
  if (choice.hasAttribute('data-upload')) uploadActiveTree();
});
// The example cannot be renamed, nor can a tree shared by someone else.
const canRename = () => !demoActive && !storingImport && canEdit();
const renameDialog = $('#rename-dialog');
const renameInput = $('#rename-name');
let renaming = false;
// The tree being changed: { id, name }, without an id for a file that is not saved yet.
let renamed = null;

function openRename(id, name, about = '') {
  renamed = { id, name };
  $('#rename-about').textContent = about;
  $('#delete-tree').hidden = !id;
  askDelete(false);
  treeButton.focus({ preventScroll: true });
  renameInput.value = name;
  $('#rename-error').textContent = '';
  renameDialog.showModal();
  renameInput.select();
}

$('#rename-form').addEventListener('submit', async event => {
  event.preventDefault();
  if (renaming) return;
  const name = renameInput.value.trim();
  if (!name) {
    $('#rename-error').textContent = t`Donne un nom à cet arbre.`;
    return;
  }
  if (name === renamed.name) return renameDialog.close();
  const { id } = renamed;
  renaming = true;
  $('#save-rename').disabled = true;
  $('#rename-error').textContent = '';
  try {
    if (!id) {
      // Renaming an imported file is its first change: it gets saved under the new name.
      await storeProject(data, name);
    } else {
      const saved = isCloudId(id) ? await renameCloudTree(id, name) : await renameLocalTree(id, name);
      if (activeTree?.id === id) {
        // Keep our revision: a newer one on the server means changes that are not loaded here.
        activeTree = { ...activeTree, name: saved.name };
        sourceName = saved.name;
        $('#filename').textContent = sourceName;
      } else openTreeMenu();
    }
    renderActivePerson();
    renameDialog.close();
  } catch (error) {
    reportError(error, 'rename');
    $('#rename-error').textContent = error.message || t`Impossible de renommer cet arbre.`;
  } finally {
    renaming = false;
    $('#save-rename').disabled = false;
  }
});
/** Deleting cannot be undone: the window first says what will be lost. */
function askDelete(asking) {
  const { id, name } = renamed;
  $('#rename-form').hidden = $('#rename-actions').hidden = asking;
  $('#delete-warning').hidden = $('#delete-actions').hidden = !asking;
  $('#rename-title').textContent = asking ? t`Supprimer cet arbre ?` : t`Modifier l’arbre`;
  $('#delete-warning').innerHTML = `<p>${isCloudId(id)
    ? t`<strong>« ${html(name)} »</strong> sera effacé de ton compte. Les personnes avec qui tu le partages n’y auront plus accès.`
    : t`<strong>« ${html(name)} »</strong> sera effacé de cet appareil. Ton fichier GEDCOM d’origine n’est pas touché.`}</p>
    <p>${t`Tu ne pourras pas le récupérer. Pour en garder une copie, exporte-le d’abord.`}</p>`;
}
$('#delete-tree').onclick = () => { askDelete(true); $('#keep-tree').focus(); };
$('#keep-tree').onclick = () => { if (!renaming) { askDelete(false); $('#delete-tree').focus(); } };
$('#confirm-delete').onclick = async () => {
  if (renaming) return;
  const { id, name } = renamed;
  renaming = true;
  $('#confirm-delete').disabled = true;
  $('#rename-error').textContent = '';
  try {
    await removeTree(id, name);
    renameDialog.close();
  } catch (error) {
    reportError(error, 'rename');
    $('#rename-error').textContent = error.message || t`Impossible de supprimer cet arbre.`;
  } finally {
    renaming = false;
    $('#confirm-delete').disabled = false;
  }
};
for (const id of ['#close-rename', '#cancel-rename']) {
  $(id).onclick = () => { if (!renaming) renameDialog.close(); };
}
renameDialog.addEventListener('cancel', event => {
  if (renaming) event.preventDefault();
});

async function removeTree(id, name) {
  const cloud = isCloudId(id);
  if (cloud) await deleteCloudTree(id);
  else {
    await deleteLocalTree(id);
    await forgetTree(id).catch(() => {});
  }
  if (activeTree?.id === id) {
    loadDemo();
    rememberTree(null);
  }
  $('#file-status').textContent = t`« ${name} » a été supprimé ${cloud ? t`de ton compte` : t`de cet appareil`}.`;
}

/** Resolves to false when the tree could not be opened, null when something else was opened meanwhile. */
async function openSavedTree(id) {
  if (storingImport) return false;
  const current = ++importVersion;
  stopImportRead();
  try {
    const { tree, project } = isCloudId(id) ? await loadCloudTree(id) : await loadLocalTree(id)
      .then(({ tree, roots }) => ({ tree, project: buildProject(roots) }));
    if (current !== importVersion) return null;
    setData(project, tree.name, false, tree);
    rememberTree(tree.id);
    $('#file-status').textContent = '';
    return true;
  } catch (error) {
    reportError(error, 'open');
    if (current !== importVersion) return null;
    $('#file-status').textContent = error.message || t`Impossible d’ouvrir cet arbre.`;
    return false;
  }
}

/** Opens the current tree again, on the same screen. */
async function reopenTree() {
  const { view: seen, windows } = currentRoute();
  if (await openSavedTree(activeTree.id)) showScreen({ view: seen, windows });
}


let indexedProject;
let suggestionIndex;
let suggestionBuild;
const editorSuggestions = attachEditorSuggestions(editor, (pool, input) =>
  searchSuggestions(suggestionIndex, pool, input).map(({ value, label }) =>
    pool === 'date' ? { value: dateInputText(value), label }
      : pool === 'place' ? { value: formatPlace(value, data.placesReversed), label: formatPlace(value, data.placesReversed) }
        : { value, label }));
const personEditor = createPersonEditor(editor, { icon, html, onSave: savePersonFromEditor, onClose: leaveEditor, onSection: () => navigation.sync(), lifespan: fields.dates[1], findPeople, showPortrait: (avatar, id) => media.showPortrait(avatar, id) });

function invalidateEditorSuggestions() {
  suggestionBuild?.abort();
  indexedProject = null;
  suggestionIndex = null;
}

function prepareEditorSuggestions(project) {
  if (indexedProject === project) return;
  invalidateEditorSuggestions();
  indexedProject = project;
  suggestionBuild = new AbortController();
  const { signal } = suggestionBuild;
  // Let the browser open and paint the editor before collecting suggestions.
  setTimeout(async () => {
    if (signal.aborted) return;
    const index = await buildSuggestionIndex(project, signal);
    if (signal.aborted) return;
    suggestionIndex = index;
    editorSuggestions.refresh();
  }, 0);
}

// Reading and editing are two modes of one window: the editor opens over the profile,
// which shows again when it closes.
function leaveEditor(closeAll) {
  const wasEditing = Boolean(editing?.id);
  editing = null;
  if (closeAll && wasEditing) closeProfile();
  else if (profileDialog.open) profileBody.focus({ preventScroll: true });
}

function openEditor(id = null, link = null, prefill = {}, section = '', adding = null, union = '') {
  if (storingImport) return;
  importVersion++;
  stopImportRead();
  $('#file-status').textContent = '';
  editing = { id, link, newTree: demoActive && !id && !link };
  const person = data.people.get(id);
  if (person && selected !== id) openPerson(id, true, false);
  personEditor.show({
    project: editing.newTree ? emptyTree() : data, id: person ? id : null, prefill,
    canLink: canEdit() && !link, adding, union, section, existing: Boolean(person), canHide: canEdit(),
    eyebrow: person ? '' : link ? linkTitle(link) : t`Ajouter une personne`,
    context: person ? personMeta(person, profileSections(person)) : link ? linkContext(link) : editing.newTree ? t`Cette fiche commencera un nouvel arbre local.` : '',
  });
  $('#editor-from-act').hidden = Boolean(person || link);
  prepareEditorSuggestions(data);
}
$('#editor-from-act').onclick = () => {
  editor.close();
  actReader.open();
};

async function savePersonFromEditor(form, initial) {
  if (savingPerson || !editing) return;
  const { id, link, newTree } = editing;
  const base = newTree ? emptyTree() : data;
  const shared = !canEdit();
  if (shared && (id || !link)) throw new Error(t`Cet arbre est partagé en lecture seule.`);
  // Check the form locally first, so mistakes show without a round trip.
  let saved = saveEditedPerson(base, form, initial, link);
  savingPerson = true;
  try {
    if (shared) saved = { id: await addSharedRelative(link, sharedFields(form)) };
    else {
      const { name } = saved.project.people.get(saved.id);
      await storeProject(saved.project, newTree ? name : sourceName, { action: id ? 'edit' : 'create', subject: name, base });
    }
  } finally {
    savingPerson = false;
  }
  editing = null;
  if (newTree || (!id && !link)) setBranchRoot(saved.id);
  else {
    if (mode === 'branch') for (const person of [...id ? [] : [saved.id], ...saved.linked ?? []]) visible.add(person);
    rebuild();
  }
  if (link) openPerson(link.anchorId, true, false);
  else openPerson(saved.id, true, !id);
}

// On a shared tree the server adds the relative from the common fields only.
function sharedFields(form) {
  const item = tag => form.items.find(entry => entry.tag === tag);
  const { given, surname, suffix } = form.name;
  return {
    given, surname, suffix, sex: form.sex,
    birthDate: item('BIRT')?.fields.DATE ?? '', birthPlace: item('BIRT')?.fields.PLAC ?? '',
    deathDate: item('DEAT')?.fields.DATE ?? '', deathPlace: item('DEAT')?.fields.PLAC ?? '',
    job: item('OCCU')?.value ?? '', residence: item('RESI')?.fields.PLAC ?? '', note: form.notes[0]?.text ?? '',
  };
}

// change: { action, subject, undoes, base } describes what is being saved, for the history of the tree.
async function storeProject(project, name, { base = data, ...entry } = {}) {
  const files = importedFiles;
  const records = entry.action ? diffRecords(base.roots, project.roots) : [];
  const change = records.length ? { ...entry, records } : null;
  const ignored = activeTree ? null : loadIgnored();
  const firstSosa = activeTree ? null : sosaRoot();
  if (activeTree?.cloud) {
    if (!canEdit()) throw new Error(t`Cet arbre est partagé en lecture seule.`);
    try {
      activeTree = await saveCloudTree(activeTree, project, change);
    } catch (error) {
      if (error instanceof ConflictError) offerReload(error.message);
      throw error;
    }
  } else if (!activeTree && account) {
    activeTree = await createCloudTree(name, project, change);
  } else {
    const tree = activeTree ?? { id: newTreeKey(), revision: 0, name };
    activeTree = await saveLocalTree(tree, project);
    if (change) await addLocalChange(activeTree.id, activeTree.revision, change).catch(() => { /* The tree is saved all the same. */ });
    // Ask the browser not to evict saved trees when storage runs low.
    navigator.storage?.persist?.().catch(() => {});
  }
  rememberTree(activeTree.id);
  // A new tree started from the example has nothing to do with the addresses of the example.
  if (base !== data && demoActive) {
    treeSession = newTreeKey();
    homeRoot = project.people.keys().next().value;
  }
  sourceName = activeTree.name;
  demoActive = false;
  invalidateEditorSuggestions();
  data = project;
  // An unsaved tree has just been given its place: keep what was set aside in its checks.
  if (ignored?.length) saveIgnored(ignored);
  if (firstSosa) saveSosaRoot(firstSosa);
  $('#filename').textContent = sourceName;
  renderPermissions();
  renderToolsBadge();
  navigation.sync();
  if (!files) return 0;
  // Keep the original attachments in memory if creating the tree failed and the user tries again.
  importedFiles = null;
  const missed = canStoreFiles() ? await putFiles(activeTree.id, files) : files.size;
  if (missed) $('#file-status').textContent = tn(missed, '{n} photo ou document manquant.', '{n} photos ou documents manquants.');
  media.reset();
  for (const id of mountedCards.keys()) updateCard(id);
  syncProfile();
  return missed;
}

// --- Photos and documents ------------------------------------------------------

// A new tree goes to the account when there is one, so its files must be accepted there.
const canStoreFiles = () => activeTree ? !activeTree.cloud || Boolean(account?.files) : !account || Boolean(account.files);

/** Reads a file of the open tree. Files of online trees are kept on the device once seen, for offline use. */
async function loadFile(name) {
  const { id, cloud } = activeTree;
  const kept = await readFile(id, name).catch(() => null);
  if (kept) return kept;
  if (!cloud) throw new Error(t`Ce fichier n’est pas sur cet appareil.`);
  const blob = await downloadFile(id, name);
  writeFile(id, name, blob).catch(() => {});
  return blob;
}

async function putFile(id, name, blob) {
  if (!isCloudId(id)) return writeFile(id, name, blob);
  await uploadFile(id, name, blob);
  await writeFile(id, name, blob).catch(() => {});
}

async function dropFile(id, name) {
  if (isCloudId(id)) await removeFile(id, name);
  await deleteFile(id, name);
}

/** Keeps files given as Map name → Blob, and returns how many could not be. */
async function putFiles(id, files) {
  let missed = 0;
  for (const [name, blob] of files) {
    try { await putFile(id, name, blob); } catch (error) { missed++; reportError(error, 'media'); }
  }
  return missed;
}

async function saveMedia({ files, change }) {
  if (savingPerson) throw new Error(t`Un enregistrement est déjà en cours.`);
  if (!canEdit()) throw new Error(t`Cet arbre est en lecture seule.`);
  savingPerson = true;
  const added = [];
  let id = activeTree?.id;
  try {
    // Files need a tree to belong to: an example or a file just opened gets its place first.
    if (!activeTree) {
      await storeProject(data, sourceName);
      id = activeTree.id;
    }
    for (const { name, blob } of files) {
      await putFile(id, name, blob);
      added.push(name);
    }
    const { project, orphans } = change(data);
    await storeProject(project, sourceName, { action: orphans.length ? 'unmedia' : 'media', subject: data.people.get(selected)?.name ?? '' });
    // The tree no longer mentions them: failing to erase them only leaves unused files behind.
    for (const name of orphans) dropFile(id, name).catch(() => {});
  } catch (error) {
    for (const name of added) dropFile(id, name).catch(() => {});
    throw error;
  } finally {
    savingPerson = false;
  }
}

function refreshMedia() {
  rebuild();
  draw();
  syncProfile();
}

const media = createMedia($('#media-dialog'), $('#media-file'), {
  icon, html, canEdit, load: loadFile, save: saveMedia,
  getProject: () => data, personId: () => selected, treeId: () => activeTree?.id ?? null, changed: () => navigation.sync(),
  canAdd: () => canEdit() && canStoreFiles(),
  refresh: refreshMedia, choosePortrait: index => portrait.open(index),
  status: (message, failed) => {
    $('#profile-status').textContent = message;
    $('#profile-status').classList.toggle('is-progress', !failed);
  },
});

const portrait = createPortrait($('#portrait-dialog'), {
  icon, html, getProject: () => data, personId: () => selected, canAdd: () => canEdit() && canStoreFiles(),
  url: media.url, save: saveMedia, refresh: refreshMedia,
});

// --- Reading acts ---------------------------------------------------------------

// Like a new person, an act dropped on the example starts a tree of its own.
let blankTree = null;
const actProject = () => demoActive ? blankTree ??= emptyTree() : data;

async function saveAct({ files: given, subject, change }) {
  if (savingPerson) throw new Error(t`Un enregistrement est déjà en cours.`);
  if (!canEdit()) throw new Error(t`Cet arbre est en lecture seule.`);
  savingPerson = true;
  const files = given.map(file => ({ ...file, paper: true }));
  const added = [];
  const base = actProject();
  const { project, subject: id } = change(base);
  try {
    if (files.length && !activeTree) {
      // Files need a tree to belong to: it is created with the people of the act, then receives the document.
      await storeProject(project, demoActive ? subject : sourceName, { action: 'act', subject, base });
      for (const { name, blob } of files) {
        await putFile(activeTree.id, name, blob);
        added.push(name);
      }
      await storeProject(addMedia(project, id, files), sourceName, { action: 'media', subject });
    } else {
      for (const { name, blob } of files) {
        await putFile(activeTree.id, name, blob);
        added.push(name);
      }
      await storeProject(files.length ? addMedia(project, id, files) : project, demoActive ? subject : sourceName, { action: 'act', subject, base });
    }
  } catch (error) {
    if (activeTree) for (const name of added) dropFile(activeTree.id, name).catch(() => {});
    throw error;
  } finally {
    savingPerson = false;
  }
  tools.close();
  media.reset();
  setBranchRoot(id);
  openPerson(id, true, true);
}

const actReader = createActReader($('#act-dialog'), $('#act-file'), $('#act-strip'), {
  icon, html, avatarTone, lifespan: fields.dates[1], signInUrl,
  getProject: actProject, treeKey: () => treeSession, canAttach: () => canStoreFiles(), save: saveAct,
  transcribe: transcribeAct, extract: extractAct,
  signedOut: () => !account,
  access: () => !account ? t`La lecture se fait en ligne : connecte-toi pour l’utiliser.`
    : account.offline ? t`La lecture se fait en ligne, et tu es hors ligne pour l’instant.`
      : !account.acts ? t`La lecture d’actes n’est pas disponible pour le moment.`
        : !canEdit() ? t`Cet arbre est en lecture seule : ouvre un de tes arbres pour le compléter.` : '',
});

const dropHint = $('#drop-hint');
const carriesFiles = event => event.dataTransfer?.types.includes('Files');
// A window with unsaved work keeps the page: the drop is ignored rather than losing it.
const canDrop = () => !document.body.classList.contains('welcoming') && !savingPerson && !storingImport && !($('#act-dialog').open && actReader.busy()) &&
  [...document.querySelectorAll('dialog[open]')].every(open => [profileDialog, $('#act-dialog'), $('#tools-dialog'), $('#import-dialog')].includes(open));
function showDropHint(shown) {
  // The windows that take a file light up their own drop area.
  const act = $('#act-dialog');
  const importing = $('#import-dialog');
  for (const window of [act, importing]) window.classList.toggle('is-dropping', shown && window.open);
  shown &&= !act.open && !importing.open;
  if (dropHint.matches(':popover-open') !== shown) dropHint.togglePopover(shown);
}
window.addEventListener('dragover', event => {
  if (!carriesFiles(event)) return;
  event.preventDefault();
  event.dataTransfer.dropEffect = canDrop() ? 'copy' : 'none';
  showDropHint(canDrop());
});
window.addEventListener('dragleave', event => { if (!event.relatedTarget) showDropHint(false); });
window.addEventListener('drop', event => {
  if (!carriesFiles(event)) return;
  event.preventDefault();
  showDropHint(false);
  const files = [...event.dataTransfer.files];
  if (!files.length || !canDrop()) return;
  const tree = files.find(file => /\.(?:ged|gedcom|zip|gdz)$/i.test(file.name));
  if (!tree) {
    importDialog.close();
    return actReader.open(files);
  }
  actReader.close();
  importFile(tree);
});

// Someone else changed the online tree: the local copy must not overwrite their work.
function offerReload(message) {
  $('#file-status').innerHTML = `${html(message)} <button type="button" class="link-button" id="reload-tree">${t`Recharger l’arbre`}</button>`;
  $('#reload-tree').onclick = reopenTree;
}

async function uploadActiveTree() {
  const local = activeTree;
  if (!local || local.cloud || !account) return;
  $('#file-status').textContent = t`Copie dans ton compte…`;
  try {
    const tree = await createCloudTree(local.name, data);
    let missed = 0;
    for (const name of storedNames(data)) {
      const blob = await readFile(local.id, name).catch(() => null);
      missed += blob && account.files ? await putFiles(tree.id, new Map([[name, blob]])) : 1;
    }
    if (activeTree?.id !== local.id) return;
    activeTree = tree;
    syncProfile();
    rememberTree(tree.id);
    renderPermissions();
    navigation.sync();
    $('#file-status').textContent = t`« ${tree.name} » est maintenant dans ton compte. La copie sur cet appareil reste disponible dans le menu.`
      + (missed ? ` ${tn(missed, '{n} photo ou document n’a pas pu être copié.', '{n} photos ou documents n’ont pas pu être copiés.')}` : '');
  } catch (error) {
    reportError(error, 'save');
    $('#file-status').textContent = error.message || t`Impossible de copier cet arbre dans ton compte.`;
  }
}

// Writing on a shared profile goes through the server, which applies only that change.
async function addSharedRelative(link, fields) {
  const { person, tree } = await addCloudRelative(activeTree.id, link, fields);
  const loaded = await loadCloudTree(tree.id);
  activeTree = loaded.tree;
  invalidateEditorSuggestions();
  data = loaded.project;
  renderPermissions();
  return person;
}

// Someone completing a shared profile adds a parent or a child to it, with a form of their own.
const linkTitle = ({ role }) => role === 'parent' ? t`Ajouter un parent` : t`Ajouter un enfant`;

function linkContext({ anchorId, role, familyId }) {
  const { name } = data.people.get(anchorId);
  if (role === 'parent') return t`Parent de ${name}`;
  const family = data.families.get(familyId);
  return t`Enfant de ${family?.parents.size ? listText([...family.parents].map(id => data.people.get(id).name)) : name}`;
}

/** The first people of a tree whose names hold every word typed. */
function findPeople(project, text, except) {
  const query = normalize(text).trim().split(/\s+/).filter(Boolean);
  const matches = [];
  for (const person of project.people.values()) {
    if (person.id !== except && query.every(term => normalize(person.aliases).includes(term))) matches.push(person);
    if (matches.length === 8) break;
  }
  return matches;
}

// Warnings set aside in the checks, remembered per tree on this device.
const ignoredKey = id => `rameau-ignored-checks:${id}`;
const unsavedIgnored = new Map();
function loadIgnored() {
  const id = activeTree?.id ?? treeKey;
  if (unsavedIgnored.has(id)) return unsavedIgnored.get(id);
  try {
    const saved = JSON.parse(localStorage.getItem(ignoredKey(id)));
    return Array.isArray(saved) ? saved : [];
  } catch { return []; }
}
function saveIgnored(keys) {
  const id = activeTree?.id ?? treeKey;
  unsavedIgnored.set(id, keys);
  if (!activeTree) return;
  try {
    if (keys.length) localStorage.setItem(ignoredKey(id), JSON.stringify(keys));
    else localStorage.removeItem(ignoredKey(id));
  } catch { /* Kept until the page closes. */ }
}

// Redraws the tree after a change that may have removed the people on screen.
function showChangedTree(fallback = null) {
  const alive = id => data.people.has(id) ? id : null;
  const next = alive(fallback) ?? data.people.keys().next().value;
  [selected, focused, rootId] = [alive(selected), alive(focused), alive(rootId) ?? next];
  homeRoot = alive(homeRoot) ?? data.people.keys().next().value;
  visible = new Set([...visible].filter(alive));
  if (!visible.has(rootId)) visible = initialBranch(data, rootId);
  rebuild();
  // People on screen before may have lost the links that placed them there.
  if (focused && !layout.positions.has(focused)) selected = focused = null;
  draw();
  syncProfile();
  navigation.sync();
}

const mergeDialog = createMergeDialog($('#merge-dialog'), {
  icon, html, avatarTone, getProject: () => data, lifespan: fields.dates[1],
  onMerge: async ({ project, id }, dropId) => {
    if (savingPerson) return;
    const { name } = project.people.get(id);
    const numberOne = sosaRoot() === dropId;
    savingPerson = true;
    try {
      await storeProject(project, sourceName, { action: 'merge', subject: name });
    } finally {
      savingPerson = false;
    }
    if (visible.has(dropId)) visible.add(id);
    if (numberOne) saveSosaRoot(id);
    showChangedTree(id);
    tools.refresh(t`Les deux fiches de ${name} n’en font plus qu’une.`);
    if (activeTree.cloud) moveGrants(activeTree.id, dropId, id);
  },
});

// Someone allowed to complete the merged record keeps that right on the one that remains.
async function moveGrants(tree, from, to) {
  try {
    const { grants } = await listShares(tree);
    for (const { email, person } of grants) {
      if (person !== from) continue;
      await grantPerson(tree, email, to);
      await revokePerson(tree, email, from);
    }
  } catch { /* The owner can still give access again from the sharing window. */ }
}

async function undoChange({ revision, action, subject }) {
  if (savingPerson || !activeTree || !canEdit()) return;
  savingPerson = true;
  try {
    const tree = activeTree;
    const records = await loadChange(revision);
    if (tree.cloud) {
      // Someone else may have completed the tree since it was opened: undo on its latest version.
      const latest = await loadCloudTree(tree.id);
      activeTree = latest.tree;
      if (latest.tree.revision !== tree.revision) {
        invalidateEditorSuggestions();
        data = latest.project;
        showChangedTree();
      }
    }
    await storeProject(revertChange(data, records), sourceName, { action: action === 'undo' ? 'redo' : 'undo', subject, undoes: revision });
    showChangedTree(records.find(record => record.before && data.people.has(record.id))?.id);
  } finally {
    savingPerson = false;
  }
}

const loadChange = revision => activeTree.cloud ? loadCloudChange(activeTree.id, revision) : loadLocalChange(activeTree.id, revision);

const printing = createPrinting($('#print-dialog'), {
  icon, html, getProject: () => data, activePerson: activePersonId, sosa: treeNumbers,
  treeName: () => sourceName.replace(/\.ged(?:com)?$/i, ''),
  view: () => ({ mode, visible, root: rootId, chart: ancestorChart, generations: ancestorGenerations }),
  profile: person => profile(person, profileSections(person)), loadPictures: root => media.loadPictures(root),
  meta: person => personMeta(person, profileSections(person)),
  onScreen: () => {
    if (document.body.classList.contains('welcoming')) return { blocked: true };
    if (profileDialog.open) return { kind: 'profile' };
    return { document: tools.printable() };
  },
  changed: () => navigation.sync(),
});

function showPath(a, b) {
  const link = data.people.has(a) && data.people.has(b) && findRelationship(data, a, b);
  if (!link?.people) return false;
  rootId = a;
  visible = new Set(link.people);
  setMode('branch');
  pathEnds = [a, b];
  // Show the whole link at once, as long as names stay readable.
  fit(0.4);
  return true;
}

async function completeSoldier(match) {
  if (savingPerson || !canEdit()) return;
  const { name } = data.people.get(match.id);
  savingPerson = true;
  try {
    const { project } = completeFromSoldier(data, match.id, match);
    await storeProject(project, sourceName, { action: 'edit', subject: name });
  } catch (error) {
    reportError(error, 'save');
    return tools.refresh(error.message);
  } finally {
    savingPerson = false;
  }
  showChangedTree(match.id);
  tools.refresh(t`La fiche de ${name} est complétée.`);
}

const tools = createTools($('#tools-dialog'), {
  icon, html, avatarTone, canEdit, loadIgnored, saveIgnored,
  getProject: () => data, lifespan: fields.dates[1], activePerson: activePersonId,
  mergePeople: people => mergeDialog.open(people),
  account: () => account?.email,
  loadHistory: async () => !activeTree ? [] : activeTree.cloud ? listCloudChanges(activeTree.id) : listLocalChanges(activeTree.id),
  loadChange: async revision => describeChange(data, await loadChange(revision)),
  undoChange,
  openPerson: findPerson, sosaRoot,
  treeName: () => sourceName.replace(/\.ged(?:com)?$/i, ''),
  editPerson: (id, section) => {
    findPerson(id);
    openEditor(id, null, {}, section);
  },
  deathsOn: () => onlineSites.includes('deaths'),
  openSearchSettings: () => openSettings('online-search'),
  completeSoldier,
  // Only the people who make the link, in the centred view.
  showPath: (a, b) => {
    if (showPath(a, b)) openPerson(a, false, false);
  },
  changed: () => navigation.sync(),
});
$('#tools').onclick = () => tools.open('dates');

function renderToolsBadge() {
  const names = tools.today();
  const badge = $('#tools-badge');
  badge.hidden = !names.length;
  badge.textContent = names.length;
  $('#tools').title = names.length ? t`À fêter aujourd’hui : ${names.join(', ')}` : t`Dates à fêter, lien de parenté, vérification, listes`;
  $('#tools').setAttribute('aria-label', names.length ? t`Outils. ${$('#tools').title}` : t`Outils`);
}

$('#new-person').onclick = () => openEditor();
$('#open-active').onclick = () => openPerson(activePersonId(), true, false);
$('#edit-active').onclick = () => openEditor(activePersonId());
const shareDialog = $('#share-dialog');
let shares = { readers: [], grants: [] };

function renderShares() {
  const person = data.people.get(activePersonId());
  $('#share-tree-name').textContent = `« ${activeTree.name} »`;
  $('#grant-help').textContent = person
    ? t`Ces personnes peuvent ajouter des parents et des enfants à une fiche précise. Fiche choisie : ${person.name} (la fiche sélectionnée dans l’arbre).`
    : t`Sélectionne d’abord la fiche à confier dans l’arbre.`;
  $('#grant-form').hidden = !person;
  const remove = (attrs, label) => `<button type="button" class="secondary" ${attrs}>${html(label)}</button>`;
  $('#share-readers').innerHTML = shares.readers.map(email => `<li><span>${html(email)}</span>${remove(`data-unshare="${html(email)}"`, t`Retirer`)}</li>`).join('')
    || `<li class="share-empty">${t`Cet arbre n’est partagé avec personne.`}</li>`;
  $('#share-grants').innerHTML = shares.grants.map(({ email, person: id }) => `<li><span>${html(email)}<small>${html(data.people.get(id)?.name ?? t`Fiche supprimée`)}</small></span>
    ${remove(`data-revoke="${html(email)}" data-person="${html(id)}"`, t`Retirer`)}</li>`).join('')
    || `<li class="share-empty">${t`Aucune fiche ouverte à l’écriture.`}</li>`;
  $('#share-emails').innerHTML = shares.readers.map(email => `<option value="${html(email)}">`).join('');
}

async function updateShares(action) {
  $('#share-error').textContent = '';
  try {
    shares = await action();
    renderShares();
    return true;
  } catch (error) {
    reportError(error, 'share');
    $('#share-error').textContent = error.message || t`Impossible de modifier le partage.`;
    return false;
  }
}

async function openShares() {
  if (!activeTree?.cloud || !canEdit()) return;
  shares = { readers: [], grants: [] };
  $('#share-confidential').hidden = !hasConfidential(data);
  renderShares();
  shareDialog.showModal();
  await updateShares(() => listShares(activeTree.id));
}
$('#close-share').onclick = () => shareDialog.close();
$('#share-form').addEventListener('submit', async event => {
  event.preventDefault();
  const input = event.currentTarget.elements.email;
  if (await updateShares(() => shareTree(activeTree.id, input.value))) input.value = '';
});
$('#grant-form').addEventListener('submit', async event => {
  event.preventDefault();
  const input = event.currentTarget.elements.email;
  const person = activePersonId();
  if (person && await updateShares(() => grantPerson(activeTree.id, input.value, person))) input.value = '';
});
shareDialog.addEventListener('click', event => {
  const unshare = event.target.closest('[data-unshare]');
  if (unshare) updateShares(() => unshareTree(activeTree.id, unshare.dataset.unshare));
  const revoke = event.target.closest('[data-revoke]');
  if (revoke) updateShares(() => revokePerson(activeTree.id, revoke.dataset.revoke, revoke.dataset.person));
});

const shortcutsDialog = $('#shortcuts-dialog');
const exportDialog = $('#export-dialog');
/** Opens a window to read: the focus is on the window, not on its close button. */
function openPlain(plain) {
  plain.showModal();
  plain.focus();
}
for (const plain of [dialog, shortcutsDialog, exportDialog, newsDialog]) {
  plain.addEventListener('click', event => { if (event.target.closest('[data-close]')) plain.close(); });
}
// A click beside a window closes it, as long as nothing typed can be lost.
for (const light of [dialog, shortcutsDialog, newsDialog, shareDialog, renameDialog, exportDialog]) {
  light.addEventListener('pointerdown', event => {
    if (event.target !== light || savingPerson || renaming) return;
    const box = light.getBoundingClientRect();
    if (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom) light.close();
  });
}

// Read once closed, however it was: until then, it comes back.
newsDialog.addEventListener('close', newsRead);
newsDialog.addEventListener('click', event => {
  const link = event.target.closest('[data-news-settings], [data-news-tool]');
  if (!link) return;
  newsDialog.close();
  if (link.dataset.newsTool) tools.open(link.dataset.newsTool);
  else openSettings(link.dataset.newsSettings);
});
function announceNews(newcomer) {
  // Over a tree or a profile, never over something being done.
  const busy = openedWindows().some(({ name }) => name !== 'person');
  if (unreadNews(newcomer) && !busy && !document.body.classList.contains('welcoming')) openPlain(newsDialog);
}

function renderAccount() {
  $('#sign-in').hidden = Boolean(account);
  const button = $('#account');
  if (account) button.textContent = account.email[0].toUpperCase();
  else button.innerHTML = `${icon('settings-2')} <span>${t`Réglages`}</span>`;
  button.classList.toggle('is-settings', !account);
  button.classList.toggle('is-signed-in', Boolean(account));
  // The search for a death depends on the account.
  if (onlineSites.includes('deaths') && profileDialog.open && !showTimeline) syncProfile();
  button.title = account ? t`Compte et réglages (${account.email})` : t`Réglages`;
  button.setAttribute('aria-label', button.title);
  renderWelcome();
}
const accountMenu = $('#account-menu');
const { open: openAccountMenu, close: closeAccountMenu } = createMenu($('#account'), accountMenu, () => {
  const entry = (attrs, symbol, title) => `<button type="button" role="menuitem" ${attrs}><span class="menu-check">${icon(symbol)}</span><span class="menu-text"><strong>${title}</strong></span></button>`;
  accountMenu.innerHTML = `${account ? `<p class="menu-account"><strong>${html(account.email)}</strong>
      ${account.offline ? t`Hors ligne : tes arbres en ligne sont en lecture seule.` : t`Tes arbres en ligne te suivent sur tous tes appareils.`}</p><hr>`
    : `<a role="menuitem" class="menu-link" href="/api/auth/login"><span class="menu-check">${icon('log-in')}</span><span class="menu-text"><strong>${t`Se connecter`}</strong></span></a>`}
    ${account && !account.offline ? entry('data-security', 'shield-check', t`Sécurité du compte`) : ''}
    ${entry('data-settings', 'settings-2', t`Réglages`)}
    ${entry('data-news', 'sparkles', t`Nouveautés`)}
    ${entry('data-shortcuts', 'keyboard', t`Raccourcis clavier`)}
    ${account ? entry('data-logout', 'log-out', t`Se déconnecter`) : ''}`;
});
accountMenu.addEventListener('click', event => {
  const choice = event.target.closest('button');
  if (!choice) return;
  closeAccountMenu(true);
  if (choice.hasAttribute('data-settings')) openSettings();
  if (choice.hasAttribute('data-news')) openPlain(newsDialog);
  if (choice.hasAttribute('data-shortcuts')) openPlain(shortcutsDialog);
  if (choice.hasAttribute('data-security')) auth.openSecurity();
  if (choice.hasAttribute('data-logout')) signOut();
});
async function signOut() {
  if (activeTree?.cloud) rememberTree(null);
  await signOutAccount();
  await forgetAccount();
  location.assign('/bienvenue?deconnecte');
}

// Without an account or a tree on this device, Rameau starts by explaining the two ways to use it.
// waiting: the route it stands in front of, whose address stays, so that signing in leads there.
let waitingRoute = null;
const pageRoot = document.documentElement;
// On a first visit the home page is already on screen, from index.html: it stays while the account is looked up.
if (pageRoot.classList.contains('fresh')) $('#welcome').hidden = false;
const homeMap = createHomeMap($('.home-map-wrap'), homeMapYear);

function showWelcome(notice = '', waiting = null) {
  waitingRoute = waiting;
  $('#welcome-notice').textContent = notice;
  $('#welcome-notice').hidden = !notice;
  renderWelcome();
  $('#welcome').hidden = false;
  if (!document.body.classList.contains('welcoming')) homeMap.show();
  pageRoot.classList.remove('fresh');
  document.body.classList.add('welcoming');
  closeWindows();
  navigation.sync();
}
function hideWelcome() {
  waitingRoute = null;
  homeMap.stop();
  $('#welcome').hidden = true;
  document.body.classList.remove('welcoming');
  syncProfile();
  navigation.sync();
}
$('#welcome-guest').onclick = () => {
  if (!demoActive) {
    loadDemo();
    rememberTree(null);
  }
  hideWelcome();
};
$('#welcome-continue').onclick = hideWelcome;
$('#welcome-new').onclick = () => {
  hideWelcome();
  openEditor();
};
$('#welcome-import').onclick = () => fileInput.click();

// The page is in French until a visitor chooses: offer theirs, in their own words.
const offers = { en: 'English', es: 'Español' };
const offered = savedLanguage() || language !== 'fr' ? null : browserLanguage();
if (offers[offered]) {
  const button = Object.assign($('#welcome-language'), { lang: offered, hidden: false });
  button.lastElementChild.textContent = offers[offered];
  button.onclick = () => changeLanguage(offered);
}
// The links at the bottom lead to the pages in another language: the application follows.
$('#welcome').addEventListener('click', event => {
  const link = event.target.closest('a[hreflang]');
  if (link) saveLanguage(link.hreflang);
});

/** The ways in depend on the account and on the tree already open behind the page. */
function renderWelcome() {
  const own = !demoActive;
  $('#welcome-continue').hidden = !own;
  $('#welcome-continue span').textContent = t`Reprendre « ${sourceName.replace(/\.ged(?:com)?$/i, '')} »`;
  $('#welcome-new').hidden = own;
  $('#welcome-sign-in').hidden = Boolean(account);
}

function openExport() {
  const confidential = hasConfidential(data);
  const kept = confidential ? t` Données confidentielles comprises.` : '';
  const choice = (kind, symbol, title, detail) => `<button type="button" class="export-choice" data-kind="${kind}">${icon(symbol)}<span><strong>${title}</strong><small>${detail}</small></span></button>`;
  $('#export-tree-name').textContent = sourceName;
  $('#export-choices').innerHTML = [
    storedNames(data).size && choice('files', 'file-archive', t`Avec les photos (.zip)`, t`Une sauvegarde complète, que Rameau sait réimporter.${kept}`),
    choice('tree', 'file-text', confidential ? t`Tout l’arbre (GEDCOM)` : t`L’arbre seul (GEDCOM)`, t`Un fichier .ged, lu par tous les logiciels de généalogie.${kept}`),
    confidential && choice('share', 'share-2', t`Pour partager (GEDCOM)`, t`Un fichier .ged sans les données marquées confidentielles.`),
    choice('csv', 'file-spreadsheet', t`Liste des personnes (CSV)`, t`Prénoms, nom, année et lieu de naissance, pour Excel ou un autre tableur.${kept}`),
  ].filter(Boolean).join('');
  openPlain(exportDialog);
}
$('#export-choices').addEventListener('click', event => {
  const kind = event.target.closest('[data-kind]')?.dataset.kind;
  if (!kind) return;
  exportDialog.close();
  ({ files: exportWithFiles, tree: exportTree, share: exportForSharing, csv: exportList })[kind]();
});

function exportTree() {
  download(new Blob([exportGedcom(data)], { type: 'text/plain;charset=utf-8' }), '.ged');
}

function exportList() {
  download(new Blob([exportCsv(data)], { type: 'text/csv;charset=utf-8' }), '.csv');
}

function exportForSharing() {
  const { roots, people, details } = shareableCopy(data);
  if (!roots.some(record => record.tag === 'INDI')) {
    $('#file-status').textContent = t`Toutes les fiches de cet arbre sont marquées confidentielles : il n’y a rien à partager.`;
    return;
  }
  download(new Blob([exportGedcom({ roots })], { type: 'text/plain;charset=utf-8' }), t` - à partager.ged`);
  const left = listText([people && tn(people, '{n} fiche', '{n} fiches'), details && tn(details, '{n} information', '{n} informations')].filter(Boolean));
  $('#file-status').textContent = `${people + details > 1 ? t`Exporté sans ${left} marquées confidentielles.` : t`Exporté sans ${left} marquée confidentielle.`} ${t`Relis les notes et textes libres : ils peuvent encore citer quelqu’un.`}`;
}

async function exportWithFiles() {
  const project = data;
  const id = activeTree?.id;
  const name = sourceName;
  $('#file-status').textContent = t`Préparation de l’archive…`;
  const entries = [{ path: 'gedcom.ged', bytes: new TextEncoder().encode(exportGedcom(project)) }];
  let missing = 0;
  for (const file of storedNames(project)) {
    if (activeTree?.id !== id) return void ($('#file-status').textContent = '');
    try {
      entries.push({ path: mediaFolder + file, bytes: new Uint8Array(await (await loadFile(file)).arrayBuffer()) });
    } catch { missing++; }
  }
  download(writeZip(entries), '.zip', name);
  $('#file-status').textContent = missing ? tn(missing, '{n} photo ou document manque dans l’archive.', '{n} photos ou documents manquent dans l’archive.') : '';
}

function download(blob, extension, name = sourceName) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = (name.replace(/\.ged(?:com)?$/i, '').replace(/[\\/:*?"<>|]/g, '-') || 'Rameau') + extension;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// --- Addresses -------------------------------------------------------------------

const currentTree = () => activeTree?.id ?? (demoActive ? exampleTree : draftTree);

function currentView() {
  if (mode === 'full') return { mode };
  if (mode === 'ancestors') return { mode, root: rootId, chart: ancestorChart, generations: ancestorGenerations === usualGenerations ? null : ancestorGenerations };
  if (pathEnds) return { mode: 'path', ends: pathEnds };
  return { mode: 'branch', root: rootId === homeRoot ? null : rootId };
}

const auth = createAuth({ icon, html, back: backAddress, changed: () => navigation.sync() });

// Every window and menu: how to tell where it is, to open it from an address (false when it cannot), and to close it.
const screens = {
  tools: { element: $('#tools-dialog'), title: item => toolTitles[item.tab], route: () => tools.route(), open: item => tools.show(item), close: () => tools.close() },
  merge: {
    element: $('#merge-dialog'), title: () => t`Fusionner deux fiches`, route: () => mergeDialog.route(), close: () => mergeDialog.close(),
    open: ({ people }) => canEdit() && people.every(id => data.people.has(id)) && mergeDialog.open(people),
  },
  person: {
    element: profileDialog, title: item => `${data.people.get(item.id)?.name ?? t`Fiche`}${item.timeline ? ` · ${t`Frise`}` : ''}`,
    route: () => ({ name: 'person', id: selected, timeline: showTimeline }),
    open({ id, timeline }) {
      if (!data.people.has(id)) return false;
      if (mode === 'branch' && !layout.positions.has(id)) setBranchRoot(id);
      showTimeline = timeline;
      openPerson(id, true, mode !== 'branch' || id === rootId);
    },
    close() {
      showTimeline = false;
      if (selected) openPerson(selected, false, false);
    },
  },
  edit: {
    element: editor, title: () => editing?.id ? t`Modifier ${data.people.get(editing.id)?.name}` : editing?.link ? linkTitle(editing.link) : t`Nouvelle personne`,
    route: () => editing?.id ? { name: 'edit', id: editing.id, section: personEditor.section() }
      : editing?.link ? { name: 'relative', id: editing.link.anchorId, role: editing.link.role, familyId: editing.link.familyId } : { name: 'new' },
    open: ({ id, section }) => canEdit() && data.people.has(id) && openEditor(id, null, {}, section),
    close() {
      editing = null;
      editor.close();
    },
  },
  photo: { element: $('#media-dialog'), title: () => t`Photos et documents`, route: () => ({ name: 'photo', id: selected, index: media.index() }), open: ({ index }) => media.open(index), close: () => $('#media-dialog').close() },
  portrait: {
    element: $('#portrait-dialog'), title: () => t`Photo de profil`, route: () => ({ name: 'portrait', id: selected }),
    open: ({ id }) => canChoosePortrait(data.people.get(id)) && portrait.open(), close: () => $('#portrait-dialog').close(),
  },
  act: { element: $('#act-dialog'), title: () => t`Lire un acte`, route: () => ({ name: 'act' }), open: () => actReader.open(), close: () => actReader.close() },
  import: { element: $('#import-dialog'), title: () => t`Importer un fichier`, route: () => ({ name: 'import' }), open: () => importDialog.open(), close: () => importDialog.close() },
  print: { element: $('#print-dialog'), title: () => t`Imprimer`, route: () => printing.route(), open: item => printing.open(item), close: () => printing.close() },
  rename: {
    element: renameDialog, title: () => t`Modifier l’arbre`, route: () => ({ name: 'rename', tree: renamed.id && renamed.id !== activeTree?.id ? renamed.id : null }),
    async open({ tree }) {
      if (!tree || tree === activeTree?.id) return canRename() && openRename(activeTree?.id ?? '', sourceName, activeTree ? treeAbout(activeTree) : '');
      const trees = isCloudId(tree) ? (await listCloudTrees()).owned : await listLocalTrees();
      const found = trees.find(({ id }) => id === tree);
      return Boolean(found) && openRename(found.id, found.name, treeAbout(found));
    },
    close: () => renameDialog.close(),
  },
  export: { element: exportDialog, title: () => t`Exporter`, route: () => ({ name: 'export' }), open: () => openExport(), close: () => exportDialog.close() },
  share: { element: shareDialog, title: () => t`Partager`, route: () => ({ name: 'share' }), open: () => Boolean(activeTree?.cloud && canEdit()) && void openShares(), close: () => shareDialog.close() },
  settings: { element: dialog, title: () => t`Réglages`, route: () => ({ name: 'settings' }), open: () => openSettings(), close: () => dialog.close() },
  news: { element: newsDialog, title: () => t`Nouveautés`, route: () => ({ name: 'news' }), open: () => openPlain(newsDialog), close: () => newsDialog.close() },
  trees: { element: treeMenu, title: () => t`Mes arbres`, route: () => ({ name: 'trees' }), open: () => openTreeMenu(), close: () => closeTreeMenu() },
  shortcuts: { element: shortcutsDialog, title: () => t`Raccourcis clavier`, route: () => ({ name: 'shortcuts' }), open: () => openPlain(shortcutsDialog), close: () => shortcutsDialog.close() },
  signin: {
    element: auth.dialog, title: () => auth.signingUp() ? t`Créer un compte` : t`Se connecter`, route: () => ({ name: auth.signingUp() ? 'signup' : 'signin' }),
    open: () => account ? undefined : auth.open('signin'), close: () => auth.dialog.close(),
  },
  security: {
    element: auth.security, title: () => t`Sécurité du compte`, route: () => ({ name: 'security' }),
    open: () => !account ? auth.open('signin') : !account.offline && void auth.openSecurity(), close: () => auth.security.close(),
  },
  account: { element: accountMenu, title: () => t`Compte`, route: () => ({ name: 'account' }), open: () => openAccountMenu(), close: () => closeAccountMenu() },
};
screens.signup = { ...screens.signin, open: () => account ? undefined : auth.open('signup') };
// One form serves three screens.
screens.new = { ...screens.edit, open: () => canEdit() && openEditor() };
screens.link = { ...screens.edit, open: ({ id, role, familyId }) => canEdit() && data.people.has(id) && openEditor(id, null, {}, ['parent', 'sibling'].includes(role) ? 'family' : 'unions', { role, familyId }) };
screens.relative = {
  ...screens.edit,
  open({ id, role, familyId }) {
    const link = { anchorId: id, role, familyId };
    // Whoever can edit the profile adds relatives there.
    if (canEdit()) return screens.link.open({ id, role, familyId });
    if (!data.people.has(id) || !canAddRelative(id, role) || planLink(data, link).error) return false;
    openEditor(null, link, relativePrefill(data, link));
  },
};
const toolTitles = { dates: t`Dates à fêter`, kinship: t`Lien de parenté`, checks: t`Vérification`, leads: t`À chercher`, lists: t`Listes`, stats: t`Statistiques`, history: t`Historique` };

// What is open, from bottom to top.
const opened = [];
const isOpen = element => element.tagName === 'DIALOG' ? element.open : !element.hidden;
const watcher = new MutationObserver(changes => {
  noteOpened(changes);
  navigation.sync();
});
function noteOpened(changes) {
  for (const { target } of changes) {
    const screen = Object.values(screens).find(({ element }) => element === target);
    const at = opened.indexOf(screen);
    if (isOpen(target) === at >= 0) continue;
    if (at < 0) opened.push(screen);
    else opened.splice(at, 1);
  }
}
for (const element of new Set(Object.values(screens).map(screen => screen.element))) watcher.observe(element, { attributes: true, attributeFilter: ['open', 'hidden'] });
const openedWindows = () => {
  noteOpened(watcher.takeRecords());
  return opened.map(screen => screen.route());
};

// The only windows that open over the home page.
const isDoor = ({ name }) => name === 'signin' || name === 'signup';

function currentRoute() {
  const windows = openedWindows();
  const doors = windows.filter(isDoor);
  if (waitingRoute) return doors.length ? { ...waitingRoute, windows: doors } : waitingRoute;
  const route = { tree: currentTree(), session: treeSession, view: currentView(), focus: focused, windows };
  return document.body.classList.contains('welcoming') ? { ...route, windows: doors, welcome: true } : route;
}

/** Where to come back after signing in: the screen under the windows of the account. */
function backAddress() {
  if (waitingRoute) return formatRoute(waitingRoute);
  const route = currentRoute();
  if (route.welcome) return '/';
  return formatRoute({ ...route, windows: route.windows.filter(item => !isDoor(item) && !['security', 'account', 'trees'].includes(item.name)) });
}

function openDoors(windows) {
  for (const item of windows) {
    if (isDoor(item)) screens[item.name].open(item);
    // The account has nothing to show before signing in.
    else if (item.name === 'security') auth.open('signin');
  }
}

/** Closes the windows from the top, down to the first ones when they are kept. */
function closeWindows(kept = 0) {
  noteOpened(watcher.takeRecords());
  for (const screen of opened.slice(kept).reverse()) screen.close();
  noteOpened(watcher.takeRecords());
  showResults(false);
}

function showView(next) {
  const root = data.people.has(next.root) ? next.root : homeRoot;
  if (next.mode === 'path') return showPath(...next.ends);
  if (next.mode === 'full') setMode('full');
  else if (next.mode === 'ancestors') {
    if (next.chart) ancestorChart = next.chart;
    ancestorGenerations = next.generations ?? usualGenerations;
    setAncestorRoot(root);
  } else setBranchRoot(root);
  return !next.root || root === next.root;
}

const missing = {
  person: t`Cette personne n’est pas dans l’arbre ouvert.`, photo: t`Cette photo n’est plus dans la fiche.`,
  share: t`Seul un arbre enregistré dans ton compte peut être partagé, par son propriétaire.`,
  rename: t`Cet arbre ne peut pas être modifié.`, link: t`Ce lien ne peut pas être ajouté ici.`, relative: t`Ce lien ne peut pas être ajouté ici.`,
  security: t`La sécurité du compte n’est pas disponible hors ligne.`,
  merge: t`Ces deux fiches ne peuvent pas être fusionnées.`, edit: t`Cette fiche ne peut pas être modifiée ici.`, new: t`Cet arbre est en lecture seule.`,
};

/** Shows a screen of the open tree. Windows already there stay as they are. */
async function showScreen({ view: next, windows, focus, unknown }) {
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const person = windows.find(item => item.name === 'person')?.id;
  next ??= person ? { mode: 'branch', root: person } : currentView();
  const viewKept = same(next, currentView());
  const now = openedWindows();
  let kept = 0;
  if (viewKept) while (kept < windows.length && same(now[kept], windows[kept])) kept++;
  closeWindows(kept);
  let problem = unknown ? t`Cette adresse ne correspond à aucun écran de Rameau.` : '';
  if (!viewKept && !showView(next)) problem = t`Une personne de cette adresse n’est pas dans l’arbre ouvert.`;
  if (focus && !windows.length && layout.positions.has(focus)) openPerson(focus, false, false);
  for (const item of windows.slice(kept)) {
    let shown;
    try { shown = await screens[item.name].open(item); } catch (error) { shown = false; reportError(error, 'page'); }
    if (shown !== false) continue;
    problem = missing[item.name] ?? t`Cet écran n’est pas disponible.`;
    break;
  }
  if (problem) $('#file-status').textContent = problem;
}

const navigation = createNavigation({
  current: currentRoute,
  async show(route) {
    if (waitingRoute && isCloudId(route.tree) && !account) {
      waitingRoute = { ...route, windows: route.windows.filter(item => !isDoor(item)) };
      closeWindows();
      openDoors(route.windows);
      return false;
    }
    if (route.welcome) {
      showWelcome();
      return openDoors(route.windows);
    }
    if (document.body.classList.contains('welcoming')) hideWelcome();
    const here = !route.tree || route.session === treeSession || (route.tree !== draftTree && route.tree === currentTree());
    if (!here) {
      closeWindows();
      if (route.tree === exampleTree) {
        loadDemo();
        rememberTree(null);
      } else if (route.tree === draftTree) {
        $('#file-status').textContent = t`Ce fichier n’avait pas encore été enregistré : importe-le à nouveau.`;
        return true;
      } else if (!await openSavedTree(route.tree)) return false;
    }
    await showScreen(route);
    return true;
  },
  hold() {
    if (savingPerson || storingImport || renaming || mergeDialog.busy()) return true;
    if (editor.open && personEditor.dirty()) personEditor.requestClose();
    else {
      // The way back leaves the window that reads an act without losing it.
      if ($('#act-dialog').open) actReader.minimize();
      return false;
    }
    return true;
  },
  title(route) {
    // Past the home page, the language of this first visit is settled.
    if (!route.welcome && !savedLanguage()) saveLanguage(language);
    const top = route.windows?.at(-1);
    const screen = top && opened.at(-1);
    if (!screen && (route.welcome || waitingRoute)) return t`Rameau : arbre généalogique gratuit et simple, en ligne`;
    return `${screen ? screen.title(top) : data.people.get(activePersonId())?.name ?? sourceName} · Rameau`;
  },
});

async function start() {
  await settleAddress(icon);
  const signedOut = new URLSearchParams(location.search).has('deconnecte');
  const accountStep = auth.readReturn();
  // Asked by a link of the other pages of the site (src/pages): a new tree, or the file chosen there.
  const request = location.pathname === '/' && ['creer', 'ouvrir'].find(name => new URLSearchParams(location.search).has(name));
  if (request) history.replaceState(history.state, '', '/');
  const asked = navigation.initial();
  // Only the home page and the pages of src/pages are for search engines.
  if (!asked.home && !asked.welcome) document.head.append(Object.assign(document.createElement('meta'), { name: 'robots', content: 'noindex' }));
  const lost = asked.unknown && !asked.tree;
  loadDemo();
  renderAccount();
  let remembered = null;
  try { remembered = localStorage.getItem('rameau-active-tree'); } catch { /* Browser storage is optional. */ }
  // Without a tree in the address, the last one comes back.
  const tree = asked.tree ?? remembered;
  const route = { ...asked, tree: tree ?? exampleTree };
  const undecided = asked.home || asked.welcome || lost || isCloudId(tree);
  // Hide the example tree for the instant it takes to know whether to welcome the visitor.
  if (undecided && (!tree || isCloudId(tree))) document.body.classList.add('starting');
  // What is on this device opens at once; the rest once the account is known.
  const local = !isCloudId(tree) && (tree || !undecided) && !asked.windows.some(item => isDoor(item) || item.name === 'security');
  if (local) await (asked.welcome ? tree && openSavedTree(tree) : navigation.start(route));
  const [user, hasLocalTree] = await Promise.all([currentAccount(), listLocalTrees().then(trees => trees.length > 0, () => false)]);
  account = user;
  renderAccount();
  if (local && !asked.welcome) {
    // Reading an act depends on the account.
    if ($('#act-dialog').open && !actReader.busy()) actReader.open();
  } else if (isCloudId(tree) && !account && !asked.welcome && !signedOut) {
    showWelcome(t`Cet arbre est enregistré en ligne : connecte-toi pour l’ouvrir.`, route);
    await navigation.start(route);
  } else {
    if (isCloudId(tree) && account && asked.welcome) await openSavedTree(tree);
    const welcome = asked.welcome || signedOut && !account || !tree && !account && !hasLocalTree;
    await navigation.start(welcome ? { ...route, welcome: true } : route);
    if (signedOut && !account) showWelcome(t`Tu es déconnecté. Tes arbres en ligne t’attendent : reconnecte-toi quand tu veux.`);
    else if (welcome && lost) showWelcome(t`Cette page n’existe pas. Voici l’accueil de Rameau.`);
  }
  accountStep?.();
  if (request) await answerRequest(request);
  announceNews(!remembered && !account && !hasLocalTree);
}

async function answerRequest(request) {
  const welcoming = document.body.classList.contains('welcoming');
  if (request === 'creer') {
    // With a tree of their own open, visitors keep it: they choose in its menu.
    if (!demoActive) return;
    if (welcoming) hideWelcome();
    return openEditor();
  }
  const file = await takeFile().catch(() => null);
  if (!file) return;
  if (welcoming) hideWelcome();
  await importFile(file);
}

start().finally(() => {
  document.body.classList.remove('starting');
  pageRoot.classList.remove('fresh');
  if (!document.body.classList.contains('welcoming')) $('#welcome').hidden = true;
});

let viewportWidth = viewport.clientWidth;
let viewportHeight = viewport.clientHeight;
new ResizeObserver(() => {
  const { clientWidth, clientHeight } = viewport;
  view.x += (clientWidth - viewportWidth) / 2;
  view.y += (clientHeight - viewportHeight) / 2;
  viewportWidth = clientWidth;
  viewportHeight = clientHeight;
  const ratio = window.devicePixelRatio || 1;
  canvas.width = Math.round(clientWidth * ratio);
  canvas.height = Math.round(clientHeight * ratio);
  draw();
}).observe(viewport);

// Sign-in links open the sign-in window; it then comes back to the same tree and profile.
document.addEventListener('click', event => {
  const link = event.target.closest('a[href^="/api/auth/login"]');
  if (!link) return;
  event.preventDefault();
  auth.open('signin');
});

// The links between screens open them without loading the page again.
document.addEventListener('click', event => {
  const link = event.target.closest('a[href="/bienvenue"], a[href^="/arbre/"]');
  if (!link || event.defaultPrevented || event.button || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  navigation.go(link.getAttribute('href'));
});

// Back online: replace the offline copy by the current tree.
window.addEventListener('online', async () => {
  const user = await currentAccount();
  if (user?.offline) return;
  account = user;
  renderAccount();
  if (activeTree?.offline && user) reopenTree();
});

startServiceWorker();
