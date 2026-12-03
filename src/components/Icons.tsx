import type { Player } from '../game/types.js';

interface IconProps {
  size?: number;
  className?: string;
}

/** Custom illustrated pastel emblem for the BLOCADE brand header */
export function BlocadeEmblem({ size = 36 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 40 40" fill="none" aria-hidden="true">
      <rect x="2" y="2" width="36" height="36" rx="12" fill="url(#emblemBg)" stroke="#E6DAC9" strokeWidth="1.5" />
      {/* Mini pastel board tiles */}
      <rect x="7" y="7" width="11" height="11" rx="3.5" fill="#FFFDF9" stroke="#EAE1D3" strokeWidth="1" />
      <rect x="22" y="7" width="11" height="11" rx="3.5" fill="#FDE5E2" stroke="#F4C7C1" strokeWidth="1" />
      <rect x="7" y="22" width="11" height="11" rx="3.5" fill="#DCF5EC" stroke="#B7E6D5" strokeWidth="1" />
      <rect x="22" y="22" width="11" height="11" rx="3.5" fill="#FFFDF9" stroke="#EAE1D3" strokeWidth="1" />
      {/* Pastel wooden wall bar */}
      <rect x="18.2" y="8" width="3.6" height="24" rx="1.8" fill="url(#emblemWall)" />
      {/* Coral top-right pawn */}
      <circle cx="27.5" cy="12.5" r="3.6" fill="#EC7D74" />
      <circle cx="26.3" cy="11.3" r="1.1" fill="#FFF3F1" opacity="0.85" />
      {/* Mint bottom-left pawn */}
      <circle cx="12.5" cy="27.5" r="3.6" fill="#4EB48E" />
      <circle cx="11.3" cy="26.3" r="1.1" fill="#ECFFF7" opacity="0.85" />
      <defs>
        <linearGradient id="emblemBg" x1="4" y1="3" x2="36" y2="37" gradientUnits="userSpaceOnUse">
          <stop stopColor="#FFFDF9" />
          <stop offset="1" stopColor="#F3EAD9" />
        </linearGradient>
        <linearGradient id="emblemWall" x1="20" y1="8" x2="20" y2="32" gradientUnits="userSpaceOnUse">
          <stop stopColor="#F0C27F" />
          <stop offset="1" stopColor="#D79954" />
        </linearGradient>
      </defs>
    </svg>
  );
}

/** Tactile sculpted pastel pawn figure rendered on the board */
export function PawnIllustration({ color }: { color: Player }) {
  const isMint = color === 'green';
  const gradId = isMint ? 'pawnMintGrad' : 'pawnCoralGrad';
  const capId = isMint ? 'pawnMintCap' : 'pawnCoralCap';

  return (
    <svg className="pawn-svg" viewBox="0 0 44 44" fill="none" aria-hidden="true">
      {/* Grounded ambient base shadow */}
      <ellipse cx="22" cy="36.5" rx="13.5" ry="4.5" fill={isMint ? '#1E664B' : '#963A34'} opacity="0.22" />
      {/* Ceramic body */}
      <path
        d="M11 33.5C11 26.8 14.4 22.8 22 22.8C29.6 22.8 33 26.8 33 33.5C33 35.6 31.2 37 28.8 37H15.2C12.8 37 11 35.6 11 33.5Z"
        fill={`url(#${gradId})`}
        stroke={isMint ? '#2E8566' : '#BE564E'}
        strokeWidth="1.4"
      />
      {/* Soft collar ring */}
      <rect
        x="15.5"
        y="20.2"
        width="13"
        height="3.6"
        rx="1.8"
        fill={isMint ? '#A6E8D0' : '#FBC7C1'}
        stroke={isMint ? '#389775' : '#C9635B'}
        strokeWidth="1"
      />
      {/* Sculpted head dome */}
      <circle
        cx="22"
        cy="14"
        r="8.2"
        fill={`url(#${capId})`}
        stroke={isMint ? '#2E8566' : '#BE564E'}
        strokeWidth="1.4"
      />
      {/* Glossy pastel specular highlight */}
      <ellipse cx="18.8" cy="11.2" rx="3.1" ry="1.9" transform="rotate(-24 18.8 11.2)" fill="#FFFFFF" opacity="0.72" />
      {/* Mini chest motif: star for Mint, diamond for Coral */}
      {isMint ? (
        <path d="M22 26.7L23.1 29.1L25.6 30.1L23.1 31.1L22 33.5L20.9 31.1L18.4 30.1L20.9 29.1L22 26.7Z" fill="#EFFDF8" opacity="0.9" />
      ) : (
        <path d="M22 26.8L25 30.1L22 33.4L19 30.1L22 26.8Z" fill="#FFF3F1" opacity="0.9" />
      )}
      <defs>
        <linearGradient id={gradId} x1="14" y1="22" x2="31" y2="37" gradientUnits="userSpaceOnUse">
          <stop stopColor={isMint ? '#6ED0AC' : '#F69A92'} />
          <stop offset="1" stopColor={isMint ? '#3C9E7B' : '#DC655C'} />
        </linearGradient>
        <linearGradient id={capId} x1="16" y1="7" x2="29" y2="22" gradientUnits="userSpaceOnUse">
          <stop stopColor={isMint ? '#8CE0C0' : '#FBB2AA'} />
          <stop offset="1" stopColor={isMint ? '#46AD88' : '#E26F66'} />
        </linearGradient>
      </defs>
    </svg>
  );
}

