import { describe, expect, it } from 'vitest';
import { useEditorStore } from '../useEditorStore';

describe('what you see is what you export', () => {
  it('commits a staged preview layer when Export opens', () => {
    const store = useEditorStore.getState();
    store.resetAll();
    store.setStudioMode('layers');
    expect(useEditorStore.getState().selectFilmFromDock('portra-400')).toBe('preview');
    expect(useEditorStore.getState().recipe.layers.length).toBe(0);

    useEditorStore.getState().setExportModalOpen(true);
    const s = useEditorStore.getState();
    expect(s.pendingLayer).toBeNull();
    expect(s.recipe.layers.map((l) => l.film?.stock)).toEqual(['portra-400']);
    s.setExportModalOpen(false);
  });

  it('commits a staged preview layer when Recipes (share link / save preset) open', () => {
    const store = useEditorStore.getState();
    store.resetAll();
    store.setStudioMode('layers');
    useEditorStore.getState().selectFilmFromDock('gold-200');

    useEditorStore.getState().setPresetModalOpen(true);
    const s = useEditorStore.getState();
    expect(s.pendingLayer).toBeNull();
    expect(s.recipe.layers.at(-1)?.film?.stock).toBe('gold-200');
    s.setPresetModalOpen(false);
  });

  it('does nothing when there is no staged preview', () => {
    const store = useEditorStore.getState();
    store.resetAll();
    const before = useEditorStore.getState().recipe.layers.length;
    useEditorStore.getState().setExportModalOpen(true);
    expect(useEditorStore.getState().recipe.layers.length).toBe(before);
    useEditorStore.getState().setExportModalOpen(false);
  });
});
