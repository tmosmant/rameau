import { nameKey } from './gedcom.js';

// French departments, to tell where the registers of a place are kept.

// The sites of the archives come from « Principaux corpus d'archives numérisés et mis en ligne par les archives
// départementales » (data.gouv.fr, licence ouverte 2.0, October 2025), where two addresses given to the wrong department are put right.
const list = `01|Ain|https://www.archives.ain.fr
02|Aisne|https://archives.aisne.fr
03|Allier|http://archives.allier.fr
04|Alpes-de-Haute-Provence|http://www.archives04.fr
05|Hautes-Alpes|https://archives.hautes-alpes.fr
06|Alpes-Maritimes|https://www.archives06.fr
07|Ardèche|http://archives.ardeche.fr
08|Ardennes|http://archives.cg08.fr
09|Ariège|http://archives.ariege.fr
10|Aube|https://www.archives-aube.fr
11|Aude|https://archivesdepartementales.aude.fr
12|Aveyron|http://archives.aveyron.fr
13|Bouches-du-Rhône|http://www.archives13.fr
14|Calvados|https://archives.calvados.fr
15|Cantal|http://archives.cantal.fr
16|Charente|https://archives.lacharente.fr
17|Charente-Maritime|https://archives.charente-maritime.fr
18|Cher|http://www.archives18.fr
19|Corrèze|https://www.archives.correze.fr
20|Corse|https://www.isula.corsica/patrimoine/Archives-de-Corse_r61.html
21|Côte-d’Or|https://archives.cotedor.fr
22|Côtes-d’Armor|http://archives.cotesdarmor.fr
23|Creuse|http://archives.creuse.fr
24|Dordogne|http://archives-num.dordogne.fr
25|Doubs|http://archives.doubs.fr
26|Drôme|http://archives.ladrome.fr
27|Eure|http://archives.eure.fr
28|Eure-et-Loir|https://archives28.fr
29|Finistère|https://archives.finistere.fr
30|Gard|http://archives.gard.fr
31|Haute-Garonne|http://archives.haute-garonne.fr
32|Gers|http://www.archives32.fr
33|Gironde|http://archives.gironde.fr
34|Hérault|http://archives-pierresvives.herault.fr
35|Ille-et-Vilaine|http://archives.ille-et-vilaine.fr
36|Indre|http://www.archives36.fr
37|Indre-et-Loire|https://archives.touraine.fr
38|Isère|https://archives.isere.fr
39|Jura|https://archives39.fr
40|Landes|http://www.archives.landes.fr
41|Loir-et-Cher|http://www.culture41.fr/Archives-departementales
42|Loire|https://archives.loire.fr
43|Haute-Loire|http://www.archives43.fr
44|Loire-Atlantique|http://archives.loire-atlantique.fr
45|Loiret|http://www.archives-loiret.fr
46|Lot|http://archives.lot.fr
47|Lot-et-Garonne|https://archivesdepartementales.lotetgaronne.fr
48|Lozère|http://archives.lozere.fr
49|Maine-et-Loire|https://archives.maine-et-loire.fr
50|Manche|http://archives.manche.fr
51|Marne|https://archives.marne.fr
52|Haute-Marne|https://haute-marne.fr/archives-departementales
53|Mayenne|https://archives.lamayenne.fr
54|Meurthe-et-Moselle|https://archives.meurthe-et-moselle.fr
55|Meuse|http://archives.meuse.fr
56|Morbihan|https://patrimoines-archives.morbihan.fr
57|Moselle|http://www.archives57.com
58|Nièvre|http://archives.nievre.fr
59|Nord|https://archivesdepartementales.lenord.fr
60|Oise|http://archives.oise.fr
61|Orne|https://archives.orne.fr
62|Pas-de-Calais|http://www.archivespasdecalais.fr
63|Puy-de-Dôme|http://www.archivesdepartementales.puydedome.fr
64|Pyrénées-Atlantiques|http://archives.le64.fr
65|Hautes-Pyrénées|http://www.archivesenligne65.fr
66|Pyrénées-Orientales|http://www.ledepartement66.fr/55-les-archives-departementales.htm
67|Bas-Rhin|http://archives.bas-rhin.fr
68|Haut-Rhin|http://www.archives.haut-rhin.fr
69|Rhône|http://archives.rhone.fr
70|Haute-Saône|http://archives.haute-saone.fr
71|Saône-et-Loire|http://www.archives71.fr
72|Sarthe|http://www.archives.sarthe.com
73|Savoie|https://patrimoines.savoie.fr
74|Haute-Savoie|http://archives.hautesavoie.fr
75|Paris|https://archives.paris.fr
76|Seine-Maritime|http://www.archivesdepartementales76.net
77|Seine-et-Marne|http://archives.seine-et-marne.fr
78|Yvelines|https://archives.yvelines.fr
79|Deux-Sèvres|https://archives-deux-sevres-vienne.fr
80|Somme|http://archives.somme.fr
81|Tarn|https://archives.tarn.fr
82|Tarn-et-Garonne|http://www.archives82.fr
83|Var|https://archives.var.fr
84|Vaucluse|https://archives.vaucluse.fr
85|Vendée|http://archives.vendee.fr
86|Vienne|https://archives-deux-sevres-vienne.fr
87|Haute-Vienne|http://archives.haute-vienne.fr
88|Vosges|https://archives.vosges.fr
89|Yonne|https://archives.yonne.fr
90|Territoire de Belfort|https://archives.territoiredebelfort.fr
91|Essonne|http://archives.essonne.fr
92|Hauts-de-Seine|http://archives.hauts-de-seine.fr
93|Seine-Saint-Denis|https://archives.seinesaintdenis.fr
94|Val-de-Marne|http://archives.valdemarne.fr
95|Val-d’Oise|http://archives.valdoise.fr`.split('\n').map(line => line.split('|'));

export const departments = Object.fromEntries(list.map(([code, name]) => [code, name]));
/** The site of the archives of each department, where its registers can be read. */
export const archiveSites = Object.fromEntries(list.map(([code, , url]) => [code, url]));

const key = text => nameKey(text).replace(/['’]/g, ' ').replace(/\s+/g, ' ').trim();
// Names used until the 20th century, and two ways to write the same one.
const formerNames = {
  'basses alpes': '04', 'charente inferieure': '17', 'cotes du nord': '22', 'loire inferieure': '44', 'basses pyrenees': '64',
  'seine inferieure': '76', 'seine et oise': '78', 'belfort': '90', 'mont blanc': '73', 'corse du sud': '20', 'haute corse': '20', 'meurthe': '54',
};
const codes = new Map([...Object.entries(departments).map(([code, name]) => [key(name), code]), ...Object.entries(formerNames)]);

const known = code => {
  const short = /^2[ab]$/i.test(code) ? '20' : code;
  return Object.hasOwn(departments, short) ? short : '';
};

/** The code of the department a place names, as "(73)", "73000" or "Savoie"; '' when it does not tell. */
export function departmentOf(place) {
  const text = String(place ?? '');
  const written = text.match(/\((\d{2}|2[ab])\)/i)?.[1] ?? text.match(/(?<![\p{L}\d])(\d{2})\d{3}(?!\d)/u)?.[1];
  if (written && known(written)) return known(written);
  // The town comes first: "Vienne, Isère" is in Isère, and "Paris" alone is its own department.
  const parts = text.split(/[,()]/).map(key).filter(Boolean);
  for (const part of parts.slice(1).reverse()) {
    const code = codes.get(part) ?? known(part);
    if (code) return code;
  }
  return /^paris\b/.test(parts[0] ?? '') ? '75' : '';
}
