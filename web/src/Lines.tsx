import { Icon } from "./ui.tsx";

// A row that goes somewhere, in a list (`.rows`): its name, and what's so now under it.
const Words = ({ name, note }: { name: string; note?: string }) => <><span className="grow"><b>{name}</b>{note && <span className="soft">{note}</span>}</span><Icon name="next" /></>;
export const LineLink = ({ href, name, note }: { href: string; name: string; note?: string }) => <a className="line" href={href}><Words name={name} note={note} /></a>;
export const LineButton = ({ onClick, name, note }: { onClick: () => void; name: string; note?: string }) => <button type="button" className="line" onClick={onClick}><Words name={name} note={note} /></button>;