/** Illustrated circular character medallion for players & native BLOCADE bots */
export function BotAvatar({
  variant,
  color,
  size = 34,
}: {
  variant: 'human' | 'tactician' | 'grandmaster' | 'casual' | 'rival';
  color: Player;
  size?: number;
}) {
  const bg = color === 'green' ? '#DCF5EC' : '#FDE5E2';
  const stroke = color === 'green' ? '#8BD8BC' : '#F4B6B0';
  const main = color === 'green' ? '#3D9F7C' : '#DF6D64';
  const soft = color === 'green' ? '#82DAB9' : '#F8ADA6';

  return (
    <svg width={size} height={size} viewBox="0 0 36 36" fill="none" className="avatar-svg" aria-hidden="true">
      <circle cx="18" cy="18" r="16.5" fill={bg} stroke={stroke} strokeWidth="1.5" />
      {variant === 'grandmaster' && (
        <>
          <path d="M9.5 23.5L7.5 13.5L13.5 17.5L18 10.5L22.5 17.5L28.5 13.5L26.5 23.5H9.5Z" fill="#F2C06B" stroke="#C58B34" strokeWidth="1.4" strokeLinejoin="round" />
          <rect x="10" y="25" width="16" height="3" rx="1.5" fill={main} />
          <circle cx="18" cy="9" r="1.6" fill="#F2C06B" />
        </>
      )}
      {variant === 'tactician' && (
        <>
          <path d="M18 7.5L26.5 11.2V18.2C26.5 23.2 22.8 27 18 28.5C13.2 27 9.5 23.2 9.5 18.2V11.2L18 7.5Z" fill={soft} stroke={main} strokeWidth="1.5" strokeLinejoin="round" />
          <path d="M18 12.5L20 16.5L24 18L20 19.5L18 23.5L16 19.5L12 18L16 16.5L18 12.5Z" fill="#FFFDF9" />
        </>
      )}
      {variant === 'casual' && (
        <>
          <rect x="9.5" y="12" width="17" height="13" rx="5.5" fill={soft} stroke={main} strokeWidth="1.5" />
          <path d="M18 8.5V12" stroke={main} strokeWidth="1.6" strokeLinecap="round" />
          <circle cx="18" cy="8" r="1.6" fill={main} />
          <circle cx="14.5" cy="17.8" r="1.5" fill="#2D2A3A" />
          <circle cx="21.5" cy="17.8" r="1.5" fill="#2D2A3A" />
          <path d="M15.2 21.3C16.5 22.4 19.5 22.4 20.8 21.3" stroke="#2D2A3A" strokeWidth="1.5" strokeLinecap="round" />
        </>
      )}
      {(variant === 'human' || variant === 'rival') && (
        <>
          <circle cx="18" cy="13.5" r="5" fill={main} />
          <circle cx="16.4" cy="12" r="1.4" fill="#FFFFFF" opacity="0.65" />
          <path d="M10.5 27C10.5 22.6 13.8 19.8 18 19.8C22.2 19.8 25.5 22.6 25.5 27" fill={soft} stroke={main} strokeWidth="1.5" strokeLinecap="round" />
        </>
      )}
    </svg>
  );
}

