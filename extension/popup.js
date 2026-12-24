const $ = (id) => document.getElementById(id);
let tab, site, name;

function show(on, title, text, buttons = []) {
  document.body.classList.toggle('on', on);
  $('title').textContent = title;
  $('text').textContent = text;
  $('actions').replaceChildren(...buttons.map(([label, act], i) => {
    const button = document.createElement('button');
    button.textContent = label;
    button.className = i ? '' : 'main';
    button.onclick = act;
    return button;
  }));
}

/** What the tab says about itself: "early" when Because saw the page from its start, "late" or "none". */
async function running() {
  try {
    const [{ result }] = await chrome.scripting.executeScript({
      target: { tabId: tab.id }, world: 'MAIN',
      func: () => (window.__because ? (window.__because.startedLate ? 'late' : 'early') : 'none'),
    });
    return result;
  } catch { return 'none'; }
}

async function draw() {
  if (!await chrome.permissions.contains({ origins: [site] })) {
    show(false, `Off for ${name}`, 'Turn it on, then Alt-click anything on the page to see why it is there. Nothing leaves this browser.', [['Turn on', turnOn]]);
    return;
  }
  const state = await running();
  if (state === 'early') show(true, `On for ${name}`, 'Alt-click anything on the page.', [['Turn off', turnOff]]);
  else show(true, `On for ${name}`, 'Reload the page so that Because can see everything from the start.', [['Reload the page', reload], ['Turn off', turnOff]]);
}

async function turnOn() {
  // Chrome may close this popup while it asks. The background script does the rest either way.
  if (!await chrome.permissions.request({ origins: [site] })) return;
  await chrome.scripting.executeScript({ target: { tabId: tab.id, allFrames: true }, world: 'MAIN', files: ['because.js'] }).catch(() => {});
  await draw();
}

async function turnOff() {
  await chrome.scripting.executeScript({ target: { tabId: tab.id, allFrames: true }, world: 'MAIN', func: () => window.__because?.uninstall() }).catch(() => {});
  await chrome.permissions.remove({ origins: [site] });
  await draw();
}

async function reload() {
  await chrome.tabs.reload(tab.id);
  window.close();
}

(async () => {
  [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  const url = tab?.url ? new URL(tab.url) : undefined;
  if (!url || !/^https?:$/.test(url.protocol)) {
    show(false, 'Not on this page', 'Extensions only work on http and https pages. Open the page you want to ask about.');
    return;
  }
  // A site pattern covers every port of a host.
  site = `${url.protocol}//${url.hostname}/*`;
  name = url.hostname;
  await draw();
})();
