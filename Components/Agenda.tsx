import React, { useState, useMemo, useEffect } from 'react';
import { 
  format, 
  addMonths, 
  subMonths, 
  startOfMonth, 
  endOfMonth, 
  startOfWeek, 
  endOfWeek, 
  isSameMonth, 
  isSameDay, 
  addDays,
  parseISO,
  isBefore,
  startOfDay
} from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { PERICIA_ACIDENTE_DOCS, periciaAcidenteRespostas, periciaAcidentePostura, periciaAcidenteFoco } from './periciaAcidente';
import { toWhatsappDigits } from './whatsappNumber';
import { PERICIA_PCD_DOCS, periciaPcdRespostas, periciaPcdPostura, periciaPcdFoco } from './periciaPcd';
import { 
  ChevronLeftIcon, 
  ChevronRightIcon, 
  PlusIcon, 
  XMarkIcon,
  CalendarIcon,
  ClockIcon,
  UserIcon,
  TagIcon,
  DocumentTextIcon,
  TrashIcon,
  CheckIcon,
  ArrowUturnLeftIcon
} from '@heroicons/react/24/outline';
import { AgendaEvent, ClientRecord, User, ContractRecord } from '../types';
import ResolutionNoteModal from './ResolutionNoteModal';
import DailyFocus from './DailyFocus';

interface AgendaProps {
  events: AgendaEvent[];
  clients: ClientRecord[];
  contracts: ContractRecord[];
  user: User;
  darkMode: boolean;
  eventToEdit?: AgendaEvent | null;
  onClearEventToEdit?: () => void;
  onSaveEvent: (event: AgendaEvent) => void;
  onDeleteEvent: (id: string) => void;
  onUpdateContractStatus?: (contractId: string, newStatus: 'Pendente' | 'Em Andamento' | 'Concluído') => void;
  dailyFocusState?: any;
  onUpdateDailyFocus?: (state: any) => void;
  /** Repassado ao DailyFocus: propaga a conclusao para sininho/agenda/clientes. */
  onTaskResolved?: (task: any) => void;
}

