// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { type ClickActions, handleClick } from '../src/click-handler';

// A listing as the site renders it: our elements end up inside the site's link.
beforeEach(() => {
  document.body.innerHTML = `
    <div class="mpf-summary"><button class="mpf-summary-toggle">Verborgen advertenties tonen</button></div>
    <ul>
      <li class="hz-Listing" id="listing">
        <a href="/v/fietsen/m123-fiets">
          <span class="mpf-city" data-mpf-place="Putten, Nederland">Putten</span>
          <div class="mpf-seller"><button class="mpf-block-btn">🚫</button><button class="mpf-hide-btn">✕</button></div>
          <div class="mpf-group"><button class="mpf-group-btn" data-seller="id:7">▾ 2 meer</button></div>
          <div class="mpf-expand"><div class="mpf-details">tekst</div><button class="mpf-more">Meer ▾</button></div>
          <span class="title">Fiets</span>
        </a>
      </li>
    </ul>`;
});

const actions = (routes = true): ClickActions => ({
  toggleShowAll: vi.fn(),
  toggleDetails: vi.fn(),
  toggleSeller: vi.fn(),
  openRoute: vi.fn(() => routes),
  hideListing: vi.fn(),
  blockSeller: vi.fn(),
  reveal: vi.fn(),
});

/** Clicks the element like a user would and reports whether the site's link would still follow. */
function click(selector: string, handlers: ClickActions) {
  const event = new MouseEvent('click', { bubbles: true, cancelable: true });
  document.addEventListener('click', (e) => handleClick(e, handlers), { capture: true, once: true });
  document.querySelector(selector)!.dispatchEvent(event);
  return { navigates: !event.defaultPrevented };
}

describe('clicks on our elements', () => {
  const li = () => document.getElementById('listing');

  it.each([
    ['.mpf-hide-btn', 'hideListing'],
    ['.mpf-block-btn', 'blockSeller'],
    ['.mpf-more', 'toggleDetails'],
  ] as const)('%s calls %s and does not open the listing', (selector, action) => {
    const handlers = actions();
    expect(click(selector, handlers).navigates).toBe(false);
    expect(handlers[action]).toHaveBeenCalledWith(li());
  });

  it('opens a seller group by its key', () => {
    const handlers = actions();
    expect(click('.mpf-group-btn', handlers).navigates).toBe(false);
    expect(handlers.toggleSeller).toHaveBeenCalledWith('id:7');
  });

  it('opens a route from the city, unless routes are off', () => {
    const on = actions(true);
    expect(click('.mpf-city', on).navigates).toBe(false);
    expect(on.openRoute).toHaveBeenCalledWith('Putten, Nederland');
    expect(click('.mpf-city', actions(false)).navigates).toBe(true);
  });

  it('lets text in the details be selected without opening the listing', () => {
    const handlers = actions();
    expect(click('.mpf-details', handlers).navigates).toBe(false);
    expect(Object.values(handlers).every((fn) => !(fn as ReturnType<typeof vi.fn>).mock.calls.length)).toBe(true);
  });

  it('leaves ordinary clicks on a listing to the site', () => {
    const handlers = actions();
    expect(click('.title', handlers).navigates).toBe(true);
    expect(handlers.reveal).not.toHaveBeenCalled();
  });

  it('reveals a collapsed listing when its row is clicked', () => {
    li()!.classList.add('mpf-hidden');
    const handlers = actions();
    expect(click('#listing', handlers).navigates).toBe(false);
    expect(handlers.reveal).toHaveBeenCalledWith(li());
  });

  it('toggles the summary button', () => {
    const handlers = actions();
    click('.mpf-summary-toggle', handlers);
    expect(handlers.toggleShowAll).toHaveBeenCalled();
  });
});
