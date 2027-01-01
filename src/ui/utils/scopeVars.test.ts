import assert from 'node:assert/strict';
import test from 'node:test';
import { frameVars, isScopeDump, markScope, scopeCount, scopeText, shownVars, varsOutsideCode } from './scopeVars.ts';

const frame = {
    vars: {
        ld: {
            t: 'a' as const,
            n: 3,
            k: [
                ['total', { t: 'f' as const, v: '49.95' }],
                ['user', { t: 'o' as const, c: 'App\\Models\\User', k: [] }],
                ['this', { t: 'o' as const, c: 'App\\Services\\PriceService' }]
            ] as [string, any][]
        }
    }
};

test('reads the variables of a frame, and none from an older package', () => {
    assert.deepEqual([...frameVars(frame).keys()], ['$total', '$user', '$this']);
    assert.equal(frameVars({}).size, 0);
    assert.equal(frameVars({ vars: { ld: null } }).size, 0);
});

test('counts the variables that were too many to send', () => {
    const big = { vars: { ld: { ...frame.vars.ld, n: 13, cut: 10 } } };

    assert.deepEqual(scopeCount(big), { total: 13, missing: 10 });
    assert.deepEqual(scopeCount(frame), { total: 3, missing: 0 });
    assert.deepEqual(scopeCount({}), { total: 0, missing: 0 });
});

test('marks the known variables of a highlighted line, and only those', () => {
    const html = markScope('<span title="$total">$total</span> = $totals + $this-&gt;rate;', frameVars(frame));

    assert.equal((html.match(/data-scope-var=/g) ?? []).length, 2);
    assert.ok(html.startsWith('<span title="$total"><span'));
    assert.match(html, /data-scope-var="\$this"/);
    assert.ok(html.includes('$totals'));
});

test('a hostile name from the wire never reaches the markup', () => {
    const vars = frameVars({ vars: { ld: { t: 'a', k: [['x"><img src=x onerror=alert(1)>', 1]] } } });

    assert.equal(markScope('$x', vars), '$x');
});

test('lists the variables that the lines on screen do not show', () => {
    assert.deepEqual(varsOutsideCode(frameVars(frame), ['ds($total);', 'return $this->x;']), ['$user']);
});

test('the hover tells null, an empty text and a text that looks like another type apart', () => {
    assert.equal(scopeText(null), 'null');
    assert.equal(scopeText(''), '""');
    assert.equal(scopeText('true'), '"true"');
    assert.equal(scopeText(true), 'true');
    assert.equal(scopeText({ t: 's', v: 'long', cut: 9 }), '"long…"');
    assert.equal(scopeText({ t: 'a', n: 1, k: [['a', 1]] }), 'array:1 {a: 1}');
});

test('knows the variables whose value the card already shows', () => {
    assert.deepEqual(shownVars({ dump: { variable_name: '$user' } }), ['$user']);
    assert.deepEqual(shownVars({ model: { variable_name: '$user' } }), ['$user']);
    assert.deepEqual(shownVars({ json: { variable_name: '$text' } }), ['$text']);
    assert.deepEqual(shownVars({ dump_group: { items: [{ name: '$a' }, { name: '$b' }] } }), ['$a', '$b']);
    assert.deepEqual(shownVars({ dump: {} }), []);
});

test('a variable the card already shows is not a button', () => {
    const line = 'ds($total, $user);';
    const spans = (shown: string[]) => markScope(line, frameVars(frame), shown).match(/<span[^>]*>/g) ?? [];

    assert.ok(spans([]).every((span) => span.includes('role="button"') && !span.includes('data-scope-shown')));

    const [total, user] = spans(['$total']);
    assert.ok(
        total.includes('data-scope-shown') && !total.includes('role="button"') && !total.includes('cursor-pointer')
    );
    assert.ok(user.includes('role="button"'));
    // ds($user->name) shows only the name: $user still opens.
    assert.ok(spans(['$user->name'])[1].includes('role="button"'));
});

test('a ds() with nothing in it shows every variable, so none opens again', () => {
    const payload = { dump: { variable_name: null, variable_type: 'scope', dump: frame.vars } };

    assert.equal(isScopeDump(payload), true);
    assert.deepEqual(shownVars(payload), ['$total', '$user', '$this']);
    assert.ok(!markScope('$total + $user', frameVars(frame), shownVars(payload)).includes('role="button"'));

    assert.equal(isScopeDump({ dump: { variable_name: '$user', variable_type: 'array' } }), false);
    assert.equal(isScopeDump({}), false);
});
