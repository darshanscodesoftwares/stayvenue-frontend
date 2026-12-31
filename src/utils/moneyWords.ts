// The same wording the server prints on invoices.
const smallNumbers = [
  'zero',
  'one',
  'two',
  'three',
  'four',
  'five',
  'six',
  'seven',
  'eight',
  'nine',
  'ten',
  'eleven',
  'twelve',
  'thirteen',
  'fourteen',
  'fifteen',
  'sixteen',
  'seventeen',
  'eighteen',
  'nineteen',
];
const tens = [
  '',
  '',
  'twenty',
  'thirty',
  'forty',
  'fifty',
  'sixty',
  'seventy',
  'eighty',
  'ninety',
];
function smallWords(value: number): string {
  if (value < 20) return smallNumbers[value] ?? '';
  if (value < 100)
    return [
      tens[Math.floor(value / 10)],
      value % 10 ? smallNumbers[value % 10] : '',
    ]
      .filter(Boolean)
      .join(' ');
  return [
    smallNumbers[Math.floor(value / 100)],
    'hundred',
    value % 100 ? smallWords(value % 100) : '',
  ]
    .filter(Boolean)
    .join(' ');
}
function numberWords(value: bigint, indian: boolean): string {
  const groups = indian
    ? [1000n, 100n, 100n, 100n, 100n, 100n]
    : [1000n, 1000n, 1000n, 1000n, 1000n, 1000n];
  const labels = indian
    ? ['', 'thousand', 'lakh', 'crore', 'arab', 'kharab']
    : ['', 'thousand', 'million', 'billion', 'trillion', 'quadrillion'];
  const parts: string[] = [];
  for (const [index, divisor] of groups.entries()) {
    const part = value % divisor;
    if (part)
      parts.unshift(
        [smallWords(Number(part)), labels[index]].filter(Boolean).join(' '),
      );
    value /= divisor;
    if (!value) break;
  }
  return parts.join(' ') || 'zero';
}
export function moneyWords(amount: string, currency: string) {
  const [whole = '0', sub = '00'] = amount.split('.');
  const subunit = Number((sub + '00').slice(0, 2));
  const major = numberWords(BigInt(whole), currency === 'INR');
  return currency === 'INR'
    ? `Rupees ${major}${subunit ? ' and ' + smallWords(subunit) + ' paise' : ''} only`
    : `${currency} ${major}${subunit ? ' and ' + smallWords(subunit) + ' hundredths' : ''} only`;
}
