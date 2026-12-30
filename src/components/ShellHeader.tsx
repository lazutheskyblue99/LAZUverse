import { useEffect, useRef, useState } from 'react';
import { useLazu } from '../context/LazuContext';
import type { ModuleId } from '../types/lazuverse';
import { Avatar } from './Avatar';

interface NavTab {
  id: ModuleId;
  label: string;
  icon: string;
}

const NAV_TABS: NavTab[] = [
  { id: 'overview', label: 'Overview', icon: 'dashboard' },
  { id: 'fit', label: 'LAZUFit', icon: 'fitness_center' },
  { id: 'eat', label: 'LAZUEat', icon: 'restaurant' },
  { id: 'med', label: 'LAZUMed', icon: 'monitor_heart' },
  { id: 'mind', label: 'LAZUMind', icon: 'mood' },
  { id: 'history', label: 'History', icon: 'history' },
  { id: 'settings', label: 'Settings', icon: 'settings' },
];

interface ShellHeaderProps {
  onOpenSearch: () => void;
  heroContent: React.ReactNode;
}

export function ShellHeader({ onOpenSearch, heroContent }: ShellHeaderProps) {
  const {
    activeModule,
    setActiveModule,
    isMobilePreview,
    toggleMobilePreview,
    darkMode,
    toggleDarkMode,
    user,
    syncingCloud,
    signInWithGoogle,
    signOutUser,
    gymPlans,
    hub,
    activityHistory,
    unreadNotifications,
    markNotificationsRead,
  } = useLazu();

  const [notifOpen, setNotifOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const [logoError, setLogoError] = useState(false);
  const notifRef = useRef<HTMLDivElement>(null);
  const accountRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      const target = e.target as Node;
      if (notifRef.current && !notifRef.current.contains(target)) {
        setNotifOpen(false);
      }
      if (accountRef.current && !accountRef.current.contains(target)) {
        setAccountOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  const activeReminders = gymPlans.filter((p) => p.remind);
  const remainingWaterMl = Math.max(0, Math.round((2.5 - hub.waterLiters) * 1000));

  return (
    <div
      className={`lazu-hero-band ${
        isMobilePreview ? 'pt-3 pb-16' : 'pt-4 md:pt-5 pb-16 md:pb-24'
      }`}
    >
      <div
        className={`max-w-[1200px] mx-auto ${
          isMobilePreview ? 'px-3' : 'px-4 md:px-6 lg:px-8'
        }`}
      >
        <header
          className={`lazu-glass-header rounded-[20px] ${
            isMobilePreview ? 'px-3 py-2.5 gap-2' : 'px-4 md:px-5 py-3 gap-2 lg:gap-4'
          } flex items-center justify-between`}
        >
        <button
          type="button"
          onClick={() => setActiveModule('overview')}
          className="inline-flex items-center gap-2 md:gap-2.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60 rounded-xl pr-1 text-left shrink-0"
        >
          <span
            className={`inline-flex items-center justify-center ${
              isMobilePreview ? 'w-9 h-9 p-1' : 'w-9 h-9 md:w-10 md:h-10 p-1'
            } rounded-xl bg-white/15 border border-white/25 text-white shadow-sm overflow-hidden shrink-0`}
          >
            {!logoError ? (
              <img
                src="/assets/aistudio/Gemini_Generated_Image_7els8t7els8t7els_7e9a0477.png"
                alt="LAZUverse logo"
                referrerPolicy="no-referrer"
                onError={() => setLogoError(true)}
                className="w-full h-full object-contain"
              />
            ) : (
              <span
                className={`material-symbols-outlined ${
                  isMobilePreview ? 'text-[20px]' : 'text-[20px] md:text-[22px]'
                }`}
                style={{ fontVariationSettings: "'FILL' 1" }}
                aria-hidden="true"
              >
                hexagon
              </span>
            )}
          </span>
          <span
            className={`font-headline ${
              isMobilePreview ? 'text-title-md' : 'text-title-md md:text-title-lg'
            } text-white whitespace-nowrap`}
          >
            LAZUverse
          </span>
        </button>

        {/* Desktop Glass Navigation */}
        {!isMobilePreview && (
          <nav
            aria-label="Primary"
            className="hidden lg:inline-flex items-center gap-0.5 xl:gap-1 p-1 rounded-[14px] bg-white/[0.06] border border-white/15 min-w-0 max-w-full overflow-x-auto no-scrollbar"
          >
            {NAV_TABS.map((tab) => {
              const isActive = activeModule === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveModule(tab.id)}
                  aria-current={isActive ? 'page' : undefined}
                  className={`inline-flex items-center gap-1 xl:gap-1.5 px-2.5 xl:px-3 py-1.5 rounded-[10px] whitespace-nowrap shrink-0 transition-all duration-state-change ${
                    isActive
                      ? 'bg-white/20 text-white border border-white/35 shadow-sm'
                      : 'text-white/80 border border-transparent hover:bg-white/12 hover:text-white'
                  }`}
                >
                  <span className="material-symbols-outlined text-[16px] xl:text-[17px]" aria-hidden="true">
                    {tab.icon}
                  </span>
                  <span className="font-label text-label-sm xl:text-label-md">{tab.label}</span>
                </button>
              );
            })}
          </nav>
        )}

        {/* Right Controls */}
        <div className="flex items-center gap-1.5 xl:gap-2 shrink-0">
          <button
            type="button"
            onClick={toggleMobilePreview}
            aria-label={isMobilePreview ? 'Switch to web view' : 'Switch to mobile view'}
            title={isMobilePreview ? 'Switch to web view' : 'Switch to mobile view'}
            className={`hidden md:inline-flex items-center justify-center ${
              isMobilePreview ? 'w-9 h-9' : 'w-9 h-9 xl:w-10 xl:h-10'
            } rounded-full bg-white/[0.08] border border-white/20 text-white hover:bg-white/20 transition-colors duration-state-change`}
          >
            <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
              {isMobilePreview ? 'desktop_windows' : 'smartphone'}
            </span>
          </button>

          <button
            type="button"
            onClick={onOpenSearch}
            aria-label="Search modules"
            className={`inline-flex items-center justify-center ${
              isMobilePreview ? 'w-9 h-9' : 'w-9 h-9 xl:w-10 xl:h-10'
            } rounded-full bg-white/[0.08] border border-white/20 text-white hover:bg-white/20 transition-colors duration-state-change`}
          >
            <span
              className={`material-symbols-outlined ${
                isMobilePreview ? 'text-[18px]' : 'text-[18px] xl:text-[20px]'
              }`}
              aria-hidden="true"
            >
              search
            </span>
          </button>

          {/* Notifications */}
          <div className="relative" ref={notifRef}>
            <button
              type="button"
              onClick={() => {
                setNotifOpen((prev) => !prev);
                setAccountOpen(false);
                markNotificationsRead();
              }}
              aria-label="Notifications"
              aria-expanded={notifOpen}
              className={`relative inline-flex items-center justify-center ${
                isMobilePreview ? 'w-9 h-9' : 'w-9 h-9 xl:w-10 xl:h-10'
              } rounded-full bg-white/[0.08] border border-white/20 text-white hover:bg-white/20 transition-colors duration-state-change`}
            >
              <span
                className={`material-symbols-outlined ${
                  isMobilePreview ? 'text-[18px]' : 'text-[18px] xl:text-[20px]'
                }`}
                aria-hidden="true"
              >
                notifications
              </span>
              {unreadNotifications && (
                <span
                  role="status"
                  aria-label="Unread updates"
                  className="absolute top-1.5 right-1.5 md:top-2 md:right-2 w-2 h-2 md:w-2.5 md:h-2.5 rounded-full bg-light-error ring-2 ring-white/40"
                />
              )}
            </button>

            {notifOpen && (
              <div className="absolute right-0 mt-2 w-80 max-w-[calc(100vw-2rem)] z-40 rounded-2xl lazu-glass-popover p-4 flex flex-col gap-3">
                <header className="flex items-center justify-between">
                  <h2 className="font-title text-title-md text-light-on-surface dark:text-dark-on-surface">
                    Hub Reminders & Alerts
                  </h2>
                  <span className="px-2 py-0.5 rounded-full bg-success-container text-on-success-container font-label text-label-sm">
                    {activeReminders.length + (remainingWaterMl > 0 ? 1 : 0) + (activityHistory.length > 0 ? 1 : 0)} Active
                  </span>
                </header>
                <ul className="flex flex-col gap-2">
                  {activeReminders.slice(0, 2).map((plan) => (
                    <li key={plan.id}>
                      <button
                        type="button"
                        onClick={() => {
                          setActiveModule('fit');
                          setNotifOpen(false);
                        }}
                        className="w-full text-left p-2.5 rounded-[12px] bg-light-surface-container-low dark:bg-dark-surface-container hover:bg-light-surface-container transition-colors flex items-center justify-between gap-2"
                      >
                        <div>
                          <p className="font-title text-title-md text-light-on-surface dark:text-dark-on-surface">
                            {plan.focus}
                          </p>
                          <p className="font-mono text-mono-md text-light-on-surface-variant dark:text-dark-on-surface-variant">
                            {plan.day} · {plan.time}
                          </p>
                        </div>
                        <span className="material-symbols-outlined text-[18px] text-light-primary dark:text-dark-primary">
                          alarm_on
                        </span>
                      </button>
                    </li>
                  ))}
                  <li>
                    <button
                      type="button"
                      onClick={() => {
                        setActiveModule('eat');
                        setNotifOpen(false);
                      }}
                      className="w-full text-left p-2.5 rounded-[12px] bg-light-surface-container-low dark:bg-dark-surface-container hover:bg-light-surface-container transition-colors flex items-center justify-between gap-2"
                    >
                      <div>
                        <p className="font-title text-title-md text-light-on-surface dark:text-dark-on-surface">
                          Hydration Reminder
                        </p>
                        <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                          {remainingWaterMl > 0
                            ? `${remainingWaterMl} ml remaining for today's 2.5L target`
                            : 'Daily hydration target reached'}
                        </p>
                      </div>
                      <span className="material-symbols-outlined text-[18px] text-success">
                        water_drop
                      </span>
                    </button>
                  </li>
                  <li>
                    <button
                      type="button"
                      onClick={() => {
                        setActiveModule('history');
                        setNotifOpen(false);
                      }}
                      className="w-full text-left p-2.5 rounded-[12px] bg-light-surface-container-low dark:bg-dark-surface-container hover:bg-light-surface-container transition-colors flex items-center justify-between gap-2"
                    >
                      <div>
                        <p className="font-title text-title-md text-light-on-surface dark:text-dark-on-surface">
                          Activity History ({activityHistory.length})
                        </p>
                        <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant truncate">
                          {activityHistory.length > 0
                            ? `${activityHistory[0].module} · ${activityHistory[0].title}`
                            : 'Lihat semua log aktivitas real-time'}
                        </p>
                      </div>
                      <span className="material-symbols-outlined text-[18px] text-light-primary dark:text-dark-primary">
                        history
                      </span>
                    </button>
                  </li>
                </ul>
              </div>
            )}
          </div>

          {/* Account / Cloud Sync Menu */}
          <div className="relative flex items-center gap-2" ref={accountRef}>
            {!user && !isMobilePreview && (
              <button
                type="button"
                onClick={() => void signInWithGoogle()}
                className="hidden xl:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white/15 border border-white/30 text-white font-label text-label-sm shadow-sm hover:bg-white/25 transition-colors whitespace-nowrap shrink-0"
              >
                <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                  login
                </span>
                <span>Google Sync</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setAccountOpen((prev) => !prev);
                setNotifOpen(false);
              }}
              aria-label="Account & sync settings"
              aria-expanded={accountOpen}
              className="relative rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-on-primary"
            >
              <Avatar
                src={user?.photoURL}
                alt={`${user?.displayName || (hub.displayName !== '-' ? hub.displayName : 'User')} profile photo`}
                size={isMobilePreview ? 'sm' : 'md'}
              />
              {user && (
                <span
                  title="Cloud sync connected"
                  className="absolute bottom-0 right-0 w-2.5 h-2.5 rounded-full bg-success ring-2 ring-light-primary"
                />
              )}
            </button>

            {accountOpen && (
              <div className="absolute right-0 mt-2 w-72 z-40 rounded-2xl lazu-glass-popover p-4 flex flex-col gap-3">
                <div className="flex items-center gap-3 pb-3 border-b border-light-outline-variant/50 dark:border-dark-outline-variant/50">
                  <Avatar
                    src={user?.photoURL}
                    alt={user?.displayName || (hub.displayName !== '-' ? hub.displayName : 'User')}
                    size="md"
                  />
                  <div className="min-w-0">
                    <p className="font-title text-title-md text-light-on-surface dark:text-dark-on-surface truncate">
                      {user?.displayName || (hub.displayName !== '-' ? hub.displayName : 'LAZUverse User')}
                    </p>
                    <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant truncate">
                      {user?.email || (hub.roleTitle !== '-' ? hub.roleTitle : 'Local mode · Sign in to sync')}
                    </p>
                  </div>
                </div>

                <div className="flex items-center justify-between p-2.5 rounded-[12px] bg-light-surface-container-low dark:bg-dark-surface-container">
                  <span className="font-label text-label-md text-light-on-surface dark:text-dark-on-surface">
                    Glass Theme
                  </span>
                  <button
                    type="button"
                    onClick={toggleDarkMode}
                    className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-light-surface-container-lowest dark:bg-dark-surface-container-high border border-light-outline-variant/70 dark:border-dark-outline-variant text-light-on-surface dark:text-dark-on-surface font-label text-label-sm"
                  >
                    <span className="material-symbols-outlined text-[15px]" aria-hidden="true">
                      {darkMode ? 'light_mode' : 'dark_mode'}
                    </span>
                    <span>{darkMode ? 'Light Glass' : 'Dark Glass'}</span>
                  </button>
                </div>

                {user ? (
                  <div className="flex flex-col gap-2">
                    <div className="flex items-center justify-between px-1">
                      <span className="font-body text-body-sm text-on-success-container dark:text-success">
                        {syncingCloud ? 'Syncing Firestore...' : 'Cloud sync enabled'}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        void signOutUser();
                        setAccountOpen(false);
                      }}
                      className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 rounded-full border border-light-outline-variant dark:border-dark-outline-variant text-light-on-surface dark:text-dark-on-surface font-label text-label-md hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container transition-colors"
                    >
                      <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                        logout
                      </span>
                      <span>Sign Out</span>
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      void signInWithGoogle();
                      setAccountOpen(false);
                    }}
                    className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 rounded-full bg-light-primary text-light-on-primary font-label text-label-md hover:bg-light-primary-container transition-colors"
                  >
                    <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                      cloud_sync
                    </span>
                    <span>Sync with Google</span>
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
        </header>
      </div>

      {/* Compact Icon-Only Mobile/Tablet Glass Navigation */}
      <div className={`${isMobilePreview ? 'block' : 'lg:hidden'} px-4 md:px-6 pt-3 pb-2`}>
        <nav
          aria-label="Primary mobile"
          className="lazu-glass-header w-full max-w-[640px] mx-auto grid grid-cols-7 gap-1 p-1 rounded-[16px]"
        >
          {NAV_TABS.map((tab) => {
            const isActive = activeModule === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveModule(tab.id)}
                aria-current={isActive ? 'page' : undefined}
                aria-label={tab.label}
                title={tab.label}
                className={`flex items-center justify-center h-9 rounded-[12px] transition-all duration-state-change ${
                  isActive
                    ? 'bg-white/22 text-white border border-white/35 shadow-sm'
                    : 'text-white/80 border border-transparent hover:bg-white/12 hover:text-white'
                }`}
              >
                <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
                  {tab.icon}
                </span>
              </button>
            );
          })}
        </nav>
      </div>

      {/* Hero Greeting / Module Title Band */}
      <div className="pt-2 md:pt-3">{heroContent}</div>
    </div>
  );
}
