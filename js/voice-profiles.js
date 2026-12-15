// Perfis fixos de voz da equipe do Ella Office.
// Cada pessoa mantém gênero, voz-base, tom e ritmo próprios. A NVIDIA
// Magpie em pt-BR oferece Louise/Isabela (femininas) e Diego
// (masculina); o detune pequeno diferencia quem compartilha a voz-base
// sem transformar a fala em caricatura. No navegador, o mesmo perfil
// escolhe uma voz pt-BR do gênero certo quando o aparelho oferece.
const F = (speaker, pitch, rate, detune) => ({ gender: 'feminina', speaker, pitch, rate, detune });
const M = (speaker, pitch, rate, detune) => ({ gender: 'masculina', speaker, pitch, rate, detune });

export const VOICE_PROFILES = {
  ella: F('Louise', 1.08, 0.96, 70),
  bia: F('Isabela', 1.16, 1.04, 130),
  rafa: M('Diego', 0.92, 1.02, -40),
  camila: F('Louise', 1.12, 1.0, 110),
  diego: M('Diego', 0.9, 1.0, -70),
  paula: F('Isabela', 1.04, 0.97, 20),
  igor: M('Diego', 0.82, 0.96, -170),
  leo: M('Diego', 0.98, 1.06, 30),
  nina: F('Louise', 1.14, 1.05, 150),
  gabi: F('Isabela', 1.18, 1.07, 190),
  enzo: M('Diego', 0.94, 1.0, -20),
  julia: F('Louise', 1.06, 0.98, 40),
  caio: M('Diego', 0.88, 1.03, -100),
  teo: M('Diego', 0.86, 0.98, -130),
  maya: F('Isabela', 1.1, 0.99, 90),
  ruan: M('Diego', 0.84, 0.97, -150),
  alice: F('Louise', 1.15, 1.01, 170),
  bruno: M('Diego', 0.8, 0.95, -210),
  sofia: F('Isabela', 1.05, 0.96, 0),
  ivo: M('Diego', 0.89, 0.99, -90),
  sara: F('Louise', 1.03, 1.02, -10),
  pedro: M('Diego', 0.96, 1.04, 10),
  larissa: F('Isabela', 1.09, 1.03, 80),
  felipe: M('Diego', 0.87, 0.98, -120),
  marina: F('Louise', 1.02, 0.95, -30),
  otto: M('Diego', 0.78, 0.92, -240),
  lina: F('Isabela', 1.11, 1.02, 120),
  andre: M('Diego', 0.85, 0.97, -140),
  beatriz: F('Louise', 1.07, 0.97, 60),
  thiago: M('Diego', 0.91, 1.01, -60),
  renata: F('Isabela', 1.01, 0.98, -50),
  miguel: M('Diego', 0.88, 0.98, -110),
};

export function voiceProfileFor(agentId, agent = null) {
  if (VOICE_PROFILES[agentId]) return VOICE_PROFILES[agentId];
  // Agente novo cadastrado pelo Kaique: perfil estável derivado do id e
  // da aparência, até ganhar um perfil nomeado aqui.
  const seed = [...String(agentId || 'agente')].reduce((acc, c) => acc + c.charCodeAt(0), 0);
  const hair = agent?.appearance?.hairStyle || '';
  const female = hair === 'longo' || hair === 'cacheado' || seed % 2 === 0;
  return female
    ? F(seed % 2 ? 'Louise' : 'Isabela', 1.02 + (seed % 7) * 0.02, 0.96 + (seed % 5) * 0.02, -40 + (seed % 9) * 25)
    : M('Diego', 0.82 + (seed % 7) * 0.02, 0.95 + (seed % 5) * 0.02, -190 + (seed % 9) * 25);
}

export function nvidiaVoiceName(profile) {
  return `Magpie-Multilingual.PT-BR.${profile.speaker}`;
}
