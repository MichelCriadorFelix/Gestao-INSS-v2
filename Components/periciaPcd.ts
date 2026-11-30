// Orientação de PERÍCIA para a APOSENTADORIA DA PESSOA COM DEFICIÊNCIA (LC 142/2013) — Agenda → evento de perícia → "Configurações da
// Perícia (WhatsApp)". Não é incapacidade (a pessoa pode trabalhar) nem BPC/LOAS (não depende de renda): a avaliação é BIOPSICOSSOCIAL
// (médica + funcional) e define se há deficiência de LONGO PRAZO, o GRAU (leve, moderado ou grave) e DESDE QUANDO — o grau e o período
// definem o tempo de contribuição exigido. Por isso o texto pede a história completa da deficiência, exemplos reais do dia a dia (por
// atividade) e a verdade sobre o trabalho, e NÃO manda esconder melhora nem dizer que não consegue trabalhar.
// As atividades e exemplos acompanham o TIPO DE CONDIÇÃO escolhido (membros superiores ≠ pernas ≠ visão...).

export const PERICIA_PCD_DOCS =
  `Organize assim, nessa ordem:\n` +
  `1️⃣ Laudo médico atual com o CID e a *data de início da deficiência* (desde quando ela existe) — *esse vem primeiro*\n` +
  `2️⃣ Laudos e relatórios antigos que mostrem a *evolução* da deficiência ao longo dos anos (do mais antigo ao mais recente)\n` +
  `3️⃣ Exames, testes e avaliações específicas (imagem, eletroneuromiografia, audiometria, avaliações de equipe multiprofissional etc.)\n` +
  `4️⃣ Documentos que mostrem *barreiras e adaptações*: órtese, prótese ou cadeira, medicações em uso, readaptação no trabalho, histórico escolar com apoio (se houver)\n` +
  `5️⃣ CTPS, CNIS e carnês, se tiver (para conferir o tempo de contribuição)\n` +
  `6️⃣ RG e CPF originais`;

interface CondicaoPcd { atividades: string; exemplos: string; extra?: string; }

const CONDICOES_PCD: Record<string, CondicaoPcd> = {
  membros_superiores: {
    atividades: 'segurar objetos (copo, panela, sacola), abotoar a roupa e fechar zíper, escrever, usar o celular e o teclado, torcer roupa, abrir tampas e potes, pentear o cabelo, levantar o braço, tomar banho, cozinhar, cuidar da casa, pegar peso e trabalhar',
    exemplos: '"não consigo torcer uma roupa nem abrir um pote sem ajuda", "deixo cair o copo por falta de força na mão", "preciso de ajuda para abotoar a roupa e prender o cabelo"',
    extra: `✅ Descreva os sintomas como eles são: *formigamento e dormência* nas mãos, *perda de força* (deixar cair objetos), dor que irradia para o antebraço ou ombro, e se piora à noite ou com movimentos repetitivos. Diga *qual é a mão dominante* e qual lado é o mais afetado.\n` +
      `⚠️ Informe se já fez *cirurgia*, fisioterapia ou infiltração e se os sintomas *persistiram ou voltaram* depois. Leve os exames (eletroneuromiografia, ultrassom, ressonância) e informe se usa tala ou órtese e quais medicações toma.`,
  },
  ortopedica: {
    atividades: 'se locomover, subir escada, ficar em pé ou sentado por muito tempo, agachar, usar transporte, pegar peso, se vestir, tomar banho, cozinhar, cuidar da casa e trabalhar',
    exemplos: '"para subir escada preciso me apoiar no corrimão e parar duas vezes", "não consigo ficar em pé por mais de 10 minutos sem muita dor"',
  },
  cardiologica: {
    atividades: 'andar, subir escada, carregar peso, tomar banho, cozinhar, cuidar da casa, dormir deitado(a) e trabalhar',
    exemplos: '"se eu andar até o portão sinto falta de ar e preciso parar e sentar", "varrer a casa me deixa exausto(a)"',
  },
  oncologica: {
    atividades: 'se alimentar, se locomover, tomar banho, cozinhar, cuidar da casa, ir a locais com muita gente, usar transporte e trabalhar nos dias de tratamento e depois deles',
    exemplos: '"nos dias depois da quimioterapia fico de cama, sem forças para nenhuma tarefa", "não posso pegar ônibus lotado por causa da imunidade baixa"',
  },
  epilepsia: {
    atividades: 'ficar sozinho(a) em casa, cozinhar, tomar banho, usar escada, sair na rua, usar transporte, dirigir e trabalhar com máquinas ou em altura',
    exemplos: '"não posso ficar sozinho(a) no banho por causa do risco de uma crise", "depois da crise fico confuso(a) e preciso dormir por horas"',
    extra: `✅ Relate a *frequência real das crises*, se há aviso antes, se perde a consciência ou se machuca, os efeitos da medicação (sonolência, lentidão) e o estado *depois* da crise.`,
  },
  visual: {
    atividades: 'ler (mesmo com óculos ou lupa), reconhecer rostos, enxergar degraus e obstáculos, atravessar a rua, usar transporte, usar o celular, cozinhar, cuidar da casa e trabalhar',
    exemplos: '"só ando em casa porque já decorei onde fica cada coisa", "não consigo ler uma conta ou bula sem ajuda"',
  },
  outra: {
    atividades: 'se locomover, usar transporte, se vestir, tomar banho, se alimentar, cozinhar, cuidar da casa, lidar com dinheiro e celular, se comunicar, estudar, trabalhar e se relacionar com as pessoas',
    exemplos: '"preciso de ajuda para ... e não consigo ... sozinho(a)" (use as atividades que realmente são difíceis para você)',
  },
};

