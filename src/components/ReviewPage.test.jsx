import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import ReviewPage from './ReviewPage.jsx';
import { buildLobbyCommands, compileLobbyModules } from '../utils/lobbyModules.js';

function renderReview() {
  const m1 = { id: 'm1', kind: 'defs', label: 'Mod 1', rawLua: 'local a = 1', enabled: true, converted: false, stage: 'after-editor', order: 1 };
  const m2 = { id: 'm2', kind: 'defs', label: 'Mod 2', rawLua: 'local b = 2', enabled: true, converted: false, stage: 'after-editor', order: 2 };
  const compiled = compileLobbyModules({
    tweakModules: [m1, m2],
    generatedTweakDefsLua: '',
    generatedTweakUnitsLua: '{ armflash = { health = 500 } }',
    base64Options: { padding: false },
  });
  const expected = {
    u: compiled.slots[0].encoded,
    d0: compiled.slots[1].encoded,
    d1: compiled.slots[2].encoded,
  };
  const onToast = vi.fn();
  render(
    <ReviewPage
      modifiedUnitIds={['armflash']}
      tweaks={{ armflash: { health: 500 } }}
      clones={[]}
      buildMenuSteps={[]}
      disabledUnitIds={[]}
      validationIssues={[]}
      gadgetContractResults={[]}
      projectChangeCount={1}
      unitNames={{ armflash: 'Stout' }}
      projectName="Test Mod"
      projectAuthor="Tester"
      projectDesc=""
      setProjectName={vi.fn()}
      setProjectAuthor={vi.fn()}
      setProjectDesc={vi.fn()}
      includeTweaks
      includeClones
      includeRosters
      includeHeader={false}
      setIncludeTweaks={vi.fn()}
      setIncludeClones={vi.fn()}
      setIncludeRosters={vi.fn()}
      setIncludeHeader={vi.fn()}
      setExportOptimizationProfile={vi.fn()}
      activeOutputTab="tweakdefs_lua"
      setActiveOutputTab={vi.fn()}
      activeCompiledOutput=""
      activeCompiledOutputFallback=""
      tweakDefsB64=""
      tweakUnitsB64=""
      totalBytesUsed={12}
      lobbyByteLimit={16384}
      compiledLobbyModules={compiled}
      lobbyCommands={buildLobbyCommands(compiled)}
      tweakModules={[m1, m2]}
      knownUnitIds={['armflash']}
      integrityReport={{ findings: [], repairableCount: 0 }}
      onRepairIntegrity={vi.fn()}
      onBack={vi.fn()}
      onExport={vi.fn()}
      onOpenSummary={vi.fn()}
      onEditUnit={vi.fn()}
      onOpenTweakLab={vi.fn()}
      onOpenBuildMenus={vi.fn()}
      onOpenWeaponLab={vi.fn()}
      onToast={onToast}
    />,
  );
  return { onToast, expected };
}

describe('ReviewPage editable !bset slot names', () => {
  it('renames slots, shifts a lane, blocks duplicates, and copies updated !bset commands', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.assign(navigator, { clipboard: { writeText } });

    const { expected } = renderReview();
    const copyAllBtn = screen.getByRole('button', { name: 'Copy all !bset commands' });
    expect(copyAllBtn).toBeEnabled();

    const defsInput = screen.getByLabelText('Slot name for tweakdefs');
    fireEvent.focus(defsInput);
    fireEvent.change(defsInput, { target: { value: 'tweakdefs9' } });
    fireEvent.click(screen.getByRole('button', { name: '!bset' }));
    expect(screen.getByText(`!bset tweakdefs9 ${expected.d0}`)).toBeInTheDocument();

    fireEvent.click(copyAllBtn);
    await waitFor(() => expect(writeText).toHaveBeenCalledWith(
      `!bset tweakunits ${expected.u}\n!bset tweakdefs9 ${expected.d0}\n!bset tweakdefs1 ${expected.d1}`,
    ));

    const defsShift = screen.getByLabelText('Starting slot number for defs');
    fireEvent.change(defsShift, { target: { value: '5' } });
    fireEvent.click(copyAllBtn);
    await waitFor(() => expect(writeText).toHaveBeenCalledWith(
      `!bset tweakunits ${expected.u}\n!bset tweakdefs5 ${expected.d0}\n!bset tweakdefs6 ${expected.d1}`,
    ));

    fireEvent.change(screen.getByLabelText('Slot name for tweakdefs1'), { target: { value: 'tweakdefs5' } });
    expect(screen.getByRole('alert')).toHaveTextContent('Duplicate slot name "tweakdefs5"');
    expect(copyAllBtn).toBeDisabled();

    fireEvent.click(screen.getAllByRole('button', { name: 'Reset' })[0]);
    expect(copyAllBtn).toBeEnabled();

    const unitsTitle = screen.getByLabelText('In-game title for tweakunits');
    fireEvent.focus(unitsTitle);
    fireEvent.change(unitsTitle, { target: { value: 'My Custom Units' } });
    const defsTitle = screen.getByLabelText('In-game title for tweakdefs');
    fireEvent.change(defsTitle, { target: { value: 'My Chaos Mod' } });
    fireEvent.click(copyAllBtn);
    await waitFor(() => {
      const last = writeText.mock.calls.at(-1)[0].split('\n');
      const decode = line => {
        const b64 = line.split(' ')[2].replace(/-/g, '+').replace(/_/g, '/');
        return Buffer.from(b64, 'base64').toString('utf8');
      };
      expect(decode(last[0])).toMatch(/^-- My Custom Units\n/);
      expect(decode(last[1])).toMatch(/^-- My Chaos Mod\n/);
    });
  });
});