// Mesma paleta de tipos usada na Manutenção Periódica (DailyFocus.tsx), para o
// mesmo tipo de compromisso ter a mesma cor em toda a parte do app.
const EVENT_TYPES = {
  'audiência': { label: 'Audiência', color: 'bg-rose-50 text-rose-800 border-rose-200 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-800/60', dot: 'bg-rose-600' },
  'perícia': { label: 'Perícia', color: 'bg-violet-50 text-violet-800 border-violet-200 dark:bg-violet-950/40 dark:text-violet-300 dark:border-violet-800/60', dot: 'bg-violet-600' },
  'atendimento': { label: 'Atendimento', color: 'bg-emerald-50 text-emerald-800 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800/60', dot: 'bg-emerald-600' },
  'prazo': { label: 'Prazo', color: 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800/60', dot: 'bg-amber-500' },
  'outro': { label: 'Outro', color: 'bg-cream-100 text-bordeaux-800 border-cream-200 dark:bg-bordeaux-950/50 dark:text-gold-300 dark:border-gold-500/25', dot: 'bg-bordeaux-700' }
};

const STATUS_LABELS = {
  'pending': { label: 'Pendente', color: 'bg-yellow-100 text-yellow-800 dark:bg-yellow-900/30 dark:text-yellow-300' },
  'resolved': { label: 'Resolvido', color: 'bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-300' },
  'cancelled': { label: 'Cancelado', color: 'bg-slate-100 text-slate-800 dark:bg-bordeaux-900/40 dark:text-slate-300' }
};

const Agenda: React.FC<AgendaProps> = ({ events, clients, contracts, user, darkMode, eventToEdit, onClearEventToEdit, onSaveEvent, onDeleteEvent, onUpdateContractStatus, dailyFocusState, onUpdateDailyFocus, onTaskResolved }) => {
  const [currentDate, setCurrentDate] = useState(new Date());
  const [selectedDate, setSelectedDate] = useState<Date | null>(null);
  const [isPanelOpen, setIsPanelOpen] = useState(false);
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [isResolutionModalOpen, setIsResolutionModalOpen] = useState(false);
  const [eventToResolve, setEventToResolve] = useState<AgendaEvent | null>(null);
  
  // Form State
  const [formData, setFormData] = useState<Partial<AgendaEvent>>({
    type: 'atendimento',
    time: '09:00',
    description: '',
    location: '',
    clientName: ''
  });
  const [clientSearch, setClientSearch] = useState('');
  const [showClientDropdown, setShowClientDropdown] = useState(false);

  useEffect(() => {
    if (eventToEdit) {
      const eventDate = parseISO(eventToEdit.date);
      setCurrentDate(eventDate);
      setSelectedDate(eventDate);
      setIsPanelOpen(true);
      
      setFormData({
        ...eventToEdit
      });
      setClientSearch(eventToEdit.clientName || '');
      setIsFormOpen(true);

      if (onClearEventToEdit) {
        onClearEventToEdit();
      }
    }
  }, [eventToEdit, onClearEventToEdit]);

  const nextMonth = () => setCurrentDate(addMonths(currentDate, 1));
  const prevMonth = () => setCurrentDate(subMonths(currentDate, 1));

  const handleDayClick = (day: Date) => {
    setSelectedDate(day);
    setIsPanelOpen(true);
    setIsFormOpen(false);
  };

  const handleOpenForm = (event?: AgendaEvent) => {
    if (event) {
      setFormData({
        ...event
      });
      setClientSearch(event.clientName || '');
    } else {
      setFormData({
        type: 'atendimento',
        time: '09:00',
        description: '',
        location: '',
        clientName: '',
        clientId: undefined
      });
      setClientSearch('');
    }
    setIsFormOpen(true);
  };

  const handleSave = (closeForm = true) => {
    if (!selectedDate || !formData.type || !formData.time) return;
    
    const targetDateStr = formData.date || format(selectedDate, 'yyyy-MM-dd');
    
    const newEvent: AgendaEvent = {
      ...formData,
      id: formData.id || Math.random().toString(36).substr(2, 9),
      date: targetDateStr,
      time: formData.time,
      type: formData.type as any,
      description: formData.description || '',
      location: formData.location || '',
      clientId: formData.clientId,
      clientName: formData.clientId ? clients.find(c => c.id === formData.clientId)?.name : formData.clientName,
      status: formData.status || 'pending',
    } as AgendaEvent;

    onSaveEvent(newEvent);

    if (targetDateStr !== format(selectedDate, 'yyyy-MM-dd')) {
      try {
        const newD = parseISO(targetDateStr);
        setSelectedDate(newD);
        if (newD.getMonth() !== currentDate.getMonth() || newD.getFullYear() !== currentDate.getFullYear()) {
          setCurrentDate(newD);
        }
      } catch (e) {
        console.error("Erro ao converter data para selectedDate:", e);
      }
    }

    if (closeForm) {
        setIsFormOpen(false);
    }
  };

  const handleToggleResolve = (event: AgendaEvent) => {
    const isResolved = event.status === 'resolved';
    if (isResolved) {
        // Se já estiver resolvido, volta para pendente e limpa a nota
        onSaveEvent({
          ...event,
          status: 'pending',
          resolvedAt: undefined,
          resolvedBy: undefined,
          resolutionNote: undefined
        });
    } else {
        // Se estiver pendente, abre o modal para escrever a nota
        setEventToResolve(event);
        setIsResolutionModalOpen(true);
    }
  };

  const getPericiaMsgTemplate = (
    event: AgendaEvent,
    client: ClientRecord | undefined
  ): string => {
    const gender = event.gender || (client?.gender) || 'M';
    const benefitType = event.benefitType || 'incapacidade';
    const diseaseType = event.diseaseType || 'ortopedica';
    const isFem = gender === 'F';
    const isBpc = benefitType === 'bpc';
    const isAcidente = benefitType === 'acidente';
    const isPcd = benefitType === 'pcd';
    const isSocial = event.type === 'perícia' && event.description?.toLowerCase().includes('social');

    const dateFormatted = event.date
      ? event.date.split('-').reverse().join('/')
      : '[DATA]';
    const hora = event.time || '[HORA]';
    const local = event.location || '[LOCAL]';
    const nome = event.clientName || client?.name || '';
    const extra = event.extraInstructions?.trim() || '';

    const pronoun = isFem ? 'a senhora' : 'o senhor';
    const pronoun2 = isFem ? 'da senhora' : 'do senhor';
    const pronoun3 = isFem ? 'sozinha' : 'sozinho';
    const vestuario = isFem
      ? 'Roupa simples, do dia a dia. *Não use:* maquiagem, unhas postiças, cabelo elaborado, brincos chamativos, cordão, pulseira ou perfume forte.'
      : 'Roupa simples, do dia a dia. *Não use:* cordão, relógio, anel, pulseira ou qualquer acessório.';
    const tipoEvento = isSocial ? (isPcd ? 'Avaliação Funcional (Assistente Social)' : 'Avaliação Social') : 'Perícia Médica';
    const perito = isSocial ? 'assistente social' : 'perito';

    let docs = '';
    if (isSocial && isBpc) {
      docs = `*Documentos ${isFem ? 'da requerente' : 'do requerente'} (originais):*\n` +
        `✅ RG e CPF\n` +
        `✅ Comprovante de residência atualizado\n` +
        `✅ Laudos e exames organizados por tipo e data\n\n` +
        `*⚠️ MUITO IMPORTANTE — Documentos de TODOS que moram na casa:*\n` +
        `✅ RG e CPF de cada morador\n` +
        `✅ Comprovante de renda de cada um (holerite, extrato ou declaração)\n` +
        `✅ Certidão de nascimento dos menores\n` +
        `✅ Se houver idoso ou deficiente na casa, documentos deles também\n\n` +
        `💡 *Importante:* Bolsa Família e BPC de outro morador *não entram* no cálculo de renda — isso é lei.`;
    } else if (isAcidente) {
      docs = PERICIA_ACIDENTE_DOCS;
    } else if (isPcd) {
      docs = PERICIA_PCD_DOCS;
    } else {
      docs = `Organize assim, nessa ordem:\n` +
        `1️⃣ Laudo médico com o CID (diagnóstico) — *esse vem primeiro*\n` +
        `2️⃣ Outros laudos médicos (do mais antigo ao mais recente)\n` +
        `3️⃣ Exames de imagem e testes específicos\n` +
        `4️⃣ Receitas médicas atualizadas\n` +
        `5️⃣ RG e CPF originais`;
    }

    let respostas = '';
    let postura = '';
    let acomp = '';

    // Aposentadoria PCD: a avaliação funcional (assistente social) NÃO é a do BPC (renda/grupo familiar) — usa o texto próprio do PCD abaixo.
    if (isSocial && !isPcd) {
      respostas = `✅ Fale somente sobre as limitações, dificuldades e dependência de terceiros ${isFem ? 'da senhora' : 'do senhor'}.\n` +
        `✅ Sobre renda: informe somente o que cada morador *efetivamente recebe* todo mês. Não omita, não invente.\n` +
        `⚠️ Se perguntarem com quem mora: informe o nome e grau de parentesco de cada um.\n` +
        `⚠️ Se perguntarem o que ${pronoun} faz no dia a dia: fale somente das dificuldades e dependência.\n` +
        `❌ Não mencione melhorias na saúde ou na situação financeira.\n` +
        `❌ Responda somente o que for perguntado.`;
      
      postura = `${isFem ? 'Seja respeitosa e calma' : 'Seja respeitoso e calmo'}. Responda com clareza e objetividade. Não discuta nem questione a ${perito} durante a avaliação.`;
      
      acomp = `Leve um acompanhante. ⚠️ *Atenção:* a ${perito} pode chamá-lo separadamente. Ele precisa falar somente das dificuldades ${pronoun2} e da situação real da família — sem inventar e sem omitir renda.`;
    } else {
      // Perícia Médica - Adaptável por tipo de doença
      acomp = `Leve um acompanhante de confiança. ⚠️ *Atenção:* o ${perito} pode chamá-lo separadamente. Ele precisa falar somente das dificuldades ${pronoun2} — nunca de melhorias.\n\nO acompanhante também deve estar com roupa simples${isFem ? ', sem maquiagem' : ''}, sem acessórios, sem perfume forte.`;
      
      if (diseaseType === 'psiquiatrica') {
        respostas = `✅ Fale *somente sobre as limitações e crises* — o que ${pronoun} NÃO consegue fazer, esquecimentos, medos, isolamento social, e se precisa de supervisão constante.\n` +
          `❌ *Não finja que está tudo bem.* É comum o paciente psiquiátrico tentar parecer "normal" para o perito, mas isso PREJUDICA seu benefício. Se sentir vontade de chorar, chore. Se estiver nervoso(a), demonstre.\n` +
          `⚠️ *Não omita:* Relate se tiver pensamentos ruins, crises de ansiedade, desânimo severo, delírios ou insônia grave.\n` +
          `⚠️ *Se perguntar o que faz em casa:* fale somente que fica deitado(a), sem ânimo para nada, e que outras pessoas precisam te ajudar no dia a dia.`;
        postura = `Não tenha vergonha de demonstrar o seu verdadeiro estado emocional. A depressão, ansiedade e outros transtornos são doenças invisíveis, por isso o perito só vai entender se ${pronoun} relatar a dor psicológica exatamente como ela é.`;
      } else if (diseaseType === 'autismo') {
        respostas = `✅ Foque nas *dificuldades sociais, crises sensoriais e necessidade de rotina*. O autismo não se cura, então o foco é o *impedimento de longo prazo*.\n` +
          `✅ Se o perito perguntar algo e ${pronoun} não conseguir responder ou entrar em crise, o acompanhante *deve* assumir a fala para explicar a situação.\n` +
          `❌ *Não mascare os sintomas (masking).* Se a luz incomodar, diga. Se o barulho incomodar, tampe os ouvidos. O perito precisa ver as reais limitações.\n` +
          `⚠️ Relate as crises: quantas vezes ocorrem, qual o gatilho, se há autoagressão, seletividade alimentar severa ou dependência de terceiros.`;
        postura = `Seja você mesmo(a). Evite forçar contato visual ou esconder movimentos repetitivos (stims) se eles costumam acontecer para te acalmar.`;
        acomp = `⚠️ *MUITO IMPORTANTE:* O acompanhante tem papel crucial aqui. O perito precisa saber das crises (meltdowns) que só a família vê. O acompanhante deve relatar tudo o que o paciente precisa de ajuda para fazer.`;
      } else if (diseaseType === 'membros_superiores') {
        respostas = `✅ Fale com precisão sobre as limitações das *mãos, punhos, braços e ombros*: o que ${pronoun} NÃO consegue fazer ou só faz com muita dor — segurar objetos (copo, panela, sacola), abotoar, escrever, usar o celular, torcer roupa, abrir tampas e potes, pentear o cabelo, levantar o braço.\n` +
          `✅ Descreva os sintomas como eles são: *formigamento e dormência* nas mãos, *perda de força* (deixar cair objetos), dor que irradia para o antebraço ou ombro, e se piora à noite ou com movimentos repetitivos.\n` +
          `❌ *Não diga apenas "tenho dor na mão".* Explique o que isso impede na prática e se precisa de ajuda de alguém para tarefas simples do dia a dia.\n` +
          `⚠️ Informe há quanto tempo tem os sintomas e *quais movimentos do trabalho* os provocam ou pioram (digitar, esforço repetitivo, pegar peso). Se já fez *cirurgia* (liberação do túnel do carpo), fisioterapia ou infiltração, conte também se os sintomas *persistiram ou voltaram* depois.\n` +
          `⚠️ Leve os exames (eletroneuromiografia, ultrassom, ressonância) e informe se usa tala/órtese e quais medicações toma.\n` +
          `⚠️ *Se perguntar o que faz em casa:* fale somente do que NÃO consegue fazer ${pronoun3} ou do que depende de ajuda.`;
        postura = `${isFem ? 'Seja respeitosa e calma' : 'Seja respeitoso e calmo'}. Se sentir dormência, dor ou perder a força durante a perícia (ao segurar a caneta ou nas manobras que o ${perito} pedir), diga na hora e demonstre naturalmente, sem forçar e sem exagerar.`;
      } else if (diseaseType === 'neurologica') {
        respostas = `✅ Fale sobre as *limitações do dia a dia*: o que ${pronoun} NÃO consegue fazer sem ajuda — andar, se equilibrar, falar, entender ordens, cuidar da higiene, se alimentar, se vestir.\n` +
          `✅ Como a condição neurológica geralmente é *permanente ou de longa duração*, o foco é o *impedimento de longo prazo* e a *dependência de terceiros*. Diga desde quando a condição existe (ex.: "desde o nascimento") e que não tem cura.\n` +
          `❌ *Não minimize.* Evite dizer "se vira", "faz algumas coisas" ou "ajuda um pouco" sem explicar o que isso significa na prática. Se faz algo, diga *com qual ajuda* e *com que dificuldade*.\n` +
          `⚠️ Relate também: dificuldade de aprendizado e de memória, de concentração, de comunicação e de entender perigos; tremores, perda de força ou de coordenação; crises, quedas, dores de cabeça e uso de medicação (com os efeitos dela, como sonolência).\n` +
          `⚠️ Se houver acompanhamento com neurologista, fisioterapia, fonoaudiologia ou terapia ocupacional, informe e leve os laudos.\n` +
          `⚠️ *Se perguntar o que faz em casa:* fale somente do que NÃO consegue fazer ${pronoun3} e de quem ajuda e em quê.`;
        postura = `${isFem ? 'Seja respeitosa e calma' : 'Seja respeitoso e calmo'}. Não esconda nem disfarce as dificuldades de movimento, fala ou compreensão — o ${perito} precisa observá-las como realmente são. Se ${pronoun} tiver dificuldade para entender as perguntas, deixe o acompanhante ajudar a responder.`;
        acomp = `⚠️ *MUITO IMPORTANTE:* o acompanhante tem papel central. Se ${pronoun} tiver dificuldade para falar, entender as perguntas ou lembrar dos fatos, o acompanhante *deve* explicar a rotina e a dependência — o que precisa de ajuda para fazer, desde quando, e como são as crises ou dificuldades que só a família vê. O ${perito} pode chamá-lo separadamente: ele deve falar somente das dificuldades, nunca de melhorias.`;
      } else if (diseaseType === 'cardiologica') {
        respostas = `✅ Fale *somente sobre o cansaço, falta de ar e palpitações*.\n` +
          `❌ *Não diga apenas "eu ando".* Diga: "Se eu andar até o portão, sinto uma dor no peito e uma falta de ar insuportável, preciso parar e sentar."\n` +
          `⚠️ Relate que a doença é silenciosa e exige repouso para não agravar o risco de infarto/complicações.\n` +
          `⚠️ *Se perguntar o que faz em casa:* fale que qualquer esforço (varrer a casa, arrumar a cama) causa exaustão extrema.`;
        postura = `${isFem ? 'Seja respeitosa e calma' : 'Seja respeitoso e calmo'}. Se estiver ofegante ou com dores durante a perícia, informe o perito no mesmo momento.`;
      } else if (diseaseType === 'oncologica') {
        respostas = `✅ Relate os *efeitos colaterais do tratamento (quimio/rádio)*: cansaço extremo, náuseas, imunidade baixa, fraqueza severa, indisposição.\n` +
          `❌ O fato de o câncer estar "controlado" ou em tratamento não significa capacidade. Destaque que a imunidade impossibilita pegar transporte público ou estar em locais com outras pessoas.\n` +
          `⚠️ *Se perguntar da melhora:* não diga que está "melhorando". Diga que os dias pós-tratamento são de cama e que não tem forças físicas para nenhuma rotina.`;
        postura = `${isFem ? 'Seja respeitosa e calma' : 'Seja respeitoso e calmo'}. Se sentir fraqueza, vertigem ou precisar de apoio para levantar/sentar, demonstre.`;
      } else if (diseaseType === 'epilepsia') {
        respostas = `✅ Relate a *frequência real das crises* (quantas por semana/mês), se há aviso (aura) antes, se perde a consciência, se cai, se morde a língua ou tem incontinência durante a crise.\n` +
          `❌ *Não minimize dizendo "é raro" ou "controlado".* Mesmo poucas crises por ano podem incapacitar — o que importa é a *imprevisibilidade* (não dá pra saber quando vai acontecer) e o *risco* (cair da escada, se machucar, ficar sozinho(a) na rua ou dirigir).\n` +
          `⚠️ Relate os efeitos da medicação: sonolência, lentidão de raciocínio, falhas de memória — e o estado *após* a crise (confusão, dor de cabeça, exaustão, precisar dormir horas).\n` +
          `⚠️ *Se perguntar o que faz em casa:* fale que precisa de alguém por perto o tempo todo, que evita ficar sozinho(a) em ambientes de risco (cozinha, banheiro, escada) e que não pode dirigir nem trabalhar em altura ou com máquinas.`;
        postura = `Não tenha vergonha de detalhar as crises, mesmo que pareça constrangedor. O ${perito} precisa entender o risco real, não só "eu tenho epilepsia".`;
        acomp = `Leve um acompanhante de confiança. ⚠️ *Atenção:* o ${perito} pode chamá-lo separadamente. Ele precisa relatar como são as crises que já presenciou (duração, sintomas, o que faz para ajudar) e a real necessidade de supervisão ${pronoun2}.`;
      } else if (diseaseType === 'visual') {
        respostas = `✅ Fale com precisão o que consegue e o que NÃO consegue enxergar: ler texto (mesmo com óculos/lupa), reconhecer rostos à distância, enxergar degraus, buracos ou obstáculos, atravessar a rua com segurança.\n` +
          `❌ *Não diga "enxergo um pouco" sem explicar o que isso significa na prática.* Se anda com dificuldade em local desconhecido, se precisa de bengala/apoio, se depende de alguém para ir a lugares novos — diga isso claramente.\n` +
          `⚠️ Relate se usa bengala, cão-guia ou outro auxílio, e há quanto tempo. Se a visão piora à noite ou em ambientes com pouca luz, informe.\n` +
          `⚠️ *Se perguntar o que faz em casa:* fale sobre o que só consegue fazer porque já decorou o ambiente (memória do espaço), e o que não consegue fazer sozinho(a) fora de casa — pegar transporte, atravessar rua, reconhecer pessoas, ler contas e bulas.`;
        postura = `${isFem ? 'Seja respeitosa e calma' : 'Seja respeitoso e calmo'}. Não force contato visual nem tente disfarçar a dificuldade de enxergar o ambiente do consultório.`;
        acomp = `Leve um acompanhante de confiança para orientá-lo(a) no trajeto e na sala de espera. ⚠️ *Atenção:* o ${perito} pode chamá-lo separadamente para relatar as dificuldades reais que observa no dia a dia ${pronoun2}.`;
      } else {
        // ortopedica / padrao / outra
        respostas = `✅ Fale *somente sobre as limitações e dificuldades físicas* — o que ${pronoun} NÃO consegue fazer, as dores, o que piora, o que impede de ter uma rotina normal.\n` +
          `❌ *Não mencione nenhuma melhora*, mesmo que em algum dia se sinta um pouco melhor. O que vale é o pior dia.\n` +
          `⚠️ *Se o ${perito} perguntar o que consegue fazer (andar, pegar peso, usar as mãos, etc)* — não diga "consigo, mas com dificuldade." Diga: *"Tenho muita dificuldade, sinto muita dor, não consigo fazer."* Sempre foque na limitação.\n` +
          `⚠️ *Se perguntar o que faz em casa:* fale somente do que NÃO consegue fazer ${pronoun3}, o que precisa de ajuda (ex: não consegue levantar peso, abaixar, segurar objetos, etc).`;
        postura = `${isFem ? 'Seja respeitosa e calma' : 'Seja respeitoso e calmo'}. Não discuta com o ${perito}, mesmo que ele pareça indiferente — isso é normal. Se tiver dificuldade para sentar, se mover, ficar em pé ou usar as mãos, demonstre naturalmente, sem forçar e sem exagerar.`;
      }
      
      if (isBpc) {
        respostas += `\n\n🎯 *FOCO DO BENEFÍCIO (BPC/LOAS):* O objetivo principal aqui é provar o seu *impedimento de longo prazo*. O perito precisa entender as *barreiras* que a doença impõe para que você participe da sociedade em igualdade com as outras pessoas. Foque no quanto você precisa de ajuda de terceiros para viver de forma independente.`;
      } else if (isAcidente) {
        // Auxílio-acidente: sequela permanente + redução da capacidade (não incapacidade total). Para condições psiquiátricas/neurológicas
        // mantém o texto da condição e só acrescenta o foco; nas demais usa a orientação própria do acidente.
        if (diseaseType !== 'psiquiatrica' && diseaseType !== 'neurologica') {
          respostas = periciaAcidenteRespostas({ pronoun, pronoun3 });
          postura = periciaAcidentePostura({ isFem, perito });
        }
        respostas += periciaAcidenteFoco({ isFem, pronoun });
      } else if (isPcd) {
        // Aposentadoria da pessoa com deficiência (LC 142/2013): avaliação biopsicossocial (deficiência de longo prazo, grau e data de início).
        // Psiquiátrica/neurológica/autismo mantêm o texto da condição (crises, dependência) e só ganham o foco do PCD.
        if (diseaseType !== 'psiquiatrica' && diseaseType !== 'neurologica' && diseaseType !== 'autismo') {
          respostas = periciaPcdRespostas({ pronoun, pronoun3, perito, diseaseType });
          postura = periciaPcdPostura({ isFem, perito, diseaseType });
        }
        respostas += periciaPcdFoco({ pronoun });
      } else {
        respostas += `\n\n🎯 *FOCO DO BENEFÍCIO (Incapacidade):* O objetivo principal aqui é provar a sua *incapacidade para o trabalho*. O perito precisa entender exatamente como a sua doença te impede de exercer a sua profissão ou qualquer outra atividade laboral.`;
      }
    }

    return `*FELIX E CASTRO ADVOCACIA*\n` +
      `*${tipoEvento}${nome ? ' — ' + nome : ''} — Leia com atenção!*\n\n` +
      `📅 Data: ${dateFormatted}\n` +
      `🕐 Horário: ${hora} *(chegue com 30 min de antecedência)*\n` +
      `📍 Local: ${local}\n\n` +
      `━━━━━━━━━━━━━━━━━━━━━━\n` +
      `📁 *DOCUMENTOS — leve TUDO no original*\n` +
      `━━━━━━━━━━━━━━━━━━━━━━\n` +
      `${docs}\n\n` +
      `━━━━━━━━━━━━━━━━━━━━━━\n` +
      `${isFem ? '👗' : '👔'} *VESTIMENTA — muito importante*\n` +
      `━━━━━━━━━━━━━━━━━━━━━━\n` +
      `${vestuario} O ${perito} observa tudo — aparência simples é fundamental.\n\n` +
      `━━━━━━━━━━━━━━━━━━━━━━\n` +
      `👤 *ACOMPANHANTE*\n` +
      `━━━━━━━━━━━━━━━━━━━━━━\n` +
      `${acomp}\n\n` +
      `━━━━━━━━━━━━━━━━━━━━━━\n` +
      `🗣️ *COMO RESPONDER ${isSocial ? 'À ASSISTENTE SOCIAL' : 'AO PERITO'}*\n` +
      `━━━━━━━━━━━━━━━━━━━━━━\n` +
      `${respostas}\n\n` +
      `━━━━━━━━━━━━━━━━━━━━━━\n` +
      `🏛️ *POSTURA NA ${isSocial ? 'AVALIAÇÃO' : 'PERÍCIA'}*\n` +
      `━━━━━━━━━━━━━━━━━━━━━━\n` +
      `${postura}\n` +
      (extra ? `\n━━━━━━━━━━━━━━━━━━━━━━\n📌 *INSTRUÇÕES ESPECÍFICAS*\n━━━━━━━━━━━━━━━━━━━━━━\n${extra}\n` : '') +
      `\nQualquer dúvida, fale comigo antes da perícia. 🤝\n` +
      `*Felix e Castro Advocacia Previdenciária*`;
  };

  const handleConfirmResolution = (note: string) => {
    if (!eventToResolve) return;
    
    const resolvedEvent = {
      ...eventToResolve,
      status: 'resolved' as const,
      resolvedAt: new Date().toISOString(),
      resolvedBy: `${user.firstName} ${user.lastName}`,
      resolutionNote: note
    };

    onSaveEvent(resolvedEvent);

    // Ao resolver qualquer evento vinculado a um cliente,
    // muda o contrato de Pendente para Em Andamento automaticamente
    if (resolvedEvent.clientId && onUpdateContractStatus && contracts) {
        const linked = contracts.find(c =>
            c.clientId === resolvedEvent.clientId &&
            c.status === 'Pendente'
        );
        if (linked) {
            onUpdateContractStatus(linked.id, 'Em Andamento');
        }
    }
    
    setIsResolutionModalOpen(false);
    setEventToResolve(null);
  };

  const filteredClients = useMemo(() => {
    if (!clientSearch) return clients;
    return clients.filter(c => c.name && c.name.toLowerCase().includes(clientSearch.toLowerCase()));
  }, [clients, clientSearch]);

  const renderHeader = () => {
    return (
      <div className="flex flex-wrap justify-between items-end gap-4 mb-6">
        <div className="min-w-0">
          <h2 className="font-serif text-3xl font-bold tracking-tight leading-none text-bordeaux-900 dark:text-cream-50 flex items-center gap-2.5">
            <CalendarIcon className="h-7 w-7 text-gold-600 dark:text-gold-400" />
            Agenda
          </h2>
          <div className="mt-2 h-px w-16 bg-gradient-to-r from-gold-500 to-transparent" />
        </div>
        <div className="flex items-center gap-1 bg-white dark:bg-bordeaux-950/50 rounded-full border border-cream-200 dark:border-gold-500/20 shadow-sm p-1">
          <button onClick={prevMonth} className="p-2 rounded-full text-bordeaux-700 dark:text-gold-300 hover:bg-cream-100 dark:hover:bg-white/5 transition-colors">
            <ChevronLeftIcon className="h-5 w-5" />
          </button>
          <span className="text-sm font-bold text-bordeaux-900 dark:text-cream-50 min-w-[140px] text-center capitalize tracking-wide">
            {format(currentDate, 'MMMM yyyy', { locale: ptBR })}
          </span>
          <button onClick={nextMonth} className="p-2 rounded-full text-bordeaux-700 dark:text-gold-300 hover:bg-cream-100 dark:hover:bg-white/5 transition-colors">
            <ChevronRightIcon className="h-5 w-5" />
          </button>
        </div>
      </div>
    );
  };

  const renderDays = () => {
    const days = [];
    const startDate = startOfWeek(currentDate, { weekStartsOn: 0 });
    for (let i = 0; i < 7; i++) {
      days.push(
        <div key={i} className="text-center font-bold text-[11px] uppercase tracking-[0.08em] text-bordeaux-700/70 dark:text-gold-300/70 py-2.5">
          {format(addDays(startDate, i), 'EEEE', { locale: ptBR }).split('-')[0]}
        </div>
      );
    }
    return (
      <div className="bg-white dark:bg-bordeaux-950/40 rounded-t-2xl shadow-sm border border-b-0 border-cream-200 dark:border-gold-500/15 pt-1">
        <div className="grid grid-cols-7 border-b border-cream-200 dark:border-gold-500/15">{days}</div>
      </div>
    );
  };

  const renderCells = () => {
    const monthStart = startOfMonth(currentDate);
    const monthEnd = endOfMonth(monthStart);
    const startDate = startOfWeek(monthStart, { weekStartsOn: 0 });
    const endDate = endOfWeek(monthEnd, { weekStartsOn: 0 });

    const rows = [];
    let days = [];
    let day = startDate;
    let formattedDate = '';

    while (day <= endDate) {
      for (let i = 0; i < 7; i++) {
        formattedDate = format(day, 'd');
        const cloneDay = day;
        const dateStr = format(day, 'yyyy-MM-dd');
        const dayEvents = events.filter(e => e.date === dateStr && e.status !== 'cancelled').sort((a, b) => (a.time || '').localeCompare(b.time || ''));
        const isToday = isSameDay(day, new Date());
        const isSelected = selectedDate && isSameDay(day, selectedDate);
        const pendingEvents = dayEvents.filter(e => e.status !== 'resolved' && e.status !== 'cancelled');
        const hasOverdue = pendingEvents.some(e => {
            const eventDate = parseISO(e.date);
            return isBefore(startOfDay(eventDate), startOfDay(new Date()));
        });

        days.push(
          <div
            key={day.toString()}
            onClick={() => handleDayClick(cloneDay)}
            className={`min-h-[112px] p-2 border-r border-b border-cream-200/80 dark:border-gold-500/10 last:border-r-0 transition-colors cursor-pointer relative
              ${!isSameMonth(day, monthStart) ? 'bg-cream-50/60 dark:bg-black/10 text-slate-400 dark:text-slate-600' : 'bg-white dark:bg-bordeaux-950/40 text-slate-700 dark:text-slate-200 hover:bg-cream-50/80 dark:hover:bg-white/[0.03]'}
              ${isSelected ? 'ring-2 ring-inset ring-gold-500 bg-gold-50/30 dark:bg-gold-500/5' : ''}
              ${hasOverdue ? 'bg-red-50/40 dark:bg-red-950/20' : ''}
            `}
          >
            <div className="flex justify-between items-start mb-1.5">
              <span className={`text-[13px] font-bold h-6 w-6 flex items-center justify-center rounded-full transition-colors
                ${isToday ? 'bg-bordeaux-800 text-cream-50 shadow-sm shadow-bordeaux-900/30' : ''}
                ${hasOverdue && !isToday ? 'bg-red-100 text-red-700 dark:bg-red-900/50 dark:text-red-300' : ''}
                ${!isToday && !hasOverdue ? 'text-slate-500 dark:text-slate-400' : ''}
              `}>
                {formattedDate}
              </span>
              {dayEvents.length > 0 && (
                <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded-full ${hasOverdue ? 'bg-red-100 text-red-700 dark:bg-red-900/50 dark:text-red-300' : 'bg-cream-100 text-bordeaux-700 dark:bg-white/5 dark:text-gold-300'}`}>
                  {dayEvents.length}
                </span>
              )}
            </div>

            <div className="space-y-1 overflow-y-auto max-h-[64px] no-scrollbar">
              {dayEvents.slice(0, 3).map(event => {
                const isResolved = event.status === 'resolved';
                const eventDate = parseISO(event.date);
                const isOverdue = !isResolved && event.status !== 'cancelled' && isBefore(startOfDay(eventDate), startOfDay(new Date()));
                const typeInfo = EVENT_TYPES[event.type] || EVENT_TYPES.outro;

                return (
                  <div key={event.id} className={`flex items-center gap-1 text-[11px] px-1.5 py-1 rounded-md truncate border ${isResolved ? 'opacity-45 line-through' : ''} ${isOverdue ? 'border-red-300 bg-red-50 dark:bg-red-950/30 dark:border-red-800' : typeInfo.color}`}>
                    <span className={`h-1.5 w-1.5 rounded-full shrink-0 ${isOverdue ? 'bg-red-500' : typeInfo.dot}`} />
                    <span className="font-bold shrink-0">{event.time}</span>
                    <span className="truncate">{event.clientName || 'Evento'}</span>
                  </div>
                );
              })}
              {dayEvents.length > 3 && (
                <div className="text-[10px] text-center font-semibold text-bordeaux-600/70 dark:text-gold-400/70">
                  +{dayEvents.length - 3} mais
                </div>
              )}
            </div>
          </div>
        );
        day = addDays(day, 1);
      }
      rows.push(
        <div className="grid grid-cols-7" key={day.toString()}>
          {days}
        </div>
      );
      days = [];
    }
    return <div className="bg-white dark:bg-bordeaux-950/40 rounded-b-2xl shadow-sm border border-t-0 border-cream-200 dark:border-gold-500/15 overflow-hidden">{rows}</div>;
  };

  const renderSidePanel = () => {
    if (!selectedDate) return null;
    
    const dateStr = format(selectedDate, 'yyyy-MM-dd');
    const dayEvents = events.filter(e => e.date === dateStr && e.status !== 'cancelled').sort((a, b) => (a.time || '').localeCompare(b.time || ''));

    return (
      <div className={`fixed inset-y-0 right-0 w-full md:w-96 bg-white dark:bg-bordeaux-950/60 shadow-2xl border-l border-slate-200 dark:border-gold-500/20 transform transition-transform duration-300 ease-in-out z-50 ${isPanelOpen ? 'translate-x-0' : 'translate-x-full'}`}>
        <div className="h-full flex flex-col">
          {/* Header */}
          <div className="p-6 border-b border-slate-200 dark:border-gold-500/20 flex justify-between items-center bg-slate-50 dark:bg-bordeaux-900/40/50">
            <div>
              <h3 className="text-xl font-bold text-slate-800 dark:text-white capitalize">
                {format(selectedDate, 'EEEE', { locale: ptBR })}
              </h3>
              <p className="text-sm text-slate-500 dark:text-slate-400">
                {format(selectedDate, "d 'de' MMMM, yyyy", { locale: ptBR })}
              </p>
            </div>
            <button onClick={() => setIsPanelOpen(false)} className="p-2 rounded-full hover:bg-slate-200 dark:hover:bg-bordeaux-900/60 transition-colors">
              <XMarkIcon className="h-6 w-6 text-slate-500" />
            </button>
          </div>

          {/* Content */}
          <div className="flex-1 overflow-y-auto p-6">
            {!isFormOpen ? (
              <>
                <button 
                  onClick={() => handleOpenForm()}
                  className="w-full mb-6 flex items-center justify-center gap-2 bg-primary-600 hover:bg-primary-700 text-white py-3 px-4 rounded-xl font-medium transition-colors shadow-sm shadow-primary-500/20"
                >
                  <PlusIcon className="h-5 w-5" />
                  Novo Compromisso
                </button>

                {dayEvents.length === 0 ? (
                  <div className="text-center py-10">
                    <div className="bg-slate-100 dark:bg-bordeaux-900/40 h-16 w-16 rounded-full flex items-center justify-center mx-auto mb-4">
                      <CalendarIcon className="h-8 w-8 text-slate-400" />
                    </div>
                    <p className="text-slate-500 dark:text-slate-400 font-medium">Nenhum compromisso neste dia.</p>
                  </div>
                ) : (
                  <div className="space-y-4">
                    {dayEvents.map(event => {
                      const isResolved = event.status === 'resolved';
                      const eventDate = parseISO(event.date);
                      const isOverdue = !isResolved && event.status !== 'cancelled' && isBefore(startOfDay(eventDate), startOfDay(new Date()));
                      const status = event.status || 'pending';

                      return (
                        <div key={event.id} className={`p-4 rounded-xl border ${isOverdue ? 'border-red-500 bg-red-50 dark:bg-red-900/10' : EVENT_TYPES[event.type].color} bg-opacity-50 dark:bg-opacity-20`}>
                          <div className="flex justify-between items-start mb-2">
                            <div className="flex items-center gap-2">
                              <ClockIcon className="h-4 w-4 opacity-70" />
                              <span className="font-bold">{event.time}</span>
                              {isOverdue && <span className="text-[10px] font-bold text-red-600 dark:text-red-400 uppercase tracking-wider animate-pulse">Atrasado</span>}
                            </div>
                            <div className="flex items-center gap-1">
                              <button 
                                onClick={() => handleOpenForm(event)}
                                className="p-1.5 rounded-md transition-colors hover:bg-black/5 dark:hover:bg-white/10"
                                title="Editar compromisso"
                              >
                                <TagIcon className="h-4 w-4 opacity-70" />
                              </button>
                              <button 
                                onClick={() => handleToggleResolve(event)}
                                className={`p-1.5 rounded-md transition-colors ${
                                  isResolved 
                                    ? 'bg-yellow-100 text-yellow-700 hover:bg-yellow-200 dark:bg-yellow-900/40 dark:text-yellow-300' 
                                    : 'bg-green-100 text-green-700 hover:bg-green-200 dark:bg-green-900/40 dark:text-green-300'
                                }`}
                                title={isResolved ? "Reabrir compromisso" : "Marcar como resolvido"}
                              >
                                {isResolved ? (
                                  <ArrowUturnLeftIcon className="h-4 w-4" />
                                ) : (
                                  <CheckIcon className="h-4 w-4" />
                                )}
                              </button>
                              <button 
                                onClick={() => onDeleteEvent(event.id)}
                                className="p-1.5 rounded-md transition-colors hover:bg-black/5 dark:hover:bg-white/10"
                                title="Excluir compromisso"
                              >
                                <TrashIcon className="h-4 w-4 opacity-70 hover:opacity-100 text-red-600 dark:text-red-400" />
                              </button>
                            </div>
                          </div>
                          
                          <div className="flex flex-wrap gap-2 mb-2">
                            <span className="inline-block px-2 py-0.5 rounded text-[10px] font-semibold uppercase tracking-wider bg-white/50 dark:bg-black/20">
                              {EVENT_TYPES[event.type].label}
                            </span>
                            <span className={`inline-block px-2 py-0.5 rounded text-[10px] font-semibold uppercase tracking-wider ${STATUS_LABELS[status].color}`}>
                              {STATUS_LABELS[status].label}
                            </span>
                            {event.isVirtual && (
                              <span className="inline-block px-2 py-0.5 rounded text-[10px] font-semibold uppercase tracking-wider bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-300">
                                Automático
                              </span>
                            )}
                          </div>
                          
                          {(event.clientName || event.clientId) && (
                            <div className={`font-semibold text-lg mb-1 flex items-center gap-2 ${isResolved ? 'line-through opacity-60' : ''}`}>
                              <UserIcon className="h-4 w-4 opacity-70" />
                              {event.clientName || clients.find(c => c.id === event.clientId)?.name}
                            </div>
                          )}
                          
                          {event.location && (
                            <div className={`text-sm font-medium mt-1 flex items-center gap-2 ${isResolved ? 'opacity-60' : ''}`}>
                              <TagIcon className="h-4 w-4 opacity-70" />
                              {event.location}
                            </div>
                          )}
                          
                          {event.description && (
                            <div className={`text-sm opacity-90 mt-2 whitespace-pre-wrap flex items-start gap-2 ${isResolved ? 'opacity-50' : ''}`}>
                              <DocumentTextIcon className="h-4 w-4 opacity-70 mt-0.5 shrink-0" />
                              <p>{event.description}</p>
                            </div>
                          )}

                          {/* Botão WhatsApp para Perícias */}
                          {event.type === 'perícia' && event.clientId && (() => {
                            const client = clients.find(c => c.id === event.clientId);
                            if (!client?.whatsapp) return null;
                            const whatsapp = toWhatsappDigits(client.whatsapp);
                            if (!whatsapp) return null;
                            const msg = getPericiaMsgTemplate(event, client);
                            const encoded = encodeURIComponent(msg);
                            return (
                              <a
                                href={`https://wa.me/${whatsapp}?text=${encoded}`}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="mt-3 flex items-center justify-center gap-2 w-full py-2 bg-green-600 hover:bg-green-700 text-white text-sm font-bold rounded-lg transition"
                              >
                                <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" className="w-4 h-4">
                                  <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347z"/>
                                  <path d="M12 0C5.373 0 0 5.373 0 12c0 2.127.558 4.126 1.534 5.855L.057 23.882l6.186-1.453A11.942 11.942 0 0012 24c6.627 0 12-5.373 12-12S18.627 0 12 0zm0 21.818a9.808 9.808 0 01-5.032-1.388l-.361-.214-3.732.877.944-3.618-.235-.372A9.808 9.808 0 012.182 12C2.182 6.57 6.57 2.182 12 2.182S21.818 6.57 21.818 12 17.43 21.818 12 21.818z"/>
                                </svg>
                                Enviar Orientações da Perícia
                              </a>
                            );
                          })()}
                          {isResolved && event.resolutionNote && (
                            <div className="mt-3 bg-emerald-50 dark:bg-emerald-900/10 p-3 rounded-lg border border-emerald-100 dark:border-emerald-900/30">
                              <p className="text-[10px] font-bold text-emerald-600 dark:text-emerald-400 uppercase tracking-wider mb-1 flex items-center gap-1">
                                <CheckIcon className="h-3 w-3" />
                                Conclusão
                              </p>
                              <p className="text-xs text-slate-700 dark:text-slate-300 italic">"{event.resolutionNote}"</p>
                              <div className="mt-2 flex justify-between items-center text-[9px] text-slate-400 font-medium">
                                <span>Por: {event.resolvedBy}</span>
                                <span>{event.resolvedAt && format(parseISO(event.resolvedAt), "dd/MM/yyyy 'às' HH:mm", { locale: ptBR })}</span>
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </>
            ) : (
              <div className="space-y-5 animate-in fade-in slide-in-from-bottom-4 duration-300">
                <div className="flex justify-between items-center mb-2">
                  <h4 className="font-bold text-lg text-slate-800 dark:text-white">
                    {formData.id ? 'Editar Compromisso' : 'Adicionar Compromisso'}
                  </h4>
                  <button onClick={() => setIsFormOpen(false)} className="text-sm text-slate-500 hover:text-slate-700 dark:hover:text-slate-300">Cancelar</button>
                </div>

                {/* Tipo */}
                <div>
                  <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-2">Tipo de Evento</label>
                  <div className="flex flex-wrap gap-2">
                    {Object.entries(EVENT_TYPES).map(([key, { label, color }]) => (
                      <button
                        key={key}
                        onClick={() => setFormData({ ...formData, type: key as any })}
                        className={`px-3 py-1.5 rounded-lg text-sm font-medium border transition-all ${
                          formData.type === key 
                            ? color + ' ring-2 ring-offset-1 ring-offset-white dark:ring-offset-slate-900 ring-primary-500' 
                            : 'bg-white dark:bg-bordeaux-900/40 border-slate-200 dark:border-gold-500/15 text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-bordeaux-900/60'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-4">
                  {/* Data (Apenas se estiver editando) */}
                  {formData.id && (
                    <div>
                      <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Data</label>
                      <input 
                        type="date" 
                        value={formData.date}
                        onChange={(e) => setFormData({ ...formData, date: e.target.value })}
                        className="w-full p-2.5 bg-slate-50 dark:bg-bordeaux-900/40 border border-slate-200 dark:border-gold-500/15 rounded-xl focus:ring-2 focus:ring-primary-500 outline-none text-slate-800 dark:text-white"
                      />
                    </div>
                  )}

                  {/* Horário */}
                  <div className={formData.id ? "" : "col-span-2"}>
                    <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Horário</label>
                    <input 
                      type="time" 
                      value={formData.time}
                      onChange={(e) => setFormData({ ...formData, time: e.target.value })}
                      className="w-full p-2.5 bg-slate-50 dark:bg-bordeaux-900/40 border border-slate-200 dark:border-gold-500/15 rounded-xl focus:ring-2 focus:ring-primary-500 outline-none text-slate-800 dark:text-white"
                    />
                  </div>
                </div>

                {/* Local */}
                <div>
                  <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Local</label>
                  <input 
                    type="text" 
                    placeholder="Ex: Sala 01, Fórum, Clínica..."
                    value={formData.location || ''}
                    onChange={(e) => setFormData({ ...formData, location: e.target.value })}
                    className="w-full p-2.5 bg-slate-50 dark:bg-bordeaux-900/40 border border-slate-200 dark:border-gold-500/15 rounded-xl focus:ring-2 focus:ring-primary-500 outline-none text-slate-800 dark:text-white"
                  />
                </div>

                {/* Cliente (Combobox) */}
                <div className="relative">
                  <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Cliente / Pessoa</label>
                  <input 
                    type="text" 
                    placeholder="Digite um nome ou selecione..."
                    value={clientSearch}
                    onChange={(e) => {
                      setClientSearch(e.target.value);
                      setFormData({ ...formData, clientName: e.target.value, clientId: undefined });
                      setShowClientDropdown(true);
                    }}
                    onFocus={() => setShowClientDropdown(true)}
                    className="w-full p-2.5 bg-slate-50 dark:bg-bordeaux-900/40 border border-slate-200 dark:border-gold-500/15 rounded-xl focus:ring-2 focus:ring-primary-500 outline-none text-slate-800 dark:text-white"
                  />
                  
                  {showClientDropdown && clientSearch && filteredClients.length > 0 && (
                    <div className="absolute z-10 w-full mt-1 bg-white dark:bg-bordeaux-900/40 border border-slate-200 dark:border-gold-500/15 rounded-xl shadow-lg max-h-48 overflow-y-auto">
                      {filteredClients.map(client => (
                        <div 
                          key={client.id}
                          onClick={() => {
                            setFormData({ ...formData, clientId: client.id, clientName: client.name });
                            setClientSearch(client.name);
                            setShowClientDropdown(false);
                          }}
                          className="p-3 hover:bg-slate-50 dark:hover:bg-bordeaux-900/60 cursor-pointer border-b border-slate-100 dark:border-gold-500/15/50 last:border-0"
                        >
                          <div className="font-medium text-slate-800 dark:text-white">{client.name}</div>
                          <div className="text-xs text-slate-500">{client.cpf}</div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Descrição */}
                <div>
                  <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Observações / Detalhes</label>
                  <textarea 
                    rows={4}
                    placeholder="Link da reunião, número do processo, sala..."
                    value={formData.description}
                    onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                    className="w-full p-3 bg-slate-50 dark:bg-bordeaux-900/40 border border-slate-200 dark:border-gold-500/15 rounded-xl focus:ring-2 focus:ring-primary-500 outline-none text-slate-800 dark:text-white resize-none"
                  />
                </div>

                {/* Campos extras para Perícia */}
                {formData.type === 'perícia' && (
                  <div className="space-y-4 p-4 bg-purple-50 dark:bg-purple-900/10 rounded-xl border border-purple-100 dark:border-purple-800/30">
                    <p className="text-xs font-bold text-purple-700 dark:text-purple-300 uppercase tracking-wider">Configurações da Perícia (WhatsApp)</p>
                    
                    {/* Gênero */}
                    <div>
                      <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-2">Gênero do Cliente</label>
                      <div className="flex gap-2">
                        <button type="button"
                          onClick={() => setFormData({ ...formData, gender: 'M' })}
                          className={`flex-1 py-2 rounded-lg text-sm font-bold border transition ${formData.gender === 'M' ? 'bg-blue-600 text-white border-blue-600' : 'bg-white dark:bg-bordeaux-900/40 border-slate-200 dark:border-gold-500/15 text-slate-600 dark:text-slate-400'}`}
                        >👨 Masculino</button>
                        <button type="button"
                          onClick={() => setFormData({ ...formData, gender: 'F' })}
                          className={`flex-1 py-2 rounded-lg text-sm font-bold border transition ${formData.gender === 'F' ? 'bg-pink-500 text-white border-pink-500' : 'bg-white dark:bg-bordeaux-900/40 border-slate-200 dark:border-gold-500/15 text-slate-600 dark:text-slate-400'}`}
                        >👩 Feminino</button>
                      </div>
                    </div>

                    {/* Tipo de Benefício */}
                    <div>
                      <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-2">Tipo de Benefício</label>
                      <div className="flex flex-wrap gap-2">
                        <button type="button"
                          onClick={() => setFormData({ ...formData, benefitType: 'incapacidade' })}
                          className={`flex-1 min-w-[110px] py-2 rounded-lg text-sm font-bold border transition ${formData.benefitType === 'incapacidade' || !formData.benefitType ? 'bg-indigo-600 text-white border-indigo-600' : 'bg-white dark:bg-bordeaux-900/40 border-slate-200 dark:border-gold-500/15 text-slate-600 dark:text-slate-400'}`}
                        >🏥 Incapacidade</button>
                        <button type="button"
                          onClick={() => setFormData({ ...formData, benefitType: 'acidente' })}
                          className={`flex-1 min-w-[110px] py-2 rounded-lg text-sm font-bold border transition ${formData.benefitType === 'acidente' ? 'bg-teal-600 text-white border-teal-600' : 'bg-white dark:bg-bordeaux-900/40 border-slate-200 dark:border-gold-500/15 text-slate-600 dark:text-slate-400'}`}
                        >🩹 Auxílio-Acidente</button>
                        <button type="button"
                          onClick={() => setFormData({ ...formData, benefitType: 'pcd' })}
                          className={`flex-1 min-w-[110px] py-2 rounded-lg text-sm font-bold border transition ${formData.benefitType === 'pcd' ? 'bg-sky-600 text-white border-sky-600' : 'bg-white dark:bg-bordeaux-900/40 border-slate-200 dark:border-gold-500/15 text-slate-600 dark:text-slate-400'}`}
                        >♿ Aposentadoria PCD</button>
                        <button type="button"
                          onClick={() => setFormData({ ...formData, benefitType: 'bpc' })}
                          className={`flex-1 min-w-[110px] py-2 rounded-lg text-sm font-bold border transition ${formData.benefitType === 'bpc' ? 'bg-amber-500 text-white border-amber-500' : 'bg-white dark:bg-bordeaux-900/40 border-slate-200 dark:border-gold-500/15 text-slate-600 dark:text-slate-400'}`}
                        >📋 BPC/LOAS</button>
                      </div>
                    </div>

                    {/* Tipo de Doença/Condição */}
                    {!(formData.description?.toLowerCase().includes('social')) && (
                      <div>
                        <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-2">Tipo de Condição (Adapta o Texto)</label>
                        <select
                          value={formData.diseaseType || 'ortopedica'}
                          onChange={(e) => setFormData({ ...formData, diseaseType: e.target.value as any })}
                          className="w-full p-2.5 bg-white dark:bg-bordeaux-900/40 border border-slate-200 dark:border-gold-500/15 rounded-xl focus:ring-2 focus:ring-primary-500 outline-none text-slate-800 dark:text-white text-sm"
                        >
                          <option value="ortopedica">🦴 Ortopédica / Física (Coluna, Joelho, etc)</option>
                          <option value="membros_superiores">🖐️ Membros superiores (Túnel do Carpo, LER/DORT, Ombro)</option>
                          <option value="psiquiatrica">🧠 Psiquiátrica (Depressão, Ansiedade, etc)</option>
                          <option value="autismo">🧩 Autismo / TDAH / Neurodivergência</option>
                          <option value="neurologica">🧬 Neurológica (Microcefalia, Paralisia Cerebral, AVC, etc)</option>
                          <option value="cardiologica">🫀 Cardiológica / Pulmonar</option>
                          <option value="oncologica">🎗️ Oncológica (Câncer)</option>
                          <option value="epilepsia">⚡ Epilepsia / Convulsões</option>
                          <option value="visual">👁️ Deficiência Visual</option>
                          <option value="outra">📝 Outra / Geral</option>
                        </select>
                      </div>
                    )}

                    {/* Instruções Específicas */}
                    <div>
                      <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Instruções Específicas do Caso</label>
                      <textarea
                        rows={3}
                        placeholder="Ex: Não tome remédio que diminui a dor no dia da perícia. Leve a muleta. Informe que tem crise X vezes por semana..."
                        value={formData.extraInstructions || ''}
                        onChange={(e) => setFormData({ ...formData, extraInstructions: e.target.value })}
                        className="w-full p-3 bg-white dark:bg-bordeaux-900/40 border border-slate-200 dark:border-gold-500/15 rounded-xl focus:ring-2 focus:ring-primary-500 outline-none text-slate-800 dark:text-white resize-none text-sm"
                      />
                    </div>
                  </div>
                )}

                <div className="flex gap-2 mt-4">
                  <button 
                    onClick={() => handleSave()}
                    disabled={!formData.time}
                    className="flex-1 bg-primary-600 hover:bg-primary-700 disabled:opacity-50 disabled:cursor-not-allowed text-white py-3 px-4 rounded-xl font-bold transition-colors shadow-md shadow-primary-500/20"
                  >
                    Salvar
                  </button>
                  <button 
                    onClick={() => {
                        handleSave(false);
                        handleOpenForm();
                    }}
                    disabled={!formData.time}
                    className="flex-1 bg-slate-100 dark:bg-bordeaux-900/60 hover:bg-slate-200 dark:hover:bg-slate-600 disabled:opacity-50 disabled:cursor-not-allowed text-slate-700 dark:text-white py-3 px-4 rounded-xl font-bold transition-colors"
                  >
                    Salvar e Adicionar Outro
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="h-full flex flex-col relative overflow-hidden bg-slate-50 dark:bg-[#0B1120]">
      <div className="flex-1 overflow-y-auto p-4 md:p-8">
        <div className="max-w-6xl mx-auto space-y-8">
          {/* Calendar Section */}
          <div>
            {renderHeader()}
            {renderDays()}
            {renderCells()}
          </div>

          {/* Daily Focus Section */}
          <div className="bg-white dark:bg-bordeaux-950/60 rounded-2xl shadow-sm border border-slate-200 dark:border-gold-500/20 p-6">
            <DailyFocus 
              events={events}
              clients={clients} 
              contracts={contracts} 
              user={user} 
              darkMode={darkMode} 
              onUpdateContractStatus={onUpdateContractStatus}
              dailyFocusState={dailyFocusState}
              onUpdateDailyFocus={onUpdateDailyFocus}
              onTaskResolved={onTaskResolved}
            />
          </div>
        </div>
      </div>

      {/* Backdrop */}
      {isPanelOpen && (
        <div 
          className="fixed inset-0 bg-slate-900/20 backdrop-blur-sm z-40 transition-opacity"
          onClick={() => setIsPanelOpen(false)}
        />
      )}

      {renderSidePanel()}

      <ResolutionNoteModal
        isOpen={isResolutionModalOpen}
        onClose={() => {
          setIsResolutionModalOpen(false);
          setEventToResolve(null);
        }}
        onConfirm={handleConfirmResolution}
        event={eventToResolve}
        user={user}
      />
    </div>
  );
};

export default Agenda;
