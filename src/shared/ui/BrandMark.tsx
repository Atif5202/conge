interface BrandMarkProps {
  width?: number;
  height?: number;
}

export function BrandMark({ width = 26, height = 22 }: BrandMarkProps) {
  return (
    <svg width={width} height={height} viewBox="0 0 26 22" fill="none" aria-hidden="true">
      <rect x="2" y="4" width="4.5" height="15" rx="1.5" transform="rotate(-14 2 4)" fill="white" />
      <rect x="10" y="3" width="4.5" height="16" rx="1.5" transform="rotate(-14 10 3)" fill="white" />
      <rect x="18" y="3" width="4.5" height="16" rx="1.5" fill="white" />
    </svg>
  );
}
