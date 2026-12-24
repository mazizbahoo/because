// The sites a person allowed are the only setting there is. Chrome keeps that list, and this keeps the
// script registered for exactly those sites.
const ID = 'because';

async function sync() {
  const { origins = [] } = await chrome.permissions.getAll();
  const [registered] = await chrome.scripting.getRegisteredContentScripts({ ids: [ID] });
  if (!origins.length) {
    if (registered) await chrome.scripting.unregisterContentScripts({ ids: [ID] });
    return;
  }
  const script = { id: ID, matches: origins, js: ['because.js'], world: 'MAIN', runAt: 'document_start', allFrames: true };
  await (registered ? chrome.scripting.updateContentScripts([script]) : chrome.scripting.registerContentScripts([script]));
}

// One at a time, because two at once could both try to register.
let last = Promise.resolve();
const queue = () => { last = last.then(sync).catch((e) => console.error('Because:', e)); };

chrome.permissions.onAdded.addListener(queue);
chrome.permissions.onRemoved.addListener(queue);
chrome.runtime.onInstalled.addListener(queue);
chrome.runtime.onStartup.addListener(queue);
