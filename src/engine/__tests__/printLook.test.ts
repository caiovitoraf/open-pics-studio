import { describe, expect, it } from 'vitest';
import { PICKABLE_FILMS } from '../../effects/filmStocks';
import { createFilmLayerParams, PRINT_MIN_GRAIN } from '../../effects/registry';

describe('filmes com aparência de print', () => {
  it('todo filme começa com grão e sem véu nas sombras (só instantâneos/vencidos guardam um pouco)', () => {
    const faded = new Set(['instant-600', 'polaroid-sx70', 'polaroid-expired', 'expired-1995']);
    for (const s of PICKABLE_FILMS) {
      const p = createFilmLayerParams(s.id);
      expect(p.grain).toBeGreaterThanOrEqual(PRINT_MIN_GRAIN);
      if (faded.has(s.id)) expect(p.fade).toBeLessThan(s.defaultFade);
      else expect(p.fade).toBe(0);
      expect(p.contrast).toBeGreaterThan(s.defaultContrast);
    }
  });
});
