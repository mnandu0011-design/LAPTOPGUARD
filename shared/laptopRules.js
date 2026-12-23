// Format and consistency rules shared by the browser and the server. The server is authoritative.
// Passing these rules does NOT make a laptop genuine.
export const FAMILIES = {
  HP: /\b(pavilion|envy|spectre|elitebook|probook|zbook|omen|victus|omnibook|chromebook|stream|elite dragonfly|hp (14|15|17|240|250|255)|(240|245|250|255) g\d+|1[457]s?)\b/i,
  Dell: /\b(xps|inspiron|latitude|vostro|precision|alienware|g(3|5|7|15|16)|chromebook|dell (pro|plus|premium|14|15|16))\b/i,
  Lenovo: /\b(thinkpad|ideapad|yoga|legion|thinkbook|loq|chromebook|v1[457])\b/i,
  ASUS: /\b(vivobook|zenbook|rog|tuf|expertbook|proart|chromebook)\b/i,
  Acer: /\b(aspire|swift|spin|nitro|predator|travelmate|extensa|chromebook)\b/i,
  Apple: /\bmacbook\b/i,
  MSI: /\b(modern|prestige|katana|stealth|raider|cyborg|thin|summit|creator|sword|vector|titan|gf\d\d)\b/i,
  Samsung: /\b(galaxy book|notebook)/i,
  Microsoft: /\bsurface\b/i,
};
// Common manufacturer serial conventions.
const SERIALS = {
  HP: [/^[A-Z0-9]{10}$/, '10 letters/digits'],
  Dell: [/^[A-Z0-9]{7}$/, 'a 7-character Service Tag'],
  Lenovo: [/^[A-Z0-9]{8}$/, '8 letters/digits'],
  Apple: [/^[A-Z0-9]{10,12}$/, '10 to 12 letters/digits'],
  Acer: [/^N[A-Z0-9]{21}$/, 'the 22-character SNID starting with N'],
  ASUS: [/^[A-Z0-9]{12,15}$/, '12 to 15 letters/digits'],
};
SERIALS.Alienware = SERIALS.Dell;
const JUNK = /^(test|asdf|qwerty|none|null|unknown|serial|abc)/i;
export const normalizeSerial = (s) => String(s ?? '').trim().toUpperCase();
export const meaningless = (s) => {
  const t = String(s).replace(/[^a-z0-9]/gi, '');
  return !t || /^(.)\1+$/.test(t) || JUNK.test(t) || '01234567890123456789'.includes(t) || 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.includes(t.toUpperCase());
};

export function laptopIssues(v, today = new Date().toISOString().slice(0, 10)) {
  const out = {};
  const need = (k, label) => { if (!String(v[k] ?? '').trim()) out[k] = `${label} is required`; return !out[k]; };
  const serial = normalizeSerial(v.serial_number);
  need('nickname', 'Device name');
  if (need('model', 'Model')) {
    const fam = FAMILIES[v.brand];
    if (meaningless(v.model)) out.model = 'Enter the real model name';
    else if (fam && !fam.test(v.model)) out.model = `This does not look like a ${v.brand} laptop model. Include the series name.`;
    else if (fam && Object.entries(FAMILIES).some(([b, re]) => b !== v.brand && !/chromebook/i.test(v.model) && re.test(v.model) && !fam?.test(v.model))) out.model = 'This model belongs to a different brand';
  }
  if (need('serial_number', 'Serial number')) {
    const [re, hint] = SERIALS[v.brand] || [/^[A-Z0-9-]{5,30}$/, '5 to 30 letters, digits or hyphens'];
    if (!re.test(serial)) out.serial_number = `${v.brand} serial numbers are ${hint}`;
    else if (meaningless(serial)) out.serial_number = 'This is not a real serial number';
  }
  const pn = String(v.product_number ?? '').trim();
  if (FAMILIES[v.brand] && !['Dell', 'Apple'].includes(v.brand)) need('product_number', 'Product number');
  if (pn && (!/^[A-Za-z0-9][A-Za-z0-9#\/\-. ]{3,29}$/.test(pn) || meaningless(pn))) out.product_number = 'Enter the product number from the label';
  if (pn && v.brand === 'HP' && !/^[A-Z0-9]{5,8}(#[A-Z0-9]{2,4})?$/i.test(pn)) out.product_number = 'HP product numbers look like 6N0X1PA or 6N0X1PA#ACJ';
  if (pn && v.brand === 'Lenovo' && !/^[A-Z0-9]{8,12}$/i.test(pn)) out.product_number = 'Lenovo machine type/model is 8 to 12 letters or digits, e.g. 82FG00LGIN';
  if (pn && ['Dell', 'Alienware'].includes(v.brand) && normalizeSerial(pn) !== serial) out.product_number = 'For Dell, the Service Tag must match the serial number (or leave this empty)';
  if (need('processor', 'Processor') && !/(intel|amd|ryzen|core|celeron|pentium|xeon|athlon|snapdragon|mediatek|apple|\bm[1-9]\b)/i.test(v.processor)) out.processor = 'For example: Intel Core i5-1335U';
  if (need('ram', 'RAM') && !/^(2|4|6|8|12|16|18|24|32|36|40|48|64|96|128|192|256) ?GB$/i.test(v.ram)) out.ram = 'For example: 16 GB';
  if (need('storage', 'Storage') && !/^[1-9]\d{0,3}(\.\d)? ?(GB|TB)( ?(NVMe|SATA|SSD|HDD|eMMC))*$/i.test(v.storage)) out.storage = 'For example: 512 GB SSD';
  if (need('os', 'Operating system')) {
    if (!/^(windows|macos|ubuntu|linux|fedora|debian|chrome ?os|free ?dos)/i.test(v.os)) out.os = 'Choose a real operating system';
    else if (/^macos/i.test(v.os) && v.brand !== 'Apple') out.os = 'macOS only applies to Apple laptops';
  }
  if (need('purchase_date', 'Purchase date')) {
    const d = v.purchase_date, t = Date.parse(d);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(d) || Number.isNaN(t) || new Date(t).toISOString().slice(0, 10) !== d) out.purchase_date = 'Enter a valid date';
    else if (d > today) out.purchase_date = 'Purchase date cannot be in the future';
    else if (d < '2000-01-01') out.purchase_date = 'Purchase date is too old';
  }
  return out;
}
