export function nameParts(name) {
  const words = name.replace(/[\u200b-\u200d\u2060\ufeff]/g, ' ').trim().split(/\s+/);
  const comparable = words.map(word => word.normalize('NFKC')
    .replace(/[\u0610-\u061a\u0640\u064b-\u065f\u0670\u06d6-\u06ed\u061c\u200e\u200f]/g, ''));
  const parts = [];
  for (let index = 0; index < words.length; index++) {
    if (comparable[index] === 'عبد' && /^[اأإآٱ]ل\p{L}/u.test(comparable[index + 1] || '')) {
      parts.push(words[index] + ' ' + words[index + 1]);
      index++;
    } else {
      parts.push(words[index]);
    }
  }
  return parts;
}
