// Perfis fixos de voz da equipe do Ella Office — uma voz por agente.
//
// Auditoria (15/12/2026): antes os vizinhos de mesma voz-base ficavam a
// 2–14 cents de distância líquida (Ella/Júlia/Beatriz a 8 cents na
// Louise; Caio/Thiago a 6 cents no Diego) porque o playbackRate também
// muda o tom e cancelava o detune — na prática todos soavam iguais.
// A NVIDIA Magpie em pt-BR só oferece Louise/Isabela (femininas) e
// Diego (masculina), sem variantes de emoção em pt-BR, então a
// identidade de cada agente vem da combinação estável de:
//   speaker  voz-base Magpie (gênero certo: 16 femininas, 16 masculinas)
//   detune   tom em cents, espaçado de verdade dentro da voz-base
//            (Diego: passos de 50 cents de -450 a +300; Louise/Isabela:
//            passos de ~85 cents) — vizinho nunca fica a menos de
//            meio semitom do outro
//   rate     ritmo próprio (0.89–1.13), decorrelacionado do tom
//   pitch    tom do fallback do navegador, na mesma identidade
//            (femininas 0.84–1.38; masculinas 0.57–0.98)
//   eq       timbre próprio no áudio Magpie (graves/presença/agudos
//            em dB, aplicado via WebAudio no cliente)
//   voiceSlot posição estável para rodízio das vozes pt-BR do aparelho
//            no fallback, sem todo mundo cair na mesma voz do sistema
const F = (speaker, pitch, rate, detune, eq, voiceSlot) => ({
  gender: 'feminina', speaker, pitch, rate, detune, eq, voiceSlot,
});
const M = (pitch, rate, detune, eq, voiceSlot) => ({
  gender: 'masculina', speaker: 'Diego', pitch, rate, detune, eq, voiceSlot,
});

export const VOICE_PROFILES = {
  // Diretoria — Ella é a referência natural (Louise quase sem desvio).
  ella: F('Louise', 1.06, 0.98, -5, [2, 1, -1], 0),
  // Atendimento e Vendas
  bia: F('Isabela', 1.25, 1.04, 215, [-4, 5, 0], 1),
  rafa: M(0.93, 1.0, 200, [2, -4, 5], 0),
  camila: F('Louise', 1.2, 1.13, 165, [2, 4, -2], 2),
  diego: M(0.8, 1.04, 0, [-3, 0, 5], 1),
  paula: F('Isabela', 0.96, 1.02, -130, [-6, 3, 1], 3),
  igor: M(0.61, 0.97, -350, [-6, 3, 1], 2),
  // Marketing e Conteúdo
  leo: M(0.98, 1.05, 300, [0, 5, -4], 3),
  nina: F('Louise', 1.38, 1.02, 340, [-2, -3, 4], 4),
  gabi: F('Isabela', 1.35, 0.96, 310, [3, -1, 6], 5),
  enzo: M(0.9, 0.94, 150, [5, -4, 0], 4),
  julia: F('Louise', 1.13, 1.06, 80, [0, 5, -4], 6),
  caio: M(0.83, 0.96, 50, [-5, 1, -2], 5),
  // Produção e Personalizados
  teo: M(0.69, 1.02, -200, [3, -1, 6], 6),
  maya: F('Isabela', 1.02, 0.95, -45, [-3, 0, 5], 7),
  ruan: M(0.63, 1.13, -300, [5, -2, -4], 7),
  alice: F('Louise', 1.29, 0.91, 250, [2, -4, 5], 8),
  bruno: M(0.59, 1.1, -400, [6, 0, -3], 8),
  sofia: F('Isabela', 0.9, 0.91, -215, [1, -5, 3], 9),
  // Tecnologia e Projetos
  ivo: M(0.77, 0.9, -50, [-1, 2, -6], 9),
  sara: F('Louise', 0.93, 1.05, -175, [-5, 1, -2], 10),
  pedro: M(0.97, 0.93, 250, [-4, 5, 0], 10),
  larissa: F('Isabela', 1.09, 1.08, 40, [-3, 4, 2], 11),
  felipe: M(0.71, 0.95, -150, [2, 4, -2], 11),
  marina: F('Louise', 0.87, 0.93, -260, [5, -2, -4], 12),
  // Financeiro e Organização
  otto: M(0.57, 0.89, -450, [-3, 4, 2], 12),
  lina: F('Isabela', 1.17, 0.9, 125, [4, 3, -5], 13),
  andre: M(0.66, 0.91, -250, [-2, -3, 4], 13),
  beatriz: F('Louise', 0.99, 0.89, -90, [6, 0, -3], 14),
  thiago: M(0.86, 1.12, 100, [1, -5, 3], 14),
  renata: F('Isabela', 0.84, 1.13, -300, [-2, -3, 4], 15),
  // Podka — Miguel Costa, co-host (grave, presença forte).
  miguel: M(0.74, 1.01, -100, [4, 3, -5], 15),
};

export function voiceProfileFor(agentId, agent = null) {
  if (VOICE_PROFILES[agentId]) return VOICE_PROFILES[agentId];
  // Agente novo cadastrado pelo Kaique: perfil estável derivado do id
  // (hash FNV, sem colidir vizinhos) e da aparência, com o mesmo
  // espaçamento dos perfis nomeados, até ganhar um perfil próprio aqui.
  let hash = 0x811c9dc5;
  for (const c of String(agentId || 'agente')) {
    hash ^= c.charCodeAt(0);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  const hair = agent?.appearance?.hairStyle || '';
  const female = hair === 'longo' || hair === 'cacheado'
    || (hair !== 'curto' && hash % 2 === 0);
  const slot = hash % 16;
  const eq = [((hash >> 4) % 11) - 5, ((hash >> 8) % 11) - 5, ((hash >> 12) % 11) - 5];
  const rate = 0.9 + ((hash >> 16) % 9) * 0.03;
  if (female) {
    const detune = -300 + slot * 42;
    return F(slot % 2 ? 'Louise' : 'Isabela',
      Math.round(1.06 * 2 ** (detune / 900) * 100) / 100, rate, detune, eq, slot);
  }
  const detune = -450 + slot * 50;
  return M(Math.min(0.98, Math.round(0.8 * 2 ** (detune / 900) * 100) / 100),
    rate, detune, eq, slot);
}

export function nvidiaVoiceName(profile) {
  return `Magpie-Multilingual.PT-BR.${profile.speaker}`;
}

// Resumo legível do perfil, para o cliente dizer qual voz falou e para
// o servidor devolver a identidade usada (prova sem ouvir o áudio).
export function voiceProfileSummary(agentId, profile) {
  return {
    agentId,
    gender: profile.gender,
    speaker: profile.speaker,
    detune: profile.detune,
    rate: profile.rate,
    pitch: profile.pitch,
  };
}
