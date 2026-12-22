// Framing of a profile photo. A frame is a square of the picture, in its own pixels: { left, top, side }.

const smallestSide = 60;
const within = (value, low, high) => Math.min(Math.max(value, low), Math.max(low, high));

/** The smallest and largest frames of a picture. */
export function sideRange({ width, height }) {
  const most = Math.min(width, height);
  return { least: Math.min(smallestSide, most), most };
}

/** The same frame, brought back inside the picture. */
export function fitFrame(size, { left, top, side }) {
  const { least, most } = sideRange(size);
  const kept = within(side, least, most);
  return { left: within(left, 0, size.width - kept), top: within(top, 0, size.height - kept), side: kept };
}

/** The frame a crop stands for: a crop of any shape, as other software writes them, or null for the middle of the picture. */
export function frameOf(size, crop) {
  const left = within(crop?.left ?? 0, 0, size.width - 1);
  const top = within(crop?.top ?? 0, 0, size.height - 1);
  const width = within(crop?.width ?? size.width, 1, size.width - left);
  const height = within(crop?.height ?? size.height, 1, size.height - top);
  const side = Math.min(width, height);
  return fitFrame(size, { left: left + (width - side) / 2, top: top + (height - side) / 2, side });
}

export const cropOf = ({ left, top, side }) => ({ left: Math.floor(left), top: Math.floor(top), width: Math.floor(side), height: Math.floor(side) });

/** Resizes a frame around one of its points, given as fractions of its side: that point of the picture stays in place. */
export function resizeFrame(size, frame, side, x = 0.5, y = 0.5) {
  const { least, most } = sideRange(size);
  const next = within(side, least, most);
  return fitFrame(size, { left: frame.left + (frame.side - next) * x, top: frame.top + (frame.side - next) * y, side: next });
}

// The slider goes from 0 (whole picture) to 1 (closest): each step enlarges by the same factor.
export function zoomOf(size, { side }) {
  const { least, most } = sideRange(size);
  return most > least ? Math.log(most / side) / Math.log(most / least) : 0;
}
export function sideAt(size, zoom) {
  const { least, most } = sideRange(size);
  return most * (least / most) ** zoom;
}
