import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseBreakpoints } from './phpstorm-breakpoints.ts';

const workspace = `<?xml version="1.0" encoding="UTF-8"?>
<project version="4">
  <component name="ChangeListManager"><list id="1" name="Changes" /></component>
  <component name="XDebuggerManager">
    <breakpoint-manager>
      <breakpoints>
        <line-breakpoint enabled="true" type="php">
          <url>file://$PROJECT_DIR$/app/Http/A&amp;B/Order&#39;s.php</url>
          <line>11</line>
          <condition expression="$a &gt; 1 &amp;&amp; $b" language="PHP" />
          <option name="timeStamp" value="1" />
        </line-breakpoint>
        <line-breakpoint type="php">
          <url>file://$PROJECT_DIR$/app/Off.php</url>
          <line>3</line>
        </line-breakpoint>
        <line-breakpoint enabled="true" type="php">
          <url>file://$PROJECT_DIR$/routes/web.php</url>
        </line-breakpoint>
        <line-breakpoint enabled="true" type="php">
          <url>file:///opt/shared/Lib.php</url>
          <line>0</line>
        </line-breakpoint>
        <breakpoint enabled="true" type="php-exception"><properties /></breakpoint>
      </breakpoints>
      <default-breakpoints>
        <line-breakpoint enabled="true" type="php"><url>file:///default.php</url><line>1</line></line-breakpoint>
      </default-breakpoints>
    </breakpoint-manager>
  </component>
</project>`;

test('reads the enabled line breakpoints of a PhpStorm workspace', () => {
    assert.deepEqual(parseBreakpoints(workspace, '/code/$& shop/'), [
        { url: "file:///code/$& shop/app/Http/A&B/Order's.php", line: 12, enabled: true },
        { url: 'file:///opt/shared/Lib.php', line: 1, enabled: true }
    ]);
});

test('a workspace without breakpoints gives none', () => {
    assert.deepEqual(parseBreakpoints('', '/code/shop'), []);
    assert.deepEqual(parseBreakpoints('<project><component name="XDebuggerManager" /></project>', '/code/shop'), []);
    assert.deepEqual(parseBreakpoints(workspace.replace('</breakpoints>', ''), '/code/shop'), []);
});