/** Illustrated pastel crown trophy for the victory celebration card */
export function VictoryTrophyArt({ winner }: { winner: Player }) {
  const isMint = winner === 'green';
  return (
    <svg className="win-crown" viewBox="0 0 88 68" fill="none" aria-hidden="true">
      {/* Soft pastel glow aura */}
      <circle cx="44" cy="36" r="28" fill={isMint ? '#DCF5EC' : '#FDE5E2'} />
      {/* Twinkling motion stars */}
      <path d="M14 17L15.6 20.4L19 22L15.6 23.6L14 27L12.4 23.6L9 22L12.4 20.4L14 17Z" fill="#F2C06B" />
      <path d="M74 15L75.4 18.1L78.5 19.5L75.4 20.9L74 24L72.6 20.9L69.5 19.5L72.6 18.1L74 15Z" fill="#A69CF0" />
      <circle cx="71" cy="48" r="2.5" fill={isMint ? '#6ED0AC' : '#F69A92'} />
      <circle cx="17" cy="47" r="2" fill="#F2C06B" />
      {/* Pastel crown body */}
      <path
        d="M20 48L15 24L31 34L44 17L57 34L73 24L68 48H20Z"
        fill="url(#pastelCrown)"
        stroke="#D4963D"
        strokeWidth="2"
        strokeLinejoin="round"
      />
      <rect x="20" y="51" width="48" height="7" rx="3.5" fill={isMint ? '#55B894' : '#EC7D74'} stroke={isMint ? '#318567' : '#BC534B'} strokeWidth="1.5" />
      <circle cx="44" cy="14.5" r="3.4" fill="#FFE08C" stroke="#D4963D" strokeWidth="1.5" />
      <circle cx="15" cy="21.5" r="2.8" fill="#FFE08C" stroke="#D4963D" strokeWidth="1.4" />
      <circle cx="73" cy="21.5" r="2.8" fill="#FFE08C" stroke="#D4963D" strokeWidth="1.4" />
      <circle cx="44" cy="39" r="3.5" fill={isMint ? '#8CE0C0' : '#FBB2AA'} />
      <defs>
        <linearGradient id="pastelCrown" x1="44" y1="17" x2="44" y2="48" gradientUnits="userSpaceOnUse">
          <stop stopColor="#FFE69B" />
          <stop offset="1" stopColor="#F0B758" />
        </linearGradient>
      </defs>
    </svg>
  );
}

/** Visual mini diagrams for How-To-Play modal */
export function RulesDiagram({ kind }: { kind: 'goal' | 'wall' | 'jump' }) {
  return (
    <svg width="52" height="52" viewBox="0 0 52 52" fill="none" className="rule-diagram" aria-hidden="true">
      <rect x="1.5" y="1.5" width="49" height="49" rx="13" fill="#FAF6F0" stroke="#E8DFD1" strokeWidth="1.5" />
      {kind === 'goal' && (
        <>
          <rect x="7" y="7" width="38" height="10" rx="4" fill="#DCF5EC" stroke="#9EDDC6" strokeWidth="1" />
          <circle cx="26" cy="37" r="6" fill="#4EB48E" />
          <path d="M26 28V15M26 15L22 19M26 15L30 19" stroke="#318567" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
        </>
      )}
      {kind === 'wall' && (
        <>
          <rect x="8" y="8" width="15" height="15" rx="4" fill="#FFFDF9" stroke="#E5DBCC" />
          <rect x="29" y="8" width="15" height="15" rx="4" fill="#FFFDF9" stroke="#E5DBCC" />
          <rect x="8" y="29" width="15" height="15" rx="4" fill="#FFFDF9" stroke="#E5DBCC" />
          <rect x="29" y="29" width="15" height="15" rx="4" fill="#FFFDF9" stroke="#E5DBCC" />
          <rect x="8" y="24" width="36" height="4.5" rx="2.2" fill="#EC7D74" />
          <circle cx="15.5" cy="15.5" r="4" fill="#4EB48E" />
        </>
      )}
      {kind === 'jump' && (
        <>
          <circle cx="15" cy="36" r="5" fill="#4EB48E" />
          <circle cx="26" cy="25" r="5" fill="#EC7D74" />
          <circle cx="37" cy="14" r="4.2" fill="#DCF5EC" stroke="#4EB48E" strokeWidth="1.8" strokeDasharray="2.5 2" />
          <path d="M18 31C20 21 25 16 32 15" stroke="#7E78E8" strokeWidth="2.2" strokeLinecap="round" />
          <path d="M29.5 12.8L33 15L30.5 18.2" stroke="#7E78E8" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        </>
      )}
    </svg>
  );
}

