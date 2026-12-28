import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { createPinia, setActivePinia } from 'pinia';
import { useBrainStore } from './brains.ts';

const RUN = '0b6f2f0e-6a0e-4c1b-9a53-0d6a3f1f7c11';
const WORKFLOW = 'App\\Brain\\Workflows\\CreateOrder';
const START = 1766500000;

const event = (className: string, status: string, meta: Record<string, unknown>, sentAt: number, run = RUN) => ({
    type: 'brain',
    request_id: 'req-1',
    sent_at: START + sentAt,
    brain: { className, run_workflow_id: run, payload: null, meta, status, type: 'action' }
});
const workflow = (status: string, at: number) => event(WORKFLOW, status, { timestamp: START + at }, at);
const action = (name: string, status: string, at: number) =>
    event(`App\\Brain\\Actions\\${name}`, status, { microtime: START + at }, at);

const names = (run = RUN) => useBrainStore().brains[run].workflow.actions.map((item) => item.name);
const duration = (run = RUN) => useBrainStore().brains[run].lastSeen - useBrainStore().brains[run].firstSeen;
const feed = (events: ReturnType<typeof event>[]) => events.forEach((item) => useBrainStore().addOrUpdateBrain(item));

const brain4Run = [
    workflow('Processing', 0),
    action('ReserveStock', 'Processing', 0.004),
    action('ReserveStock', 'Processed', 0.02),
    action('ChargeCard', 'Processing', 0.021),
    action('ChargeCard', 'Processed', 0.07),
    action('SendReceipt', 'Processing', 0.071),
    action('SendReceipt', 'Processed', 0.08),
    workflow('Processed', 0.088)
];

beforeEach(() => setActivePinia(createPinia()));

test('a Brain 4 workflow counts only its actions and lasts from its first to its last event', () => {
    feed(brain4Run);

    const brain = useBrainStore().brains[RUN];
    assert.deepEqual(names(), ['ReserveStock', 'ChargeCard', 'SendReceipt']);
    assert.equal(duration(), 88);
    assert.equal(brain.className, WORKFLOW);
    assert.equal(brain.workflow.status, 'processed');
    assert.equal(brain.updatedAt, new Date((START + 0.088) * 1000).toISOString());
});

test('reading the same records again changes nothing', () => {
    feed(brain4Run);
    const first = JSON.stringify(useBrainStore().brains);
    feed(brain4Run);

    assert.equal(JSON.stringify(useBrainStore().brains), first);
});

test('a workflow stays processing until its own last event', () => {
    feed(brain4Run.slice(0, -1));

    assert.equal(useBrainStore().brains[RUN].workflow.status, 'processing');
});

test('events without a time in meta use the time they were recorded', () => {
    feed([
        workflow('Processing', 0),
        action('ReserveStock', 'Processing', 0.004),
        event('App\\Brain\\Actions\\ReserveStock', 'Error', { error: 'Out of stock' }, 0.03),
        event(WORKFLOW, 'Error', { error: 'Out of stock' }, 0.031)
    ]);

    assert.deepEqual(names(), ['ReserveStock']);
    assert.equal(duration(), 31);
    assert.equal(useBrainStore().brains[RUN].workflow.status, 'error');
});

test('a workflow that fails outside its actions keeps its error', () => {
    const meta = { error: 'The order id field is required.', file: 'Action.php', line: 60 };
    feed([workflow('Processing', 0), event(WORKFLOW, 'Error', meta, 0.002)]);

    assert.deepEqual(names(), []);
    assert.deepEqual(useBrainStore().brains[RUN].failure, meta);
    assert.equal(useBrainStore().brains[RUN].workflow.status, 'error');
});

test('the workflow names the run even when an action is read first', () => {
    feed([action('SendReceipt', 'Processed', 0.5), ...brain4Run]);

    assert.deepEqual(names(), ['ReserveStock', 'ChargeCard', 'SendReceipt']);
    assert.equal(useBrainStore().brains[RUN].className, WORKFLOW);
});

test('payloads with only meta.microtime still give one task and its duration', () => {
    const run = 'action-0011223344556677';
    const name = 'App\\Brain\\Actions\\SendMail';
    feed([
        event(name, 'Processing', { microtime: START }, 0, run),
        event(name, 'Processed', { microtime: START + 0.012 }, 0.012, run)
    ]);

    assert.deepEqual(names(run), ['SendMail']);
    assert.equal(duration(run), 12);
    assert.equal(useBrainStore().brains[run].workflow.status, 'processed');
});

test('an item without a class name or run id still lists as its own row, and takes the name when it comes', () => {
    const store = useBrainStore();
    const item = (id: string, brain: unknown) => ({ id, type: 'brain', sent_at: START, brain });

    feed([
        item('i1', { type: 'process', status: 'processed' }),
        item('i2', { type: 'process', status: 'processed', className: null }),
        item('i3', null),
        item('i4', 'broken')
    ] as any);
    assert.deepEqual(Object.keys(store.brains), ['i1', 'i2']);
    for (const brain of Object.values(store.brains)) {
        assert.equal(brain.className, 'Unnamed workflow');
        assert.equal(brain.workflow.name, 'Unnamed workflow');
    }

    feed([item('i5', { type: 'process', status: 'processed', run_workflow_id: 'i1', className: WORKFLOW })] as any);
    assert.equal(store.brains.i1.className, WORKFLOW);
});