export function periciaPcdRespostas(o: { pronoun: string; pronoun3: string; perito: string; diseaseType?: string }): string {
  const c = CONDICOES_PCD[o.diseaseType || 'outra'] || CONDICOES_PCD.outra;
  return (
    `✅ Conte a *história completa da deficiência*: quando surgiu, como evoluiu, se piorou com o tempo e há quanto tempo ${o.pronoun} convive com ela (o impedimento precisa ser de *longo prazo*, de mais de 2 anos).\n` +
    `✅ Explique o *dia a dia, atividade por atividade*, dizendo com clareza se faz *sozinho(a)*, *com dificuldade*, *com ajuda* ou *não consegue*: ${c.atividades}.\n` +
    `✅ Dê *exemplos reais* — por exemplo: ${c.exemplos}.\n` +
    (c.extra ? `${c.extra}\n` : '') +
    `✅ Conte as *barreiras* que enfrenta (transporte, rua, trabalho, escola, atendimento) e o que a deficiência impede de fazer *em igualdade com as outras pessoas*.\n` +
    `⚠️ *Se trabalha ou já trabalhou:* diga a verdade e explique as adaptações e dificuldades (ajuda de colegas, mudança de função, pausas, faltas). Quem tem deficiência pode trabalhar — esta aposentadoria *não exige incapacidade*; o que se avalia é a deficiência e o seu *grau*.\n` +
    `❌ *Não minimize* ("dou um jeito", "me viro") sem explicar o que isso significa na prática, e *não exagere nem invente*: a avaliação confronta o que ${o.pronoun} diz com os exames e com o que o ${o.perito} observa.\n` +
    `⚠️ *Se perguntar o que faz em casa:* fale do que faz sozinho(a), do que faz com ajuda e do que não consegue fazer ${o.pronoun3}.`
  );
}

export function periciaPcdPostura(o: { isFem: boolean; perito: string; diseaseType?: string }): string {
  const mao = o.diseaseType === 'membros_superiores'
    ? ` Se sentir formigamento, dormência ou perder a força ao segurar a caneta ou nas manobras que o ${o.perito} pedir, diga na hora e demonstre naturalmente.`
    : '';
  return (
    `${o.isFem ? 'Seja respeitosa e calma' : 'Seja respeitoso e calmo'}. A avaliação é *biopsicossocial* e pode ter duas partes (médica e funcional/social, às vezes em dias diferentes). ` +
    `Responda com calma, com exemplos, e deixe o acompanhante complementar. Se sentir dor ou dificuldade durante o exame, diga ao ${o.perito} na hora — sem forçar e sem exagerar.${mao}`
  );
}

export function periciaPcdFoco(o: { pronoun: string }): string {
  return (
    `\n\n🎯 *FOCO DO BENEFÍCIO (Aposentadoria da Pessoa com Deficiência):* Aqui não se discute se ${o.pronoun} consegue ou não trabalhar. ` +
    `O que a avaliação define é se existe *deficiência de longo prazo*, qual o *grau* (leve, moderado ou grave) e *desde quando* — porque o grau e o período definem o *tempo de contribuição* necessário. ` +
    `Por isso é essencial contar a história completa da deficiência e a real necessidade de ajuda no dia a dia.`
  );
}
