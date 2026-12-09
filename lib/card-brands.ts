/**
 * Bandeiras de cartão — visual fiel aos cartões reais (clean, minimalista).
 * Cada bandeira tem cores oficiais do banco + tipografia que evoca o original.
 */

export type CardBrandId =
  | "nubank-pf"
  | "nubank-pj"
  | "nubank-ultra"
  | "inter-pf"
  | "inter-pj"
  | "itau-pf"
  | "itau-pj"
  | "mercado-pago"
  | "wise"
  | "generic";

export interface CardBrand {
  id: CardBrandId;
  label: string;
  /** background CSS — fallback quando não tem imagem em /public/cards/<id>.png */
  bg: string;
  /** cor principal de texto sobre o cartão (overlay do nome / fatura) */
  text: string;
  /** cor secundária pra acentos */
  accent: string;
  /** wordmark text — fallback descritivo */
  logoText: string;
  /** classes Tailwind p/ o wordmark fallback */
  logoStyle: string;
  /** posição do logo no fallback */
  logoPosition: "top-left" | "top-right";
  /** mark da bandeira/rede */
  network: "VISA" | "MASTERCARD" | "ELO" | "AMEX" | "—";
  /** estilo do chip — usado no fallback */
  chipStyle: "gold" | "silver";
  /** caminho da imagem oficial do cartão em /public/cards/<id>.png — opcional */
  imageUrl?: string;
  /** quando usa imagem: cor do texto do nome/fatura no overlay (claro/escuro) */
  overlayText?: "light" | "dark";
}

export const CARD_BRANDS: CardBrand[] = [
  {
    id: "nubank-pf",
    label: "Nubank",
    bg: "linear-gradient(135deg, #8A05BE 0%, #7203A1 55%, #5C0285 100%)",
    text: "#FFFFFF",
    accent: "#FFFFFF",
    logoText: "nubank",
    logoStyle: "font-extrabold text-[15px] tracking-[-0.02em]",
    logoPosition: "top-left",
    network: "MASTERCARD",
    chipStyle: "gold",
    imageUrl: "/cards/nubank-pf.png",
    overlayText: "light",
  },
  {
    id: "nubank-pj",
    // Cartão BRANCO com logo roxo (variante PJ característica)
    label: "Nubank PJ",
    bg: "linear-gradient(135deg, #FFFFFF 0%, #F5F5F5 100%)",
    text: "#1A1A1A",
    accent: "#8A05BE",
    logoText: "nubank pj",
    logoStyle: "font-extrabold text-[14px] tracking-[-0.02em]",
    logoPosition: "top-left",
    network: "MASTERCARD",
    chipStyle: "gold",
    imageUrl: "/cards/nubank-pj.png",
    overlayText: "dark",
  },
  {
    id: "nubank-ultra",
    // Cinza metálico premium, leve toque roxo
    bg: "linear-gradient(135deg, #2D2D32 0%, #1A1A1F 60%, #2B0B3F 100%)",
    text: "#E8E8EC",
    accent: "#9B5DD9",
    label: "Nubank Ultravioleta",
    logoText: "ultravioleta",
    logoStyle: "font-light text-[10px] uppercase tracking-[0.4em]",
    logoPosition: "top-left",
    network: "MASTERCARD",
    chipStyle: "silver",
    imageUrl: "/cards/nubank-ultra.png",
    overlayText: "light",
  },
  {
    id: "inter-pf",
    // Laranja Inter sólido, clean
    label: "Inter",
    bg: "linear-gradient(135deg, #FF7A00 0%, #F26B00 100%)",
    text: "#FFFFFF",
    accent: "#FFFFFF",
    logoText: "inter",
    logoStyle: "font-extrabold text-[15px] tracking-[-0.02em] lowercase",
    logoPosition: "top-left",
    network: "MASTERCARD",
    chipStyle: "gold",
    imageUrl: "/cards/inter-pf.png",
    overlayText: "light",
  },
  {
    id: "inter-pj",
    // Preto fosco com acento laranja
    label: "Inter Empresas",
    bg: "linear-gradient(135deg, #1A1A1A 0%, #0A0A0A 100%)",
    text: "#FFFFFF",
    accent: "#FF7A00",
    logoText: "inter empresas",
    logoStyle: "font-extrabold text-[13px] tracking-[-0.02em] lowercase",
    logoPosition: "top-left",
    network: "MASTERCARD",
    chipStyle: "gold",
    imageUrl: "/cards/inter-pj.png",
    overlayText: "light",
  },
  {
    id: "itau-pf",
    // Laranja Itaú clássico com tom mais quente
    label: "Itaú",
    bg: "linear-gradient(135deg, #F77B00 0%, #EC6E00 60%, #D55F00 100%)",
    text: "#FFFFFF",
    accent: "#003D7A",
    logoText: "itaú",
    logoStyle: "font-extrabold text-[15px] tracking-[-0.02em]",
    logoPosition: "top-left",
    network: "VISA",
    chipStyle: "gold",
    imageUrl: "/cards/itau-pf.png",
    overlayText: "light",
  },
  {
    id: "itau-pj",
    // Azul navy escuro elegante
    label: "Itaú Empresas",
    bg: "linear-gradient(135deg, #002F5C 0%, #001F4D 100%)",
    text: "#FFFFFF",
    accent: "#F77B00",
    logoText: "itaú empresas",
    logoStyle: "font-extrabold text-[13px] tracking-[-0.02em]",
    logoPosition: "top-left",
    network: "VISA",
    chipStyle: "gold",
    imageUrl: "/cards/itau-pj.png",
    overlayText: "light",
  },
  {
    id: "mercado-pago",
    // Azul Mercado Pago + acento amarelo
    label: "Mercado Pago",
    bg: "linear-gradient(135deg, #00B0E6 0%, #008CC4 100%)",
    text: "#FFFFFF",
    accent: "#FFE600",
    logoText: "mercado pago",
    logoStyle: "font-bold text-[13px] tracking-tight",
    logoPosition: "top-left",
    network: "MASTERCARD",
    chipStyle: "gold",
    imageUrl: "/cards/mercado-pago.png",
    overlayText: "light",
  },
  {
    id: "wise",
    // Verde Wise vibrante, com pouco gradient
    label: "Wise",
    bg: "linear-gradient(135deg, #9FE870 0%, #80D050 100%)",
    text: "#163300",
    accent: "#163300",
    logoText: "wise",
    logoStyle: "font-extrabold text-[16px] tracking-[-0.02em]",
    logoPosition: "top-left",
    network: "MASTERCARD",
    chipStyle: "gold",
    imageUrl: "/cards/wise.png",
    overlayText: "dark",
  },
  {
    id: "generic",
    label: "Outro / Genérico",
    bg: "linear-gradient(135deg, #4B5563 0%, #2D3748 100%)",
    text: "#FFFFFF",
    accent: "#A1A1AA",
    logoText: "cartão",
    logoStyle: "font-bold text-[14px] tracking-tight",
    logoPosition: "top-left",
    network: "—",
    chipStyle: "gold",
  },
];

export function getCardBrand(id: string | null | undefined): CardBrand {
  return CARD_BRANDS.find((b) => b.id === id) ?? CARD_BRANDS[CARD_BRANDS.length - 1];
}
