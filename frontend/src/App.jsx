import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity, ArrowLeft, ArrowRight, ArrowUpRight, Award, Check, ChevronRight, CircleHelp, Clock3,
  Download, LayoutDashboard, Moon, Plus, RotateCcw, Settings as SettingsIcon, Shield, Sparkles,
  Sun, Trophy, Volleyball
} from 'lucide-react';
import { UserButton } from '@clerk/react';
import { api } from './api.js';
import { subscribeToInstallPrompt, takeInstallPrompt } from './pwaInstall.js';

const initialSettings = {
  bestOf: 3,
  pointsPerSet: 25,
  tieBreakPoints: 15,
  winBy: 2
};
const preferencesKey = 'volley.preferences';

function readPreferences() {
  try {
    const saved = JSON.parse(localStorage.getItem(preferencesKey) || '{}');
    const savedSettings = saved.settings || {};
    const boundedInteger = (value, minimum, maximum, fallback) => {
      const number = Number(value);
      return Number.isInteger(number) && number >= minimum && number <= maximum ? number : fallback;
    };
    const bestOf = Number(savedSettings.bestOf);
    return {
      theme: saved.theme === 'dark' ? 'dark' : 'light',
      settings: {
        bestOf: [1, 3, 5].includes(bestOf) ? bestOf : initialSettings.bestOf,
        pointsPerSet: boundedInteger(savedSettings.pointsPerSet, 5, 99, initialSettings.pointsPerSet),
        tieBreakPoints: boundedInteger(savedSettings.tieBreakPoints, 5, 99, initialSettings.tieBreakPoints),
        winBy: boundedInteger(savedSettings.winBy, 2, 10, initialSettings.winBy)
      }
    };
  } catch {
    return { theme: 'light', settings: { ...initialSettings } };
  }
}

function formatDate(value) {
  return new Date(value).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}

function parsePlayers(value) {
  return value.split(',').map((name) => name.trim()).filter(Boolean);
}

function getKnockoutRounds(tournamentData) {
  return tournamentData.rounds.map((round) => {
    const remainingRounds = tournamentData.roundCount - round.roundNumber + 1;
    const label = round.roundNumber === tournamentData.roundCount
      ? 'FINAL'
      : round.roundNumber === 1 && round.byes.length > 0
        ? 'PLAY-IN ROUND'
        : remainingRounds === 2
          ? 'SEMI-FINALS'
          : remainingRounds === 3
            ? 'QUARTER-FINALS'
            : `ROUND OF ${2 ** remainingRounds}`;
    return { ...round, label };
  });
}

function FixtureCard({ match, label, onOpen }) {
  const completedScores = match.state.sets.map((set) => `${set.scoreA}–${set.scoreB}`).join('  ·  ');
  const currentScore = match.status === 'in-progress' ? `${match.state.scoreA}–${match.state.scoreB}` : '';
  const lastSet = match.state.sets.at(-1);
  const scoreA = match.status === 'in-progress' ? match.state.scoreA : lastSet?.scoreA;
  const scoreB = match.status === 'in-progress' ? match.state.scoreB : lastSet?.scoreB;
  const status = match.status === 'completed' ? 'FINAL' : match.status === 'in-progress' ? 'LIVE' : 'UP NEXT';
  return (
    <button className="fixture-graphic-card" type="button" onClick={() => onOpen(match)}>
      <span className="fixture-card-heading"><span>{label}</span><i className={`fixture-card-status ${match.status}`}>{status}</i></span>
      <span className={`fixture-card-team ${match.winner === match.teams.A ? 'winner' : ''}`}>
        <strong>{match.teams.A}</strong>{scoreA !== undefined && <b>{scoreA}</b>}
      </span>
      <span className={`fixture-card-team ${match.winner === match.teams.B ? 'winner' : ''}`}>
        <strong>{match.teams.B}</strong>{scoreB !== undefined && <b>{scoreB}</b>}
      </span>
      <span className="fixture-card-footer">{currentScore || completedScores || 'VS'} <ArrowRight size={14} /></span>
    </button>
  );
}

