import { useEffect, useState } from 'react';
import {
  ArrowLeft, ArrowRight, Check, LockKeyhole, Sparkles, Trophy, UsersRound, Volleyball, Zap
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
  if (window.location.hash.includes('sign-in')) return 'sign-in';
  return 'welcome';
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
    window.location.hash = nextView === 'welcome' ? '' : `/${nextView}`;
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
        <button className="auth-brand" type="button" onClick={() => navigate('welcome')} aria-label="Volley welcome">
          <span className="auth-brand-mark"><Volleyball size={22} /></span>
          <span>volley<span>.</span></span>
        </button>
        <div className="auth-header-right">
          <span className="auth-secure"><LockKeyhole size={13} /> SECURE PLAYER ACCESS</span>
          <button className="auth-header-link" type="button" onClick={() => navigate('sign-in')}>
            SIGN IN <ArrowRight size={14} />
          </button>
        </div>
      </header>

      <main className="auth-main">
        <section className="auth-story">
          <div className="auth-kicker"><span /> THE NEXT POINT IS YOURS</div>
          <h1>Good games<br />start with a<br /><em>great welcome.</em></h1>
          <p className="auth-story-copy">Your court. Your people. Every point, captured. Sign in to get back to the game.</p>

          <div className="auth-perks">
            <div className="auth-perk"><span><Zap size={15} /></span><div><strong>Live scoring</strong><small>Every rally, right on time.</small></div></div>
            <div className="auth-perk"><span><Trophy size={15} /></span><div><strong>Tournament ready</strong><small>Fixtures and standings in sync.</small></div></div>
            <div className="auth-perk"><span><LockKeyhole size={15} /></span><div><strong>Your matches, yours</strong><small>Match data stays on this device.</small></div></div>
          </div>

          <div className="auth-match-card" aria-hidden="true">
            <div className="auth-match-top"><span><i /> COURT 01 · LIVE</span><span>SET 02</span></div>
            <div className="auth-match-row"><span><i className="auth-team-a" /> NORTHSIDE</span><strong>18</strong></div>
            <div className="auth-match-row"><span><i className="auth-team-b" /> WESTSIDE</span><strong>16</strong></div>
            <div className="auth-match-bottom"><span>RALLY ON</span><span>BEST OF 3 <ArrowRight size={12} /></span></div>
          </div>
          <div className="auth-orbit auth-orbit-one" />
          <div className="auth-orbit auth-orbit-two" />
          <div className="auth-ball"><Volleyball size={70} strokeWidth={1} /></div>
        </section>

        <section className="auth-panel-wrap" aria-label="Account access">
          <div className="auth-panel">
            <div className="auth-panel-view" key={view}>
            {view === 'welcome' ? (
              <div className="auth-welcome">
                <div className="auth-panel-symbol"><Sparkles size={20} /></div>
                <p className="auth-panel-kicker">WELCOME TO VOLLEY</p>
                <h2>Make room<br />for one more <em>win.</em></h2>
                <p className="auth-panel-copy">Your matches and tournaments are waiting. Sign in to pick up right where the whistle left off.</p>
                <button className="auth-continue" type="button" onClick={() => navigate('sign-in')}>
                  SIGN IN TO YOUR ACCOUNT <ArrowRight size={16} />
                </button>
                <div className="auth-or"><span /> OR <span /></div>
                <button className="auth-create" type="button" onClick={() => navigate('sign-up')}>
                  Create a new account <ArrowRight size={15} />
                </button>
                <div className="auth-assurance"><Check size={14} /> Your matchday, always within reach.</div>
              </div>
            ) : (
              <>
                <button className="auth-back" type="button" onClick={() => navigate('welcome')}>
                  <ArrowLeft size={15} /> BACK TO WELCOME
                </button>
                <div className="auth-form-heading">
                  <span className="auth-panel-symbol">{view === 'sign-up' ? <UsersRound size={20} /> : <Volleyball size={20} />}</span>
                  <p className="auth-panel-kicker">{view === 'sign-up' ? 'JOIN THE RALLY' : 'GOOD TO HAVE YOU BACK'}</p>
                  <h2>{view === 'sign-up' ? 'Create your<br />player account.' : 'Welcome<br />back to <em>Volley.</em>'}</h2>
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
              </>
            )}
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
