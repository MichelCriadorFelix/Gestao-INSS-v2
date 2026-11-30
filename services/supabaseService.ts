import { supabase, getSystemSupabase } from '../supabaseClient';
import LZString from 'lz-string';

const getSupabase = () => supabase;

let cachedUseSystemForLegal: boolean | null = null;
let remoteHasEventHistory = true;

const getLegalClient = async () => {
  const primary = getSupabase();
  if (!primary) {
    return getSystemSupabase();
  }
  
  if (typeof window !== 'undefined') {
    const dbConfig = localStorage.getItem('inss_db_config');
    if (!dbConfig) {
      return primary;
    }
  }

  if (cachedUseSystemForLegal !== null) {
    return cachedUseSystemForLegal ? (getSystemSupabase() || primary) : primary;
  }

  try {
    const { data, error } = await primary
      .from('legal_documents')
      .select('id')
      .limit(1);

    if (error || !data || data.length === 0) {
      console.warn("[RAG] Custom database lacks legal_documents or is empty. Using central system DB for RAG queries.");
      cachedUseSystemForLegal = true;
      return getSystemSupabase() || primary;
    } else {
      cachedUseSystemForLegal = false;
      return primary;
    }
  } catch (e) {
    cachedUseSystemForLegal = true;
    return getSystemSupabase() || primary;
  }
};

export interface Message {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp: string;
  attachments?: { name: string; url: string; type: string }[];
}

export interface ChatSession {
  id: string;
  title: string;
  date: string;
  messages: Message[];
  ai_name: 'michel' | 'luana' | 'felix_castro' | 'fabricia';
  documents?: any[];
  legalBaseArtifact?: any;
  clientId?: string;
  caseTypes?: string[];
}

const LEGAL_BASE_ARTIFACT_MARKER = '[SYSTEM_LEGAL_BASE_ARTIFACT]';

export interface SavedCalculation {
  id: string;
  date: string;
  clientName: string;
  data: any;
}

