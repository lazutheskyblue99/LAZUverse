import { useEffect, useRef, useState } from 'react';
import { ErrorBoundary } from './components/ErrorBoundary';
import { SearchModal } from './components/SearchModal';
import { ShellHeader } from './components/ShellHeader';
import { LazuProvider, useLazu } from './context/LazuContext';
import { DietHero, DietView } from './views/DietView';
import { FeelingHero, FeelingView } from './views/FeelingView';
import { FitnessHero, FitnessView } from './views/FitnessView';
import { HealthHero, HealthView } from './views/HealthView';
import { HistoryHero, HistoryView } from './views/HistoryView';
import { OverviewHero, OverviewView } from './views/OverviewView';
import { SettingsHero, SettingsView } from './views/SettingsView';

function HubContent() {
  const { activeModule, setActiveModule, isMobilePreview, toast } = useLazu();
  const [searchOpen, setSearchOpen] = useState(false);

  const [fitLogModalOpen, setFitLogModalOpen] = useState(false);
  const [dietQuickOpen, setDietQuickOpen] = useState(false);
  const [dietAgentFocusSignal, setDietAgentFocusSignal] = useState(0);
  const [healthQuickOpen, setHealthQuickOpen] = useState(false);
  const [healthModalOpen, setHealthModalOpen] = useState(false);
  const [feelingQuickOpen, setFeelingQuickOpen] = useState(false);
  const [feelingModalOpen, setFeelingModalOpen] = useState(false);
  const pendingMedQuickRef = useRef(false);

  useEffect(() => {
    setFitLogModalOpen(false);
    setDietQuickOpen(false);
    if (activeModule === 'med' && pendingMedQuickRef.current) {
      pendingMedQuickRef.current = false;
      setHealthQuickOpen(true);
    } else {
      setHealthQuickOpen(false);
    }
    setHealthModalOpen(false);
    setFeelingQuickOpen(false);
    setFeelingModalOpen(false);
  }, [activeModule]);

  const renderHero = () => {
    switch (activeModule) {
      case 'overview':
        return <OverviewHero />;
      case 'fit':
        return <FitnessHero onOpenLogModal={() => setFitLogModalOpen(true)} />;
      case 'eat':
        return (
          <DietHero
            quickOpen={dietQuickOpen}
            onToggleQuick={() => setDietQuickOpen((prev) => !prev)}
            onFocusAgent={() => setDietAgentFocusSignal((prev) => prev + 1)}
          />
        );
      case 'med':
        return (
          <HealthHero
            quickOpen={healthQuickOpen}
            onToggleQuick={() => setHealthQuickOpen((prev) => !prev)}
            onOpenModal={() => setHealthModalOpen(true)}
          />
        );
      case 'mind':
        return (
          <FeelingHero
            quickOpen={feelingQuickOpen}
            onToggleQuick={() => setFeelingQuickOpen((prev) => !prev)}
            onOpenModal={() => setFeelingModalOpen(true)}
          />
        );
      case 'history':
        return <HistoryHero />;
      case 'settings':
        return <SettingsHero />;
    }
  };

  const renderMain = () => {
    switch (activeModule) {
      case 'overview':
        return <OverviewView />;
      case 'fit':
        return (
          <FitnessView
            logModalOpen={fitLogModalOpen}
            onCloseLogModal={() => setFitLogModalOpen(false)}
          />
        );
      case 'eat':
        return (
          <DietView
            quickOpen={dietQuickOpen}
            onCloseQuick={() => setDietQuickOpen(false)}
            agentFocusSignal={dietAgentFocusSignal}
          />
        );
      case 'med':
        return (
          <HealthView
            quickOpen={healthQuickOpen}
            onCloseQuick={() => setHealthQuickOpen(false)}
            modalOpen={healthModalOpen}
            onCloseModal={() => setHealthModalOpen(false)}
          />
        );
      case 'mind':
        return (
          <FeelingView
            quickOpen={feelingQuickOpen}
            onCloseQuick={() => setFeelingQuickOpen(false)}
            modalOpen={feelingModalOpen}
            onCloseModal={() => setFeelingModalOpen(false)}
          />
        );
      case 'history':
        return <HistoryView />;
      case 'settings':
        return (
          <SettingsView
            onOpenMedQuickInput={() => {
              pendingMedQuickRef.current = true;
              setActiveModule('med');
            }}
          />
        );
    }
  };

  const shellContent = (
    <div className="relative z-10 min-h-screen flex flex-col text-light-on-surface dark:text-dark-on-surface font-body">
      <ShellHeader
        onOpenSearch={() => setSearchOpen(true)}
        heroContent={renderHero()}
      />
      {renderMain()}
    </div>
  );

  return (
    <div
      className={`lazu-glass-canvas ${
        isMobilePreview ? 'py-6 px-4' : ''
      }`}
    >
      {/* Subtle floating translucent glass facets matching reference backdrop */}
      <div className="lazu-glass-facets" aria-hidden="true">
        <div
          className="lazu-glass-facet"
          style={{
            top: '8%',
            left: '-1.5%',
            width: '92px',
            height: '132px',
            transform: 'rotate(-16deg)',
          }}
        />
        <div
          className="lazu-glass-facet"
          style={{
            top: '36%',
            right: '3%',
            width: '78px',
            height: '116px',
            transform: 'rotate(14deg)',
          }}
        />
        <div
          className="lazu-glass-facet"
          style={{
            bottom: '12%',
            left: '6%',
            width: '68px',
            height: '100px',
            transform: 'rotate(18deg)',
          }}
        />
        <div
          className="lazu-glass-facet"
          style={{
            bottom: '18%',
            right: '-2%',
            width: '108px',
            height: '148px',
            transform: 'rotate(-12deg)',
          }}
        />
      </div>

      {isMobilePreview ? (
        <div className="relative z-10 max-w-[420px] mx-auto rounded-[28px] overflow-hidden shadow-2xl border border-white/25 dark:border-white/20 lazu-glass-canvas">
          {shellContent}
        </div>
      ) : (
        shellContent
      )}

      <SearchModal open={searchOpen} onClose={() => setSearchOpen(false)} />

      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-5 right-5 z-50 inline-flex items-center gap-2 px-4 py-2.5 rounded-full lazu-glass-toast text-light-inverse-on-surface dark:text-dark-inverse-on-surface"
        >
          <span className="material-symbols-outlined text-[18px] text-success" aria-hidden="true">
            check_circle
          </span>
          <span className="font-label text-label-md">{toast}</span>
        </div>
      )}
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <LazuProvider>
        <HubContent />
      </LazuProvider>
    </ErrorBoundary>
  );
}
