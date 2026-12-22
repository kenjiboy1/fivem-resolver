import { parseFiveMColorSegments } from '../lib/cfxUtils.ts';

interface ColoredHostnameProps {
  raw: string;
  className?: string;
}

export function ColoredHostname({ raw, className = '' }: ColoredHostnameProps) {
  const segments = parseFiveMColorSegments(raw);

  return (
    <span className={className}>
      {segments.map((seg, i) => (
        <span key={i} style={seg.color ? { color: seg.color } : undefined}>
          {seg.text}
        </span>
      ))}
    </span>
  );
}
