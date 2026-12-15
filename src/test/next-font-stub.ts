// next/font/google só existe dentro do compilador do Next; nos testes devolve uma fonte falsa.
const font = () => ({ className: "font-stub", style: { fontFamily: "stub" } });
export const DM_Sans = font;
export const Inter = font;
export const Lora = font;
export const Manrope = font;
export const Poppins = font;
