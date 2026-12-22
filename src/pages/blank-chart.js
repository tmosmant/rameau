// Empty charts to print and fill in by hand. Each box carries its Sosa number: 2 and 3 are the parents of 1.

export const chartGenerations = [3, 4, 5, 6];
export const chartPapers = { A4: [210, 297], A3: [297, 420] };

const round = value => Math.round(value * 100) / 100;
const words = {
  fr: { me: 'Moi', name: 'Nom', born: 'Né(e)', died: 'Décès' },
  en: { me: 'Me', name: 'Name', born: 'Born', died: 'Died' },
  es: { me: 'Yo', name: 'Nombre', born: 'Nac.', died: 'Fall.' },
};

function fan(generations, text) {
  const spread = 200, ring = 100, centre = 72;
  const radius = centre + ring * (generations - 1);
  const drop = Math.max(centre, -radius * Math.cos(spread / 2 * Math.PI / 180));
  const [cx, cy] = [radius + 4, radius + 4];
  const point = (distance, degrees) => {
    const angle = (degrees - 90) * Math.PI / 180;
    return `${round(cx + distance * Math.cos(angle))} ${round(cy + distance * Math.sin(angle))}`;
  };
  const parts = [];
  for (let generation = 2; generation <= generations; generation++) {
    const count = 2 ** (generation - 1), size = spread / count;
    const [inner, outer] = [centre + ring * (generation - 2), centre + ring * (generation - 1)];
    for (let index = 0; index < count; index++) {
      const from = -spread / 2 + index * size, to = from + size;
      parts.push(`<path d="M${point(outer, from)}A${outer} ${outer} 0 0 1 ${point(outer, to)}L${point(inner, to)}A${inner} ${inner} 0 0 0 ${point(inner, from)}Z"/>`);
      const [x, y] = point(outer - 11, from + size / 2).split(' ');
      parts.push(`<text x="${x}" y="${y}" transform="rotate(${round(from + size / 2)} ${x} ${y})">${count + index}</text>`);
    }
  }
  parts.push(`<circle cx="${cx}" cy="${cy}" r="${centre}"/><text class="is-me" x="${cx}" y="${cy - centre + 20}">${text.me}</text>`);
  return { width: 2 * radius + 8, height: radius + drop + 8, content: parts.join('') };
}

function tree(generations, text) {
  const last = 2 ** (generations - 1);
  const detailed = generations <= 5;
  const [boxWidth, boxHeight, gap, step] = [200, detailed ? 62 : 34, detailed ? 14 : 8, 236];
  const height = last * (boxHeight + gap) - gap;
  const middle = (generation, index) => (index + 0.5) * (height + gap) / 2 ** (generation - 1) - gap / 2;
  const parts = [];
  for (let generation = 1; generation <= generations; generation++) {
    const count = 2 ** (generation - 1), x = (generation - 1) * step + 4;
    for (let index = 0; index < count; index++) {
      const y = middle(generation, index) + 4, top = round(y - boxHeight / 2);
      if (generation < generations) {
        const [above, below] = [0, 1].map(side => round(middle(generation + 1, index * 2 + side) + 4));
        parts.push(`<path d="M${x + boxWidth} ${round(y)}h18M${x + step} ${above}h-18V${below}h18"/>`);
      }
      parts.push(`<rect x="${x}" y="${top}" width="${boxWidth}" height="${boxHeight}" rx="6"/>`,
        `<text class="is-number" x="${x + boxWidth - 8}" y="${top + 13}">${count + index}</text>`,
        `<text class="is-label" x="${x + 8}" y="${top + 14}">${text.name}</text>`);
      if (detailed) parts.push(`<text class="is-label" x="${x + 8}" y="${top + 52}">${text.born}</text><text class="is-label" x="${x + 104}" y="${top + 52}">${text.died}</text>`);
    }
  }
  return { width: (generations - 1) * step + boxWidth + 8, height: height + 8, content: parts.join('') };
}

/** An SVG of an empty chart. kind: 'fan' or 'tree'. */
export function blankChart(kind, generations, language) {
  const { width, height, content } = (kind === 'tree' ? tree : fan)(generations, words[language]);
  return `<svg class="blank-chart" viewBox="0 0 ${round(width)} ${round(height)}" role="img" aria-label="${{ fr: 'Arbre vierge', en: 'Blank chart', es: 'Árbol en blanco' }[language]}">${content}</svg>`;
}

/** Whether the sheet is better turned. */
export function isLandscape(kind, generations) {
  const { width, height } = (kind === 'tree' ? tree : fan)(generations, words.fr);
  return width > height;
}