export function IconSmart({ size = 16, className }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <path
        d="M12 3L14.3 8.7L20 11L14.3 13.3L12 19L9.7 13.3L4 11L9.7 8.7L12 3Z"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function IconMovePawn({ size = 16, className }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <circle cx="12" cy="8" r="4" stroke="currentColor" strokeWidth="2" />
      <path d="M6 20C6 16.7 8.7 14 12 14C15.3 14 18 16.7 18 20" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
      <path d="M12 2V3.5M19 8H21M3 8H5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

export function IconWallH({ size = 16, className }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <rect x="3" y="9.5" width="18" height="5" rx="2.5" fill="currentColor" />
      <path d="M7 5.5H17M7 18.5H17" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" opacity="0.45" />
    </svg>
  );
}

export function IconWallV({ size = 16, className }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <rect x="9.5" y="3" width="5" height="18" rx="2.5" fill="currentColor" />
      <path d="M5.5 7V17M18.5 7V17" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" opacity="0.45" />
    </svg>
  );
}

export function IconUndo({ size = 16, className }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <path d="M9 14L4 9L9 4" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M4 9H14.5C17.5 9 20 11.5 20 14.5C20 17.5 17.5 20 14.5 20H11" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

export function IconReset({ size = 16, className }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <path d="M3 12A9 9 0 1 0 6 5.3L3 8" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M3 3V8H8" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function IconVolume({ muted, size = 16 }: { muted: boolean; size?: number }) {
  return muted ? (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M11 5L6 9H2V15H6L11 19V5Z" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" />
      <path d="M22 9L16 15M16 9L22 15" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  ) : (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M11 5L6 9H2V15H6L11 19V5Z" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" />
      <path d="M15.5 8.5C16.8 9.8 16.8 14.2 15.5 15.5M18.8 5.8C21.5 8.8 21.5 15.2 18.8 18.2" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

export function IconBot({ size = 20 }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <rect x="4" y="7" width="16" height="12" rx="4" stroke="currentColor" strokeWidth="2" />
      <path d="M12 3V7M8.5 12.5H8.51M15.5 12.5H15.51M9.5 16H14.5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

export function IconLocal2P({ size = 20 }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle cx="9" cy="8" r="3.5" stroke="currentColor" strokeWidth="2" />
      <circle cx="16.5" cy="9" r="2.5" stroke="currentColor" strokeWidth="2" />
      <path d="M3 19C3 16 5.7 14 9 14C12.3 14 15 16 15 19" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
      <path d="M16 14.5C18.5 14.8 20.5 16.6 20.5 19" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

export function IconGlobe({ size = 20 }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="2" />
      <path d="M3.6 9H20.4M3.6 15H20.4M12 3C14.5 5.8 14.5 18.2 12 21M12 3C9.5 5.8 9.5 18.2 12 21" stroke="currentColor" strokeWidth="1.8" />
    </svg>
  );
}

export function IconClose({ size = 15 }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M6 6L18 18M18 6L6 18" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
    </svg>
  );
}

export function IconChevronDown({ size = 13 }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M6 9L12 15L18 9" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function IconHelp({ size = 16 }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M9.5 9A2.8 2.8 0 0 1 15 9.8C15 11.7 12 12.2 12 14.2" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
      <circle cx="12" cy="17.8" r="1.1" fill="currentColor" />
    </svg>
  );
}

export function IconArena({ size = 18 }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M5 19L19 5M14 5H19V10M5 5L10 10M14 14L19 19M5 14V19H10" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function IconPlay({ size = 14 }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M7 5.5L19 12L7 18.5V5.5Z" />
    </svg>
  );
}

export function IconPause({ size = 14 }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <rect x="6" y="5" width="4.2" height="14" rx="1.6" />
      <rect x="13.8" y="5" width="4.2" height="14" rx="1.6" />
    </svg>
  );
}

export function IconTrophy({ size = 15, className }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <path
        d="M8 21H16M12 17V21M6 4H18V9C18 12.3 15.3 15 12 15C8.7 15 6 12.3 6 9V4Z"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M6 6H4C3.5 6 3 6.5 3 7V8C3 10.2 4.5 11.7 6.5 12M18 6H20C20.5 6 21 6.5 21 7V8C21 10.2 19.5 11.7 17.5 12"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function IconShare({ size = 15, className }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <circle cx="18" cy="5" r="3" stroke="currentColor" strokeWidth="2" />
      <circle cx="6" cy="12" r="3" stroke="currentColor" strokeWidth="2" />
      <circle cx="18" cy="19" r="3" stroke="currentColor" strokeWidth="2" />
      <path d="M8.6 13.5L15.4 17.5M15.4 6.5L8.6 10.5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

export function IconTelegram({ size = 15, className }: IconProps) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <path
        d="M21 4.5L3.5 11.5L10 13.8L18.2 7.5L12.5 15.2L17.8 19.2L21 4.5Z"
        stroke="currentColor"
        strokeWidth="1.9"
        strokeLinejoin="round"
      />
    </svg>
  );
}
