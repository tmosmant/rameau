import './theme.css';
import './style.css';
import './home.css';
import './pages/footer.css';
import { language } from './i18n.js';
import { loadLanguage } from './language.js';
import { watchErrors } from './error-report.js';

watchErrors();

// Every module writes its texts as it loads: the language comes first.
// Without its dictionary (offline, on a first visit), the application still opens, in French.
await loadLanguage().catch(() => {});
document.documentElement.lang = language;
await import('./main.js');
