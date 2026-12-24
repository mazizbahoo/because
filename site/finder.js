// Ticks off a bug when it is asked about. This runs before because.js, which keeps an Alt-click to itself.
(() => {
  const bugs = {
    greeting: ['#greeting', /undefined/], price: ['#thread-price', /\$0\.00/],
    stock: ['#ribbon .left', /12/], picture: ['#buttons img, #ribbon img', /ribbon|buttons/],
  };
  const found = new Set();

  function ask(target) {
    if (!(target instanceof Element)) return;
    for (const [name, [selector, wrong]] of Object.entries(bugs)) {
      const el = target.closest(selector);
      if (el && !found.has(name) && wrong.test(el.textContent || el.src)) mark(name);
    }
  }
  function mark(name) {
    found.add(name);
    const row = document.querySelector(`#bug-${name}`);
    row.classList.add('found');
    row.querySelector('.cause').hidden = false;
    row.querySelector('button').hidden = false;
    document.querySelector('#found').textContent = found.size === 4 ? 'You found all four causes.' : `${found.size} of 4 causes found`;
  }

  addEventListener('pointerup', (e) => { if (e.altKey) ask(e.target); }, true);
  addEventListener('click', (e) => { if (e.altKey) ask(e.target); }, true);
  let hold;
  addEventListener('touchstart', (e) => { clearTimeout(hold); hold = setTimeout(ask, 550, e.target); }, { capture: true, passive: true });
  for (const type of ['touchend', 'touchmove', 'touchcancel']) addEventListener(type, () => clearTimeout(hold), { capture: true, passive: true });

  addEventListener('DOMContentLoaded', () => {
    for (const button of document.querySelectorAll('[data-fix]')) button.addEventListener('click', async () => {
      await window.repairs[button.dataset.fix]();
      button.textContent = 'Fixed';
      button.disabled = true;
    });
    for (const button of document.querySelectorAll('[data-copy]')) button.addEventListener('click', async () => {
      try { await navigator.clipboard.writeText(document.querySelector(button.dataset.copy).textContent); button.textContent = 'Copied'; } catch { button.textContent = 'Select it instead'; }
      setTimeout(() => { button.textContent = 'Copy'; }, 1800);
    });
  });
})();
