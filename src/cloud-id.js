// Online trees are identified by « cloud:<uuid> » in the browser.
export const cloudPrefix = 'cloud:';
export const isCloudId = id => typeof id === 'string' && id.startsWith(cloudPrefix);
