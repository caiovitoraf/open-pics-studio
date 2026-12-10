import { describe, expect, it } from 'vitest';
import { PICKABLE_FILMS } from '../../effects/filmStocks';
import { createFilmLayerParams, PRINT_MIN_GRAIN, PRINT_POINT_GLOW } from '../../effects/registry';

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

describe('idade da foto', () => {
  it('começa nova (0) e links/sessões antigos sem o campo abrem com 0', async () => {
    const { normalizeRecipe } = await import('../../store/recipeCodec');
    for (const s of PICKABLE_FILMS) expect(createFilmLayerParams(s.id).age).toBe(0);
    const p = createFilmLayerParams('portra-400') as Partial<ReturnType<typeof createFilmLayerParams>>;
    delete p.age;
    const r = normalizeRecipe({ layers: [{ id: 'a', kind: 'film', enabled: true, opacity: 1, blendMode: 'normal', film: p }] } as never);
    expect(r.layers[0].film?.age).toBe(0);
  });
});

describe('brilho das luzes', () => {
  it('liga nos filmes analógicos e fica desligado nas câmeras digitais', () => {
    for (const s of PICKABLE_FILMS) {
      expect(createFilmLayerParams(s.id).glow).toBe(s.isDigicam ? 0 : PRINT_POINT_GLOW);
    }
  });
});
