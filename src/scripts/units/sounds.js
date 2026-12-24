import { phase } from '@/scripts/units/enums';

// NOTE:: The sounds are synthesised with the Web Audio API, there are no audio
// files, so the bundle keeps working from any origin (embeds, CDN)

const storageKey = 'riropo-sounds';

const AudioContextClass = window.AudioContext || window.webkitAudioContext;

/** @type {AudioContext} */
let context = null;
let master = null;
let noiseBuffer = null;
let enabled = true;

// localStorage throws in some iframes
try {
    enabled = window.localStorage.getItem(storageKey) !== 'off';
} catch (e) { /* uses the default */ }

/**
 * Created on the first user gesture, see `unlock`
 */
const getContext = () => {

    if (!AudioContextClass) return null;

    if (!context) {

        context = new AudioContextClass();

        // Overlapping sounds (fast playback) must not clip
        const limiter = context.createDynamicsCompressor();
        limiter.connect(context.destination);

        master = context.createGain();
        master.gain.value = 1;
        master.connect(limiter);

        const length = Math.round(context.sampleRate * 0.25);
        noiseBuffer = context.createBuffer(1, length, context.sampleRate);
        const data = noiseBuffer.getChannelData(0);
        for (let i = 0; i < length; i++) data[i] = Math.random() * 2 - 1;
    }

    return context;
};

/**
 * Safari (and every iOS browser) only starts audio from inside a user gesture.
 * The playback runs on a timer, so the audio has to be started by the click
 * itself, not by the first sound. Runs on every gesture because iOS suspends
 * the audio again, ex: after a call or when changing tabs
 */
const unlock = () => {

    if (!enabled) return;

    try {

        if (!getContext() || context.state === 'running') return;

        // iOS: play even with the silent switch on, like a video
        if (navigator.audioSession) navigator.audioSession.type = 'playback';

        context.resume().catch(() => { });

    } catch (e) {
        console.warn('Audio not available:', e);
    }
};

['mousedown', 'mouseup', 'touchend', 'click', 'keydown', 'keyup'].forEach(type => {
    window.addEventListener(type, unlock, true);
});

const envelope = (at, volume, duration) => {

    const gain = context.createGain();
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.exponentialRampToValueAtTime(volume, at + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + duration);
    gain.connect(master);

    return gain;
};

const tone = (at, { from, to = from, volume, duration }) => {

    const oscillator = context.createOscillator();
    oscillator.frequency.setValueAtTime(from, at);
    oscillator.frequency.exponentialRampToValueAtTime(to, at + duration);
    oscillator.connect(envelope(at, volume, duration));
    oscillator.start(at);
    oscillator.stop(at + duration);
};

const noise = (at, { frequency, volume, duration }) => {

    const source = context.createBufferSource();
    source.buffer = noiseBuffer;

    const filter = context.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = frequency;
    filter.Q.value = 0.8;

    source.connect(filter);
    filter.connect(envelope(at, volume, duration));
    source.start(at);
    source.stop(at + duration);
};

const cards = (at, count) => {

    for (let i = 0; i < count; i++) {
        noise(at + i * 0.09, { frequency: 3200, volume: 0.7, duration: 0.07 });
    }
};

const chips = (at, count) => {

    for (let i = 0; i < count; i++) {

        const when = at + i * 0.045 + Math.random() * 0.012;
        const from = 2400 + Math.random() * 900;

        tone(when, { from, volume: 0.16, duration: 0.07 });
        tone(when, { from: from * 1.51, volume: 0.09, duration: 0.05 });
    }
};

const effects = {

    deal: at => cards(at, 2),
    flop: at => cards(at, 3),
    card: at => cards(at, 1),
    fold: at => noise(at, { frequency: 1100, volume: 0.5, duration: 0.16 }),
    check: at => [0, 0.11].forEach(v => {
        tone(at + v, { from: 190, to: 90, volume: 0.8, duration: 0.08 });
        noise(at + v, { frequency: 700, volume: 0.3, duration: 0.03 });
    }),
    call: at => chips(at, 3),
    bet: at => chips(at, 5),
    allIn: at => {
        tone(at, { from: 130, to: 42, volume: 1, duration: 0.45 });
        chips(at, 9);
    },
    returned: at => chips(at, 2),
    collect: at => chips(at, 8)
};

/**
 * Which sound belongs to a history (the state shown after an action)
 *
 * @param {HistoryT} history
 * @returns {string|null} key of `effects`
 */
export const soundOf = history => {

    if (!history) return null;

    const { action, player, line, phase: conclusion } = history;

    if (action === 'folds') return 'fold';
    if (action === 'checks') return 'check';

    if (['calls', 'bets', 'raises'].includes(action)) {

        if (player && player.stack <= 0) return 'allIn';

        return action === 'calls' ? 'call' : 'bet';
    }

    if (conclusion === phase.conclusionCollects) return 'collect';
    if (conclusion === phase.conclusionMucks) return 'fold';
    if (conclusion) return 'deal';

    // `line` is an array on the first history of a hand (posts)
    if (Array.isArray(line)) return 'deal';
    if (line.startsWith('*** FLOP ***')) return 'flop';
    if (line.startsWith('*** ')) return 'card';
    if (line.startsWith('Uncalled bet')) return 'returned';

    return null;
};

export default {

    get enabled() { return enabled; },

    set enabled(value) {

        enabled = value;

        unlock();

        try {
            window.localStorage.setItem(storageKey, value ? 'on' : 'off');
        } catch (e) { /* only lasts for this visit */ }
    },

    play(history) {

        if (!enabled) return;

        const name = soundOf(history);

        // A sound problem must never stop the replayer
        try {

            if (!name || !getContext()) return;

            const start = () => effects[name](context.currentTime + 0.01);

            if (context.state === 'running') start();
            else context.resume().then(start, () => { });

        } catch (e) {
            console.warn('Sound not played:', e);
        }
    }
};
