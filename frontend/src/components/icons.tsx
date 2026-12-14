import type { ReactNode } from 'react';

// Inline line icons from the design (no icon library), drawn in currentColor.
function Icon({ size = 20, children }: { size?: number; children: ReactNode }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {children}
    </svg>
  );
}

export const PlusIcon = ({ size }: { size?: number }) => <Icon size={size}><path d="M12 5v14M5 12h14" /></Icon>;
export const CloseIcon = () => <Icon size={18}><path d="M6 6l12 12M18 6L6 18" /></Icon>;
export const BackIcon = () => <Icon size={18}><path d="M15 6l-6 6 6 6" /></Icon>;
export const ChevronRight = ({ size = 16 }: { size?: number }) => <Icon size={size}><path d="M9 6l6 6-6 6" /></Icon>;
export const ChevronDown = () => <Icon size={18}><path d="M6 9l6 6 6-6" /></Icon>;
export const SearchIcon = () => <Icon size={18}><circle cx="11" cy="11" r="7" /><path d="M20 20l-3.5-3.5" /></Icon>;
export const MenuIcon = () => <Icon><path d="M4 7h16M4 12h16M4 17h16" /></Icon>;
export const PanelIcon = () => <Icon><rect x="3" y="4" width="18" height="16" rx="2" /><path d="M9 4v16" /></Icon>;
export const BoardIcon = () => (
  <Icon>
    <rect x="3" y="4" width="5" height="16" rx="1.5" />
    <rect x="10" y="4" width="5" height="11" rx="1.5" />
    <rect x="17" y="4" width="4" height="7" rx="1.5" />
  </Icon>
);
export const ListIcon = () => (
  <Icon>
    <path d="M8 6h13M8 12h13M8 18h13" />
    <circle cx="4" cy="6" r="1" />
    <circle cx="4" cy="12" r="1" />
    <circle cx="4" cy="18" r="1" />
  </Icon>
);
export const AmbulanceIcon = ({ size }: { size?: number }) => (
  <Icon size={size}>
    <path d="M3 16V7a1 1 0 0 1 1-1h10v10M14 9h4l3 4v3h-7" />
    <circle cx="7.5" cy="17.5" r="1.8" />
    <circle cx="17.5" cy="17.5" r="1.8" />
    <path d="M8.5 9v4M6.5 11h4" />
  </Icon>
);
export const ChartIcon = () => <Icon><path d="M4 20V10M10 20V4M16 20v-7M21 20H3" /></Icon>;

/** The white cross on the red logo square. */
export function LogoMark() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
      <path d="M6 1h4v5h5v4h-5v5H6v-5H1V6h5z" fill="#fff" />
    </svg>
  );
}
