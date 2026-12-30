import { useEffect, useState } from 'react';
import {
  ArrowLeft, ArrowRight, LockKeyhole, UsersRound, Volleyball
} from 'lucide-react';
import { SignIn, SignUp, useAuth } from '@clerk/react';
import App from './App.jsx';
import './auth.css';

const clerkAppearance = {
  variables: {
    colorPrimary: '#c4f26a',
    colorText: '#eef4ed',
    colorTextSecondary: '#9ba69c',
    colorBackground: '#171d19',
    colorInputBackground: '#101412',
    colorInputText: '#eef4ed',
    borderRadius: '10px',
    fontFamily: 'Inter, ui-sans-serif, system-ui, sans-serif'
  },
  elements: {
    rootBox: 'clerk-root',
    card: 'clerk-card',
    headerTitle: 'clerk-title',
    headerSubtitle: 'clerk-subtitle',
    formFieldLabel: 'clerk-label',
    formFieldInput: 'clerk-input',
    formButtonPrimary: 'clerk-primary',
    socialButtonsBlockButton: 'clerk-social-button',
    footer: 'clerk-footer',
    footerActionLink: 'clerk-link',
    dividerLine: 'clerk-divider',
    dividerText: 'clerk-divider-text'
  }
};

function viewFromHash() {
  if (window.location.hash.includes('sign-up')) return 'sign-up';
  return 'sign-in';
}

function AuthGate() {
  const { isLoaded, isSignedIn } = useAuth();
  const [view, setView] = useState(viewFromHash);

  useEffect(() => {
    const syncView = () => setView(viewFromHash());
    window.addEventListener('hashchange', syncView);
    return () => window.removeEventListener('hashchange', syncView);
  }, []);

  const navigate = (nextView) => {
    window.location.hash = `/${nextView}`;
    setView(nextView);
  };

  if (!isLoaded) {
    return (
      <main className="auth-loading">
        <div className="auth-loading-mark"><Volleyball size={26} /></div>
        <span>Getting the court ready...</span>
      </main>
    );
  }

  if (isSignedIn) return <App />;

  return (
    <div className="auth-page">
      <header className="auth-header">
        <button className="auth-brand" type="button" onClick={() => navigate('sign-in')} aria-label="Volley sign in">
          <span className="auth-brand-mark"><Volleyball size={22} /></span>
          <span>volley<span>.</span></span>
        </button>
        <div className="auth-header-right">
          <span className="auth-secure"><LockKeyhole size={13} /> SECURE PLAYER ACCESS</span>
          {view === 'sign-up' && (
            <button className="auth-header-link" type="button" onClick={() => navigate('sign-in')}>
              SIGN IN <ArrowRight size={14} />
            </button>
          )}
        </div>
      </header>

      <main className="auth-main">
        <section className="auth-panel-wrap" aria-label="Account access">
          <div className="auth-panel">
            <div className="auth-panel-view" key={view}>
              {view === 'sign-up' && (
                <button className="auth-back" type="button" onClick={() => navigate('sign-in')}>
                  <ArrowLeft size={15} /> BACK TO SIGN IN
                </button>
              )}
              <div className="auth-form-heading">
                <span className="auth-panel-symbol">{view === 'sign-up' ? <UsersRound size={20} /> : <Volleyball size={20} />}</span>
                <p className="auth-panel-kicker">{view === 'sign-up' ? 'JOIN THE RALLY' : 'GOOD TO HAVE YOU BACK'}</p>
                <h2>
                  {view === 'sign-up'
                    ? <>Create your<br />player account.</>
                    : <>Welcome<br />back to <em>Volley.</em></>}
                </h2>
                <p className="auth-panel-copy">{view === 'sign-up' ? 'Create your account and get your matchday started.' : 'Sign in securely to continue to your courtside dashboard.'}</p>
              </div>
              <div className="clerk-mount">
                {view === 'sign-up' ? (
                  <SignUp
                    routing="hash"
                    signInUrl="#/sign-in"
                    appearance={clerkAppearance}
                  />
                ) : (
                  <SignIn
                    routing="hash"
                    signUpUrl="#/sign-up"
                    appearance={clerkAppearance}
                  />
                )}
              </div>
              <div className="auth-switch">
                {view === 'sign-up' ? 'Already have an account?' : 'New to Volley?'}
                <button type="button" onClick={() => navigate(view === 'sign-up' ? 'sign-in' : 'sign-up')}>
                  {view === 'sign-up' ? 'Sign in' : 'Create account'}
                </button>
              </div>
              <div className="auth-panel-foot"><LockKeyhole size={12} /> ENCRYPTED AUTHENTICATION BY CLERK</div>
            </div>
          </div>
          <div className="auth-panel-caption"><UsersRound size={14} /> MADE FOR THE ONES WHO SHOW UP.</div>
        </section>
      </main>

      <footer className="auth-footer">
        <span>VOLLEY <i>·</i> MATCHDAY, MANAGED.</span>
        <span><span className="auth-footer-dot" /> YOUR COURTSIDE STARTS HERE</span>
      </footer>
    </div>
  );
}

export function AuthKeyRequired() {
  return (
    <main className="auth-loading auth-key-required">
      <div className="auth-loading-mark"><Volleyball size={26} /></div>
      <h1>Almost ready for matchday.</h1>
      <p>Clerk is installed, but this frontend needs its public key. Add <code>VITE_CLERK_PUBLISHABLE_KEY</code> to <code>frontend/.env.local</code>, then restart Vite.</p>
    </main>
  );
}

export default AuthGate;
