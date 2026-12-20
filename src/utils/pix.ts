import QRious from 'qrious';

function computeCRC16CCITT(str: string): string {
  let crc = 0xffff;
  for (let i = 0; i < str.length; i++) {
    crc ^= str.charCodeAt(i) << 8;
    for (let j = 0; j < 8; j++) {
      if ((crc & 0x8000) !== 0) {
        crc = ((crc << 1) ^ 0x1021) & 0xffff;
      } else {
        crc = (crc << 1) & 0xffff;
      }
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, '0');
}

function formatEMVField(id: string, value: string): string {
  const len = String(value.length).padStart(2, '0');
  return `${id}${len}${value}`;
}

function sanitizePixText(text: string, maxLen: number): string {
  return (
    (text || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-zA-Z0-9 ]/g, '')
      .trim()
      .substring(0, maxLen) || 'TITULAR'
  );
}

export function buildPixEMVPayload(
  pixKey: string,
  merchantName = 'FSENA FINANCE',
  merchantCity = 'BRASIL'
): string {
  const cleanKey = (pixKey || '').trim();
  if (!cleanKey) return '';

  const gui = formatEMVField('00', 'br.gov.bcb.pix');
  const keyField = formatEMVField('01', cleanKey);
  const merchantAccountInfo = formatEMVField('26', gui + keyField);

  const payloadFormat = formatEMVField('00', '01');
  const mcc = formatEMVField('52', '0000');
  const currency = formatEMVField('53', '986');
  const country = formatEMVField('58', 'BR');
  const nameField = formatEMVField('59', sanitizePixText(merchantName, 25));
  const cityField = formatEMVField('60', sanitizePixText(merchantCity, 15));
  const txidField = formatEMVField('62', formatEMVField('05', '***'));

  const partial =
    payloadFormat +
    merchantAccountInfo +
    mcc +
    currency +
    country +
    nameField +
    cityField +
    txidField +
    '6304';
  const crc = computeCRC16CCITT(partial);
  return partial + crc;
}

export function renderQRCodeToCanvas(
  canvasEl: HTMLCanvasElement,
  text: string,
  size = 64
): void {
  if (!canvasEl || !text) return;
  new QRious({
    element: canvasEl,
    value: text,
    size,
    level: 'M',
    background: '#ffffff',
    foreground: '#0f172a',
    padding: 2,
  });
}
