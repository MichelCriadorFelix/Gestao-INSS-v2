// Orientação de PERÍCIA para a APOSENTADORIA DA PESSOA COM DEFICIÊNCIA (LC 142/2013) — Agenda → evento de perícia → "Configurações da
// Perícia (WhatsApp)". Não é incapacidade (a pessoa pode trabalhar) nem BPC/LOAS (não depende de renda): a avaliação é BIOPSICOSSOCIAL
// (médica + funcional) e define se há deficiência de LONGO PRAZO, o GRAU (leve, moderado ou grave) e DESDE QUANDO — o grau e o período
// definem o tempo de contribuição exigido. Por isso o texto pede a história completa da deficiência, exemplos reais do dia a dia (por
// atividade) e a verdade sobre o trabalho, e NÃO manda esconder melhora nem dizer que não consegue trabalhar.

export const PERICIA_PCD_DOCS =
  `Organize assim, nessa ordem:\n` +
  `1️⃣ Laudo médico atual com o CID e a *data de início da deficiência* (desde quando ela existe) — *esse vem primeiro*\n` +
  `2️⃣ Laudos e relatórios antigos que mostrem a *evolução* da deficiência ao longo dos anos (do mais antigo ao mais recente)\n` +
  `3️⃣ Exames, testes e avaliações específicas (imagem, audiometria, avaliações de equipe multiprofissional etc.)\n` +
  `4️⃣ Documentos que mostrem *barreiras e adaptações*: órtese, prótese ou cadeira, medicações em uso, readaptação no trabalho, histórico escolar com apoio (se houver)\n` +
  `5️⃣ CTPS, CNIS e carnês, se tiver (para conferir o tempo de contribuição)\n` +
  `6️⃣ RG e CPF originais`;

export function periciaPcdRespostas(o: { pronoun: string; pronoun3: string; perito: string }): string {
  return (
    `✅ Conte a *história completa da deficiência*: quando surgiu, como evoluiu, se piorou com o tempo e há quanto tempo ${o.pronoun} convive com ela (o impedimento precisa ser de *longo prazo*, de mais de 2 anos).\n` +
    `✅ Explique o *dia a dia, atividade por atividade*, dizendo com clareza se faz *sozinho(a)*, *com dificuldade*, *com ajuda* ou *não consegue*: se locomover, subir escada, usar transporte, se vestir, tomar banho, se alimentar, cozinhar, cuidar da casa, lidar com dinheiro e celular, se comunicar, estudar, trabalhar e se relacionar com as pessoas.\n` +
    `✅ Dê *exemplos reais* — por exemplo: "para subir escada preciso me apoiar no corrimão e parar duas vezes", "esqueço de tomar o remédio se ninguém lembrar".\n` +
    `✅ Conte as *barreiras* que enfrenta (transporte, rua, trabalho, escola, atendimento) e o que a deficiência impede de fazer *em igualdade com as outras pessoas*.\n` +
    `⚠️ *Se trabalha ou já trabalhou:* diga a verdade e explique as adaptações e dificuldades (ajuda de colegas, mudança de função, pausas, faltas). Quem tem deficiência pode trabalhar — esta aposentadoria *não exige incapacidade*; o que se avalia é a deficiência e o seu *grau*.\n` +
    `❌ *Não minimize* ("dou um jeito", "me viro") sem explicar o que isso significa na prática, e *não exagere nem invente*: a avaliação confronta o que ${o.pronoun} diz com os exames e com o que o ${o.perito} observa.\n` +
    `⚠️ *Se perguntar o que faz em casa:* fale do que faz sozinho(a), do que faz com ajuda e do que não consegue fazer ${o.pronoun3}.`
  );
}

export function periciaPcdPostura(o: { isFem: boolean; perito: string }): string {
  return (
    `${o.isFem ? 'Seja respeitosa e calma' : 'Seja respeitoso e calmo'}. A avaliação é *biopsicossocial* e pode ter duas partes (médica e funcional/social, às vezes em dias diferentes). ` +
    `Responda com calma, com exemplos, e deixe o acompanhante complementar. Se sentir dor ou dificuldade durante o exame, diga ao ${o.perito} na hora — sem forçar e sem exagerar.`
  );
}

export function periciaPcdFoco(o: { pronoun: string }): string {
  return (
    `\n\n🎯 *FOCO DO BENEFÍCIO (Aposentadoria da Pessoa com Deficiência):* Aqui não se discute se ${o.pronoun} consegue ou não trabalhar. ` +
    `O que a avaliação define é se existe *deficiência de longo prazo*, qual o *grau* (leve, moderado ou grave) e *desde quando* — porque o grau e o período definem o *tempo de contribuição* necessário. ` +
    `Por isso é essencial contar a história completa da deficiência e a real necessidade de ajuda no dia a dia.`
  );
}
