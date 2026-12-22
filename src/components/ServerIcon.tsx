import { useEffect, useState } from 'react';
import { serverInitials } from '../lib/cfxUtils.ts';
import { resolveIconUrl } from '../lib/api.ts';

interface ServerIconProps {
  src: string | null;
  name: string;
  size?: 'sm' | 'md' | 'lg';
}

const SIZE_CLASSES: Record<'sm' | 'md' | 'lg', string> = {
  sm: 'w-8 h-8 text-xs rounded-md',
  md: 'w-11 h-11 text-sm rounded-lg',
  lg: 'w-16 h-16 text-lg rounded-xl',
};

export function ServerIcon({ src, name, size = 'md' }: ServerIconProps) {
  const resolvedSrc = resolveIconUrl(src);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [resolvedSrc]);

  if (!resolvedSrc || failed) {
    return (
      <div
        aria-hidden="true"
        className={`${SIZE_CLASSES[size]} shrink-0 flex items-center justify-center bg-[#181E28] border border-[#2B3445] font-display font-semibold text-[#F1F5F9] tracking-tight select-none`}
      >
        {serverInitials(name)}
      </div>
    );
  }

  return (
    <img
      src={resolvedSrc}
      alt={`${name} icon`}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={`${SIZE_CLASSES[size]} shrink-0 object-cover bg-[#181E28] border border-[#2B3445]`}
    />
  );
}
