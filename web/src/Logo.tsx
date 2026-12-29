import { APP_NAME } from "../../shared/app.ts";

/** The app's mark, a W drawn as a route between two stops (the owner's pick, 29 December 2026). web/public/icon.svg is the same drawing. */
export const Mark = ({ size = 44 }: { size?: number }) => (
  <svg className="mark" aria-hidden="true" width={size} height={size} viewBox="0 0 100 100">
    <rect width="100" height="100" rx="23" fill="#14677a" />
    <path d="M16 32L33 72L50 44L67 72L84 32" fill="none" stroke="#fff" strokeWidth="10" strokeLinecap="round" strokeLinejoin="round" />
    <circle cx="16" cy="32" r="8" fill="#f5bd1f" /><circle cx="84" cy="32" r="8" fill="#c23b2a" />
  </svg>
);
export const Logo = () => <h1 className="logo"><Mark />{APP_NAME}</h1>;
/** The bar across the top. A wide window with tabs has the mark beside them instead (App.tsx). */
export const TopBar = ({ href = "#/" }: { href?: string }) => (
  // Starting a trip and signing in are at "#/" already, so going there means loading it again.
  <header className="brand"><a href={href} onClick={() => { if (location.hash === href) location.reload(); }}><Mark size={32} />{APP_NAME}</a></header>
);
