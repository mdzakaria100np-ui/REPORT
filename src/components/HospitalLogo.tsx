import { useState } from 'react';

interface HospitalLogoProps {
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

export function HospitalLogo({ size = 'md', className = '' }: HospitalLogoProps) {
  const [imgError, setImgError] = useState(false);

  const dims =
    size === 'sm' ? 'w-9 h-9' : size === 'lg' ? 'w-16 h-16' : 'w-11 h-11';

  const innerPad = size === 'lg' ? 'p-[2.5px]' : 'p-[1.5px]';

  if (imgError) {
    return (
      <div
        className={`${dims} ${className} rounded-full bg-gradient-to-br from-[#F26722] to-[#F7941D] ${innerPad} shrink-0 shadow-md`}
        aria-label="LB Hospital & Diagnostic Center Emblem"
      >
        <div className="w-full h-full rounded-full bg-[#1F0A03] flex items-center justify-center">
          <svg viewBox="0 0 40 40" className="w-2/3 h-2/3 text-white" fill="none">
            <circle cx="20" cy="20" r="18" stroke="currentColor" strokeWidth="2" />
            <path d="M17 10H23V17H30V23H23V30H17V23H10V17H17V10Z" stroke="currentColor" strokeWidth="2" />
            <path d="M11 20H15L17.5 14L20.5 26L23 18L25 20H29" stroke="#FDE68A" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </div>
      </div>
    );
  }

  return (
    <div
      className={`${dims} ${className} rounded-full bg-gradient-to-br from-[#F26722] to-[#F7941D] ${innerPad} shrink-0 shadow-md`}
    >
      <img
        src="/src/assets/images/lb_hospital_emblem_1797340214462.jpg"
        alt="LB Hospital & Diagnostic Center Emblem"
        referrerPolicy="no-referrer"
        onError={() => setImgError(true)}
        className="w-full h-full rounded-full object-cover bg-white"
      />
    </div>
  );
}
