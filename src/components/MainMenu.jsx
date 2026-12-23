import OnlinePresenceBadge from './OnlinePresenceBadge.jsx';

const ArrowIcon = () => (
  <svg viewBox="0 0 18 18" aria-hidden="true">
    <path d="M3.5 9h11" />
    <path d="m10.5 5 4 4-4 4" />
  </svg>
);

const ToolIcon = ({ id }) => {
  switch (id) {
    case 'community':
      return (
        <svg viewBox="0 0 16 16" aria-hidden="true">
          <circle cx="6" cy="5.5" r="2.25" />
          <path d="M2 13c.4-2.4 2-3.75 4-3.75s3.6 1.35 4 3.75" />
          <circle cx="11.25" cy="6.25" r="1.75" />
          <path d="M11.75 9.5c1.35.3 2.25 1.35 2.5 3" />
        </svg>
      );
    case 'collections':
      return (
        <svg viewBox="0 0 16 16" aria-hidden="true">
          <rect x="2.25" y="2.25" width="4.75" height="4.75" rx="1" />
          <rect x="9" y="2.25" width="4.75" height="4.75" rx="1" />
          <rect x="2.25" y="9" width="4.75" height="4.75" rx="1" />
          <rect x="9" y="9" width="4.75" height="4.75" rx="1" />
        </svg>
      );
    case 'presets':
      return (
        <svg viewBox="0 0 16 16" aria-hidden="true">
          <path d="M3 3.5h10v9H3z" />
          <path d="M3 6.5h10" />
          <path d="M6.5 9.5h3" />
        </svg>
      );
    case 'tweak-lab':
      return (
        <svg viewBox="0 0 16 16" aria-hidden="true">
          <path d="M6 2.5h4M7 2.5v4l-3.75 6A1 1 0 0 0 4.1 14h7.8a1 1 0 0 0 .85-1.5L9 6.5v-4" />
          <path d="M5.25 10.25h5.5" />
        </svg>
      );
    case 'ai-audit':
      return (
        <svg viewBox="0 0 16 16" aria-hidden="true">
          <rect x="4" y="4" width="8" height="8" rx="1.5" />
          <path d="M6.5 1.75V4M9.5 1.75V4M6.5 12v2.25M9.5 12v2.25M1.75 6.5H4M1.75 9.5H4M12 6.5h2.25M12 9.5h2.25" />
        </svg>
      );
    case 'weapondefs':
      return (
        <svg viewBox="0 0 16 16" aria-hidden="true">
          <circle cx="8" cy="8" r="5" />
          <circle cx="8" cy="8" r="1.5" />
          <path d="M8 1.5v2M8 12.5v2M1.5 8h2M12.5 8h2" />
        </svg>
      );
    case 'reference':
      return (
        <svg viewBox="0 0 16 16" aria-hidden="true">
          <path d="M3 3h4a2 2 0 0 1 2 2v8a1.5 1.5 0 0 0-1.5-1.5H3z" />
          <path d="M13 3H9a2 2 0 0 0-2 2v8a1.5 1.5 0 0 1 1.5-1.5H13z" />
        </svg>
      );
    default:
      return (
        <svg viewBox="0 0 16 16" aria-hidden="true">
          <path d="M8 2.5v7.5M5 7l3 3 3-3" />
          <path d="M2.75 11.75v1a1 1 0 0 0 1 1h8.5a1 1 0 0 0 1-1v-1" />
        </svg>
      );
  }
};

