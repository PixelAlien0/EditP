import { lazy, Suspense, useId, useState } from 'react';
import CreditsModal from './CreditsModal.jsx';
import { Button, Dialog, Switch, Type } from './ui.jsx';

const TemporaryChatDialog = lazy(() => import('./TemporaryChatDialog.jsx'));
const CommandPalette = lazy(() => import('./CommandPalette.jsx'));
const ProjectCheckpointsDialog = lazy(() => import('./ProjectCheckpointsDialog.jsx'));

function NewProjectDialog({ open, hasWork, projectName, onCancel, onConfirm }) {
  const titleId = useId();
  const descId = useId();
  const [saveCheckpoint, setSaveCheckpoint] = useState(true);
  const [busy, setBusy] = useState(false);

  const handleConfirm = async () => {
    setBusy(true);
    try {
      await onConfirm({ saveCheckpoint: Boolean(hasWork && saveCheckpoint) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog
      open={open}
      onClose={busy ? undefined : onCancel}
      labelledBy={titleId}
      describedBy={descId}
    >
      <div style={{ padding: 'var(--space-5) var(--space-6)', display: 'grid', gap: 'var(--space-4)', width: 'min(440px, 100%)' }}>
        <div style={{ display: 'grid', gap: 'var(--space-1)' }}>
          <Type as="h2" variant="section-title" id={titleId}>Start a new project?</Type>
          <Type as="p" variant="description" id={descId}>
            This resets <strong>{projectName?.trim() || 'Untitled BAR project'}</strong> to a blank workspace — clearing tweaks, clones, build menus, modules, global rules, and project details.
          </Type>
        </div>
        {hasWork && (
          <label style={{ display: 'flex', alignItems: 'center', gap: 'var(--space-3)', padding: 'var(--space-3)', border: '1px solid var(--color-border)', borderRadius: 'var(--radius-sm)', background: 'var(--color-surface-subtle)', cursor: 'pointer' }}>
            <Switch
              label="Save a checkpoint before resetting"
              checked={saveCheckpoint}
              onChange={event => setSaveCheckpoint(event.target.checked)}
            />
            <span style={{ display: 'grid', gap: '2px' }}>
              <strong style={{ fontSize: 'var(--font-size-xs)', color: 'var(--color-text-strong)' }}>Save a checkpoint first</strong>
              <small style={{ fontSize: '10px', color: 'var(--color-text-muted)' }}>Restore anytime from Tools → Checkpoints</small>
            </span>
          </label>
        )}
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 'var(--space-2)' }}>
          <Button variant="secondary" disabled={busy} onClick={onCancel}>Cancel</Button>
          <Button variant="primary" disabled={busy} onClick={handleConfirm}>
            {busy ? 'Resetting…' : 'Start fresh'}
          </Button>
        </div>
      </div>
    </Dialog>
  );
}

export default function AppDialogs({
  creditsOpen,
  chatOpen,
  commandPaletteOpen,
  checkpointsOpen,
  newProjectOpen = false,
  hasProjectWork = false,
  projectName = '',
  chat,
  commands,
  projectDocument,
  onCloseCredits,
  onCloseChat,
  onCloseCommandPalette,
  onCloseCheckpoints,
  onCloseNewProject,
  onConfirmNewProject,
  onRestoreCheckpoint,
  onNotice,
}) {
  return (
    <>
      {creditsOpen && <CreditsModal onClose={onCloseCredits} />}
      {chatOpen && (
        <Suspense fallback={null}>
          <TemporaryChatDialog chat={chat} onClose={onCloseChat} />
        </Suspense>
      )}
      {commandPaletteOpen && (
        <Suspense fallback={null}>
          <CommandPalette commands={commands} onClose={onCloseCommandPalette} />
        </Suspense>
      )}
      {checkpointsOpen && (
        <Suspense fallback={null}>
          <ProjectCheckpointsDialog
            currentDocument={projectDocument}
            onRestore={onRestoreCheckpoint}
            onNotice={onNotice}
            onClose={onCloseCheckpoints}
          />
        </Suspense>
      )}
      {newProjectOpen && (
        <NewProjectDialog
          open={newProjectOpen}
          hasWork={hasProjectWork}
          projectName={projectName}
          onCancel={onCloseNewProject}
          onConfirm={onConfirmNewProject}
        />
      )}
    </>
  );
}
