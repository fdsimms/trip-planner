import { useState } from "react";
import { signOut } from "./SignIn.tsx";
import { Btn, Icon, Sheet } from "./ui.tsx";

/** The circle on the front page's scene, for whoever is signed in: their email, and signing out. It's a person icon for everyone, over their
    initial: there's one account and a name and color for each trip (the owner's choice, 31 December 2026). */
export function Account({ email }: { email: string }) {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState("");
  return (
    <>
      <button type="button" className="round account" aria-label="Your account" onClick={() => { setError(""); setOpen(true); }}><Icon name="person" /></button>
      {open && <Sheet title="Your account" unsaved={false} onClose={() => setOpen(false)}>
        <p>Signed in as<br /><b>{email}</b></p>
        {error && <p className="note off" role="alert">{error}</p>}
        <Btn onClick={() => signOut().catch((e: Error) => setError(e.message))}>Sign out</Btn>
      </Sheet>}
    </>
  );
}
