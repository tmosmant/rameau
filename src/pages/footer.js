// The links between the pages of the site, at the bottom of each, home page included.

export const languages = { fr: 'Français', en: 'English', es: 'Español' };
export const paths = {
  home: { fr: '/', en: '/en/', es: '/es/' },
  gedcom: { fr: '/ouvrir-fichier-gedcom', en: '/en/open-gedcom-file', es: '/es/abrir-archivo-gedcom' },
  kinship: { fr: '/calculer-lien-de-parente', en: '/en/cousin-calculator', es: '/es/calcular-parentesco' },
  republican: { fr: '/convertir-date-republicaine', en: '/en/french-republican-calendar-converter', es: '/es/convertir-fecha-calendario-republicano' },
  print: { fr: '/arbre-genealogique-a-imprimer', en: '/en/printable-family-tree', es: '/es/arbol-genealogico-para-imprimir' },
  centfamilles: { fr: '/cent-familles' },
};
export const linkNames = {
  fr: { gedcom: 'Ouvrir un fichier GEDCOM', kinship: 'Calculer un lien de parenté', republican: 'Convertir une date républicaine', print: 'Arbre vierge à imprimer', centfamilles: 'Venir de Cent Familles' },
  en: { gedcom: 'Open a GEDCOM file', kinship: 'Cousin calculator', republican: 'French Republican calendar converter', print: 'Printable family tree' },
  es: { gedcom: 'Abrir un archivo GEDCOM', kinship: 'Calcular un parentesco', republican: 'Convertir una fecha republicana', print: 'Árbol genealógico para imprimir' },
};
const labels = { fr: ['Outils gratuits', 'Langues'], en: ['Free tools', 'Languages'], es: ['Herramientas gratuitas', 'Idiomas'] };

export function siteFooter(language, key = 'home') {
  const [tools, choice] = labels[language];
  const links = Object.entries(linkNames[language]).map(([name, text]) =>
    name === key ? `<li><span aria-current="page">${text}</span></li>` : `<li><a href="${paths[name][language]}">${text}</a></li>`).join('');
  const others = Object.entries(languages).map(([code, name]) => code === language ? `<li><span aria-current="true">${name}</span></li>`
    : `<li><a href="${paths[key][code] ?? paths.home[code]}" hreflang="${code}" lang="${code}">${name}</a></li>`).join('');
  return `<footer class="site-footer"><nav aria-label="${tools}"><h2>${tools}</h2><ul>${links}</ul></nav>
    <nav aria-label="${choice}"><h2>${choice}</h2><ul>${others}</ul></nav></footer>`;
}
