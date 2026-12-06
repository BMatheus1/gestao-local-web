export default function BrandMark({ size = 24 }: { size?: number }) {
  return <svg width={size} height={size} viewBox="0 0 36 30" fill="none" stroke="currentColor" strokeWidth="1.55" strokeLinejoin="round" aria-hidden="true">
    <path d="M18 25C11 19 12 10 18 3c6 7 7 16 0 22Z"/>
    <path d="M18 25C10 24 5 18 5 9c4 0 7 1.8 9.1 4.4M18 25c8-1 13-7 13-16-4 0-7 1.8-9.1 4.4"/>
    <path d="M18 25C11 28 5 25 1.5 20c2.4-1 4.8-1.4 7.2-1.1M18 25c7 3 13 0 16.5-5-2.4-1-4.8-1.4-7.2-1.1"/>
  </svg>;
}
