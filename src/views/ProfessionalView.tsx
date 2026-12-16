import { useState } from 'react';
import { useLazu } from '../context/LazuContext';

export function ProfessionalHero({ onOpenUpdateModal }: { onOpenUpdateModal: () => void }) {
  const { isMobilePreview } = useLazu();
  return (
    <section
      className={`max-w-[1200px] mx-auto ${
        isMobilePreview
          ? 'px-4 pt-2 flex-col items-start gap-3'
          : 'px-4 md:px-6 lg:px-8 pt-2 md:pt-6 flex-col md:flex-row md:items-end justify-between gap-3 md:gap-4'
      } flex`}
    >
      <div className="flex flex-col gap-1">
        <h1
          className={`font-display ${
            isMobilePreview ? 'text-headline-lg' : 'text-headline-lg md:text-display-lg'
          } text-light-on-primary text-balance`}
        >
          LAZUWork
        </h1>
        <p
          className={`font-body ${
            isMobilePreview ? 'text-body-sm' : 'text-body-sm md:text-body-lg'
          } text-light-on-primary-container text-pretty`}
        >
          Keep your CV, work history, skills, and portfolio case studies up to date.
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={onOpenUpdateModal}
          className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-full bg-light-surface-container-lowest text-light-primary shadow-sm hover:bg-light-surface-container-low transition-colors duration-state-change"
        >
          <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
            edit_document
          </span>
          <span className="font-label text-label-lg">Update CV</span>
        </button>
      </div>
    </section>
  );
}

