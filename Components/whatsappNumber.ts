// Número do WhatsApp para link wa.me. Antes o app SEMPRE prefixava "55" (Brasil) quando o número não começava com 55; cliente da Espanha
// (+34 604 404 566) virava "+55 34604404566" e o WhatsApp respondia "o número não está no WhatsApp" (30/11/2026).
//
// Regras (nesta ordem):
//  1. "+" ou "00" no início = código do país já informado → usa como está (sem prefixar nada);
//  2. começa com 55 e tem 12 ou 13 dígitos → já é brasileiro com código;
//  3. parece número brasileiro SEM código (DDD + celular iniciado em 9, ou DDD + fixo iniciado em 2–5) → prefixa 55;
//  4. qualquer outro → assume que já traz o código do país (não prefixa).
// Ambiguidade que não dá para resolver sem o "+": fixo espanhol "34 9xx…" sem "+" parece DDD 34 + celular. Oriente a cadastrar com "+".
export function toWhatsappDigits(raw: string | undefined | null): string {
  const text = String(raw || '').trim();
  if (!text) return '';
  const digits = text.replace(/\D/g, '');
  if (!digits) return '';
  if (text.startsWith('+')) return digits;
  if (digits.startsWith('00')) return digits.replace(/^0+/, '');
  if (digits.startsWith('55') && (digits.length === 12 || digits.length === 13)) return digits;
  if (/^[1-9]{2}9\d{8}$/.test(digits) || /^[1-9]{2}[2-5]\d{7}$/.test(digits)) return '55' + digits;
  return digits;
}
