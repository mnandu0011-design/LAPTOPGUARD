// [stored name, label, official website for manual checks]
export const MANUFACTURERS = [
  ['HP', 'HP', 'https://support.hp.com'],
  ['Dell', 'Dell', 'https://www.dell.com/support'],
  ['Lenovo', 'Lenovo', 'https://pcsupport.lenovo.com/warrantylookup'],
  ['ASUS', 'ASUS', 'https://www.asus.com/support/warranty-status-inquiry'],
  ['Acer', 'Acer', 'https://www.acer.com/support'],
  ['Apple', 'Apple MacBook', 'https://checkcoverage.apple.com'],
  ['MSI', 'MSI', 'https://www.msi.com/support'],
  ['Samsung', 'Samsung', 'https://www.samsung.com/support'],
  ['Microsoft', 'Microsoft Surface', 'https://support.microsoft.com/surface'],
  ['LG', 'LG', 'https://www.lg.com'],
  ['Huawei', 'Huawei', 'https://consumer.huawei.com/en/support'],
  ['HONOR', 'HONOR', 'https://www.honor.com'],
  ['Razer', 'Razer', 'https://support.razer.com'],
  ['Gigabyte', 'Gigabyte', 'https://www.gigabyte.com/Support'],
  ['Dynabook', 'Toshiba / Dynabook', 'https://support.dynabook.com'],
  ['Fujitsu', 'Fujitsu', 'https://www.fujitsu.com'],
  ['Panasonic', 'Panasonic', 'https://www.panasonic.com'],
  ['Framework', 'Framework', 'https://frame.work/support'],
  ['Alienware', 'Alienware', 'https://www.dell.com/support'],
  ['VAIO', 'VAIO', 'https://vaio.com'],
  ['Xiaomi', 'Xiaomi', 'https://www.mi.com'],
  ['Chuwi', 'Chuwi', 'https://www.chuwi.com'],
  ['Infinix', 'Infinix', 'https://www.infinixmobility.com'],
  ['Realme', 'Realme', 'https://www.realme.com'],
  ['Medion', 'Medion', 'https://www.medion.com'],
  ['Gateway', 'Gateway', ''],
];
export const BRANDS = MANUFACTURERS.map(([name]) => name);
export const DELL_BRANDS = ['Dell', 'Alienware'];
export const UNAVAILABLE_MESSAGE = 'Official automatic verification is currently unavailable. Manual verification is required.';
export const canonicalBrand = (s) => {
  const t = String(s ?? '').trim();
  const hit = MANUFACTURERS.find(([n, label]) => [n, label, ...label.split(' / ')].some((x) => x.toLowerCase() === t.toLowerCase()));
  return hit ? hit[0] : t;
};
