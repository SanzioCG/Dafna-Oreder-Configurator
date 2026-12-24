import { useEffect, useState } from 'react';
import { getMe, hasStaffHint, setStaffHint } from '../auth/staffSession';

export interface StaffHere {
  /** the server confirmed a signed-in staff member: the header shows "Admin" */
  signedIn: boolean;
  /** this may be a staff member's browser (not counted in the visitor statistics) */
  maybe: boolean;
}

/** ADR-046: is a staff member looking at the site? Asked only where someone signed in before. */
export function useStaffHere(enabled: boolean): StaffHere {
  const [state, setState] = useState<StaffHere>(() => ({
    signedIn: false,
    maybe: enabled && hasStaffHint(),
  }));
  useEffect(() => {
    if (!enabled || !hasStaffHint()) return;
    let live = true;
    void getMe().then((r) => {
      if (!live) return;
      if (r.ok) return setState({ signedIn: true, maybe: true });
      // the session is over: a visitor like any other (a network error decides nothing)
      if (r.code !== 'unauthorized') return;
      setStaffHint(false);
      setState({ signedIn: false, maybe: false });
    });
    return () => {
      live = false;
    };
  }, [enabled]);
  return state;
}
