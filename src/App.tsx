import { useEffect, useRef, useState } from 'react';
import { ErrorBoundary } from './components/ErrorBoundary';
import { SearchModal } from './components/SearchModal';
import { ShellHeader } from './components/ShellHeader';
import { LazuProvider, useLazu } from './context/LazuContext';
import { DietHero, DietView } from './views/DietView';
import { FeelingHero, FeelingView } from './views/FeelingView';
import { FitnessHero, FitnessView } from './views/FitnessView';
import { HealthHero, HealthView } from './views/HealthView';
import { OverviewHero, OverviewView } from './views/OverviewView';
import { ProfessionalHero, ProfessionalView } from './views/ProfessionalView';
import { SettingsHero, SettingsView } from './views/SettingsView';

function HubContent() {
  const { activeModule, setActiveModule, isMobilePreview, toast } = useLazu();
  const [searchOpen, setSearchOpen] = useState(false);

  const [fitLogModalOpen, setFitLogModalOpen] = useState(false);
  const [dietQuickOpen, setDietQuickOpen] = useState(false);
  const [healthQuickOpen, setHealthQuickOpen] = useState(false);
  const [healthModalOpen, setHealthModalOpen] = useState(false);
  const [feelingQuickOpen, setFeelingQuickOpen] = useState(false);
  const [feelingModalOpen, setFeelingModalOpen] = useState(false);
  const [workModalOpen, setWorkModalOpen] = useState(false);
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
    setWorkModalOpen(false);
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
      case 'work':
        return <ProfessionalHero onOpenUpdateModal={() => setWorkModalOpen(true)} />;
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
      case 'work':
        return (
          <ProfessionalView
            modalOpen={workModalOpen}
            onCloseModal={() => setWorkModalOpen(false)}
          />
        );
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
    <div className="min-h-screen flex flex-col bg-light-surface dark:bg-dark-surface text-light-on-surface dark:text-dark-on-surface font-body">
      <ShellHeader
        onOpenSearch={() => setSearchOpen(true)}
        heroContent={renderHero()}
      />
      {renderMain()}
    </div>
  );

  return (
    <div
      className={
        isMobilePreview
          ? 'min-h-screen bg-light-surface-container-high dark:bg-dark-background py-6 px-4'
          : ''
      }
    >
      {isMobilePreview ? (
        <div className="max-w-[420px] mx-auto rounded-[28px] overflow-hidden shadow-2xl border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface dark:bg-dark-surface">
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
          className="fixed bottom-5 right-5 z-50 inline-flex items-center gap-2 px-4 py-2.5 rounded-full bg-light-inverse-surface dark:bg-dark-inverse-surface text-light-inverse-on-surface dark:text-dark-inverse-on-surface shadow-lg"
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
