import { describe, expect, it } from '@jest/globals';

import { formatRirRange, rirFallback, rirToRpe, rpeToRir } from './rir';

describe('rir', () => {
    it('converts between RIR and the stored RPE, keeping 0 apart from blank', () => {
        expect(rirToRpe(0)).toBe(10);
        expect(rirToRpe(2)).toBe(8);
        expect(rirToRpe(null)).toBeNull();
        expect(rpeToRir(10)).toBe(0);
        expect(rpeToRir(8)).toBe(2);
        expect(rpeToRir(null)).toBeNull();
    });

    it('keeps values between 0 and 10', () => {
        expect(rirToRpe(14)).toBe(0);
        expect(rirToRpe(-1)).toBe(10);
    });

    it('formats targets and falls back to the top of the range', () => {
        expect(formatRirRange(1, 2)).toBe('1-2');
        expect(formatRirRange(2, 2)).toBe('2');
        expect(formatRirRange(0, null)).toBe('0');
        expect(formatRirRange(null, null)).toBeNull();
        expect(rirFallback(1, 2)).toBe(2);
        expect(rirFallback(0, 0)).toBe(0);
        expect(rirFallback(null, null)).toBeNull();
    });
});
