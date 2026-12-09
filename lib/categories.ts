/**
 * Mapa de categorias → emoji + cor (HSL).
 * Categorias chegam do NLU, então sempre tentamos match parcial / lowercase.
 * `infer` retorna { emoji, color, label } sempre — mesmo pra categorias desconhecidas.
 */

interface CategoryStyle {
  emoji: string;
  color: string; // HSL string pra usar em gráficos
  label: string;
}

const CATEGORIES: Record<string, CategoryStyle> = {
  mercado: { emoji: "🛒", color: "hsl(142 71% 45%)", label: "Mercado" },
  alimentacao: { emoji: "🍔", color: "hsl(25 95% 53%)", label: "Alimentação" },
  alimentação: { emoji: "🍔", color: "hsl(25 95% 53%)", label: "Alimentação" },
  comida: { emoji: "🍔", color: "hsl(25 95% 53%)", label: "Alimentação" },
  restaurante: { emoji: "🍽️", color: "hsl(15 90% 55%)", label: "Restaurante" },
  cafe: { emoji: "☕", color: "hsl(25 60% 40%)", label: "Café" },
  café: { emoji: "☕", color: "hsl(25 60% 40%)", label: "Café" },
  transporte: { emoji: "🚗", color: "hsl(217 91% 60%)", label: "Transporte" },
  uber: { emoji: "🚕", color: "hsl(217 91% 60%)", label: "Transporte" },
  combustivel: { emoji: "⛽", color: "hsl(210 80% 50%)", label: "Combustível" },
  combustível: { emoji: "⛽", color: "hsl(210 80% 50%)", label: "Combustível" },
  gasolina: { emoji: "⛽", color: "hsl(210 80% 50%)", label: "Combustível" },
  contas: { emoji: "💡", color: "hsl(48 96% 53%)", label: "Contas" },
  luz: { emoji: "💡", color: "hsl(48 96% 53%)", label: "Conta de luz" },
  agua: { emoji: "💧", color: "hsl(199 89% 48%)", label: "Conta de água" },
  água: { emoji: "💧", color: "hsl(199 89% 48%)", label: "Conta de água" },
  internet: { emoji: "🌐", color: "hsl(263 70% 60%)", label: "Internet" },
  net: { emoji: "🌐", color: "hsl(263 70% 60%)", label: "Internet" },
  aluguel: { emoji: "🏠", color: "hsl(280 60% 55%)", label: "Aluguel" },
  saude: { emoji: "⚕️", color: "hsl(0 84% 60%)", label: "Saúde" },
  saúde: { emoji: "⚕️", color: "hsl(0 84% 60%)", label: "Saúde" },
  farmacia: { emoji: "💊", color: "hsl(340 75% 55%)", label: "Farmácia" },
  lazer: { emoji: "🎮", color: "hsl(290 65% 55%)", label: "Lazer" },
  jogos: { emoji: "🎮", color: "hsl(290 65% 55%)", label: "Jogos" },
  cinema: { emoji: "🎬", color: "hsl(310 60% 55%)", label: "Cinema" },
  bar: { emoji: "🍺", color: "hsl(35 85% 50%)", label: "Bar" },
  casa: { emoji: "🏠", color: "hsl(20 50% 50%)", label: "Casa" },
  vestuario: { emoji: "👕", color: "hsl(195 80% 55%)", label: "Vestuário" },
  vestuário: { emoji: "👕", color: "hsl(195 80% 55%)", label: "Vestuário" },
  roupa: { emoji: "👕", color: "hsl(195 80% 55%)", label: "Roupa" },
  presente: { emoji: "🎁", color: "hsl(330 80% 60%)", label: "Presente" },
  assinatura: { emoji: "🔁", color: "hsl(180 65% 50%)", label: "Assinatura" },
  assinaturas: { emoji: "🔁", color: "hsl(180 65% 50%)", label: "Assinaturas" },
  streaming: { emoji: "📺", color: "hsl(0 65% 55%)", label: "Streaming" },
  netflix: { emoji: "📺", color: "hsl(0 80% 50%)", label: "Streaming" },
  spotify: { emoji: "🎵", color: "hsl(141 76% 48%)", label: "Streaming" },
  viagem: { emoji: "✈️", color: "hsl(199 75% 55%)", label: "Viagem" },
  educacao: { emoji: "📚", color: "hsl(258 70% 60%)", label: "Educação" },
  educação: { emoji: "📚", color: "hsl(258 70% 60%)", label: "Educação" },
  pet: { emoji: "🐾", color: "hsl(35 75% 55%)", label: "Pet" },
  beleza: { emoji: "💅", color: "hsl(320 75% 60%)", label: "Beleza" },
  cabeleireiro: { emoji: "💇", color: "hsl(320 65% 55%)", label: "Beleza" },
  academia: { emoji: "💪", color: "hsl(15 80% 50%)", label: "Academia" },
  salario: { emoji: "💰", color: "hsl(142 76% 48%)", label: "Salário" },
  salário: { emoji: "💰", color: "hsl(142 76% 48%)", label: "Salário" },
  freela: { emoji: "💼", color: "hsl(142 60% 50%)", label: "Freela" },
  freelance: { emoji: "💼", color: "hsl(142 60% 50%)", label: "Freelance" },
};

const FALLBACK: CategoryStyle = { emoji: "📦", color: "hsl(240 5% 65%)", label: "Outros" };

export function inferCategory(category: string | null | undefined): CategoryStyle {
  if (!category) return FALLBACK;
  const key = category.toLowerCase().trim();
  if (CATEGORIES[key]) return { ...CATEGORIES[key], label: capitalize(category) };
  // tenta match parcial (substring) — pra "conta de luz" achar "luz"
  for (const [k, v] of Object.entries(CATEGORIES)) {
    if (key.includes(k) || k.includes(key)) return { ...v, label: capitalize(category) };
  }
  return { ...FALLBACK, label: capitalize(category) };
}

function capitalize(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}
