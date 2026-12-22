import { useEffect, useState } from 'react';

interface CountryFlagProps {
  iso2: string | null | undefined;
  alt?: string;
  size?: 'xs' | 'sm' | 'md';
  className?: string;
}

export function CountryFlag({ iso2, alt = '', size = 'sm', className = '' }: CountryFlagProps) {
  const code = (iso2 || '').trim().toLowerCase();
  const valid = /^[a-z]{2}$/.test(code);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [code]);

  if (!valid || failed) {
    return null;
  }

  const dims =
    size === 'xs'
      ? 'w-3.5 h-[10px]'
      : size === 'md'
        ? 'w-5 h-[14px]'
        : 'w-4 h-[11px]';

  return (
    <img
      src={`https://flagcdn.com/w40/${code}.png`}
      srcSet={`https://flagcdn.com/w80/${code}.png 2x`}
      alt={alt}
      loading="lazy"
      decoding="async"
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={`inline-block shrink-0 rounded-[2px] object-cover ring-1 ring-white/10 align-middle ${dims} ${className}`}
    />
  );
}
