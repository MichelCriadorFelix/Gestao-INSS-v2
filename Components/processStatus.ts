// ANDAMENTO PROCESSUAL NOS CHATS (10/12/2026): "andamento do processo da Joana" na Secretária, Michel, Luana ou Felix
// consulta o Tramitação Inteligente no servidor (/api/processo/andamento) e devolve a mensagem pronta para o WhatsApp.
// Este módulo é puro (sem React) para ser testado em tests/ragRegression.test.ts.
import { toWhatsappDigits } from './whatsappNumber';

const STATUS_WORDS = /(andamentos?|movimenta(?:ç|c)(?:ão|ao|ões|oes)|movimentou|andou|novidades?|como (?:est[áa]|anda)|status|situa(?:ç|c)(?:ão|ao)|atualiza(?:ç|c)(?:ão|ao))/i;
const PROCESS_WORD = /\bprocessos?\b/i;
// Pedidos de trabalho jurídico pesado NÃO são consulta de andamento, mesmo citando "processo".
const HEAVY_WORK = /(relat[óo]rio|pe[çc]a\b|peti[çc](?:ão|ao|ões|oes)|recurso|redig|elabor|minuta|contest|r[ée]plica|embargos|quesitos|an[áa]lise (?:do|da|dos) (?:caso|documento|autos))/i;

export function isProcessStatusRequest(message: string, hasImages = false): boolean {
  const t = String(message || '').trim();
  if (!t || hasImages || t.length > 400) return false;
  if (HEAVY_WORK.test(t)) return false;
  if (/andamentos?\s+(?:processua(?:l|is)\s+)?(?:do|da|de|dos|das)\s+\S/i.test(t)) return true;
  return STATUS_WORDS.test(t) && PROCESS_WORD.test(t);
}

// Pedido de acompanhamento depois de um andamento: "me faz o texto pra eu enviar ao cliente", "traga a mensagem para a cliente".
// Só vale quando a conversa acabou de mostrar um andamento (o chamador confere); aqui só se reconhece o pedido.
const CLIENT_MESSAGE_WORD = /\b(mensagem|mensagens|msg|texto|recado|whats\s?app|zap)\b/i;
const CLIENT_TARGET = /\b(clientes?|enviar|mandar|passar|encaminhar)\b|\bpra (?:ela|ele)\b|\bpara (?:ela|ele)\b|\b(?:dele|dela)\b/i;
export function isClientMessageRequest(message: string, hasImages = false): boolean {
  const t = String(message || '').trim();
  if (!t || hasImages || t.length > 200) return false;
  if (HEAVY_WORK.test(t)) return false;
  return CLIENT_MESSAGE_WORD.test(t) && CLIENT_TARGET.test(t);
}

export function buildWhatsappLink(phone: string | null | undefined, text: string): string | null {
  const digits = toWhatsappDigits(phone || '');
  if (!digits) return null;
  return `https://wa.me/${digits}?text=${encodeURIComponent(text)}`;
}

export interface ProcessStatusResponse {
  status: string;
  error?: string;
  numero?: string;
  opcoes?: string[];
  administrativos?: number;
  cliente?: { id?: string; nome?: string; whatsapp?: string };
  processos?: { numero: string; tribunal: string; titulo: string; ultimoAndamento: string | null }[];
  resumo?: string;
  mensagem?: string;
  precisaAtencao?: boolean;
  andamentos?: { numero: string; itens: string[] }[];
}

/** Texto (markdown) que aparece no chat para o advogado. A mensagem do cliente vai à parte, no cartão de WhatsApp. */
export function formatProcessStatusContent(r: ProcessStatusResponse): string {
  const nome = r.cliente?.nome || 'cliente';
  const listaProcessos = (r.processos || [])
    .map(p => `- **${p.numero}** (${p.tribunal})${p.titulo ? ` — ${p.titulo}` : ''}${p.ultimoAndamento ? `\n  Último andamento: ${p.ultimoAndamento}` : ''}`)
    .join('\n');
  switch (r.status) {
    case 'ok':
      return `**Andamento processual — ${nome}**\n\n${listaProcessos}\n\n**Resumo para o advogado**\n${r.resumo || '- (sem resumo)'}${r.precisaAtencao ? '\n\n⚠️ **Há andamento que pode exigir providência do escritório. Confira no processo antes de responder ao cliente.**' : ''}\n\n**Mensagem para o cliente** (confira antes de enviar):\n\n${(r.mensagem || '').split('\n').map(l => `> ${l}`).join('\n')}`;
    case 'ambiguo':
      return `Encontrei mais de um cliente com esse nome. Qual deles?\n\n${(r.opcoes || []).map(n => `- ${n}`).join('\n')}\n\nRepita o pedido com o nome completo (ou o CPF, ou o número do processo).`;
    case 'cliente_nao_encontrado':
      return 'Não identifiquei o cliente na mensagem. Escreva o nome como está no cadastro (ex.: "andamento do processo da Joana Pereira"), o CPF ou o número do processo.';
    case 'processo_nao_encontrado':
      return `O processo **${r.numero}** não está cadastrado no Tramitação Inteligente. Cadastre-o lá (ou confira o número) e peça de novo.`;
    case 'sem_cpf':
      return `O cadastro de **${nome}** no app está sem CPF, e é pelo CPF que encontro o cliente no Tramitação. Complete o CPF no cadastro ou peça informando o número do processo.`;
    case 'nao_no_tramitacao':
      return `Não encontrei **${nome}** no Tramitação Inteligente pelo CPF. Confira se o cliente está cadastrado lá com o mesmo CPF, ou peça informando o número do processo.`;
    case 'sem_processo_judicial':
      return `**${nome}** não tem processo judicial no Tramitação Inteligente${r.administrativos ? ` (há ${r.administrativos} administrativo(s), cujos andamentos do INSS a API não fornece)` : ''}.`;
    case 'sem_movimentacoes':
      return `**Andamento processual — ${nome}**\n\n${listaProcessos}\n\nO Tramitação ainda não importou movimentações desses processos (processo recém-cadastrado ou tribunal sem dados públicos). Não gerei mensagem ao cliente para não informar nada sem base.`;
    case 'sem_ia':
      return `**Andamento processual — ${nome}**\n\n${(r.andamentos || []).map(p => `**${p.numero}**\n${p.itens.map(i => `- ${i}`).join('\n') || '- (sem movimentações)'}`).join('\n\n')}\n\n⚠️ A IA do Google está sobrecarregada agora, então **não gerei a mensagem ao cliente**. Os andamentos acima são os reais do Tramitação. Peça de novo em alguns minutos para receber a mensagem pronta.`;
    case 'sem_token':
      return 'A integração com o Tramitação Inteligente não está configurada (falta a variável TRAMITACAO_API_TOKEN na Vercel).';
    default:
      return `Não consegui consultar o andamento agora: ${r.error || 'erro desconhecido'}. Tente de novo em instantes.`;
  }
}
