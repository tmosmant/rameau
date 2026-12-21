// Lecture d'un acte par Workers AI, en deux temps : l'image devient un texte, puis le texte devient
// des personnes, des dates et des liens. Le texte peut être corrigé entre les deux.
// Rien n'est enregistré ici : c'est le navigateur qui propose les ajouts et la personne qui les valide.

const model = '@cf/qwen/qwen3.8-27b';
export const maxImages = 3;
const maxImageLength = 4_000_000;
const maxTextLength = 12_000;

const readingRole = `Tu es paléographe, spécialiste des actes français (état civil et registres paroissiaux). Tu transcris mot à mot ce qui est écrit, sans résumer, sans moderniser et sans rien inventer.`;

const readingRequest = (names, hint) => `Transcris ce document.
- Écris ta meilleure lecture, avec (?) juste après chaque mot dont tu doutes. Remplace un passage vraiment illisible par un seul […].
- Le texte principal d'abord. Les mentions en marge viennent à la fin, après « En marge : ».
- Si le document contient plusieurs actes, transcris celui qui est entier ou le plus en évidence.
- Réponds par la transcription seule, sans commentaire ni mise en forme.${names.length ? `
Noms de famille déjà connus dans l'arbre, à reconnaître seulement s'ils sont vraiment écrits : ${names.join(', ')}.` : ''}${hint ? `
Indice donné par la personne qui dépose le document : ${hint}` : ''}`;

const extractionRole = `Tu es généalogiste, spécialiste des actes français. On te donne la transcription d'un document. Tu en extrais, en JSON, ce qui sert à compléter un arbre généalogique. Tu n'inventes et ne déduis rien : un champ absent du texte vaut "".
- "date" et "lieu" : ceux de l'acte. Un lieu est la commune ou la paroisse, puis le département s'il est écrit, sans l'adresse.
- "personnes" : chaque personne nommée, une seule fois, mentions en marge comprises, sauf l'officier d'état civil et le curé. "id" vaut p1, p2… "role" vaut "sujet" pour l'enfant, le baptisé ou le défunt.
- "pere" et "mere", "epoux" et "epouse" : l'id d'une personne de la liste, ou "".
- "nom" : un enfant porte le nom de son père, une femme son nom de naissance. Les (?) ne sont pas recopiés.
- "age" : converti en chiffres, par exemple "26 ans".
- "feu" : true si le texte dit la personne déjà morte (feu, défunt, veuf de…), sans date de décès.
- "mariages" : ceux que le texte mentionne, même sans date (« son épouse », « veuf de »).
- Dates en JJ/MM/AAAA, MM/AAAA ou AAAA. « Hier » ou « ce jourd'hui » se comptent depuis la date de l'acte. Une date républicaine reste telle quelle, par exemple « 12 germinal an VI ».`;

const text = { type: 'string' };
const choice = (...values) => ({ type: 'string', enum: values });
// Every field is required: the model then fills them in order instead of skipping to a wrong one.
const record = properties => ({ type: 'object', properties, required: Object.keys(properties), additionalProperties: false });
const list = items => ({ type: 'array', items });
const schema = record({
  type: choice('naissance', 'baptême', 'mariage', 'décès', 'sépulture', 'autre'),
  date: text, lieu: text,
  personnes: list(record({
    id: text, role: choice('sujet', 'époux', 'épouse', 'père', 'mère', 'parrain', 'marraine', 'témoin', 'déclarant', 'autre'),
    prenoms: text, nom: text, sexe: choice('M', 'F', ''), age: text, metier: text, residence: text,
    naissance_date: text, naissance_lieu: text, deces_date: text, deces_lieu: text, feu: { type: 'boolean' }, pere: text, mere: text,
  })),
  mariages: list(record({ epoux: text, epouse: text, date: text, lieu: text })),
});

const line = (value, length) => String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, length);

/** Checks a request to read a document: { images: [data URL], names: [surname], hint }, or null. */
export function readingInput(body) {
  const images = Array.isArray(body?.images) ? body.images : [];
  if (!images.length || images.length > maxImages) return null;
  if (!images.every(image => typeof image === 'string' && image.length <= maxImageLength && /^data:image\/jpeg;base64,\/9j\/[A-Za-z0-9+/]+={0,2}$/.test(image))) return null;
  const names = (Array.isArray(body.names) ? body.names : []).slice(0, 120).map(name => line(name, 40)).filter(Boolean);
  return { images, names, hint: line(body.hint, 300) };
}

export function extractionInput(body) {
  const transcription = typeof body?.text === 'string' ? body.text.trim() : '';
  return transcription && transcription.length <= maxTextLength ? transcription : null;
}

const options = { temperature: 0, chat_template_kwargs: { enable_thinking: false } };

/** The transcription, as the stream of events sent by the model. */
export const transcribe = (ai, { images, names, hint }) => ai.run(model, {
  ...options, temperature: 0.2, stream: true, max_completion_tokens: 2500,
  messages: [{ role: 'system', content: readingRole }, {
    role: 'user',
    content: [...images.map(url => ({ type: 'image_url', image_url: { url } })), { type: 'text', text: readingRequest(names, hint) }],
  }],
});

/** People, dates, places and links found in a transcription. */
export async function extract(ai, transcription) {
  const answer = await ai.run(model, {
    ...options, max_completion_tokens: 5000, response_format: { type: 'json_schema', json_schema: { name: 'acte', schema } },
    messages: [{ role: 'system', content: extractionRole }, { role: 'user', content: transcription }],
  });
  return JSON.parse(answer.choices[0].message.content);
}

/** What to tell when the model did not answer: { status, message }. */
export function explainFailure(error) {
  const reason = String(error?.message ?? error);
  if (/daily free allocation|\b(?:3036|4006)\b/i.test(reason)) {
    return { status: 429, message: 'Les lectures gratuites du jour sont épuisées. Elles reviennent cette nuit : réessaie demain.' };
  }
  if (/capacity|\b(?:3040|3007)\b|timeout/i.test(reason)) return { status: 503, message: 'Le service de lecture est très demandé. Réessaie dans une minute.' };
  return { status: 502, message: 'La lecture a échoué. Réessaie, ou dépose une image plus nette.' };
}