export default function MainMenu({
  themeMode,
  unitCount,
  projectName,
  projectChangeCount,
  cloneCount,
  rosterCount,
  presenceCount,
  presenceStatus,
  presenceActivityCounts,
  currentPresenceActivity,
  gameDataStatus,
  gameDataError,
  gameDataSnapshot,
  onToggleTheme,
  onOpenCredits,
  onEditUnits,
  onBuildMenus,
  onReviewExport,
  onCollections,
  onPresetGallery,
  onTweakLab,
  onAiAudit,
  onWeaponDefLibrary,
  onReferenceLibrary,
  onUpdateCenter,
  onCommunity,
  onLoadProject,
  onSaveProject,
  onNewProject,
  onPrefetchWorkspace,
}) {
  const hasWork = projectChangeCount > 0;
  const currentProjectName = projectName?.trim() || 'Untitled BAR project';
  const snapshotShort = gameDataSnapshot?.sourceCommit?.slice(0, 8) || '';

  const workspaces = [
    {
      id: 'edit',
      routeId: 'edit',
      title: 'Edit units',
      description: 'Tune stats, weapons, behavior, assets, and custom clones.',
      meta: hasWork ? `${projectChangeCount.toLocaleString()} edited` : `${unitCount.toLocaleString()} units`,
      active: hasWork,
      onSelect: onEditUnits,
    },
    {
      id: 'build',
      routeId: 'designer',
      title: 'Build menus',
      description: 'Compose factory and builder production rosters.',
      meta: rosterCount ? `${rosterCount} rosters changed` : 'No roster edits',
      active: rosterCount > 0,
      onSelect: onBuildMenus,
    },
    {
      id: 'review',
      routeId: 'review',
      title: 'Review & export',
      description: 'Validate definitions, inspect Lua, and copy lobby commands.',
      meta: hasWork ? 'Ready for review' : 'No pending changes',
      active: hasWork,
      onSelect: onReviewExport,
    },
  ];

  const tools = [
    { id: 'community', routeId: 'community', title: 'Community', description: 'Public creator projects', onSelect: onCommunity },
    { id: 'collections', routeId: 'collections', title: 'Collections', description: 'Reusable unit sets', onSelect: onCollections },
    { id: 'presets', routeId: 'preset-gallery', title: 'Preset Gallery', description: 'Saved snapshots', onSelect: onPresetGallery },
    { id: 'tweak-lab', routeId: 'tweak-lab', title: 'Tweak Package Lab', description: 'Static Lua analysis', onSelect: onTweakLab },
    { id: 'ai-audit', routeId: 'ai-audit', title: 'AI Package Audit', description: 'Skirmish AI checks', onSelect: onAiAudit },
    { id: 'weapondefs', routeId: 'weapondef-library', title: 'WeaponDef Library', description: 'Supporting defs', onSelect: onWeaponDefLibrary },
    { id: 'reference', routeId: 'reference-library', title: 'BAR Reference Library', description: 'Verified game data', onSelect: onReferenceLibrary },
    { id: 'updates', routeId: 'update-center', title: 'BAR Update Center', description: 'Snapshot deltas', onSelect: onUpdateCenter },
  ];

  return (
    <main className="main-menu">
      <div className="main-menu__glow" aria-hidden="true" />

      <header className="main-menu__topbar">
        <div className="main-menu__container main-menu__topbar-inner">
          <div className="main-menu__brand">
            <img src="/logo.svg" alt="" />
            <strong>Bar EditP</strong>
          </div>
          <div className="main-menu__utilities">
            <OnlinePresenceBadge
              count={presenceCount}
              status={presenceStatus}
              activityCounts={presenceActivityCounts}
              currentActivity={currentPresenceActivity}
            />
            <button
              type="button"
              className="main-menu__util-btn"
              onClick={onToggleTheme}
              aria-label={`Switch to ${themeMode === 'dark' ? 'light' : 'dark'} mode`}
            >
              {themeMode === 'dark' ? 'Light' : 'Dark'}
            </button>
            <button type="button" className="main-menu__util-btn" onClick={onOpenCredits}>
              Credits
            </button>
          </div>
        </div>
      </header>

      <div className="main-menu__frame">
        <div className="main-menu__container main-menu__content">
          {gameDataStatus === 'error' && (
            <aside className="main-menu__data-warning" role="alert">
              <strong>BAR definitions are unavailable</strong>
              <p>{gameDataError || 'The bundled game data could not be validated. Reload the deployed editor or restore the last validated build.'}</p>
            </aside>
          )}

          <section className="main-menu__hero" aria-labelledby="main-menu-title">
            <div className="main-menu__eyebrow">
              <span className={`main-menu__status-dot ${hasWork ? 'is-active' : ''}`} aria-hidden="true" />
              <span>{hasWork ? 'Draft in progress' : 'Workspace ready'}</span>
              {snapshotShort && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>BAR {snapshotShort}</span>
                </>
              )}
            </div>

            <h1 id="main-menu-title" className="main-menu__title">{currentProjectName}</h1>

            <p className="main-menu__stats" aria-label="Project summary">
              <span><strong>{projectChangeCount.toLocaleString()}</strong> {projectChangeCount === 1 ? 'change' : 'changes'}</span>
              <span aria-hidden="true">·</span>
              <span><strong>{cloneCount.toLocaleString()}</strong> {cloneCount === 1 ? 'clone' : 'clones'}</span>
              <span aria-hidden="true">·</span>
              <span><strong>{rosterCount.toLocaleString()}</strong> {rosterCount === 1 ? 'roster' : 'rosters'}</span>
              <span aria-hidden="true">·</span>
              <span><strong>{unitCount.toLocaleString()}</strong> definitions</span>
            </p>

            <div className="main-menu__actions">
              <button
                type="button"
                className="main-menu__enter"
                onClick={onEditUnits}
              >
                <span>{hasWork ? 'Continue editing' : 'Open editor'}</span>
                <ArrowIcon />
              </button>

              <label className="main-menu__file-action">
                <span>Load project</span>
                <input type="file" accept=".json" onChange={onLoadProject} />
              </label>

              <button type="button" className="main-menu__file-action" onClick={onSaveProject}>
                Save project
              </button>

              {onNewProject && (
                <button type="button" className="main-menu__file-action" onClick={onNewProject}>
                  New project
                </button>
              )}
            </div>
          </section>

          <section className="main-menu__section" aria-label="Core workspaces section">
            <h2 className="main-menu__section-label">Workspaces</h2>
            <nav className="main-menu__workspaces" aria-label="Core workspaces">
              {workspaces.map(item => (
                <button
                  key={item.id}
                  type="button"
                  className="main-menu__workspace-card"
                  onPointerEnter={() => onPrefetchWorkspace?.(item.routeId)}
                  onFocus={() => onPrefetchWorkspace?.(item.routeId)}
                  onClick={item.onSelect}
                >
                  <div className="main-menu__workspace-head">
                    <strong>{item.title}</strong>
                    <span className="main-menu__workspace-arrow" aria-hidden="true">
                      <ArrowIcon />
                    </span>
                  </div>
                  <p>{item.description}</p>
                  <small className={item.active ? 'is-active' : ''}>{item.meta}</small>
                </button>
              ))}
            </nav>
          </section>

          <section className="main-menu__section main-menu__tool-directory" aria-label="Research & package tools">
            <h2 className="main-menu__section-label">Tools</h2>
            <div className="main-menu__tool-grid">
              {tools.map(tool => (
                <button
                  type="button"
                  key={tool.id}
                  className="main-menu__tool-item"
                  onPointerEnter={() => onPrefetchWorkspace?.(tool.routeId)}
                  onFocus={() => onPrefetchWorkspace?.(tool.routeId)}
                  onClick={tool.onSelect}
                >
                  <span className="main-menu__tool-icon" aria-hidden="true">
                    <ToolIcon id={tool.id} />
                  </span>
                  <span className="main-menu__tool-copy">
                    <strong>{tool.title}</strong>
                    <small>{tool.description}</small>
                  </span>
                </button>
              ))}
            </div>
          </section>
        </div>
      </div>

      <footer className="main-menu__footer">
        <div className="main-menu__container main-menu__footer-inner">
          <span>Maintained by <strong>[Grump]SunlessK</strong></span>
          <span>
            {gameDataStatus === 'ready'
              ? `BAR snapshot ${gameDataSnapshot?.sourceCommit?.slice(0, 12) || 'validated'}`
              : gameDataStatus === 'error'
                ? 'BAR snapshot unavailable'
                : 'Validating BAR definitions'}
          </span>
        </div>
      </footer>
    </main>
  );
}