function App() {
  const [preferences, setPreferences] = useState(readPreferences);
  const [settingsDraft, setSettingsDraft] = useState(() => readPreferences().settings);
  const [installPrompt, setInstallPrompt] = useState(null);
  const [installMessage, setInstallMessage] = useState('');
  const [isAppInstalled, setIsAppInstalled] = useState(
    () => window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true
  );
  const [screen, setScreen] = useState('home');
  const [matches, setMatches] = useState([]);
  const [tournaments, setTournaments] = useState([]);
  const [tournamentData, setTournamentData] = useState(null);
  const [activeMatch, setActiveMatch] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState('');
  const [flashSide, setFlashSide] = useState('');
  const [notice, setNotice] = useState('');
  const [form, setForm] = useState({
    teamA: '',
    teamB: '',
    playersA: '',
    playersB: '',
    settings: { ...readPreferences().settings }
  });
  const [tournamentForm, setTournamentForm] = useState({
    name: '',
    format: 'round-robin',
    teams: ''
  });

  const loadOverview = useCallback(async () => {
    setIsLoading(true);
    setError('');
    try {
      const [matchRows, tournamentRows] = await Promise.all([api.matches(), api.tournaments()]);
      setMatches(matchRows);
      setTournaments(tournamentRows);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadOverview();
  }, [loadOverview]);

  useEffect(() => {
    const handleAppInstalled = () => {
      takeInstallPrompt();
      setIsAppInstalled(true);
      setInstallMessage('Volley was installed successfully.');
    };

    const unsubscribe = subscribeToInstallPrompt(setInstallPrompt);
    window.addEventListener('appinstalled', handleAppInstalled);
    return () => {
      unsubscribe();
      window.removeEventListener('appinstalled', handleAppInstalled);
    };
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(preferencesKey, JSON.stringify(preferences));
    } catch {
      setError('Could not save your preferences in this browser. Check storage availability and try again.');
    }
  }, [preferences]);

  const navigateHome = async () => {
    setScreen('home');
    setTournamentData(null);
    setActiveMatch(null);
    await loadOverview();
  };

  const createIndividualMatch = async (event) => {
    event.preventDefault();
    setIsSaving(true);
    setError('');
    try {
      const match = await api.createMatch({
        teamA: form.teamA,
        teamB: form.teamB,
        playersA: parsePlayers(form.playersA),
        playersB: parsePlayers(form.playersB),
        settings: form.settings
      });
      setActiveMatch(match);
      setScreen('scorer');
      setMatches((current) => [match, ...current]);
      setForm({
        teamA: '',
        teamB: '',
        playersA: '',
        playersB: '',
        settings: { ...preferences.settings }
      });
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setIsSaving(false);
    }
  };

  const createTournament = async (event) => {
    event.preventDefault();
    setIsSaving(true);
    setError('');
    try {
      const created = await api.createTournament({
        name: tournamentForm.name,
        format: tournamentForm.format,
        teams: tournamentForm.teams.split(/\r?\n/).map((team) => team.trim()).filter(Boolean)
      });
      setTournamentData(created);
      setScreen('tournament');
      setTournaments((current) => [{
        ...created.tournament,
        matchCount: created.totalMatchCount,
        scheduledCount: created.matches.length,
        completedCount: created.matches.filter((match) => match.status === 'completed').length
      }, ...current]);
      setTournamentForm({ name: '', format: 'round-robin', teams: '' });
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setIsSaving(false);
    }
  };

  const openTournament = async (id) => {
    setIsLoading(true);
    setError('');
    try {
      setTournamentData(await api.tournament(id));
      setScreen('tournament');
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setIsLoading(false);
    }
  };

  const openMatch = (match) => {
    setActiveMatch(match);
    setScreen('scorer');
    setError('');
  };

  const changePoint = async (side, delta = 1) => {
    if (!activeMatch || isSaving) return;
    setIsSaving(true);
    setError('');
    setFlashSide(side);
    window.setTimeout(() => setFlashSide(''), 280);
    const oldSetCount = activeMatch.state.sets.length;
    try {
      const updated = await api.score(activeMatch.id, side, delta);
      setActiveMatch(updated);
      if (!updated.tournamentId) {
        setMatches((current) => current.map((match) => match.id === updated.id ? updated : match));
      }
      if (updated.state.sets.length > oldSetCount) {
        setNotice(updated.status === 'completed' ? 'Match point. What a finish!' : 'Set secured!');
        window.setTimeout(() => setNotice(''), 2600);
      }
      if (updated.tournamentId) {
        setTournamentData(await api.tournament(updated.tournamentId));
      }
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setIsSaving(false);
    }
  };

  const undoPoint = async () => {
    if (!activeMatch || isSaving) return;
    setIsSaving(true);
    setError('');
    try {
      const updated = await api.undo(activeMatch.id);
      setActiveMatch(updated);
      if (!updated.tournamentId) {
        setMatches((current) => current.map((match) => match.id === updated.id ? updated : match));
      }
      if (updated.tournamentId) {
        setTournamentData(await api.tournament(updated.tournamentId));
      }
      setNotice('');
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setIsSaving(false);
    }
  };

  const completedSets = activeMatch?.state.sets || [];
  const teamWonSets = useMemo(() => ({
    A: completedSets.filter((set) => set.winner === 'A').length,
    B: completedSets.filter((set) => set.winner === 'B').length
  }), [completedSets]);

  const updateSetting = (key, value) => {
    setForm((current) => ({
      ...current,
      settings: { ...current.settings, [key]: Number(value) }
    }));
  };

  const updateSettingsDraft = (key, value) => {
    setSettingsDraft((current) => ({ ...current, [key]: Number(value) }));
  };

  const saveSettings = (event) => {
    event.preventDefault();
    const nextPreferences = { ...preferences, settings: settingsDraft };
    setPreferences(nextPreferences);
    setForm((current) => ({ ...current, settings: { ...settingsDraft } }));
  };

  const handleInstall = async () => {
    const promptEvent = takeInstallPrompt();
    if (!promptEvent) {
      setInstallMessage('To install Volley, open your browser menu and choose Install app or Add to Home Screen.');
      return;
    }

    try {
      await promptEvent.prompt();
      const { outcome } = await promptEvent.userChoice;
      setInstallMessage(outcome === 'accepted'
        ? 'Volley installation started.'
        : 'Installation cancelled. You can install Volley from your browser menu.');
      if (outcome === 'accepted') setIsAppInstalled(true);
    } catch {
      setError('Could not open the install prompt. Try installing Volley from your browser menu.');
    }
  };

  const pageHeader = (eyebrow, title, action = null) => (
    <header className="page-header">
      <div>
        <p className="eyebrow">{eyebrow}</p>
        <h1>{title}</h1>
      </div>
      {action}
    </header>
  );

  return (
    <div className="app-shell" data-theme={preferences.theme}>
      <aside className="sidebar">
        <button className="brand" type="button" onClick={navigateHome} aria-label="MATCHDAY home">
          <span className="brand-mark"><Volleyball size={21} strokeWidth={2.2} /></span>
          <span>MATCHDAY</span>
        </button>
        <div className="sidebar-label">WORKSPACE</div>
        <nav className="side-nav" aria-label="Main navigation">
          <button className={screen === 'home' ? 'nav-item active' : 'nav-item'} onClick={navigateHome} aria-label="Dashboard" title="Dashboard">
            <LayoutDashboard size={17} /><span>Dashboard</span>
          </button>
          <button className={screen === 'tournaments' || screen === 'tournament' || screen === 'create-tournament' ? 'nav-item active' : 'nav-item'} onClick={() => { setError(''); setScreen('tournaments'); }} aria-label="Tournaments" title="Tournaments">
            <Trophy size={17} /><span>Tournaments</span>
          </button>
          <button className={screen === 'history' ? 'nav-item active' : 'nav-item'} onClick={() => { setError(''); setScreen('history'); }} aria-label="Match History" title="Match History">
            <Clock3 size={17} /><span>Match History</span>
          </button>
          <button className={screen === 'settings' ? 'nav-item active' : 'nav-item'} onClick={() => { setError(''); setScreen('settings'); }} aria-label="Settings" title="Settings">
            <SettingsIcon size={17} /><span>Settings</span>
          </button>
        </nav>
        <div className="sidebar-bottom">
          <div className="offline-chip"><span className="online-dot" /> YOUR COURTSIDE HQ</div>
          <p>Your matches are saved<br />on this device.</p>
        </div>
      </aside>

      <main className="main-content">
        <div className="topline">
          <div className="breadcrumb">MATCHDAY <span>/</span> {screen === 'home' ? 'DASHBOARD' : screen.replace('-', ' ').toUpperCase()}</div>
          <div className="topline-actions">
            <div className="local-status"><span className="online-dot" /> LOCAL DATABASE</div>
            {!isAppInstalled && (
              <button
                className="install-app-button"
                type="button"
                onClick={handleInstall}
                aria-label={installPrompt ? 'Install Volley app' : 'Show how to install Volley'}
                title="Install Volley"
              >
                <Download size={14} /><span>INSTALL APP</span>
              </button>
            )}
            <UserButton />
          </div>
        </div>
        {installMessage && (
          <div className="install-message" role="status">
            <span>{installMessage}</span>
            <button type="button" onClick={() => setInstallMessage('')} aria-label="Dismiss install message">×</button>
          </div>
        )}
        {error && (
          <div className="error-banner" role="alert">
            <span>{error}</span>
            {screen === 'home' && <button className="error-retry" type="button" onClick={loadOverview}>RETRY</button>}
            <button type="button" onClick={() => setError('')} aria-label="Dismiss error">×</button>
          </div>
        )}

        {screen === 'home' && (
          <>
            {pageHeader('COURTSIDE / OVERVIEW', 'Dashboard')}
            <section className="dashboard-stat-grid" aria-label="Matchday summary">
              <article className="dashboard-stat-card">
                <span className="dashboard-stat-icon"><Volleyball size={18} /></span>
                <span className="dashboard-stat-copy"><small>INDIVIDUAL MATCHES</small><strong>{isLoading ? '—' : matches.length}</strong><span>Saved in your match history</span></span>
              </article>
              <article className="dashboard-stat-card">
                <span className="dashboard-stat-icon live-stat-icon"><Activity size={18} /></span>
                <span className="dashboard-stat-copy"><small>LIVE RIGHT NOW</small><strong>{isLoading ? '—' : matches.filter((match) => match.status === 'in-progress').length}</strong><span>Matches currently in play</span></span>
              </article>
              <article className="dashboard-stat-card">
                <span className="dashboard-stat-icon tournament-stat-icon"><Trophy size={18} /></span>
                <span className="dashboard-stat-copy"><small>YOUR TOURNAMENTS</small><strong>{isLoading ? '—' : tournaments.length}</strong><span>Hosted from this workspace</span></span>
              </article>
            </section>

            <section className="dashboard-actions-section">
              <div className="section-heading"><div><p className="eyebrow">QUICK ACTIONS</p><h2>What would you like to do?</h2></div></div>
              <div className="quick-action-grid">
                <button className="quick-action-card match-action" type="button" onClick={() => { setError(''); setScreen('create-match'); }}>
                  <span className="quick-action-icon"><Volleyball size={22} /></span>
                  <span className="quick-action-copy"><small>LIVE SCORING</small><strong>Start a new match</strong><span>Set up teams and rules, then track every point.</span></span>
                  <ArrowUpRight className="quick-action-arrow" size={18} />
                </button>
                <button className="quick-action-card tournament-action" type="button" onClick={() => { setError(''); setScreen('create-tournament'); }}>
                  <span className="quick-action-icon"><Trophy size={22} /></span>
                  <span className="quick-action-copy"><small>HOST AN EVENT</small><strong>Create a tournament</strong><span>Add teams and get a schedule built for you.</span></span>
                  <ArrowUpRight className="quick-action-arrow" size={18} />
                </button>
              </div>
            </section>

            <div className="dashboard-feed-grid">
              <section className="section-block dashboard-feed-card">
                <div className="section-heading"><div><p className="eyebrow">MATCH HISTORY</p><h2>Recent matches</h2></div><button className="text-link" onClick={() => setScreen('history')}>ALL MATCHES <ArrowRight size={15} /></button></div>
                {isLoading ? <div className="loading-panel">Loading matches...</div> : matches.length === 0 ? (
                  <div className="empty-panel"><div className="empty-icon"><Volleyball size={20} /></div><div><strong>No matches yet.</strong><p>Your scores and results will appear here.</p></div></div>
                ) : <div className="recent-list">{matches.slice(0, 4).map((match) => (
                  <button className="recent-row" key={match.id} onClick={() => openMatch(match)}>
                    <div className="recent-match"><span>{match.teams.A}</span><b>vs</b><span>{match.teams.B}</span></div>
                    <div className="recent-meta"><span className={`status-dot ${match.status}`} />{match.status === 'completed' ? 'COMPLETED' : match.status === 'scheduled' ? 'READY' : 'IN PLAY'}<i />{formatDate(match.createdAt)}</div>
                    <ChevronRight className="recent-chevron" size={17} />
                  </button>
                ))}</div>}
              </section>
              <section className="section-block dashboard-feed-card">
                <div className="section-heading"><div><p className="eyebrow">TOURNAMENTS</p><h2>Your events</h2></div><button className="text-link" onClick={() => setScreen('tournaments')}>VIEW ALL <ArrowRight size={15} /></button></div>
                {isLoading ? <div className="loading-panel">Loading tournaments...</div> : tournaments.length === 0 ? (
                  <div className="empty-panel"><div className="empty-icon"><Trophy size={20} /></div><div><strong>No tournaments hosted yet.</strong><p>Create one to generate fixtures and standings.</p></div></div>
                ) : <div className="recent-list">{tournaments.slice(0, 4).map((tournament) => (
                  <button className="recent-row dashboard-tournament-item" key={tournament.id} onClick={() => openTournament(tournament.id)}>
                    <span className="tournament-row-icon"><Trophy size={16} /></span>
                    <span className="tournament-row-name"><strong>{tournament.name}</strong><small>{tournament.format === 'round-robin' ? 'ROUND ROBIN' : 'KNOCKOUT'} · {tournament.teams.length} TEAMS</small></span>
                    <ChevronRight className="recent-chevron" size={17} />
                  </button>
                ))}</div>}
              </section>
            </div>
          </>
        )}

        {screen === 'tournaments' && (
          <>
            {pageHeader('YOUR SEASON / TOURNAMENTS', 'Tournaments', <button className="primary-button" onClick={() => { setError(''); setScreen('create-tournament'); }}><Plus size={16} /> Create Tournament</button>)}
            {tournaments.length === 0 ? (
              <div className="empty-panel large-empty"><div className="empty-icon"><Trophy size={20} /></div><div><strong>Your first tournament is waiting.</strong><p>Set the format, add your teams, and get your fixtures underway.</p></div></div>
            ) : <div className="tournament-list tournament-view-list">{tournaments.map((tournament) => (
              <button className="tournament-row" key={tournament.id} onClick={() => openTournament(tournament.id)}>
                <span className="tournament-row-icon"><Award size={18} /></span>
                <span className="tournament-row-name"><strong>{tournament.name}</strong><small>{tournament.format === 'round-robin' ? 'ROUND ROBIN' : 'KNOCKOUT'} · {tournament.teams.length} TEAMS</small></span>
                <span className="tournament-progress">{tournament.completedCount}/{tournament.matchCount} MATCHES</span><ChevronRight size={17} />
              </button>
            ))}</div>}
          </>
        )}

        {screen === 'create-match' && (
          <>
            {pageHeader('INDIVIDUAL MATCH / SETUP', 'Set up the match', <button className="back-button" onClick={navigateHome}><ArrowLeft size={16} /> BACK</button>)}
            <form className="form-panel" onSubmit={createIndividualMatch}>
              <div className="form-intro"><Volleyball size={20} /><div><strong>Two teams, one scoreboard.</strong><span>Names and settings can be adjusted before the first serve.</span></div></div>
              <div className="team-form-grid">
                <label className="field-card"><span className="field-label"><i className="team-dot dot-a" /> TEAM A</span><input required maxLength="80" value={form.teamA} onChange={(event) => setForm({ ...form, teamA: event.target.value })} placeholder="e.g. Northside" /><small>Player names, separated by commas</small><input className="player-input" value={form.playersA} onChange={(event) => setForm({ ...form, playersA: event.target.value })} placeholder="Alex, Jordan, Sam..." aria-label="Team A players" /></label>
                <label className="field-card"><span className="field-label"><i className="team-dot dot-b" /> TEAM B</span><input required maxLength="80" value={form.teamB} onChange={(event) => setForm({ ...form, teamB: event.target.value })} placeholder="e.g. Westside" /><small>Player names, separated by commas</small><input className="player-input" value={form.playersB} onChange={(event) => setForm({ ...form, playersB: event.target.value })} placeholder="Casey, Riley, Taylor..." aria-label="Team B players" /></label>
              </div>
              <div className="settings-title"><span>MATCH RULES</span><i /></div>
              <div className="settings-grid">
                <label className="setting-field"><span>MATCH LENGTH</span><select value={form.settings.bestOf} onChange={(event) => updateSetting('bestOf', event.target.value)}><option value="1">1 set</option><option value="3">Best of 3 sets</option><option value="5">Best of 5 sets</option></select></label>
                <label className="setting-field"><span>POINTS PER SET</span><input type="number" min="5" max="99" value={form.settings.pointsPerSet} onChange={(event) => updateSetting('pointsPerSet', event.target.value)} /></label>
                <label className="setting-field"><span>DECIDING SET</span><input type="number" min="5" max="99" value={form.settings.tieBreakPoints} onChange={(event) => updateSetting('tieBreakPoints', event.target.value)} /></label>
                <label className="setting-field"><span>WIN BY</span><input type="number" min="2" max="10" value={form.settings.winBy} onChange={(event) => updateSetting('winBy', event.target.value)} /></label>
              </div>
              <p className="rules-note"><CircleHelp size={15} /> {form.settings.bestOf === 1
                ? `One set to ${form.settings.pointsPerSet}; win by ${form.settings.winBy}.`
                : `Sets require a ${form.settings.winBy}-point lead; the deciding set is played to ${form.settings.tieBreakPoints}.`}</p>
              <div className="form-actions"><span>Saved locally as you play.</span><button className="primary-button" disabled={isSaving}>{isSaving ? 'CREATING...' : 'START MATCH'} <ArrowRight size={16} /></button></div>
            </form>
          </>
        )}

        {screen === 'settings' && (
          <>
            {pageHeader('YOUR WORKSPACE / PREFERENCES', 'Make it yours.')}
            <form className="form-panel preferences-panel" onSubmit={saveSettings}>
              <div className="form-intro"><SettingsIcon size={20} /><div><strong>Set up your courtside workspace.</strong><span>These preferences stay saved on this device.</span></div></div>
              <div className="settings-title"><span>APPEARANCE</span><i /></div>
              <div className="theme-options" role="group" aria-label="Color theme">
                <button className={preferences.theme === 'dark' ? 'theme-option selected' : 'theme-option'} type="button" onClick={() => setPreferences((current) => ({ ...current, theme: 'dark' }))}>
                  <Moon size={18} /><span><strong>Night court</strong><small>Dark theme</small></span>{preferences.theme === 'dark' && <Check size={16} />}
                </button>
                <button className={preferences.theme === 'light' ? 'theme-option selected' : 'theme-option'} type="button" onClick={() => setPreferences((current) => ({ ...current, theme: 'light' }))}>
                  <Sun size={18} /><span><strong>Day court</strong><small>Light theme</small></span>{preferences.theme === 'light' && <Check size={16} />}
                </button>
              </div>
              <div className="settings-title preferences-rules-title"><span>DEFAULT MATCH RULES</span><i /></div>
              <div className="settings-grid">
                <label className="setting-field"><span>MATCH LENGTH</span><select value={settingsDraft.bestOf} onChange={(event) => updateSettingsDraft('bestOf', event.target.value)}><option value="1">1 set</option><option value="3">Best of 3 sets</option><option value="5">Best of 5 sets</option></select></label>
                <label className="setting-field"><span>POINTS PER SET</span><input type="number" min="5" max="99" value={settingsDraft.pointsPerSet} onChange={(event) => updateSettingsDraft('pointsPerSet', event.target.value)} /></label>
                <label className="setting-field"><span>DECIDING SET</span><input type="number" min="5" max="99" value={settingsDraft.tieBreakPoints} onChange={(event) => updateSettingsDraft('tieBreakPoints', event.target.value)} /></label>
                <label className="setting-field"><span>WIN BY</span><input type="number" min="2" max="10" value={settingsDraft.winBy} onChange={(event) => updateSettingsDraft('winBy', event.target.value)} /></label>
              </div>
              <p className="rules-note"><CircleHelp size={15} /> New matches use these defaults. You can still change rules before each match.</p>
              <div className="form-actions"><span>Only stored in this browser.</span><button className="primary-button"><Check size={15} /> SAVE PREFERENCES</button></div>
            </form>
          </>
        )}

        {screen === 'create-tournament' && (
          <>
            {pageHeader('TOURNAMENT / SETUP', 'Build your tournament', <button className="back-button" onClick={navigateHome}><ArrowLeft size={16} /> BACK</button>)}
            <form className="form-panel tournament-form" onSubmit={createTournament}>
              <div className="form-intro"><Trophy size={20} /><div><strong>Make it a day to remember.</strong><span>Fixtures and live standings are created as soon as you begin.</span></div></div>
              <label className="setting-field full-field"><span>TOURNAMENT NAME</span><input required maxLength="80" value={tournamentForm.name} onChange={(event) => setTournamentForm({ ...tournamentForm, name: event.target.value })} placeholder="e.g. Summer Court Classic" /></label>
              <div className="format-options" role="radiogroup" aria-label="Tournament format">
                <button className={tournamentForm.format === 'round-robin' ? 'format-option selected' : 'format-option'} type="button" role="radio" aria-checked={tournamentForm.format === 'round-robin'} onClick={() => setTournamentForm({ ...tournamentForm, format: 'round-robin' })}>
                  <span className="format-check" /><strong>Round robin</strong><small>Everyone plays everyone, organized into rounds.</small>
                </button>
                <button className={tournamentForm.format === 'knockout' ? 'format-option selected' : 'format-option'} type="button" role="radio" aria-checked={tournamentForm.format === 'knockout'} onClick={() => setTournamentForm({ ...tournamentForm, format: 'knockout' })}>
                  <span className="format-check" /><strong>Knockout</strong><small>Seeded bracket, visible byes, winner advances.</small>
                </button>
              </div>
              <label className="setting-field full-field team-textarea-label"><span>PARTICIPANTS <small>ONE PER LINE · 2–24 ENTRIES{tournamentForm.format === 'knockout' ? ' · ENTRY ORDER SETS SEEDS' : ''}</small></span><textarea required rows="7" value={tournamentForm.teams} onChange={(event) => setTournamentForm({ ...tournamentForm, teams: event.target.value })} placeholder={'Northside\nWestside\nBeach Club\nCourt Kings'} /></label>
              <div className="form-actions"><span>Fixture scores are saved on this device.</span><button className="primary-button" disabled={isSaving}>{isSaving ? 'CREATING...' : 'CREATE TOURNAMENT'} <ArrowRight size={16} /></button></div>
            </form>
          </>
        )}

        {screen === 'scorer' && activeMatch && (
          <>
            <header className="score-header">
              <button className="back-button" onClick={() => activeMatch.tournamentId && tournamentData ? setScreen('tournament') : navigateHome()}><ArrowLeft size={16} /> {activeMatch.tournamentId ? 'TOURNAMENT' : 'OVERVIEW'}</button>
              <div className="score-match-meta"><span className={`live-badge ${activeMatch.status}`}>{activeMatch.status === 'completed' ? 'FINAL' : activeMatch.status === 'scheduled' ? 'READY' : 'LIVE'}</span><span>{activeMatch.tournamentName || 'INDIVIDUAL MATCH'}</span><i />{activeMatch.settings.bestOf === 1 ? '1 SET MATCH' : `BEST OF ${activeMatch.settings.bestOf}`}</div>
              <button className="undo-button" onClick={undoPoint} disabled={isSaving || activeMatch.state.history.length === 0} aria-label="Undo the last point"><RotateCcw size={15} /> UNDO</button>
            </header>
            <section className="scoreboard">
              <div className="scoreboard-topline"><span>SET {activeMatch.state.currentSet}{activeMatch.settings.bestOf > 1 && activeMatch.state.currentSet === activeMatch.settings.bestOf ? ' · DECIDER' : ''}</span><span>FIRST TO {activeMatch.settings.bestOf > 1 && activeMatch.state.currentSet === activeMatch.settings.bestOf ? activeMatch.settings.tieBreakPoints : activeMatch.settings.pointsPerSet} · WIN BY {activeMatch.settings.winBy}</span></div>
              {notice && <div className="celebration" role="status"><Sparkles size={17} /> {notice} <Sparkles size={17} /></div>}
              <div className="teams-score">
                {['A', 'B'].map((side) => {
                  const team = side === 'A' ? activeMatch.teams.A : activeMatch.teams.B;
                  const score = side === 'A' ? activeMatch.state.scoreA : activeMatch.state.scoreB;
                  const players = side === 'A' ? activeMatch.teams.playersA : activeMatch.teams.playersB;
                  const hasWon = activeMatch.status === 'completed' && activeMatch.winner === team;
                  return (
                    <div className={`team-score team-${side.toLowerCase()} ${flashSide === side ? 'point-flash' : ''} ${hasWon ? 'match-winner' : ''}`} key={side}>
                      <div className="team-score-top"><span className="team-side">{side === 'A' ? 'HOME' : 'AWAY'}</span>{hasWon && <span className="winner-tag"><Trophy size={13} /> WINNER</span>}</div>
                      <h2>{team}</h2>
                      {players.length > 0 && <p className="players-line">{players.join(' · ')}</p>}
                      <div className="score-number" aria-live="polite" aria-label={`${team}: ${score}`}>{score}</div>
                      <div className="sets-won">{Array.from({ length: Math.floor(activeMatch.settings.bestOf / 2) + 1 }).map((_, index) => <i key={index} className={index < teamWonSets[side] ? 'set-dot earned' : 'set-dot'} />)}<span>{teamWonSets[side]} SETS</span></div>
                      <div className="score-controls">
                        <button className="minus-score" onClick={() => changePoint(side, -1)} disabled={isSaving || score === 0 || activeMatch.status === 'completed'} aria-label={`Remove one point from ${team}`}>−</button>
                        <button className="add-score" onClick={() => changePoint(side)} disabled={isSaving || activeMatch.status === 'completed'} aria-label={`Add one point to ${team}`}><Plus size={24} /> <span>POINT</span></button>
                      </div>
                    </div>
                  );
                })}
              </div>
              <div className="set-history">
                <div className="set-history-label">SET SCORES</div>
                {completedSets.length === 0 ? <span className="set-history-empty">The opening serve is yours.</span> : completedSets.map((set) => (
                  <div className="set-score-chip" key={set.number}><span>SET {set.number}</span><strong className={set.winner === 'A' ? 'score-a' : ''}>{set.scoreA}</strong><span>—</span><strong className={set.winner === 'B' ? 'score-b' : ''}>{set.scoreB}</strong></div>
                ))}
                {activeMatch.status === 'completed' && <div className="match-result"><Trophy size={15} /> {activeMatch.winner} TAKES THE MATCH</div>}
              </div>
            </section>
            <p className="score-footnote"><span className="online-dot" /> Every point is saved automatically <i /> Undo is available until the match ends</p>
          </>
        )}

        {screen === 'history' && (
          <>
            {pageHeader('LOCAL ARCHIVE / MATCH HISTORY', 'Every match has a story.', <button className="back-button" onClick={navigateHome}><ArrowLeft size={16} /> OVERVIEW</button>)}
            <div className="device-history-note history-device-note"><Shield size={15} /><span>This device’s history</span><i /> Match history is saved separately on each device.</div>
            {isLoading ? <div className="loading-panel">Loading match history...</div> : matches.length === 0 ? (
              <div className="empty-panel large-empty"><div className="empty-icon"><Clock3 size={20} /></div><div><strong>No matches in the archive yet.</strong><p>Your individual match results will be saved here.</p></div></div>
            ) : (
              <div className="history-table">
                <div className="history-table-head"><span>MATCHUP</span><span>RESULT</span><span>DATE</span><span>STATUS</span><span /></div>
                {matches.map((match) => (
                  <button className="history-row" key={match.id} onClick={() => openMatch(match)}>
                    <span className="history-matchup"><strong>{match.teams.A}</strong><small>vs</small><strong>{match.teams.B}</strong></span>
                    <span className="history-result">{match.state.sets.map((set) => `${set.scoreA}–${set.scoreB}`).join('  ·  ') || '—'}</span>
                    <span>{formatDate(match.createdAt)}</span>
                    <span className={`history-status ${match.status}`}><i />{match.status === 'completed' ? 'COMPLETED' : match.status === 'scheduled' ? 'READY' : 'IN PLAY'}</span>
                    <ChevronRight size={17} />
                  </button>
                ))}
              </div>
            )}
          </>
        )}

        {screen === 'tournament' && tournamentData && (
          <>
            <header className="tournament-detail-header">
              <button className="back-button" onClick={navigateHome}><ArrowLeft size={16} /> OVERVIEW</button>
              <div className="tournament-title-row"><div><p className="eyebrow">{tournamentData.tournament.format === 'round-robin' ? 'ROUND ROBIN' : 'KNOCKOUT'} · {tournamentData.tournament.teams.length} TEAMS</p><h1>{tournamentData.tournament.name}</h1></div><div className="tournament-total"><strong>{tournamentData.matches.filter((match) => match.status === 'completed').length}<span>/{tournamentData.totalMatchCount}</span></strong><small>{tournamentData.roundCount} ROUNDS · {tournamentData.totalMatchCount} MATCHES</small></div></div>
            </header>
            <section className="section-block standings-section">
              <div className="section-heading"><div><p className="eyebrow">LIVE TABLE</p><h2>Standings</h2></div><span className="section-note">2 POINTS FOR A WIN</span></div>
              <div className="standings-table">
                <div className="standings-head"><span>RANK / TEAM</span><span>MP</span><span>W</span><span>L</span><span>SETS</span><span>PTS</span></div>
                {tournamentData.standings.map((row) => (
                  <div className={`standings-row ${row.rank === 1 && row.points > 0 ? 'leader' : ''}`} key={row.team}>
                    <span className="rank-team"><b>{String(row.rank).padStart(2, '0')}</b>{row.rank === 1 && row.points > 0 && <Trophy size={15} />}<strong>{row.team}</strong></span>
                    <span>{row.played}</span><span>{row.wins}</span><span>{row.losses}</span><span>{row.setsWon} : {row.setsLost}</span><strong className="standings-points">{row.points}</strong>
                  </div>
                ))}
              </div>
            </section>
            <section className="section-block fixtures-section">
              <div className="section-heading"><div><p className="eyebrow">TOURNAMENT SCHEDULE</p><h2>Fixtures</h2></div><span className="section-note">{tournamentData.totalMatchCount} MATCHES · {tournamentData.roundCount} ROUNDS</span></div>
              {tournamentData.tournament.format === 'knockout' ? (
                <div className="fixture-board knockout-board" aria-label="Tournament knockout bracket">
                  {getKnockoutRounds(tournamentData).map((round) => (
                    <section className="fixture-round" key={round.roundNumber}>
                      <div className="fixture-round-title"><h3>{round.label}</h3><small>{round.matches.length}/{round.expectedMatchCount} READY</small></div>
                      {round.byes.length > 0 && (
                        <div className="fixture-bye-list">
                          <span>FIRST-ROUND BYES</span>
                          {round.byes.map((bye) => <p key={bye.team}><strong>{bye.team}</strong>{bye.seed && <small>SEED #{bye.seed}</small>}</p>)}
                        </div>
                      )}
                      <div className="fixture-round-cards">
                        {round.matches.map((match, index) => <FixtureCard key={match.id} match={match} label={`MATCH ${String(index + 1).padStart(2, '0')}`} onOpen={openMatch} />)}
                        {round.matches.length === 0 && Array.from({ length: round.expectedMatchCount }, (_, index) => (
                          <article className="fixture-pending-card" key={`pending-${round.roundNumber}-${index}`}>
                            <span>MATCH {String(index + 1).padStart(2, '0')} · PENDING</span>
                            <strong>{round.matchups?.[index]?.[0] || 'Winner from previous round'}</strong>
                            <i>vs</i>
                            <strong>{round.matchups?.[index]?.[1] || 'Winner from previous round'}</strong>
                          </article>
                        ))}
                      </div>
                    </section>
                  ))}
                </div>
              ) : (
                <div className="fixture-board round-robin-board" aria-label="Tournament fixture schedule">
                  {tournamentData.rounds.map((round) => (
                    <section className="fixture-round" key={round.roundNumber}>
                      <div className="fixture-round-title"><h3>ROUND {String(round.roundNumber).padStart(2, '0')}</h3><small>{round.matches.length} MATCHES</small></div>
                      {round.byes.length > 0 && (
                        <div className="fixture-bye-list">
                          <span>BYE THIS ROUND</span>
                          {round.byes.map((bye) => <p key={bye.team}><strong>{bye.team}</strong><small>NO MATCH SCHEDULED</small></p>)}
                        </div>
                      )}
                      <div className="fixture-round-cards">
                        {round.matches.map((match, index) => <FixtureCard key={match.id} match={match} label={`MATCH ${String(index + 1).padStart(2, '0')}`} onOpen={openMatch} />)}
                      </div>
                    </section>
                  ))}
                </div>
              )}
            </section>
          </>
        )}

        <footer className="app-footer"><span>MATCHDAY <i>·</i> THE GAME, ORGANIZED.</span><span><span className="online-dot" /> MATCH DATA STAYS ON THIS DEVICE</span></footer>
      </main>
    </div>
  );
}

export default App;
