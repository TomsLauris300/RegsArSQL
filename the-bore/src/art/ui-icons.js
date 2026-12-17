// Icons in HTML: pixel-art sprites from icons.js turned into data URLs once, drawn crisp at any size.
import { iconCanvas, ICONS } from './icons.js';

const urls = new Map();
export function iconURL(name) {
  if (urls.has(name)) return urls.get(name);
  const c = iconCanvas(name); const u = c ? c.toDataURL() : '';
  urls.set(name, u); return u;
}
export const hasIcon = name => !!ICONS[name];
// <img> tag for inline use; size in CSS px (multiples of 16 look best)
export function ico(name, size = 16, cls = '') {
  const u = iconURL(name); if (!u) return '';
  return `<img class="ico ${cls}" src="${u}" width="${size}" height="${size}" alt="" draggable="false">`;
}
