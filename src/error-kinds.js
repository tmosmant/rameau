// What a browser may say about an error (src/error-report.js), checked again by the Worker (worker/errors.js).
// Only words of these lists and positions in our own code ever leave the device: the message of an error can quote
// a name or a line of a tree, so it is never sent.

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
