import { useEffect, useState, type FormEvent } from 'react';
import {
  authError,
  getMe,
  seesMoney,
  setStaffHint,
  signIn,
  signOut,
  type StaffUser,
} from '../auth/staffSession';
import { I18nProvider } from '../i18n/I18n';
import '../manager/admin.css';
import { useCatalogExtension } from '../state/catalogSource';
import { useTheme } from '../theme/ThemeProvider';
import { Button } from '../ui/Button';
import './b2b.css';
import { Calculator } from './Calculator';
import { loadCostState, type CostState } from './b2bApi';

/**
 * ADR-047 (founder 2026-12-25: "avval tannarxni qilamiz B2B uchun"): the B2B staff's own page,
 * apart from the configurator's screens: choose a model, change its size and material, see what it
 * costs to make and what that cost is made of. Same staff accounts as /manager. Uzbek only.
 */
export function B2bPage({ fetchImpl }: { fetchImpl?: typeof fetch }) {
  const { logoUrl } = useTheme();
  // the office's materials, collections and sizes (the same as on the site)
  useCatalogExtension();
  const [user, setUser] = useState<StaffUser | null>(null);
  const [cost, setCost] = useState<CostState | null>(null);
  const [checking, setChecking] = useState(true);
  const [login, setLogin] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const enter = async (who: StaffUser) => {
    setUser(who);
    if (who.mustChange || !seesMoney(who.role)) return;
    const r = await loadCostState(fetchImpl);
    if (r.ok) setCost(r.value);
    else setError("Tannarx sozlamalari ochilmadi. Birozdan keyin qayta urinib ko'ring");
  };

  useEffect(() => {
    let live = true;
    void getMe(fetchImpl).then(async (r) => {
      if (live && r.ok) await enter(r.value);
      if (live) setChecking(false);
    });
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fetchImpl]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const r = await signIn(login.trim(), password, fetchImpl);
    if (r.ok) {
      setStaffHint(true);
      setPassword('');
      await enter(r.value);
    } else setError(authError(r.code));
    setBusy(false);
  };
  const leave = async () => {
    await signOut(fetchImpl);
    setUser(null);
    setCost(null);
    setError(null);
  };

  if (checking) return <main className="mgr-page mgr-login" aria-busy="true" />;
  if (user && cost)
    return (
      <I18nProvider initial="uz">
        <Calculator user={user} initial={cost} onLeave={() => void leave()} fetchImpl={fetchImpl} />
      </I18nProvider>
    );
  if (user)
    return (
      <main className="mgr-page mgr-login">
        <div className="mgr-card mgr-login-card" data-testid="b2b-closed">
          <img className="mgr-login-logo" src={logoUrl} alt="Dafna" draggable={false} />
          <h1>B2B tannarx</h1>
          {user.mustChange ? (
            <p className="mgr-note">
              Avval <a href="/manager">boshqaruv sahifasida</a> o&apos;z parolingizni qo&apos;ying,
              keyin shu yerga qayting.
            </p>
          ) : error ? (
            <p className="mgr-error" role="alert">
              {error}
            </p>
          ) : (
            <p className="mgr-note">
              Tannarxni hozircha faqat admin va menejer ko&apos;radi. Kerak bo&apos;lsa admindan
              ruxsat so&apos;rang.
            </p>
          )}
          {error && (
            <Button
              variant="primary"
              onClick={() => {
                setError(null);
                void enter(user);
              }}
            >
              Qayta urinish
            </Button>
          )}
          <button type="button" className="mgr-link" onClick={() => void leave()}>
            Boshqa login bilan kirish
          </button>
        </div>
      </main>
    );
  return (
    <main className="mgr-page mgr-login">
      <form className="mgr-card mgr-login-card" onSubmit={submit}>
        <img className="mgr-login-logo" src={logoUrl} alt="Dafna" draggable={false} />
        <h1>B2B tannarx</h1>
        <p className="mgr-note">Boshqaruv sahifasidagi login va parol bilan kiring</p>
        <label className="mgr-field">
          <span>Login</span>
          <input
            autoComplete="username"
            autoCapitalize="none"
            value={login}
            onChange={(e) => setLogin(e.target.value)}
            data-testid="b2b-login"
          />
        </label>
        <label className="mgr-field">
          <span>Parol</span>
          <input
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            data-testid="b2b-password"
          />
        </label>
        {error && (
          <p className="mgr-error" role="alert">
            {error}
          </p>
        )}
        <Button variant="primary" type="submit" disabled={busy || !login.trim() || !password}>
          Kirish
        </Button>
      </form>
    </main>
  );
}
