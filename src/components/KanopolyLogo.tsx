import React from 'react';

export const KANOPOLY_LOGO_SRC =
  '/assets/aistudio/Gemini_Generated_Image_4ff4a2c1188a00e3_cde21cc0.png';

interface KanopolyLogoProps {
  variant?: 'medallion' | 'full';
  className?: string;
}

export const KanopolyLogo: React.FC<KanopolyLogoProps> = ({
  variant = 'medallion',
  className = '',
}) => {
  if (variant === 'full') {
    return (
      <div
        className={`inline-flex items-center justify-center rounded-2xl bg-[#faf6ee] border-2 border-[#d4af37]/85 shadow-[0_6px_20px_rgba(0,0,0,0.42)] overflow-hidden ${className}`}
      >
        <img
          src={KANOPOLY_LOGO_SRC}
          alt="Kanopoly"
          className="w-full h-full object-contain select-none pointer-events-none"
          draggable={false}
        />
      </div>
    );
  }

  return (
    <span
      className={`inline-flex items-center justify-center rounded-full bg-[#faf6ee] border-2 border-[#d4af37] shadow-[0_2px_10px_rgba(212,175,55,0.35)] overflow-hidden shrink-0 ${className}`}
    >
      <img
        src={KANOPOLY_LOGO_SRC}
        alt="Kanopoly emblem"
        className="w-full h-full object-cover object-[50%_41%] scale-[1.28] select-none pointer-events-none"
        draggable={false}
      />
    </span>
  );
};
