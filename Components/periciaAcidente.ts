// Orientação de PERÍCIA para o AUXÍLIO-ACIDENTE (Agenda → evento de perícia → "Configurações da Perícia (WhatsApp)").
// Diferente da incapacidade: aqui NÃO se prova incapacidade total, e sim a SEQUELA PERMANENTE deixada pelo acidente e a REDUÇÃO da
// capacidade para o trabalho habitual (Lei 8.213/91, art. 86) — o benefício é devido mesmo a quem continua trabalhando. Por isso o
// texto pede o "antes e depois", a verdade sobre o retorno ao trabalho e a consolidação das lesões, e NÃO manda esconder melhoras.

export const PERICIA_ACIDENTE_DOCS =
  `Organize assim, nessa ordem:\n` +
  `1️⃣ Laudo médico atual com o CID e a descrição da *sequela* (o que ficou depois do acidente) — *esse vem primeiro*\n` +
  `2️⃣ Documentos do acidente: CAT (se houver), boletim de ocorrência ou qualquer registro de como e quando aconteceu\n` +
  `3️⃣ Atendimento e tratamento: alta hospitalar, prontuário, relatório de cirurgia, fisioterapia\n` +
  `4️⃣ Exames de imagem (raio-X, ressonância, tomografia), do mais antigo ao mais recente\n` +
  `5️⃣ Receitas médicas atualizadas\n` +
  `6️⃣ RG e CPF originais`;

export function periciaAcidenteRespostas(o: { pronoun: string; pronoun3: string }): string {
  return (
    `✅ Conte com clareza *como, quando e onde o acidente aconteceu* (data, local, o que houve) e quais foram as lesões.\n` +
    `✅ Explique o *tratamento*: atendimento, internação, cirurgias, fisioterapia, órtese ou imobilização — e *quando o médico disse que as lesões estabilizaram* (consolidação).\n` +
    `✅ Descreva a *sequela que ficou*: dor, perda de movimento, de força ou de sensibilidade, deformidade, cicatriz, uso de apoio — e *o que mudou* em comparação com antes do acidente.\n` +
    `❌ *Não minimize* a sequela, mas também *não invente nem exagere*: o perito examina o corpo e compara com os exames. A verdade bem explicada é o que protege o seu benefício.\n` +
    `⚠️ *Se já voltou a trabalhar (ou trabalha hoje):* diga a verdade e explique com que dificuldade — o que deixou de fazer, o que faz mais devagar ou com dor, o que precisa de ajuda. O auxílio-acidente é devido mesmo a quem continua trabalhando, desde que a sequela tenha *reduzido a capacidade* para a atividade habitual.\n` +
    `⚠️ *Se perguntar o que faz em casa:* fale do que ${o.pronoun} faz com mais esforço ou dor, ou do que não faz mais ${o.pronoun3} depois do acidente.`
  );
}

export function periciaAcidentePostura(o: { isFem: boolean; perito: string }): string {
  return (
    `${o.isFem ? 'Seja respeitosa e calma' : 'Seja respeitoso e calmo'}. Mostre naturalmente a limitação nos movimentos que o ${o.perito} pedir (levantar o braço, agachar, caminhar, segurar peso...). ` +
    `Se sentir dor, diga na hora — sem forçar e sem exagerar. Leve o exame de imagem mais recente e, se usa, a órtese ou o apoio.`
  );
}

export function periciaAcidenteFoco(o: { isFem: boolean; pronoun: string }): string {
  return (
    `\n\n🎯 *FOCO DO BENEFÍCIO (Auxílio-Acidente):* O objetivo aqui é provar a *sequela permanente* deixada pelo acidente e que ela *reduziu a sua capacidade para o trabalho que ${o.isFem ? 'a senhora' : 'o senhor'} fazia* — mesmo que ainda consiga trabalhar. ` +
    `O perito precisa entender o *antes e o depois* do acidente: o que ${o.pronoun} fazia sem dificuldade e hoje não faz, ou só faz com mais esforço, dor ou lentidão.`
  );
}
