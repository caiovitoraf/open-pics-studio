import { getLayerDisplayName } from '../effects/registry';
import { useEditorStore } from './useEditorStore';

/**
 * Switching from "Pilha" to "1×" keeps a single layer and drops the rest.
 * Ask before destroying work instead of doing it silently on a harmless-looking toggle.
 * Returns true when the switch happened.
 */
export function switchToSingleModeSafely(): boolean {
  const { recipe, selectedLayerId, setStudioMode } = useEditorStore.getState();
  const layers = recipe.layers;
  if (layers.length > 1) {
    const keep = layers.find((l) => l.id === selectedLayerId) ?? layers[layers.length - 1];
    const others = layers.length - 1;
    const ok = window.confirm(
      `Manter só "${getLayerDisplayName(keep)}" e remover ${
        others === 1 ? 'a outra camada' : `as outras ${others} camadas`
      }?\n\nVocê pode desfazer depois.`
    );
    if (!ok) return false;
  }
  setStudioMode('single');
  return true;
}
