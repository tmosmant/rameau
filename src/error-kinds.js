// What a browser may say about an error (src/error-report.js), checked again by the Worker (worker/errors.js).
// Only words of these lists and positions in our own code ever leave the device: the message of an error can quote
// a name or a line of a tree, so only its known wording is sent, with « … » in place of what it quotes.

export const errorNames = new Set([
  'Error', 'TypeError', 'ReferenceError', 'RangeError', 'SyntaxError', 'URIError', 'InternalError', 'AggregateError',
  'DataCloneError', 'DataError', 'ConstraintError', 'NotFoundError', 'NotSupportedError', 'SecurityError', 'TransactionInactiveError', 'UnknownError', 'VersionError',
  'HTTP 400', 'HTTP 415',
  'CSP connect-src', 'CSP font-src', 'CSP img-src', 'CSP script-src', 'CSP style-src', 'CSP worker-src',
]);

/** What the person was doing, or the kind of screen they were on. */
export const errorPlaces = new Set([
  'import', 'open', 'save', 'media', 'portrait', 'act', 'merge', 'link', 'history', 'account', 'move', 'share', 'rename',
  'home', 'tree', 'person', 'edit', 'tools', 'print', 'page',
]);

export const maxFrames = 3;
/** "main-Ab12_c.js:1:2345" */
export const framePattern = /^[\w.-]{1,80}\.js:\d{1,7}:\d{1,7}$/;

// The usual messages of Chrome, Firefox and Safari. What is sent is the text on the left, never the message itself.
const wordings = {
  'Cannot read properties of undefined (reading …)': /^Cannot read properties of undefined\b/,
  'Cannot read properties of null (reading …)': /^Cannot read properties of null\b/,
  'Cannot set properties of undefined (setting …)': /^Cannot set properties of undefined\b/,
  'Cannot set properties of null (setting …)': /^Cannot set properties of null\b/,
  'Cannot convert undefined or null to object': /^Cannot convert undefined or null to object$/,
  'undefined is not an object (evaluating …)': /^undefined is not an object\b/,
  'null is not an object (evaluating …)': /^null is not an object\b/,
  '… is not a function': / is not a function\b/,
  '… is not a constructor': / is not a constructor\b/,
  '… is not iterable': / is not iterable\b/,
  '… is not defined': / is not defined$/,
  '… is undefined': / is undefined$/,
  '… is null': / is null$/,
  'Cannot access … before initialization': /^(?:Cannot|can't) access .* before initialization$/,
  'Can’t find variable: …': /^Can't find variable: /,
  'Assignment to constant variable': /^Assignment to constant variable|^invalid assignment to const /,
  'Maximum call stack size exceeded': /^Maximum call stack size exceeded|^too much recursion/,
  'Invalid array length': /^Invalid array length|^invalid array length/,
  'Invalid time value': /^Invalid time value|^invalid date$|^Invalid Date$/,
  'URI malformed': /^URI malformed|^malformed URI sequence|^URI error/,
  'JSON illisible': /\bJSON\b/,
};
export const errorMessages = new Set(Object.keys(wordings));

/** The known wording of a message, without what it quotes; undefined for any other message. */
export const wordingOf = message => Object.keys(wordings).find(wording => wordings[wording].test(message));
