import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import Countdowns from './Countdowns';
import { deadlines } from '../campaign';

it('promotes the next clock and retires completed timers', () => {
  for (let index = 0; index <= deadlines.length; index++) {
    const now = index ? deadlines[index - 1].end : Date.parse('2026-12-27');
    const markup = renderToStaticMarkup(<Countdowns now={now} />);
    expect(markup.match(/role="timer"/g)?.length ?? 0).toBe(3 - index);
    const featured = markup.split('focus-clock')[1]?.split('</article>')[0];
    if (index < 3) expect(featured).toContain(deadlines[index].name);
    else expect(featured).toBeUndefined();
  }
});
