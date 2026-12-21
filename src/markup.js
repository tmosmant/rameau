/**
 * Writes HTML whose sizes and positions are computed. The site's Content-Security-Policy ignores
 * style attributes, so they are written as data-style and applied here, which it allows.
 */
export function setMarkup(element, markup) {
  element.innerHTML = markup;
  for (const styled of element.querySelectorAll('[data-style]')) {
    styled.style.cssText = styled.dataset.style;
    styled.removeAttribute('data-style');
  }
}