export const supabaseService = {
  // AI Conversations
  async saveAIConversation(session: ChatSession) {
    const supabase = getSupabase();
    if (!supabase) return null;
    
    let messagesToSave = session.messages.filter(m =>
      !m.content?.startsWith('[SYSTEM_DOCUMENTS_METADATA]') &&
      !m.content?.startsWith(LEGAL_BASE_ARTIFACT_MARKER)
    );
    if (session.documents && session.documents.length > 0) {
      messagesToSave = [...messagesToSave, {
        id: 'system-documents-metadata',
        role: 'user',
        content: `[SYSTEM_DOCUMENTS_METADATA]\n${JSON.stringify(session.documents)}`,
        timestamp: new Date().toISOString()
      }];
    }
    if (session.legalBaseArtifact && session.legalBaseArtifact.items?.length > 0) {
      messagesToSave = [...messagesToSave, {
        id: 'system-legal-base-artifact',
        role: 'user',
        content: `${LEGAL_BASE_ARTIFACT_MARKER}\n${JSON.stringify(session.legalBaseArtifact)}`,
        timestamp: new Date().toISOString()
      }];
    }

    const { data, error } = await supabase
      .from('ai_conversations')
      .upsert({
        id: session.id,
        lawyer_type: session.ai_name,
        title: session.title,
        date: session.date,
        messages: messagesToSave,
        // Sem isso, o vínculo cliente<->conversa (feito ao anexar um cliente no chat) nunca era
        // persistido — ficava só no estado React em memória e sumia ao recarregar a página ou
        // reabrir a conversa depois. Causa raiz de o Editor de Petições abrir sem o cliente certo
        // pré-selecionado mesmo quando o GED foi feito vinculado a ele.
        client_id: session.clientId || null,
        // Mesma lógica do client_id acima: sem isso, o(s) tipo(s) de caso marcado(s) pro núcleo
        // de dispositivos (BPC, Auxílio-Doença etc.) ficava só em estado React local e resetava
        // a cada F5/reabertura da conversa, obrigando remarcar toda vez.
        case_types: session.caseTypes && session.caseTypes.length > 0 ? session.caseTypes : null
      });
      
    if (error) {
      if (error.message?.includes('row-level security') || error.code === '42501' || error.message?.includes('RLS')) {
        console.warn('Supabase RLS bloqueado. A conversa continuará apenas localmente no navegador por enquanto.');
        return session;
      }
      console.error('Error saving AI conversation to Supabase:', error);
      throw error;
    }
    return data;
  },

  /**
   * PERF: lista de conversas SEM as mensagens.
   * A coluna `messages` guarda a conversa inteira (media de 59 kB, ate 360 kB).
   * Buscar 20 conversas completas so para desenhar a barra lateral de titulos
   * trazia ~1,2 MB, dos quais o usuario le no maximo uma. Aqui trazemos so o
   * cabecalho; as mensagens vem em getAIConversationMessages ao abrir a conversa.
   */
  async getAIConversationsList(aiName: 'michel' | 'luana' | 'felix_castro' | 'fabricia') {
    const supabase = getSupabase();
    if (!supabase) return [];

    const { data, error } = await supabase
      .from('ai_conversations')
      .select('id, lawyer_type, title, date, updated_at, client_id, case_types')
      .eq('lawyer_type', aiName)
      .order('updated_at', { ascending: false })
      .limit(30);

    if (error) {
      console.warn('Erro ao listar conversas de IA:', error);
      return [];
    }

    return (data || []).map((s: any) => ({
      ...s,
      messages: [],
      documents: [],
      clientId: s.client_id || undefined,
      caseTypes: s.case_types || undefined,
      // Marca que o conteudo ainda nao veio. O PersonaChat usa isto para
      // (a) buscar sob demanda e (b) NUNCA salvar uma conversa nao carregada,
      // o que sobrescreveria o historico com uma lista vazia.
      messagesLoaded: false
    }));
  },

  /** Carrega as mensagens de UMA conversa (sob demanda, ao abri-la). */
  async getAIConversationMessages(id: string) {
    const supabase = getSupabase();
    if (!supabase) return null;

    const { data, error } = await supabase
      .from('ai_conversations')
      .select('messages, client_id, case_types')
      .eq('id', id)
      .maybeSingle();

    if (error || !data) {
      console.warn('Erro ao carregar mensagens da conversa:', error);
      return null;
    }

    let messages = data.messages || [];
    let documents: any[] = [];
    const docsIdx = messages.findIndex((m: any) => m.content?.startsWith('[SYSTEM_DOCUMENTS_METADATA]'));
    if (docsIdx !== -1) {
      try {
        documents = JSON.parse(messages[docsIdx].content.replace('[SYSTEM_DOCUMENTS_METADATA]\n', ''));
        messages = messages.filter((_: any, i: number) => i !== docsIdx);
      } catch (e) {
        console.error('Error parsing documents metadata', e);
      }
    }
    let legalBaseArtifact: any = undefined;
    const artifactIdx = messages.findIndex((m: any) => m.content?.startsWith(LEGAL_BASE_ARTIFACT_MARKER));
    if (artifactIdx !== -1) {
      try {
        legalBaseArtifact = JSON.parse(messages[artifactIdx].content.replace(`${LEGAL_BASE_ARTIFACT_MARKER}\n`, ''));
        messages = messages.filter((_: any, i: number) => i !== artifactIdx);
      } catch (e) {
        console.error('Error parsing legal base artifact', e);
      }
    }
    return { messages, documents, legalBaseArtifact, clientId: data.client_id || undefined, caseTypes: data.case_types || undefined };
  },

  async getAIConversations(aiName: 'michel' | 'luana' | 'felix_castro' | 'fabricia') {
    const supabase = getSupabase();
    if (!supabase) return [];
    
    const { data, error } = await supabase
      .from('ai_conversations')
      .select('*')
      .eq('lawyer_type', aiName)
      .order('updated_at', { ascending: false })
      .limit(20); // PERF: payload de carga inicial; conversas antigas permanecem no banco
      
    if (error) {
      if (error.message?.includes('row-level security') || error.code === '42501' || error.message?.includes('RLS') || error.message?.includes('relation "public.ai_conversations" does not exist')) {
        console.warn('Supabase DB bloqueado ou inexistente. Carregando conversas locais apenas.');
        return [];
      }
      console.warn('Error fetching AI conversations from Supabase:', error);
      return [];
    }
    
    return (data || []).map(session => {
      let documents = [];
      let messages = session.messages || [];
      const docsMsgIndex = messages.findIndex((m: any) => m.content?.startsWith('[SYSTEM_DOCUMENTS_METADATA]'));
      if (docsMsgIndex !== -1) {
        try {
          const docsJson = messages[docsMsgIndex].content.replace('[SYSTEM_DOCUMENTS_METADATA]\n', '');
          documents = JSON.parse(docsJson);
          messages = messages.filter((_: any, i: number) => i !== docsMsgIndex);
        } catch (e) {
          console.error('Error parsing documents metadata', e);
        }
      }
      let legalBaseArtifact: any = undefined;
      const artifactMsgIndex = messages.findIndex((m: any) => m.content?.startsWith(LEGAL_BASE_ARTIFACT_MARKER));
      if (artifactMsgIndex !== -1) {
        try {
          legalBaseArtifact = JSON.parse(messages[artifactMsgIndex].content.replace(`${LEGAL_BASE_ARTIFACT_MARKER}\n`, ''));
          messages = messages.filter((_: any, i: number) => i !== artifactMsgIndex);
        } catch (e) {
          console.error('Error parsing legal base artifact', e);
        }
      }
      return {
        ...session,
        messages,
        documents,
        legalBaseArtifact,
        clientId: session.client_id || undefined,
        caseTypes: session.case_types || undefined
      };
    });
  },

  async saveDraft(draftId: string, lawyerType: string, content: string) {
    const supabase = getSupabase();
    if (!supabase) return null;
    try {
      const { data, error } = await supabase
        .from('ai_conversations')
        .upsert({
          id: draftId,
          lawyer_type: 'petition_draft',
          title: lawyerType,
          date: new Date().toISOString(),
          messages: [{ role: 'assistant', content }]
        });
      if (error) console.warn('Aviso salvando draft no Supabase:', error);
      return data;
    } catch (e) {
      console.warn('Erro ao salvar draft no Supabase:', e);
      return null;
    }
  },

  async getDraft(draftId: string): Promise<string | null> {
    const supabase = getSupabase();
    if (!supabase) return null;
    try {
      const { data, error } = await supabase
        .from('ai_conversations')
        .select('messages')
        .eq('id', draftId)
        .maybeSingle();
      if (error || !data) return null;
      return data.messages?.[0]?.content || null;
    } catch (e) {
      return null;
    }
  },

  async deleteAIConversation(id: string) {
    const supabase = getSupabase();
    if (!supabase) return null;
    
    const { error } = await supabase
      .from('ai_conversations')
      .delete()
      .eq('id', id);
      
    if (error) {
      console.error('Error deleting AI conversation from Supabase:', error);
      throw error;
    }
  },

  // Marketing Posts (Reusing ai_conversations table)
  // Feature: Theme-based image persistence
  async saveMarketingPost(post: any) {
    const supabase = getSupabase();
    if (!supabase) {
      console.error('Supabase not initialized in saveMarketingPost');
      return null;
    }

    console.log('Saving marketing post to Supabase:', post.id);

    const { data, error } = await supabase
      .from('ai_conversations')
      .upsert({
        id: post.id,
        lawyer_type: 'marketing',
        title: post.topic || 'Sem tema',
        date: post.date,
        messages: [{
          id: post.id,
          role: 'assistant',
          content: JSON.stringify(post),
          timestamp: post.date
        }]
      });
      
    if (error) {
      console.error('Error saving marketing post to Supabase:', error);
      throw error;
    }
    console.log('Marketing post saved successfully:', post.id);
    return data;
  },

  async getMarketingPosts() {
    const supabase = getSupabase();
    if (!supabase) {
      console.error('Supabase not initialized in getMarketingPosts');
      return [];
    }
    
    console.log('Fetching marketing posts from Supabase...');
    const { data, error } = await supabase
      .from('ai_conversations')
      .select('*')
      .eq('lawyer_type', 'marketing')
      .order('date', { ascending: false });
      
    if (error) {
      console.error('Error fetching marketing posts from Supabase:', error);
      return [];
    }
    
    console.log(`Fetched ${data?.length || 0} marketing posts from Supabase.`);
    
    return (data || []).map(row => {
      try {
        if (row.messages && row.messages.length > 0) {
          return JSON.parse(row.messages[0].content);
        }
      } catch (e) {
        console.error('Error parsing marketing post JSON:', e);
      }
      return null;
    }).filter(Boolean);
  },

  async deleteMarketingPost(id: string) {
    const supabase = getSupabase();
    if (!supabase) return false;
    
    const { error } = await supabase
      .from('ai_conversations')
      .delete()
      .eq('id', id)
      .eq('lawyer_type', 'marketing');
      
    if (error) {
      console.error('Error deleting marketing post from Supabase:', error);
      return false;
    }
    return true;
  },

  // Theme Images (Reusable images for specific topics)
  async saveThemeImage(topic: string, imageUrl: string, description?: string) {
    const supabase = getSupabase();
    if (!supabase) return null;

    const { data, error } = await supabase
      .from('ai_conversations')
      .upsert({
        id: `theme_img_${topic.toLowerCase().replace(/\s+/g, '_')}`,
        lawyer_type: 'theme_image',
        title: topic,
        date: new Date().toISOString(),
        messages: [{
          id: 'img',
          role: 'assistant',
          content: imageUrl,
          description: description || '',
          timestamp: new Date().toISOString()
        }]
      });

    if (error) {
      console.error('Error saving theme image:', error);
      throw error;
    }
    return data;
  },

  async getThemeImages() {
    const supabase = getSupabase();
    if (!supabase) return [];

    const { data, error } = await supabase
      .from('ai_conversations')
      .select('*')
      .eq('lawyer_type', 'theme_image')
      .order('date', { ascending: false });

    if (error) {
      console.error('Error fetching theme images:', error);
      return [];
    }

    return (data || []).map(row => ({
      id: row.id,
      topic: row.title,
      url: row.messages?.[0]?.content || '',
      description: row.messages?.[0]?.description || ''
    }));
  },

  async getThemeImage(topic: string) {
    const supabase = getSupabase();
    if (!supabase) return null;

    const { data, error } = await supabase
      .from('ai_conversations')
      .select('messages')
      .eq('lawyer_type', 'theme_image')
      .eq('id', `theme_img_${topic.toLowerCase().replace(/\s+/g, '_')}`)
      .maybeSingle();

    if (error) {
      console.error('Error fetching theme image:', error);
      return null;
    }

    if (data && data.messages && data.messages.length > 0) {
      return {
        url: data.messages[0].content,
        description: data.messages[0].description || ''
      };
    }
    return null;
  },

  // Social Security Calculations
  async saveCalculation(calc: SavedCalculation) {
    const supabase = getSupabase();
    if (!supabase) return null;
    
    const { data, error } = await supabase
      .from('social_security_calculations')
      .upsert({
        id: calc.id,
        client_name: calc.clientName,
        date: calc.date,
        data: calc.data
      });
      
    if (error) {
      if (error.message?.includes('row-level security') || error.code === '42501' || error.message?.includes('RLS')) {
        console.warn('Supabase RLS bloqueado para salvamento de cálculo.');
        return calc;
      }
      console.error('Error saving calculation to Supabase:', error);
      throw error;
    }
    return data;
  },

  async getCalculations() {
    const supabase = getSupabase();
    if (!supabase) return [];
    
    const { data, error } = await supabase
      .from('social_security_calculations')
      .select('*')
      .order('id', { ascending: false });
      
    if (error) {
      console.error('Error fetching calculations from Supabase:', error);
      return [];
    }
    
    return (data || []).map(item => ({
      id: item.id,
      clientName: item.client_name,
      date: item.date,
      data: item.data
    }));
  },

  async deleteCalculation(id: string) {
    const supabase = getSupabase();
    if (!supabase) return null;
    
    const { error } = await supabase
      .from('social_security_calculations')
      .delete()
      .eq('id', id);
      
    if (error) {
      console.error('Error deleting calculation from Supabase:', error);
      throw error;
    }
  },

  // Labor Calculations
  async saveLaborCalculation(calc: any) {
    const supabase = getSupabase();
    if (!supabase) return null;
    
    const { data, error } = await supabase
      .from('labor_calculations')
      .upsert({
        id: calc.id,
        employee_name: calc.employeeName,
        date: calc.date,
        total_value: calc.totalValue,
        data: calc.data
      });
      
    if (error) {
      console.error('Error saving labor calculation to Supabase:', error);
      throw error;
    }
    return data;
  },

  async getLaborCalculations() {
    const supabase = getSupabase();
    if (!supabase) return [];
    
    const { data, error } = await supabase
      .from('labor_calculations')
      .select('*')
      .order('id', { ascending: false });
      
    if (error) {
      console.error('Error fetching labor calculations from Supabase:', error);
      return [];
    }
    
    return (data || []).map(item => {
      // Ensure backward compatibility for LaborData
      const laborData = item.data || {};
      
      // Patch Adicional Noturno
      if (laborData.adicionalNoturno) {
        if (laborData.adicionalNoturno.applySumula60 === undefined) {
          laborData.adicionalNoturno.applySumula60 = false;
        }
        if (laborData.adicionalNoturno.extendedEndTime === undefined) {
          laborData.adicionalNoturno.extendedEndTime = '';
        }
      }

      return {
        id: item.id,
        employeeName: item.employee_name,
        date: item.date,
        totalValue: item.total_value || 0,
        data: laborData
      };
    });
  },

  async deleteLaborCalculation(id: string) {
    const supabase = getSupabase();
    if (!supabase) return null;
    
    const { error } = await supabase
      .from('labor_calculations')
      .delete()
      .eq('id', id);
      
    if (error) {
      console.error('Error deleting labor calculation from Supabase:', error);
      throw error;
    }
  },

  // Clients
  async saveClient(client: any) {
    const supabase = getSupabase();
    if (!supabase) return null;
    
    // Garantir que o ID seja uma string válida e não nula
    const clientId = String(client.id || Date.now());

    // Map to new schema
    const record: any = {
      id: clientId,
      name: client.name || 'Sem Nome',
      cpf: client.cpf || '',
      password: client.password || '',
      nationality: client.nationality,
      marital_status: client.maritalStatus,
      profession: client.profession,
      type: client.type || 'Cliente',
      der: client.der,
      med_expertise_date: client.medExpertiseDate,
      social_expertise_date: client.socialExpertiseDate,
      extension_date: client.extensionDate,
      dcb_date: client.dcbDate,
      ninety_days_date: client.ninetyDaysDate,
      security_mandate_date: client.securityMandateDate,
      address: client.address,
      gender: client.gender,
      legal_representative: client.legalRepresentative,
      legal_representative_gender: client.legalRepresentativeGender,
      legal_representative_cpf: client.legalRepresentativeCpf,
      legal_representative_marital_status: client.legalRepresentativeMaritalStatus,
      legal_representative_profession: client.legalRepresentativeProfession,
      legal_representative_address: client.legalRepresentativeAddress,
      whatsapp: client.whatsapp,
      legal_representative_nationality: client.legalRepresentativeNationality,
      is_daily_attention: !!client.isDailyAttention,
      is_urgent_attention: !!client.isUrgentAttention,
      is_archived: !!client.isArchived,
      is_referral: !!client.isReferral,
      referrer_name: client.referrerName,
      referrer_percentage: client.referrerPercentage || 0,
      total_fee: client.totalFee || 0,
      documents: client.documents || [],
      narrative_certificates: client.narrativeCertificates || [],
    };

    if (remoteHasEventHistory) {
      record.event_history = client.eventHistory || [];
    }

    // Only include petitions if they are provided (prevent overwriting with empty array from summaries)
    if (client.petitions !== undefined) {
      record.petitions = client.petitions;
    }

    console.log('Salvando cliente no Supabase:', record.id);

    // Tentativa com event_history; se a coluna não existir no schema remoto do Supabase, tenta sem a coluna para manter compatibilidade total
    let { data, error } = await supabase
      .from('clients_v2')
      .upsert(record);
      
    if (error && error.message?.includes('event_history')) {
      console.warn('Coluna event_history não encontrada no Supabase, salvando sem a coluna...');
      remoteHasEventHistory = false;
      delete record.event_history;
      const retryResult = await supabase.from('clients_v2').upsert(record);
      data = retryResult.data;
      error = retryResult.error;
    }

    if (error) {
      console.error('Erro detalhado ao salvar cliente no Supabase:', error);
      throw error;
    }
    return data;
  },

  // Colunas da LISTA de clientes. Constante para que a busca da lista e a
  // atualização pontual via Realtime usem exatamente o mesmo shape.
  _clientListColumns: 'id, name, cpf, password, nationality, marital_status, profession, type, der, med_expertise_date, social_expertise_date, extension_date, dcb_date, ninety_days_date, security_mandate_date, address, gender, legal_representative, legal_representative_gender, legal_representative_cpf, legal_representative_marital_status, legal_representative_profession, legal_representative_address, is_daily_attention, is_urgent_attention, is_archived, is_referral, referrer_name, referrer_percentage, total_fee, whatsapp, legal_representative_nationality, narrative_certificates, documents, petition_count',

  // Modo leve: só campos escalares. Usado quando a consulta completa falha
  // (banco sob pressão) — perde as contagens de anexos, mas a lista abre.
  _clientLightColumns: 'id, name, cpf, password, nationality, marital_status, profession, type, der, med_expertise_date, social_expertise_date, extension_date, dcb_date, ninety_days_date, security_mandate_date, address, gender, legal_representative, legal_representative_gender, legal_representative_cpf, legal_representative_marital_status, legal_representative_profession, legal_representative_address, is_daily_attention, is_urgent_attention, is_archived, is_referral, referrer_name, referrer_percentage, total_fee, whatsapp, legal_representative_nationality',

  mapClientRow(c: any) {
    const docs = Array.isArray(c.documents) ? c.documents : [];
    const peps = Array.isArray(c.petitions) ? c.petitions : [];
    const ncs = Array.isArray(c.narrative_certificates) ? c.narrative_certificates : [];

    // Remove possíveis strings base64 pesadas dos documentos no carregamento da
    // lista — mantém só o metadado necessário para exibir e abrir depois.
    const lightDocs = docs.map((d: any) => ({
      id: d?.id,
      name: d?.name || d?.title,
      type: d?.type,
      date: d?.date,
      url: d?.url
    }));

    return {
      id: String(c.id),
      name: c.name,
      cpf: c.cpf,
      password: c.password,
      nationality: c.nationality,
      maritalStatus: c.marital_status,
      profession: c.profession,
      type: c.type,
      der: c.der,
      medExpertiseDate: c.med_expertise_date,
      socialExpertiseDate: c.social_expertise_date,
      extensionDate: c.extension_date,
      dcbDate: c.dcb_date,
      ninetyDaysDate: c.ninety_days_date,
      securityMandateDate: c.security_mandate_date,
      address: c.address,
      gender: c.gender,
      legalRepresentative: c.legal_representative,
      legalRepresentativeGender: c.legal_representative_gender,
      legalRepresentativeCpf: c.legal_representative_cpf,
      legalRepresentativeMaritalStatus: c.legal_representative_marital_status,
      legalRepresentativeProfession: c.legal_representative_profession,
      legalRepresentativeAddress: c.legal_representative_address,
      whatsapp: c.whatsapp,
      legalRepresentativeNationality: c.legal_representative_nationality,
      isDailyAttention: c.is_daily_attention,
      isUrgentAttention: c.is_urgent_attention,
      isArchived: c.is_archived,
      isReferral: c.is_referral,
      referrerName: c.referrer_name,
      referrerPercentage: c.referrer_percentage,
      totalFee: c.total_fee,
      documents: lightDocs,
      documentCount: docs.length,
      petitionCount: typeof c.petition_count === 'number' ? c.petition_count : peps.length,
      narrativeCertificates: ncs,
      narrativeCertificateCount: ncs.length
    };
  },

  // PERF: sem laço de retentativa. Retentar consulta pesada durante sobrecarga
  // multiplica a carga exatamente quando o banco precisa respirar (era a causa
  // do ciclo timeout -> retry -> mais timeout -> pool esgotado).
  // Em caso de falha, degrada UMA vez para o modo leve em vez de insistir.
  async getClients() {
    const supabase = getSupabase();
    if (!supabase) return [];

    try {
      // PERF (30/11/2026): lê da VISÃO leve (441 KB) em vez de clients_v2 inteira (30 MB de documentos e petições só para contar).
      const { data, error } = await supabase
        .from('clients_v2_list')
        .select(this._clientListColumns);

      if (!error && data) {
        return data.map((c: any) => this.mapClientRow(c));
      }

      console.warn('[Supabase] Consulta completa de clientes falhou. Tentando modo leve:', error);

      const { data: lightData, error: lightError } = await supabase
        .from('clients_v2')
        .select(this._clientLightColumns);

      if (!lightError && lightData) {
        console.log(`[Supabase] ${lightData.length} clientes recuperados em modo leve (sem contagem de anexos).`);
        return lightData.map((c: any) => this.mapClientRow(c));
      }

      console.error('Error fetching clients from Supabase:', lightError || error);
      throw (lightError || error);
    } catch (err) {
      console.error('Exceção ao buscar clientes:', err);
      throw err;
    }
  },

  // Busca UM cliente no mesmo formato da lista — usado pelo Realtime para
  // atualizar só a linha que mudou, em vez de recarregar todos os clientes.
  async getClientSummaryById(id: string) {
    const supabase = getSupabase();
    if (!supabase) return null;

    const { data, error } = await supabase
      .from('clients_v2_list')
      .select(this._clientListColumns)
      .eq('id', id)
      .maybeSingle();

    if (error || !data) return null;
    return this.mapClientRow(data);
  },

  async getGlobalSystemData(retries = 2) {
    const supabase = getSupabase();
    if (!supabase) return null;

    let attempt = 0;
    while (attempt <= retries) {
      attempt++;
      try {
        const { data, error } = await supabase
          .from('clients')
          .select('id, data')
          .in('id', [7, 8, 9, 10]);

        if (!error && data) {
          return data;
        }
        console.warn(`[Supabase] Erro ao buscar dados globais (tentativa ${attempt}/${retries + 1}):`, error);
      } catch (e) {
        console.warn(`[Supabase] Exceção ao buscar dados globais (tentativa ${attempt}/${retries + 1}):`, e);
      }
      if (attempt <= retries) {
        await new Promise(resolve => setTimeout(resolve, 500));
      }
    }
    return null;
  },

  async getClientDetails(id: string) {
    const supabase = getSupabase();
    if (!supabase) return null;

    const { data, error } = await supabase
      .from('clients_v2')
      .select('*')
      .eq('id', id)
      .maybeSingle();

    if (error) {
      console.error('Error fetching client details from Supabase:', error);
      throw error;
    }

    if (!data) return null;

    return {
      id: String(data.id),
      name: data.name,
      cpf: data.cpf,
      password: data.password,
      nationality: data.nationality,
      maritalStatus: data.marital_status,
      profession: data.profession,
      type: data.type,
      der: data.der,
      medExpertiseDate: data.med_expertise_date,
      socialExpertiseDate: data.social_expertise_date,
      extensionDate: data.extension_date,
      dcbDate: data.dcb_date,
      ninetyDaysDate: data.ninety_days_date,
      securityMandateDate: data.security_mandate_date,
      address: data.address,
      gender: data.gender,
      legalRepresentative: data.legal_representative,
      legalRepresentativeGender: data.legal_representative_gender,
      legalRepresentativeCpf: data.legal_representative_cpf,
      legalRepresentativeMaritalStatus: data.legal_representative_marital_status,
      legalRepresentativeProfession: data.legal_representative_profession,
      legalRepresentativeAddress: data.legal_representative_address,
      whatsapp: data.whatsapp,
      legalRepresentativeNationality: data.legal_representative_nationality,
      isDailyAttention: data.is_daily_attention,
      isUrgentAttention: data.is_urgent_attention,
      isArchived: data.is_archived,
      isReferral: data.is_referral,
      referrerName: data.referrer_name,
      referrerPercentage: data.referrer_percentage,
      totalFee: data.total_fee,
      documents: data.documents || [],
      petitions: data.petitions || [],
      narrativeCertificates: data.narrative_certificates || [],
      eventHistory: data.event_history || []
    };
  },

  async deleteClient(id: string) {
    const supabase = getSupabase();
    if (!supabase) return null;
    
    const { error } = await supabase
      .from('clients_v2')
      .delete()
      .eq('id', id);
      
    if (error) {
      console.error('Error deleting client from Supabase:', error);
      throw error;
    }
  },

  // Contracts
  async saveContract(contract: any) {
    const supabase = getSupabase();
    if (!supabase) return null;
    
    const record = {
      id: String(contract.id || Date.now()),
      client_id: contract.clientId,
      first_name: contract.firstName || '',
      last_name: contract.lastName || '',
      cpf: contract.cpf || '',
      service_type: contract.serviceType || '',
      lawyer: contract.lawyer || '',
      total_fee: contract.totalFee || 0,
      status: contract.status || 'Pendente',
      payment_method: contract.paymentMethod || 'Parcelado',
      installments_count: contract.installmentsCount || 0,
      payments: contract.payments || [],
      created_at: contract.createdAt || new Date().toISOString(),
      concluded_at: contract.concludedAt || null,
      lawyer_split: contract.lawyerSplit ?? 60,
      case_nature: contract.caseNature || null,
      document_status: contract.documentStatus || null,
      readiness: contract.readiness || null,
      readiness_reason: contract.readiness === 'Aguardando' ? (contract.readinessReason || null) : null
    };

    const { data, error } = await supabase
      .from('contracts_v2')
      .upsert(record);
      
    if (error) {
      console.error('Error saving contract to Supabase:', error);
      throw error;
    }
    return data;
  },

  async getContracts() {
    const supabase = getSupabase();
    if (!supabase) return [];
    
    const { data, error } = await supabase
      .from('contracts_v2')
      .select('*');
      
    if (error) {
      console.error('Error fetching contracts from Supabase:', error);
      throw error;
    }
    
    return (data || []).map((c: any) => this.mapContractRow(c));
  },

  // Extraído para que o Realtime aplique a linha alterada com o mesmo formato
  // da listagem, sem precisar reconsultar a tabela inteira.
  mapContractRow(c: any) {
    return {
      id: String(c.id),
      clientId: c.client_id,
      firstName: c.first_name,
      lastName: c.last_name,
      cpf: c.cpf,
      serviceType: c.service_type,
      lawyer: c.lawyer,
      totalFee: c.total_fee,
      status: c.status,
      paymentMethod: c.payment_method,
      installmentsCount: c.installments_count,
      payments: c.payments,
      createdAt: c.created_at,
      concludedAt: c.concluded_at,
      lawyerSplit: c.lawyer_split ?? 60,
      caseNature: c.case_nature ?? undefined,
      documentStatus: c.document_status ?? undefined,
      readiness: c.readiness ?? undefined,
      readinessReason: c.readiness_reason ?? undefined
    };
  },

  async deleteContract(id: string) {
    const supabase = getSupabase();
    if (!supabase) return null;
    
    const { error } = await supabase
      .from('contracts_v2')
      .delete()
      .eq('id', id);
      
    if (error) {
      console.error('Error deleting contract from Supabase:', error);
      throw error;
    }
  },

  async getPdfCache(fileHash: string) {
    const supabase = getSupabase();
    if (!supabase) return null;
    
    const { data, error } = await supabase
      .from('pdf_text_cache')
      .select('full_text')
      .eq('file_hash', fileHash)
      .maybeSingle();
      
    if (error) {
      console.error('Error fetching PDF cache from Supabase:', error);
      return null;
    }
    return data?.full_text || null;
  },

  async savePdfCache(fileHash: string, fileName: string, fullText: string) {
    const supabase = getSupabase();
    if (!supabase) return null;
    
    const { error } = await supabase
      .from('pdf_text_cache')
      .upsert({
        file_hash: fileHash,
        file_name: fileName,
        full_text: fullText,
        created_at: new Date().toISOString()
      }, { onConflict: 'file_hash' });
      
    if (error) {
      console.error('Error saving PDF cache to Supabase:', error);
      // We don't throw here to not block the user if cache fails
    }
  },

  // RAG (Retrieval-Augmented Generation)
  async saveLegalDocuments(chunks: { content: string, metadata: any, embedding: number[] }[]) {
    const supabase = await getLegalClient();
    if (!supabase) return null;

    const rows = chunks.map(c => ({
      ...c,
      areas_juridicas: Array.isArray(c.metadata?.areas) ? c.metadata.areas : [],
    }));

    const { data, error } = await supabase
      .from('legal_documents')
      .insert(rows);
      
    if (error) {
      console.error('Error saving legal documents to Supabase:', error);
      throw error;
    }
    return data;
  },

  // searchLegalDocuments (busca vetorial SEM filtro de área) foi removida: não tinha nenhuma
  // chamada em todo o repositório — superada por searchLegalDocumentsByArea abaixo, que é a
  // única realmente usada. Deixá-la reaparecer sem o filtro por área reabriria o bug de
  // "jurisprudência de área errada entrando no contexto" que os comentários abaixo descrevem
  // terem corrigido.

  async searchLegalDocumentsByArea(
    embedding: number[],
    areas: string[],
    matchThreshold = 0.25,
    matchCount = 30
  ): Promise<Array<{id: number, content: string,
    metadata: any, similarity: number,
    is_single_chunk: boolean | null}>> {
    const supabase = await getLegalClient();
    if (!supabase) return [];

    let areaData: any[] = [];
    let legacyData: any[] = [];

    // Buscas paralelas para ampla cobertura e velocidade garantida (modo cabal!)
    try {
      const [areaRes, legacyRes] = await Promise.all([
        supabase.rpc('match_legal_documents_by_area', {
          query_embedding: embedding,
          match_threshold: matchThreshold,
          match_count: matchCount,
          filter_areas: areas
        }),
        supabase.rpc('match_legal_documents_smart', {
          query_embedding: embedding,
          match_threshold: matchThreshold,
          match_count: matchCount
        })
      ]);

      if (areaRes.data) areaData = areaRes.data;
      if (legacyRes.data) legacyData = legacyRes.data;
    } catch (err) {
      console.warn("Error doing parallel RAG searches, trying fallback:", err);
      try {
        const legacyRes = await supabase.rpc('match_legal_documents_smart', {
          query_embedding: embedding,
          match_threshold: matchThreshold,
          match_count: matchCount
        });
        if (legacyRes.data) legacyData = legacyRes.data;
      } catch (innerErr) {
        console.error("Critical fallback search failed:", innerErr);
      }
    }

    // Merge sem duplicatas
    const seen = new Set<number>();
    const merged: any[] = [];

    // 1. Adicionar resultados por área primeiro
    areaData.forEach((doc: any) => {
      seen.add(doc.id);
      merged.push(doc);
    });

    // 2. Adicionar da busca geral se passarem na validação inteligente
    // (para recuperar Código Civil ou outros que faltem áreas classificadas)
    legacyData.forEach((doc: any) => {
      if (!seen.has(doc.id)) {
        const docAreas = doc.metadata?.areas;
        if (!docAreas || !Array.isArray(docAreas) || docAreas.length === 0 || docAreas.some((a: string) => areas.includes(a))) {
          seen.add(doc.id);
          merged.push(doc);
        }
      }
    });

    // Ordena decrescente pela similaridade
    const sorted = merged.sort((a, b) => {
      const simA = a.similarity ?? a.a_similarity ?? 0;
      const simB = b.similarity ?? b.a_similarity ?? 0;
      return simB - simA;
    });

    if (sorted.length < 5 && matchThreshold > 0.25) {
      console.log(`[RAG Self-Healing] Poucos resultados (${sorted.length}) com limiar ${matchThreshold}. Resgatando com limiar 0.25...`);
      return this.searchLegalDocumentsByArea(embedding, areas, 0.25, matchCount);
    }

    return sorted.slice(0, matchCount);
  },

  async searchByTitles(titles: string[], chunksPerTitle = 15, query?: string): Promise<any[]> {
    const supabase = await getLegalClient();
    if (!supabase || titles.length === 0) return [];

    const results: any[] = [];
    const seen = new Set<number>();

    // Extração de números de artigos/parágrafos com suporte a:
    //   - ponto milhar: "art. 1.829", "Art. 1.851"
    //   - artigo composto: "art. 19-E", "art. 19-A"
    //   - artigo simples: "art. 15", "art 725", "art. 1851"
    //   - múltiplos: "arts. 124 e 127"
    // NUNCA captura números soltos sem prefixo "art./§/parágrafo" — evita ruído.
    const articleNumbers: string[] = [];
    if (query) {
      const add = (n: string) => { if (n && !articleNumbers.includes(n)) articleNumbers.push(n); };

      // 1. Ponto milhar: "art. 1.829", "Art. 1.851-A"
      [...query.matchAll(/(?:art(?:igo|s|\.)?|§|parágrafo)\s*(\d{1,4}\.\d{3}(?:\-[A-Za-z])?)/gi)]
        .forEach(m => add(m[1]));

      // 2. Artigo composto sem ponto milhar: "art. 19-E", "art 19-A"
      [...query.matchAll(/(?:art(?:igo|s|\.)?|§|parágrafo)\s*(\d+\-[A-Za-z])/gi)]
        .forEach(m => add(m[1]));

      // 3. Artigo simples (1-4 dígitos): "art. 15", "art 725", "art. 1851"
      [...query.matchAll(/(?:art(?:igo|s|\.)?|§|parágrafo)\s*(\d{1,4})/gi)]
        .forEach(m => add(m[1]));

      // 3.5. Lista de números após UM único prefixo, separados por vírgula e/ou "e":
      //      "Arts. 42, 45, 59 e 86" ou "Súmulas 47, 80 e 88 da TNU". Sem isso, as
      //      regras acima só capturavam o PRIMEIRO número (colado no prefixo, ex.
      //      "Arts. 42") — os do meio de uma lista com vírgula (45, 59) nunca eram
      //      extraídos, pois nada os precede diretamente além de uma vírgula. Também
      //      adiciona "súmula(s)"/"tema(s)" como prefixos válidos: antes só
      //      art./§/parágrafo disparavam a extração, então uma citação como "Súmula
      //      nº 47" nunca virava um número buscável mesmo a súmula existindo no
      //      banco — a query pedia a busca, mas nenhum número saía dela.
      [...query.matchAll(/(?:art(?:igo|s|\.)?|§|parágrafo|súmulas?|temas?)\s*(?:n[ºo°]?\.?\s*)?(\d{1,4}(?:\s*,\s*\d{1,4})*(?:\s+e\s+\d{1,4})?)/gi)]
        .forEach(m => {
          m[1].split(/[^0-9]+/).filter(Boolean).forEach(add);
        });

      // 4. "e NNN" após artigo já detectado: "arts. 124 e 127"
      [...query.matchAll(/\be\s+(\d{1,4})\b/gi)]
        .forEach(m => add(m[1]));

      // 5. Deduplicar: remover números que são prefixo de outro mais específico na lista
      //    Ex.: ["1.829", "1"] → remove "1" porque "1829" já está coberto por "1.829"
      articleNumbers.splice(0, articleNumbers.length,
        ...articleNumbers.filter(n => {
          const nDigits = n.replace(/[.\-]/g, '');
          return !articleNumbers.some(other => {
            if (other === n) return false;
            const oDigits = other.replace(/[.\-]/g, '');
            return oDigits.startsWith(nDigits) && oDigits.length > nDigits.length;
          });
        })
      );
    }

    // Extrair palavras-chave relevantes da query para busca complementar interna nas leis correspondentes
    const keywords: string[] = [];
    if (query) {
      const stopWords = new Set([
        'artigo', 'artigos', 'sobre', 'como', 'quem', 'traz', 'qual', 'para', 'onde', 'quais', 'diz', 'esta', 'este', 'naquela', 'naquele', 'pelo', 'pela', 'pelos', 'pelas',
        'do', 'da', 'dos', 'das', 'de', 'um', 'uma', 'uns', 'umas', 'no', 'na', 'nos', 'nas', 'em', 'para', 'com', 'contra', 'por', 'sem', 'sob', 'sobre', 'atras', 'entre',
        'lei', 'organica', 'municipal', 'municipalidade', 'estatuto', 'servidor', 'servidores', 'publico', 'publicos', 'comarca'
      ]);
      const normalQuery = query.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
      const words = normalQuery.split(/[^a-z0-9]/).filter(w => w.length >= 3);
      words.forEach(w => {
        if (!stopWords.has(w) && isNaN(Number(w)) && !keywords.includes(w)) {
          keywords.push(w);
        }
      });
    }

    // Execução concorrência 100% paralela de alto nível (Padrão Ouro / PHD) para busca de documentos!
    const titlePromises = titles.map(async (title) => {
      const docResults: any[] = [];
      const titleSeen = new Set<number>();
      const subQueries: any[] = [];

      // 1. Busca integrada INDIVIDUAL para cada artigo (Garante que múltiplos artigos sejam encontrados sem falhar no PostgREST)
      if (articleNumbers.length > 0) {
        articleNumbers.forEach(num => {
          subQueries.push(
            supabase
              .from('legal_documents')
              .select('*')
              .eq('metadata->>title', title)
              .ilike('content', `%${num}%`)
              .limit(30)
              .then(res => {
                if (res.error) {
                  console.error(`Erro ao buscar artigo ${num} para ${title}:`, res.error);
                  return [];
                }
                const rawDocs = res.data || [];
                const cleanNum = num.replace(/\./g, '');
                const escNum = num.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
                const escClean = cleanNum.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
                const re = new RegExp(`(?:Art\\.?|Artigo|§|Súmula|Tema)\\s*(?:${escNum}|${escClean})(?:[^0-9]|$)`, 'i');
                return rawDocs
                  .filter(d => re.test(d.content || ''))
                  .map(d => ({ ...d, is_target_article: true }));
              })
          );
        });
      }

      if (keywords.length > 0) {
        const filters = keywords.map(kw => `content.ilike."%${kw}%"`);
        const batchSize = 10;
        for (let i = 0; i < filters.length; i += batchSize) {
          const filterSlice = filters.slice(i, i + batchSize).join(',');
          subQueries.push(
            supabase
              .from('legal_documents')
              .select('*')
              .eq('metadata->>title', title)
              .or(filterSlice)
              .limit(10)
              .then(res => {
                if (res.error) console.error(`Error in keyword query for title ${title}:`, res.error);
                return (res.data || []).map(d => ({ ...d, is_target_keyword: true }));
              })
          );
        }
      }

      // Resolvendo as subqueries de artigo e palavra-chave primeiro
      const queryResults = await Promise.all(subQueries);
      queryResults.forEach((list) => {
        list.forEach((doc: any) => {
          if (!titleSeen.has(doc.id)) {
            titleSeen.add(doc.id);
            docResults.push(doc);
          } else {
            const existing = docResults.find(d => d.id === doc.id);
            if (existing) {
              if (doc.is_target_article) existing.is_target_article = true;
              if (doc.is_target_keyword) existing.is_target_keyword = true;
            }
          }
        });
      });

      // 3. Fallback: carrega chunks iniciais do documento APENAS quando
      //    não foi especificado artigo ou keyword (contexto geral da lei).
      //    Se artigo foi especificado, a busca direta já é suficiente e
      //    o fallback só adicionaria ruído de Arts. 1-N irrelevantes.
      const hasDirectHit = docResults.length > 0;
      const skipFallback = (articleNumbers.length > 0 || keywords.length > 0) && hasDirectHit;

      if (!skipFallback) {
        const { data: fallbackData, error: fallbackError } = await supabase
          .from('legal_documents')
          .select('*')
          .eq('metadata->>title', title)
          .order('id', { ascending: true }) // Mantém ordem sequencial científica dos artigos
          .limit(chunksPerTitle);

        if (!fallbackError && fallbackData) {
          fallbackData.forEach((doc: any) => {
            if (!titleSeen.has(doc.id)) {
              titleSeen.add(doc.id);
              docResults.push(doc);
            }
          });
        }
      }

      return docResults.map(doc => {
        let scoreBoost = 0.8;
        if (doc.is_target_article) {
          scoreBoost = 1.8; // Artigos exatos possuem máxima precedência
        } else if (doc.is_target_keyword) {
          scoreBoost = 1.3;
        }
        return { ...doc, similarity: scoreBoost, source: 'title_exact' };
      });
    });

    const docGroupResults = await Promise.all(titlePromises);
    docGroupResults.forEach(r => results.push(...r));

    // Ordena priorizando relevância estrutural e remove duplicatas globais
    const finalSeen = new Set<number>();
    const finalResults: any[] = [];
    results
      .sort((a, b) => (b.similarity || 0) - (a.similarity || 0))
      .forEach(doc => {
        if (!finalSeen.has(doc.id)) {
          finalSeen.add(doc.id);
          finalResults.push(doc);
        }
      });

    return finalResults;
  },

  async keywordSearchLegalDocuments(query: string, matchCount = 15) {
    const supabase = await getLegalClient();
    if (!supabase) return [];
    
    // Extract potential legal identifiers (e.g., IN 128, Art. 482, Lei 8.213)
    const identifiers = query.match(/(IN|Art|Lei|Decreto|Súmula|Enunciado)\.?\s*\d+/gi) || [];
    
    // Split query into terms, but be more inclusive for numbers and identifiers
    const terms = query.split(/\s+/).filter(t => t.length >= 2);
    if (terms.length === 0 && identifiers.length === 0) return [];

    const rawTerms = Array.from(new Set([...identifiers, ...terms])).slice(0, 10);
    
    // Filter out common Portuguese/English stop words to avoid flooding the PostgREST OR clause with useless terms (e.g., 'sao', 'joao', 'de', 'do')
    const stopWords = new Set([
      'de', 'do', 'da', 'dos', 'das', 'um', 'uma', 'uns', 'umas', 'no', 'na', 'nos', 'nas', 'em', 'para', 'com', 'contra', 'por', 'sem', 'sob', 'sobre', 'atras', 'entre',
      'como', 'quem', 'qual', 'quais', 'onde', 'quando', 'esta', 'este', 'isto', 'aquilo', 'o', 'a', 'os', 'as', 'e', 'ou', 'se', 'mas', 'pelo', 'pela', 'pelos', 'pelas'
    ]);
    
    const searchTerms = rawTerms.filter(term => {
      const normalizedTerm = term.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
      return !stopWords.has(normalizedTerm);
    });

    if (searchTerms.length === 0) return [];
    
    let filter = '';
    searchTerms.forEach((term) => {
      // Escape special characters for ilike
      // Supabase PostgREST uses % as wildcard, not *
      // IMPORTANT: Remove commas as they break the OR logic tree in PostgREST
      const escapedTerm = term.replace(/[%_]/g, '\\$0')
                             .replace(/[(),"'`\\/:]/g, '') // Remove potentially breaking characters
                             .replace(/\s+/g, '%')          // Replace spaces with % to keep PostgREST URLs clean and continuous
                             .substring(0, 30);    // Avoid too long terms
      if (escapedTerm.length < 2) return;
      
      if (filter) filter += ',';
      filter += `content.ilike."%${escapedTerm}%",metadata->>title.ilike."%${escapedTerm}%"`;
    });

    if (!filter) return [];

    const { data, error } = await supabase
      .from('legal_documents')
      .select('*')
      .or(filter)
      .limit(matchCount);
      
    if (error) {
      console.error('Error keyword searching legal documents in Supabase:', error);
      return [];
    }
    return data || [];
  },

  // ====================================================================
  // DISPOSITIVOS NÚCLEO POR TIPO DE CASO
  // Conjunto curado manualmente de artigos/súmulas que SEMPRE se aplicam a um
  // subtipo de caso (ex.: BPC-Deficiência, Auxílio-Doença) — evita repetir a
  // busca RAG (embedding + planner + buscas paralelas) pros itens que já são
  // sabidamente relevantes, e imuniza esses itens contra bugs de
  // extração/truncamento do pipeline de busca (não passam por ele).
  // ====================================================================

  /** Busca o conteúdo dos dispositivos núcleo de 1+ tipos de caso, pronto pra injetar direto no ragContext. */
  async getCoreDispositivos(caseTypes: string[]): Promise<Array<{ id: number; title: string; content: string }>> {
    const supabase = await getLegalClient();
    if (!supabase || caseTypes.length === 0) return [];

    const { data, error } = await supabase
      .from('legal_core_dispositivos')
      .select('legal_document_id, legal_documents(id, content, metadata)')
      .in('case_type', caseTypes)
      .eq('active', true);

    if (error) {
      console.error('Erro ao buscar dispositivos núcleo:', error);
      return [];
    }

    const seen = new Set<number>();
    const out: Array<{ id: number; title: string; content: string }> = [];
    (data || []).forEach((row: any) => {
      const doc = row.legal_documents;
      if (doc && !seen.has(doc.id)) {
        seen.add(doc.id);
        out.push({ id: doc.id, title: doc.metadata?.title || '', content: doc.content || '' });
      }
    });
    return out;
  },

  /** Lista os dispositivos já curados de UM tipo de caso — usado na tela de gerenciamento. */
  async listCoreDispositivosByType(caseType: string): Promise<Array<{ linkId: string; id: number; title: string; content: string }>> {
    const supabase = await getLegalClient();
    if (!supabase) return [];

    const { data, error } = await supabase
      .from('legal_core_dispositivos')
      .select('id, legal_document_id, legal_documents(id, content, metadata)')
      .eq('case_type', caseType)
      .eq('active', true)
      .order('created_at', { ascending: false });

    if (error) {
      console.error('Erro ao listar dispositivos núcleo:', error);
      return [];
    }

    return (data || [])
      .filter((row: any) => row.legal_documents)
      .map((row: any) => ({
        linkId: row.id,
        id: row.legal_documents.id,
        title: row.legal_documents.metadata?.title || '',
        content: row.legal_documents.content || ''
      }));
  },

  /** Adiciona um dispositivo (já existente em legal_documents) ao núcleo de um tipo de caso. */
  async addCoreDispositivo(caseType: string, legalDocumentId: number): Promise<void> {
    const supabase = await getLegalClient();
    if (!supabase) return;
    const { error } = await supabase
      .from('legal_core_dispositivos')
      .upsert({ case_type: caseType, legal_document_id: legalDocumentId, active: true }, { onConflict: 'case_type,legal_document_id' });
    if (error) throw error;
  },

  /** Remove um dispositivo do núcleo (pelo id do VÍNCULO, não do legal_document). */
  async removeCoreDispositivo(linkId: string): Promise<void> {
    const supabase = await getLegalClient();
    if (!supabase) return;
    const { error } = await supabase.from('legal_core_dispositivos').delete().eq('id', linkId);
    if (error) throw error;
  },

  // Busca documentos maiores que minChars — usado para rechunking no browser
  async getLargeDocuments(minChars: number = 8000, batchLimit: number = 1): Promise<Array<{id: number, content: string, metadata: any}>> {
    const supabase = await getLegalClient();
    if (!supabase) return [];
    const { data, error } = await supabase
      .rpc('get_large_legal_documents', { min_chars: minChars, batch_limit: batchLimit, batch_offset: 0 });
    if (error) throw error;
    return data || [];
  },

  async countLargeDocuments(minChars: number = 8000): Promise<number> {
    const supabase = await getLegalClient();
    if (!supabase) return 0;
    const { data, error } = await supabase
      .rpc('count_large_legal_documents', { min_chars: minChars });
    if (error) throw error;
    return Number(data) || 0;
  },

  // Atualiza o embedding de um chunk específico (usado no reembedding pós-rechunking SQL)
  async updateEmbedding(id: number, embedding: number[]) {
    const supabase = await getLegalClient();
    if (!supabase) return;
    const { error } = await supabase
      .from('legal_documents')
      .update({ embedding })
      .eq('id', id);
    if (error) throw error;
  },

  // Busca 1 chunk sem embedding para processar
  async getOneChunkNeedingEmbedding(): Promise<{id: number, content: string, metadata: any} | null> {
    const supabase = await getLegalClient();
    if (!supabase) return null;
    const { data, error } = await supabase.rpc('get_one_chunk_needing_embedding');
    if (error) throw error;
    return data?.[0] || null;
  },

  // Conta chunks sem embedding
  async countChunksNeedingEmbedding(): Promise<number> {
    const supabase = await getLegalClient();
    if (!supabase) return 0;
    const { data, error } = await supabase.rpc('count_chunks_needing_embedding');
    if (error) throw error;
    return Number(data) || 0;
  },

  // Divide UM documento grande em sub-chunks via SQL (sem embedding — rápido)
  async splitOneLargeDocument(): Promise<{done: boolean, titulo?: string, chars?: number, chunks_gerados?: number, message?: string}> {
    const supabase = await getLegalClient();
    if (!supabase) throw new Error('Supabase não disponível');
    const { data, error } = await supabase.rpc('split_one_large_document', {
      max_chunk_chars: 2500,
      overlap_chars: 200,
      min_large_chars: 8000
    });
    if (error) throw error;
    return data as any;
  },

  async deleteLegalDocumentById(id: number) {
    const supabase = await getLegalClient();
    if (!supabase) return;
    const { error } = await supabase.from('legal_documents').delete().eq('id', id);
    if (error) throw error;
  },

  async deleteLegalDocumentByTitle(title: string) {
    const supabase = await getLegalClient();
    if (!supabase) return null;
    
    // We use the JSON operator ->> to query inside the metadata JSONB column
    const { error } = await supabase
      .from('legal_documents')
      .delete()
      .eq('metadata->>title', title);
      
    if (error) {
      console.error('Error deleting legal document from Supabase:', error);
      throw error;
    }
  },

  async getLegalDocumentTitles(): Promise<{ title: string; areas: string[] }[]> {
    const supabase = await getLegalClient();
    if (!supabase) return [];

    let allData: any[] = [];
    let page = 0;
    const pageSize = 1000;
    let hasMore = true;

    while (hasMore) {
      const { data, error } = await supabase
        .from('legal_documents')
        .select('metadata')
        .range(page * pageSize, (page + 1) * pageSize - 1);

      if (error) {
        console.error('Error fetching legal document titles from Supabase:', error);
        break;
      }

      if (data && data.length > 0) {
        allData = [...allData, ...data];
        if (data.length < pageSize) {
          hasMore = false;
        } else {
          page++;
        }
      } else {
        hasMore = false;
      }
    }

    // Agrega t\u00edtulo -> \u00e1reas (um mesmo t\u00edtulo pode ter chunks com \u00e1reas levemente
    // diferentes marcadas; a \u00e1rea do documento \u00e9 a UNI\u00c3O de todas). Preservar a \u00e1rea
    // aqui \u00e9 o que permite ao chamador restringir a busca por t\u00edtulo \u00e0 \u00e1rea de atua\u00e7\u00e3o
    // da persona \u2014 sem isso, qualquer t\u00edtulo da base inteira (de qualquer \u00e1rea) podia
    // ser puxado por coincid\u00eancia de palavra, mesmo sendo de uma \u00e1rea totalmente
    // diferente da persona (ex.: jurisprud\u00eancia TRABALHISTA entrando num caso 100%
    // previdenci\u00e1rio do Dr. Michel).
    const titleAreas = new Map<string, Set<string>>();
    allData.forEach(item => {
      const metadata = item.metadata as any;
      const title = metadata?.title ? String(metadata.title) : null;
      if (!title) return;
      const areas: string[] = Array.isArray(metadata?.areas) ? metadata.areas : [];
      if (!titleAreas.has(title)) titleAreas.set(title, new Set());
      areas.forEach((a: string) => titleAreas.get(title)!.add(a));
    });

    return Array.from(titleAreas.entries())
      .map(([title, areas]) => ({ title, areas: Array.from(areas) }))
      .sort((a, b) => a.title.localeCompare(b.title));
  },

  filterLawTitles(allLawTitlesInput: { title: string; areas: string[] }[], queryText: string, personaAreas?: string[]): string[] {
    // Restringe o universo de t\u00edtulos candidatos \u00e0(s) \u00e1rea(s) de atua\u00e7\u00e3o da persona ANTES de
    // qualquer casamento por palavra-chave. T\u00edtulo sem \u00e1rea marcada (areas.length === 0) passa
    // \u2014 trata-se de metadado incompleto, n\u00e3o de "fora da \u00e1rea". Esta \u00e9 a defesa estrutural
    // contra vazamento entre \u00e1reas (ex.: t\u00edtulo TRABALHISTA entrando num caso previdenci\u00e1rio
    // do Dr. Michel s\u00f3 por coincid\u00eancia de palavra em algum trecho longo do hist\u00f3rico).
    const areaFilterSet = personaAreas && personaAreas.length > 0 ? new Set(personaAreas) : null;
    const allLawTitles: string[] = (areaFilterSet
      ? allLawTitlesInput.filter(t => t.areas.length === 0 || t.areas.some(a => areaFilterSet.has(a)))
      : allLawTitlesInput
    ).map(t => t.title);

    const normQuery = queryText.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");

    // 1. Conceitos Semânticos e Leis Principais Mapeadas
    const matchedByConcept = new Set<string>();

    // Conceito: Civil / Sucessões / Família / Alvará
    const civilKeywords = ['alvara', 'sucess', 'herde', 'heranc', 'partilha', 'inventar', 'bens', 'filho', 'neto', 'avo', 'pai', 'mae', 'obito', 'morte', 'falec', 'represent', 'pre-mort', 'divorcio', 'casamento', 'uniao estavel', 'parentesco', 'morte', 'de cujus', 'legitima', 'quinhão', 'cota-parte', 'banco', 'saldo', 'poupança', 'levantamento', 'alvará judicial'];
    if (civilKeywords.some(kw => normQuery.includes(kw))) {
      // Buscar títulos que correspondem a Código Civil, CPC, Lei 6858
      allLawTitles.forEach(t => {
        const nt = t.toLowerCase();
        if (nt.includes('codigo civil') || nt.includes('codigo de processo civil') || nt.includes('6.858') || nt.includes('85.845') || nt.includes('decreto 85')) {
          matchedByConcept.add(t);
        }
      });
    }

    // Conceito: Previdenciário / Benefícios / INSS
    const prevKeywords = ['aposentador', 'inss', 'previdenc', 'pensao', 'beneficio', 'loas', 'bpc', 'miserabilidad', 'renda', 'deficiente', 'idoso', 'carencia', 'tempo de contribuicao', 'cnis', 'segurado', 'auxilio', 'doenca', 'pericia', 'incapacidade', 'pensionista', 'rpps', 'der', 'dcb', 'concessão'];
    if (prevKeywords.some(kw => normQuery.includes(kw))) {
      allLawTitles.forEach(t => {
        const nt = t.toLowerCase();
        // ATENÇÃO: 'sumula' e 'tema' foram REMOVIDOS deste despejo conceitual.
        // Antes, qualquer caso previdenciário arrastava TODAS as ~24 súmulas/temas da
        // base como "título exato" (relevância máxima), poluindo o relatório com súmulas
        // inaplicáveis (75, 88, 89, 48, Tema 979 etc.) e afogando o núcleo (Arts. 42/59,
        // Súmula 47). As súmulas/temas PERTINENTES já entram por dois caminhos corretos:
        //   (1) o curador determinístico /api/rag/plan, que seleciona por tese; e
        //   (2) o "Filtro Geral inteligente" abaixo, que casa súmula/tema por número
        //       quando o advogado a menciona explicitamente na query.
        // Aqui ficam apenas as LEIS/DECRETOS/INs base do RGPS/assistencial.
        if (nt.includes('8.213') || nt.includes('3.048') || nt.includes('8.742') || nt.includes('8.212') || nt.includes('instrucao normativa') || nt.includes('pres/inss')) {
          matchedByConcept.add(t);
        }
      });
    }

    // Conceito: Trabalhista / CLT
    const cltKeywords = ['trabalh', 'empregad', 'clt', 'demiss', 'justa causa', 'rescis', 'salario', 'hora extra', 'seguro-desemprego', 'aviso previo', 'fgts', 'carteira de trabalho', 'ctps', 'vinculo', 'adicional', 'maternidade', 'ferias', 'convenção coletiva'];
    if (cltKeywords.some(kw => normQuery.includes(kw))) {
      allLawTitles.forEach(t => {
        const nt = t.toLowerCase();
        if (nt.includes('consolidacao') || nt.includes('c.l.t') || nt.includes('8.036') || nt.includes('fgts') || nt.includes('constituição') || nt.includes('decreto-lei nº 5.452')) {
          matchedByConcept.add(t);
        }
      });
    }

    // Conceito: Consumidor / Bancos
    const consKeywords = ['consumidor', 'cdc', 'banc', 'tarifa', 'fraude', 'empréstimo', 'bloqueio', 'danos morais', 'vício', 'compra', 'serviço', 'fornecedor', 'súmula 297', 'súmula 479', 'responsabilidade objetiva'];
    if (consKeywords.some(kw => normQuery.includes(kw))) {
      allLawTitles.forEach(t => {
        const nt = t.toLowerCase();
        if (nt.includes('defesa do consumidor') || nt.includes('c.d.c') || nt.includes('297') || nt.includes('479')) {
          matchedByConcept.add(t);
        }
      });
    }

    // 2. Filtro Geral inteligente para correspondências específicas
    const matchedByGeneral = allLawTitles.filter((title) => {
      const normTitle = title.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");

      // 1. Inclusão direta do título
      if (normQuery.includes(normTitle)) return true;

      // 2. Correspondência por números de lei/súmula/tema/decreto/IN
      const cleanQuery = normQuery.replace(/[.\-\/\s]/g, '');
      const rawNumberTokens = title.match(/\d+(?:[.\-\/]\d+)*/g) || [];
      const numberVariants = new Set<string>();
      for (const token of rawNumberTokens) {
        numberVariants.add(token.replace(/[.\-\/]/g, '')); // token cheio sem separadores
        const segments = token.split('/');
        segments.forEach((part) => {
          const clean = part.replace(/[.\-]/g, '');
          const looksLikeYear = /^(19|20)\d{2}$/.test(clean);
          if (clean.length >= 2 && (!looksLikeYear || segments.length === 1)) {
            numberVariants.add(clean);
          }
        });
      }
      for (const variant of numberVariants) {
        if (variant.length >= 2 && cleanQuery.includes(variant)) {
          return true;
        }
      }

      // 3. Correspondência inteligente por coocorrência (ex: "Súmula 75 TNU")
      const titleLabelMatch = normTitle.match(/(sumula|decreto|lei|tema|instrucao|inss|tnu|stj|stf|ec)/gi) || [];
      const numbersInTitle = normTitle.match(/\b\d+\b/g) || [];
      if (numbersInTitle.length > 0) {
        const matchedNumbers = numbersInTitle.filter(num => {
          const looksLikeYear = /^(19|20)\d{2}$/.test(num);
          return (num.length >= 2 || numbersInTitle.length === 1) && !looksLikeYear;
        });
        if (matchedNumbers.length > 0) {
          const allNumbersInQuery = matchedNumbers.every(num => normQuery.includes(num));
          const hasIndicator = titleLabelMatch.length === 0 || titleLabelMatch.some(label => {
            const normLabel = label.toLowerCase();
            if (normLabel === 'instrucao' && (normQuery.includes('in') || normQuery.includes('instrucao'))) return true;
            return normQuery.includes(normLabel);
          });
          if (allNumbersInQuery && hasIndicator) {
            return true;
          }
         }
       }

       // 4. Correspondência por palavras-chave principais do título (ex: "Transportes", "Consumidor")
       // Ignora rótulos genéricos de categoria — aparecem em dezenas de títulos da MESMA
       // área e não distinguem nada. Sem isso, qualquer caso previdenciário "puxava" toda
       // jurisprudência previdenciária da base só por compartilhar a palavra "previdenciário"
       // ou "jurisprudência" com o título, gerando falsos positivos (ex.: jurisprudência de
       // "Adicional Sexta Parte" entrando num caso de BPC/LOAS) e uma rajada de buscas
       // paralelas desnecessárias que estourava limite de conexões do Supabase.
       const genericTitleLabels = new Set([
         'jurisprudencia', 'sumula', 'sumulas', 'tema', 'temas', 'acordao', 'acordaos',
         'previdenciario', 'previdenciaria', 'trabalhista', 'administrativo', 'administrativa',
         'consumidor', 'assistencial', 'beneficio', 'beneficios', 'concessao', 'restabelecimento',
         'social', 'federal', 'direito', 'processual', 'geral', 'especial', 'civel'
       ]);
       const keywords = normTitle.split(/[^a-z0-9]/).filter(w => w.length >= 5 && !genericTitleLabels.has(w));
       for (const kw of keywords) {
         if (normQuery.includes(kw)) {
           return true;
         }
       }

       return false;
    });

    // Combinar ambas as estratégias sem duplicatas — matchedByGeneral PRIMEIRO: são casamentos
    // específicos (título citado, número de lei/súmula/tema, palavra distintiva do próprio
    // título), enquanto matchedByConcept é uma rede ampla que entra quase sempre que a pergunta
    // é previdenciária (ou trabalhista, cível...). A ORDEM deste array vira a ordem de busca em
    // searchByTitles() e, por sua vez, a ordem no ragContext — se as leis-base genéricas vierem
    // primeiro, elas competem pelo orçamento de caracteres com a jurisprudência específica que
    // o advogado pediu (visto: leis-base do RGPS voltavam, mas a súmula/jurisprudência
    // especificamente citada na pergunta ficava de fora do corte). Matches específicos primeiro.
    const finalTitles = new Set<string>([...matchedByGeneral, ...matchedByConcept]);
    return [...finalTitles];
  },

  // Supabase Storage
  async uploadFile(bucket: string, path: string, file: File | Blob | string): Promise<string | null> {
    const supabase = getSupabase();
    if (!supabase) return null;

    // Se for base64 (Data URL), converte para Blob de forma robusta
    let fileBody: File | Blob | string = file;
    let contentType: string | undefined = undefined;

    if (typeof file === 'string' && file.startsWith('data:')) {
      try {
        const parts = file.split(',');
        const mime = parts[0].match(/:(.*?);/)?.[1];
        const bstr = atob(parts[1]);
        let n = bstr.length;
        const u8arr = new Uint8Array(n);
        while (n--) {
          u8arr[n] = bstr.charCodeAt(n);
        }
        fileBody = new Blob([u8arr], { type: mime });
        contentType = mime;
      } catch (e) {
        console.error('Erro ao converter base64 para Blob, tentando fetch...', e);
        const response = await fetch(file);
        fileBody = await response.blob();
        contentType = fileBody.type;
      }
    } else if (file instanceof File || file instanceof Blob) {
      contentType = file.type;
    }

    const { data, error } = await supabase.storage
      .from(bucket)
      .upload(path, fileBody, {
        upsert: true,
        contentType: contentType
      });

    if (error) {
      // Se o erro for que o bucket não existe, tenta criar (pode falhar se não for admin)
      if (
        error.message.includes('bucket not found') || 
        error.message.includes('does not exist') || 
        error.message.includes('The resource was not found') ||
        error.message.includes('not found') ||
        error.message.includes('Bucket') ||
        error.statusCode === '404' ||
        error.status === 404
      ) {
        console.log(`Bucket ${bucket} não encontrado, tentando criar...`);
        try {
          const { error: createError } = await supabase.storage.createBucket(bucket, { public: !['client-documents','ged-auditoria'].includes(bucket) });
          if (createError) {
            console.error('Erro ao criar bucket:', createError);
            throw new Error(`O bucket "${bucket}" não existe e não pôde ser criado automaticamente. Por favor, crie-o manualmente no console do Supabase.`);
          }
          // Tenta o upload novamente
          return this.uploadFile(bucket, path, file);
        } catch (e: any) {
          throw new Error(`Erro ao acessar o armazenamento: ${e.message}`);
        }
      }
      console.error('Erro ao fazer upload para Storage:', error);
      throw error;
    }

    // Retorna a URL pública
    const { data: { publicUrl } } = supabase.storage.from(bucket).getPublicUrl(path);
    return publicUrl;
  },

  // ====================================================================
  // BUCKETS PRIVADOS (Etapa 3 do plano de segurança)
  // As URLs públicas continuam GRAVADAS no banco como identificador
  // estável (codificam bucket + caminho). Na hora de USAR (baixar,
  // exibir, enviar ao backend), este resolvedor converte a URL antiga
  // em uma URL ASSINADA temporária (1h) para buckets privados.
  // FAIL-OPEN: qualquer erro devolve a URL original — com os buckets
  // ainda públicos, nada muda; depois de privados, só URLs assinadas
  // funcionam e o resolvedor é o caminho oficial.
  // ====================================================================
  PRIVATE_BUCKETS: ['client-documents', 'ged-auditoria'] as string[],

  async resolveStorageUrl(url: string | null | undefined, expiresInSeconds: number = 3600): Promise<string> {
    if (!url || typeof url !== 'string' || !url.startsWith('http')) return url || '';
    const supabase = getSupabase();
    if (!supabase) return url;
    try {
      // Formato: {SUPABASE_URL}/storage/v1/object/public/{bucket}/{path}
      const marker = '/storage/v1/object/public/';
      const idx = url.indexOf(marker);
      if (idx === -1) return url; // não é URL de storage público — devolve como está
      const rest = url.substring(idx + marker.length);
      const slash = rest.indexOf('/');
      if (slash === -1) return url;
      const bucket = rest.substring(0, slash);
      // Caminho pode conter querystring — remover
      const path = decodeURIComponent(rest.substring(slash + 1).split('?')[0]);
      if (!this.PRIVATE_BUCKETS.includes(bucket)) return url; // bucket público de verdade (logos/marketing)
      const { data, error } = await supabase.storage.from(bucket).createSignedUrl(path, expiresInSeconds);
      if (error || !data?.signedUrl) {
        console.warn('[Storage] Falha ao assinar URL, usando original:', error?.message);
        
        // Se a assinatura falhou porque o bucket não existe, exibe alerta amigável
        if (error?.message?.includes('bucket') || error?.message?.includes('not found')) {
            console.error(`O bucket privado '${bucket}' não pôde assinar a URL. Certifique-se que o bucket foi criado.`);
        }
        
        return url;
      }
      return data.signedUrl;
    } catch (e) {
      console.warn('[Storage] Erro no resolvedor de URL assinada, usando original:', e);
      return url;
    }
  }
};