export function ProfessionalView({
  modalOpen,
  onCloseModal,
}: {
  modalOpen: boolean;
  onCloseModal: () => void;
}) {
  const {
    hub,
    cvItems,
    addCvItem,
    toggleCvExperienceStatus,
    showToast,
    isMobilePreview,
  } = useLazu();

  const [previewOpen, setPreviewOpen] = useState(false);
  const [section, setSection] = useState<'experience' | 'skill' | 'pipeline'>('experience');
  const [title, setTitle] = useState('');
  const [details, setDetails] = useState('');

  const pipelineItems = cvItems.filter((i) => i.itemType === 'pipeline');
  const experienceItems = cvItems.filter((i) => i.itemType === 'experience');
  const skillItems = cvItems.filter((i) => i.itemType === 'skill');

  const handleCvSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    await addCvItem({ itemType: section, title, details });
    setTitle('');
    setDetails('');
    onCloseModal();
  };

  const fmtVal = (v: string) => (!v || v === '-' ? '—' : v);

  const handleDownloadCvTxt = () => {
    const safeName = hub.displayName && hub.displayName !== '-' ? hub.displayName : 'LAZUWork';
    const fileSlug = safeName.replace(/[^a-zA-Z0-9]+/g, '_').replace(/^_+|_+$/g, '') || 'LAZUWork';
    const lines = [
      `${fmtVal(hub.displayName)} — ${fmtVal(hub.roleTitle)}`,
      `CV Version ${hub.cvVersion} | Readiness ${hub.cvReadiness}%`,
      `Experience: ${fmtVal(hub.experienceYears)} | Portfolio: ${fmtVal(hub.caseStudiesLabel)} case studies`,
      '',
      'EXPERIENCE',
      ...(experienceItems.length > 0
        ? experienceItems.map((e) => `- ${e.title}\n  ${e.details} [${e.status}]`)
        : ['- No experience entries added yet']),
      '',
      'CORE SKILLS',
      skillItems.length > 0 ? skillItems.map((s) => s.title).join(', ') : 'None added yet',
    ];
    const blob = new Blob([lines.join('\n')], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${fileSlug}_CV_${hub.cvVersion}.txt`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    showToast(`Exported CV ${hub.cvVersion}`);
  };

  const gridCols = isMobilePreview ? 'grid-cols-1 gap-3.5' : 'grid-cols-1 lg:grid-cols-12 gap-5';

  return (
    <main
      className={`max-w-[1200px] w-full mx-auto ${
        isMobilePreview ? 'px-4 -mt-10 pb-10' : 'px-4 md:px-6 lg:px-8 -mt-10 md:-mt-16 pb-12'
      } flex-1`}
    >
      <div className={`grid ${gridCols} items-stretch`}>
        {/* CV Readiness & Version Card */}
        <article
          className={`${
            isMobilePreview ? 'p-4' : 'lg:col-span-4 p-5 md:p-6'
          } rounded-xl bg-gradient-to-br from-light-primary-container to-light-primary text-light-on-primary shadow-md flex flex-col justify-between gap-4`}
        >
          <header className="flex items-start justify-between gap-2">
            <div>
              <h2 className="font-title text-title-lg text-light-on-primary">
                CV Readiness: {hub.cvReadiness}%
              </h2>
              <p className="font-body text-body-sm text-light-on-primary-container">
                Version {hub.cvVersion} · {cvItems.length} saved item{cvItems.length === 1 ? '' : 's'}
              </p>
            </div>
          </header>
          <p className="font-body text-body-md text-light-on-primary-container text-pretty">
            {cvItems.length === 0 && hub.cvReadiness === 0
              ? 'Your CV workspace is empty. Click Update CV or open Settings to add your profile, experience, and skills.'
              : hub.cvReadiness >= 100
                ? 'All resume experience sections and quantified metrics are complete and ready.'
                : 'Add or review your experience sections and quantified impact metrics to reach 100% readiness.'}
          </p>
          <footer className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setPreviewOpen(true)}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-light-surface-container-lowest text-light-primary font-label text-label-md hover:bg-light-surface-container-low transition-colors duration-state-change"
            >
              <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                visibility
              </span>
              <span>Preview CV</span>
            </button>
          </footer>
        </article>

        {/* Profile Snapshot */}
        <article
          className={`${
            isMobilePreview ? 'p-4' : 'lg:col-span-4 p-5 md:p-6'
          } rounded-xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant/60 dark:border-dark-outline-variant/60 shadow-sm flex flex-col justify-between gap-4`}
        >
          <header>
            <h2 className="font-title text-title-lg text-light-on-surface dark:text-dark-on-surface">
              Profile Snapshot
            </h2>
            <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              {hub.displayName !== '-' || hub.roleTitle !== '-'
                ? `${fmtVal(hub.displayName)} · ${fmtVal(hub.roleTitle)}`
                : 'Profile not set · Configure in Settings'}
            </p>
          </header>
          <div className="grid grid-cols-2 gap-3">
            <div className="p-3 rounded-[12px] bg-light-surface-container-low dark:bg-dark-surface-container">
              <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Experience
              </span>
              <p className="font-headline text-headline-md text-light-on-surface dark:text-dark-on-surface tabular-nums">
                {fmtVal(hub.experienceYears)}
              </p>
            </div>
            <div className="p-3 rounded-[12px] bg-light-surface-container-low dark:bg-dark-surface-container">
              <span className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Case Studies
              </span>
              <p className="font-headline text-headline-md text-light-on-surface dark:text-dark-on-surface tabular-nums">
                {fmtVal(hub.caseStudiesLabel)}
              </p>
            </div>
          </div>
        </article>

        {/* Career Pipeline */}
        <article
          className={`${
            isMobilePreview ? 'p-4' : 'lg:col-span-4 p-5 md:p-6'
          } rounded-xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant/60 dark:border-dark-outline-variant/60 shadow-sm flex flex-col justify-between gap-4`}
        >
          <header className="flex items-center justify-between">
            <h2 className="font-title text-title-lg text-light-on-surface dark:text-dark-on-surface">
              Career Pipeline
            </h2>
            <span
              role="status"
              className={`inline-flex items-center px-2.5 py-0.5 rounded-full tabular-nums ${
                pipelineItems.length > 0
                  ? 'bg-success-container text-on-success-container'
                  : 'bg-light-surface-container dark:bg-dark-surface-container text-light-on-surface-variant dark:text-dark-on-surface-variant'
              }`}
            >
              <span className="font-label text-label-sm">
                {pipelineItems.length} Active
              </span>
            </span>
          </header>
          {pipelineItems.length === 0 ? (
            <div className="p-4 rounded-[12px] bg-light-surface-container-low dark:bg-dark-surface-container text-center">
              <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                No active career pipeline roles yet.
              </p>
            </div>
          ) : (
            <ul className="flex flex-col gap-2.5">
              {pipelineItems.map((pipe, idx) => (
                <li
                  key={pipe.id}
                  className="flex items-center justify-between gap-2 p-2.5 rounded-[12px] bg-light-surface-container-low dark:bg-dark-surface-container"
                >
                  <span className="font-title text-title-md text-light-on-surface dark:text-dark-on-surface truncate">
                    {pipe.title}
                  </span>
                  <span
                    className={`font-label text-label-sm shrink-0 ${
                      idx === 0
                        ? 'text-on-success-container dark:text-success'
                        : 'text-light-primary dark:text-dark-primary'
                    }`}
                  >
                    {pipe.status}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </article>

        {/* Resume Experience Sections */}
        <article
          className={`${
            isMobilePreview ? 'p-4' : 'lg:col-span-7 p-5 md:p-6'
          } rounded-xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant/60 dark:border-dark-outline-variant/60 shadow-sm flex flex-col justify-between gap-4`}
        >
          <header className="flex items-center justify-between">
            <div>
              <h2 className="font-title text-title-lg text-light-on-surface dark:text-dark-on-surface">
                Resume Experience Sections
              </h2>
              <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                Review status of each role on your CV (click to toggle)
              </p>
            </div>
          </header>
          {experienceItems.length === 0 ? (
            <div className="p-4 rounded-[12px] bg-light-surface-container-low dark:bg-dark-surface-container text-center">
              <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                No work experience added yet. Click Update CV to add your roles.
              </p>
            </div>
          ) : (
            <ul className="flex flex-col gap-3">
              {experienceItems.map((exp) => {
                const needsReview = exp.status === 'Needs Review';
                return (
                  <li key={exp.id}>
                    <button
                      type="button"
                      onClick={() => void toggleCvExperienceStatus(exp.id)}
                      className="w-full text-left flex items-center justify-between gap-3 p-3.5 rounded-[12px] bg-light-surface-container-low dark:bg-dark-surface-container hover:bg-light-surface-container dark:hover:bg-dark-surface-container-high transition-colors"
                    >
                      <div className="min-w-0">
                        <p className="font-title text-title-md text-light-on-surface dark:text-dark-on-surface truncate">
                          {exp.title}
                        </p>
                        <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant tabular-nums truncate">
                          {exp.details}
                        </p>
                      </div>
                      <span
                        className={`px-2.5 py-1 rounded-full font-label text-label-sm shrink-0 ${
                          needsReview
                            ? 'bg-warning-container text-on-warning-container'
                            : 'bg-success-container text-on-success-container'
                        }`}
                      >
                        {exp.status}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </article>

        {/* Core Skills & Certifications */}
        <article
          className={`${
            isMobilePreview ? 'p-4' : 'lg:col-span-5 p-5 md:p-6'
          } rounded-xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant/60 dark:border-dark-outline-variant/60 shadow-sm flex flex-col justify-between gap-4`}
        >
          <header>
            <h2 className="font-title text-title-lg text-light-on-surface dark:text-dark-on-surface">
              Core Skills &amp; Certifications
            </h2>
            <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
              Highlighted tags on CV {hub.cvVersion}
            </p>
          </header>
          {skillItems.length === 0 ? (
            <div className="p-4 rounded-[12px] bg-light-surface-container-low dark:bg-dark-surface-container text-center">
              <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                No core skills or certifications added yet. Click Update CV to add skill tags.
              </p>
            </div>
          ) : (
            <div className="flex flex-wrap gap-2">
              {skillItems.map((skill) => (
                <span
                  key={skill.id}
                  className="px-3.5 py-1.5 rounded-full bg-light-surface-container dark:bg-dark-surface-container text-light-on-surface dark:text-dark-on-surface font-label text-label-md"
                >
                  {skill.title}
                </span>
              ))}
            </div>
          )}
        </article>
      </div>

      {/* Preview CV Modal */}
      {previewOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-light-scrim/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="preview-cv-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) setPreviewOpen(false);
          }}
        >
          <div className="w-full max-w-2xl max-h-[85vh] overflow-y-auto rounded-xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant p-6 shadow-xl flex flex-col gap-5">
            <header className="flex items-center justify-between border-b border-light-outline-variant/50 dark:border-dark-outline-variant/50 pb-4">
              <div>
                <h2
                  id="preview-cv-title"
                  className="font-headline text-headline-md text-light-on-surface dark:text-dark-on-surface"
                >
                  {fmtVal(hub.displayName)}
                </h2>
                <p className="font-body text-body-md text-light-primary dark:text-dark-primary">
                  {fmtVal(hub.roleTitle)} · {fmtVal(hub.experienceYears)} · CV {hub.cvVersion}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPreviewOpen(false)}
                aria-label="Close CV preview"
                className="inline-flex items-center justify-center w-9 h-9 rounded-full bg-light-surface-container-low dark:bg-dark-surface-container text-light-on-surface dark:text-dark-on-surface"
              >
                <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
                  close
                </span>
              </button>
            </header>

            <section className="flex flex-col gap-2">
              <h3 className="font-title text-title-md text-light-on-surface dark:text-dark-on-surface">
                Experience
              </h3>
              {experienceItems.length === 0 ? (
                <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  No experience items added yet.
                </p>
              ) : (
                <ul className="flex flex-col gap-2.5">
                  {experienceItems.map((exp) => (
                    <li
                      key={exp.id}
                      className="p-3 rounded-[12px] bg-light-surface-container-low dark:bg-dark-surface-container"
                    >
                      <p className="font-title text-title-md text-light-on-surface dark:text-dark-on-surface">
                        {exp.title}
                      </p>
                      <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                        {exp.details}
                      </p>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section className="flex flex-col gap-2">
              <h3 className="font-title text-title-md text-light-on-surface dark:text-dark-on-surface">
                Core Skills
              </h3>
              {skillItems.length === 0 ? (
                <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  No skill tags added yet.
                </p>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {skillItems.map((s) => (
                    <span
                      key={s.id}
                      className="px-3 py-1 rounded-full bg-light-surface-container dark:bg-dark-surface-container text-light-on-surface dark:text-dark-on-surface font-label text-label-sm"
                    >
                      {s.title}
                    </span>
                  ))}
                </div>
              )}
            </section>

            <footer className="flex items-center justify-end gap-3 pt-2 border-t border-light-outline-variant/50 dark:border-dark-outline-variant/50">
              <button
                type="button"
                onClick={() => setPreviewOpen(false)}
                className="px-4 py-2 rounded-full border border-light-outline-variant dark:border-dark-outline-variant text-light-on-surface dark:text-dark-on-surface font-label text-label-md"
              >
                Close
              </button>
              <button
                type="button"
                onClick={handleDownloadCvTxt}
                className="inline-flex items-center gap-2 px-5 py-2 rounded-full bg-light-primary text-light-on-primary font-label text-label-md hover:bg-light-primary-container transition-colors"
              >
                <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                  download
                </span>
                <span>Export CV Summary</span>
              </button>
            </footer>
          </div>
        </div>
      )}

      {/* Update CV Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-light-scrim/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="cv-modal-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) onCloseModal();
          }}
        >
          <div className="w-full max-w-md rounded-xl bg-light-surface-container-lowest dark:bg-dark-surface-container-low border border-light-outline-variant dark:border-dark-outline-variant p-6 shadow-xl flex flex-col gap-5">
            <header className="flex items-center justify-between">
              <div>
                <h2
                  id="cv-modal-title"
                  className="font-title text-title-lg text-light-on-surface dark:text-dark-on-surface"
                >
                  Update CV &amp; Resume
                </h2>
                <p className="font-body text-body-sm text-light-on-surface-variant dark:text-dark-on-surface-variant">
                  Add a new work experience entry or core skill tag.
                </p>
              </div>
              <button
                type="button"
                onClick={onCloseModal}
                aria-label="Close modal"
                className="inline-flex items-center justify-center w-9 h-9 rounded-full bg-light-surface-container-low dark:bg-dark-surface-container text-light-on-surface dark:text-dark-on-surface hover:bg-light-surface-container transition-colors"
              >
                <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
                  close
                </span>
              </button>
            </header>

            <form onSubmit={handleCvSubmit} className="flex flex-col gap-4">
              <label className="flex flex-col gap-1.5">
                <span className="font-label text-label-md text-light-on-surface dark:text-dark-on-surface">
                  Section
                </span>
                <select
                  value={section}
                  onChange={(e) =>
                    setSection(e.target.value as 'experience' | 'skill' | 'pipeline')
                  }
                  className="rounded-[12px] border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container text-light-on-surface dark:text-dark-on-surface font-body text-body-md px-3.5 py-2.5 focus:border-light-primary focus:outline-none"
                >
                  <option value="experience">Work Experience</option>
                  <option value="skill">Core Skill Tag</option>
                  <option value="pipeline">Career Pipeline Role</option>
                </select>
              </label>

              <label className="flex flex-col gap-1.5">
                <span className="font-label text-label-md text-light-on-surface dark:text-dark-on-surface">
                  Role / Skill Name
                </span>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g., Lead Designer · Studio X or AI Prototyping"
                  className="rounded-[12px] border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container text-light-on-surface dark:text-dark-on-surface font-body text-body-md px-3.5 py-2.5 focus:border-light-primary focus:outline-none"
                />
              </label>

              <label className="flex flex-col gap-1.5">
                <span className="font-label text-label-md text-light-on-surface dark:text-dark-on-surface">
                  Period &amp; Key Impact (for Experience)
                </span>
                <input
                  type="text"
                  value={details}
                  onChange={(e) => setDetails(e.target.value)}
                  placeholder="e.g., 2025 – Present · Led 4-person design system team"
                  className="rounded-[12px] border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container text-light-on-surface dark:text-dark-on-surface font-body text-body-md px-3.5 py-2.5 focus:border-light-primary focus:outline-none"
                />
              </label>

              <footer className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={onCloseModal}
                  className="px-4 py-2 rounded-full border border-light-outline-variant dark:border-dark-outline-variant text-light-on-surface dark:text-dark-on-surface font-label text-label-md hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-full bg-light-primary text-light-on-primary font-label text-label-md hover:bg-light-primary-container transition-colors"
                >
                  Save to CV
                </button>
              </footer>
            </form>
          </div>
        </div>
      )}
    </main>
  );
}
