import { useState } from 'react';

export type AvatarSize = 'xs' | 'sm' | 'md' | 'lg' | 'xl' | '2xl';

interface AvatarProps {
  src?: string | null;
  name?: string;
  size?: AvatarSize;
  className?: string;
  ring?: boolean;
}

const SIZE_MAP: Record<AvatarSize, { box: string; text: string; icon: string }> = {
  xs: { box: 'h-6 w-6', text: 'text-[10px]', icon: 'h-3.5 w-3.5' },
  sm: { box: 'h-8 w-8', text: 'text-xs', icon: 'h-4 w-4' },
  md: { box: 'h-10 w-10', text: 'text-sm', icon: 'h-5 w-5' },
  lg: { box: 'h-12 w-12', text: 'text-base', icon: 'h-6 w-6' },
  xl: { box: 'h-16 w-16', text: 'text-xl', icon: 'h-8 w-8' },
  '2xl': { box: 'h-24 w-24', text: 'text-2xl', icon: 'h-10 w-10' },
};

const GRADIENTS = [
  'from-blue-600 to-indigo-600',
  'from-teal-600 to-emerald-600',
  'from-purple-600 to-violet-600',
  'from-sky-600 to-cyan-600',
  'from-rose-600 to-pink-600',
  'from-amber-600 to-orange-600',
];

function getGradient(name: string): string {
  let hash = 0;
  for (let i = 0; i < name.length; i++) {
    hash = name.charCodeAt(i) + ((hash << 5) - hash);
  }
  const index = Math.abs(hash) % GRADIENTS.length;
  return GRADIENTS[index];
}

function getInitials(name?: string): string {
  if (!name || !name.trim()) return '?';
  const parts = name.trim().split(/\s+/);
  if (parts.length >= 2) {
    return (parts[0][0] + parts[1][0]).toUpperCase();
  }
  return name.slice(0, 2).toUpperCase();
}

export const Avatar = ({
  src,
  name = 'User',
  size = 'md',
  className = '',
  ring = true,
}: AvatarProps) => {
  const [imgError, setImgError] = useState(false);
  const sizeConfig = SIZE_MAP[size];
  const ringClass = ring ? 'ring-2 ring-white/80 shadow-xs' : '';
  const gradientClass = getGradient(name);
  const initials = getInitials(name);

  if (src && !imgError) {
    return (
      <img
        src={src}
        alt={name}
        onError={() => setImgError(true)}
        className={`${sizeConfig.box} rounded-full object-cover shrink-0 ${ringClass} ${className}`}
      />
    );
  }

  return (
    <div
      className={`${sizeConfig.box} rounded-full bg-gradient-to-tr ${gradientClass} flex items-center justify-center text-white font-bold shrink-0 ${sizeConfig.text} ${ringClass} ${className}`}
      title={name}
      aria-label={name}
    >
      {initials}
    </div>
  );
};
