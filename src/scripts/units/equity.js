import { texasHoldEmOdds } from '@/scripts/extra/poker-equity';

const cache = new Map();

/**
 * Seat -> hole cards for every player whose cards are known by the end of
 * the hand (hero, plus anyone who showed or mucked face up).
 *
 * @param {object[]} players players of the hand's final history
 * @returns {Object<number, string[]>}
 */
export const getKnownCards = players => {

    return players
        .filter(p => Array.isArray(p.holeCards) && p.holeCards.length === 2)
        .reduce((acc, p) => ({ ...acc, [p.seat]: p.holeCards.slice() }), {});
};

/**
 * Exact equities of known Hold'em hands on a board (0 to 5 cards).
 * Two hands: win + half the ties. Three or more: win only.
 *
 * @param {string[][]} hands e.g. [['Ks', 'Kd'], ['8c', '8h']]
 * @param {string[]} board e.g. ['8d', '2s', '4h']
 * @returns {number[]|null} one value per hand, from 0 to 1
 */
export const getEquities = (hands, board) => {

    const key = `${hands.map(h => h.join('')).join('|')}/${board.join('')}`;

    if (cache.has(key)) return cache.get(key);

    let result = null;

    try {

        const parsed = JSON.parse(texasHoldEmOdds(hands.map(h => h.join('')).join(''), board.join('')));

        if (Array.isArray(parsed)) {

            const headsUp = hands.length === 2;

            result = parsed.map(entry => {
                const { win, tie } = Object.values(entry)[0];
                return headsUp ? win + tie / 2 : win;
            });
        }

    } catch (error) {

        console.error('Equity calculation failed:', error);
    }

    cache.set(key, result);

    return result;
};
