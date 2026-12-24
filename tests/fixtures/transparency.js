// Everything here is something a page could notice. The same probes run with and without Because
// and the results must be equal, so return plain data and nothing that differs between two runs.
const probes = {
  async 'fetch: a refused address rejects with the native error'() {
    return outcome(() => fetch('http://127.0.0.1:1/'));
  },
  async 'fetch: an invalid address'() { return outcome(() => fetch('http://')); },
  async 'fetch: no arguments'() { return outcome(() => fetch()); },
  async 'fetch: called on the wrong object'() { return outcome(() => fetch.call({}, '/api/user')); },
  async 'fetch: aborted before it starts'() {
    return outcome(() => fetch('/api/user', { signal: AbortSignal.abort() }));
  },
  async 'fetch: aborted on the way, with a reason'() {
    const c = new AbortController();
    const p = fetch('/api/user?delay=500', { signal: c.signal });
    c.abort(new RangeError('changed my mind'));
    return outcome(() => p);
  },
  async 'fetch: accepts Request and URL objects'() {
    const a = await (await fetch(new Request('/api/user'))).json();
    const b = await (await fetch(new URL('/api/user', location.href))).json();
    return [a, b];
  },
  async 'streams: reading, cancelling and iterating a body'() {
    const seen = [];
    const body = async (use) => use(await fetch('/api/user'));
    await body(async (r) => {
      const reader = r.body.getReader();
      seen.push(r.body === r.body, r.body.locked, r.bodyUsed, Object.keys(await reader.read()), await reader.read(), await reader.read());
      seen.push(await outcome(() => r.json()), await outcome(() => r.body.getReader()));
    });
    await body(async (r) => { const reader = r.body.getReader(); await reader.cancel('enough'); seen.push(await reader.read()); reader.releaseLock(); seen.push(r.body.locked, await outcome(() => reader.read())); });
    await body(async (r) => { let size = 0; for await (const piece of r.body) size += piece.length; seen.push(size, r.bodyUsed); });
    await body(async (r) => { for await (const piece of r.body.pipeThrough(new TextDecoderStream())) seen.push(piece); });
    await body(async (r) => { const byob = r.body.getReader({ mode: 'byob' }); seen.push((await byob.read(new Uint8Array(4))).value.length); await byob.cancel(); });
    await body(async (r) => { const [a, b] = r.body.tee(); seen.push(await new Response(a).text(), await new Response(b).text()); });
    seen.push(await outcome(() => ReadableStream.prototype.getReader.call({})), (await (await body((r) => r.blob())).text()).length, (await body((r) => r.bytes())).length);
    return seen;
  },
  async 'fetch: an argument is read as often as natively'() {
    let reads = 0;
    const url = { toString() { reads++; return '/api/user'; } };
    await fetch(url);
    return reads;
  },
  async 'fetch: a failure nobody handles is still reported'() {
    const seen = new Promise((r) => addEventListener('unhandledrejection', (e) => { e.preventDefault(); r(`${e.reason}`); }, { once: true }));
    fetch('http://127.0.0.1:1/');
    return seen;
  },
  async 'fetch: a failure the page handles is not reported'() {
    let reports = 0;
    const count = (e) => { e.preventDefault(); reports++; };
    addEventListener('unhandledrejection', count);
    await fetch('http://127.0.0.1:1/').catch(() => {});
    await new Promise((r) => setTimeout(r, 50));
    removeEventListener('unhandledrejection', count);
    return reports;
  },
  async 'body: reading twice'() {
    const r = await fetch('/api/user');
    return [await r.json(), r.bodyUsed, await outcome(() => r.json()), await outcome(() => r.text())];
  },
  async 'body: clone keeps both readable'() {
    const r = await fetch('/api/user');
    const copy = r.clone();
    return [copy !== r, await r.text(), await copy.json(), await outcome(async () => r.clone())];
  },
  async 'body: the stream is untouched'() {
    const r = await fetch('/api/user');
    const chunk = await r.body.getReader().read();
    return [r.bodyUsed, new TextDecoder().decode(chunk.value), await outcome(() => r.json())];
  },
  async 'body: broken JSON'() { return outcome(async () => (await fetch('/api/broken')).json()); },
  async 'body: a response the page made itself'() {
    return [await new Response('{"a":1}').json(), await new Response('x').text(), (await new Response('xyz').arrayBuffer()).byteLength];
  },
  async 'body: each read gives a fresh object'() {
    const v = await (await fetch('/api/user')).json();
    return [Object.keys(v), Object.getPrototypeOf(v) === Object.prototype, Object.isExtensible(v)];
  },
  'JSON.parse: reviver, errors and shape'() {
    return [JSON.parse('{"a":[1,2]}', (k, v) => (typeof v === 'number' ? v * 2 : v)), sync(() => JSON.parse('{oops')), sync(() => JSON.parse()), JSON.parse(' 1 '), JSON.parse(null)];
  },
  'JSON.parse: a large text parsed twice gives two objects'() {
    const a = JSON.parse('{"x":{}}'), b = JSON.parse('{"x":{}}');
    return a.x !== b.x;
  },
  async 'XHR: properties, order of events and errors'() {
    const x = new XMLHttpRequest();
    const log = [];
    for (const t of ['readystatechange', 'loadstart', 'load', 'loadend']) x.addEventListener(t, () => log.push(`${t}${x.readyState}`));
    log.push(sync(() => x.send()));
    x.open('GET', '/api/user');
    log.push(sync(() => x.responseXML), x.responseText, x.response, x.status);
    await new Promise((r) => { x.onloadend = r; x.send(); });
    log.push(x.responseText, x.response === x.responseText, x.getResponseHeader('content-type'));
    x.open('GET', '/api/user');
    x.responseType = 'json';
    log.push(sync(() => x.responseText));
    await new Promise((r) => { x.onload = r; x.send(); });
    log.push(x.response, x.response === x.response);
    return log;
  },
  'text setters return, coerce and throw as before'() {
    const el = document.createElement('div');
    const text = document.createTextNode('t');
    let coerced = 0;
    const o = { toString() { coerced++; return 'obj'; } };
    const set = Object.getOwnPropertyDescriptor(Node.prototype, 'textContent').set;
    return [
      (el.textContent = 5), el.textContent, (el.textContent = null), el.childNodes.length, (el.textContent = o) === o, coerced,
      (el.innerText = 'a\nb'), el.innerHTML, (text.data = null), text.data, (text.nodeValue = undefined), text.nodeValue, (el.nodeValue = 'x'), el.nodeValue,
      set.call(el, 'z'), el.textContent, sync(() => set.call({}, 'z')), sync(() => (el.textContent = Symbol('s'))), sync(() => document.createTextNode()),
    ];
  },
  'innerHTML returns what the parser made'() {
    const el = document.createElement('div');
    const assigned = (el.innerHTML = '<P>a<b>b</P>');
    const row = document.createElement('tbody');
    row.innerHTML = '<tr><td>1<td>2';
    const tpl = document.querySelector('#tpl').cloneNode(true);
    const shadow = document.createElement('div').attachShadow({ mode: 'open' });
    shadow.innerHTML = '<i>s</i>';
    return [assigned, el.innerHTML, row.innerHTML, tpl.innerHTML, tpl.content.firstChild.textContent, shadow.innerHTML];
  },
  'insert methods return, move and throw as before'() {
    const p = document.createElement('p'), a = document.createElement('a'), b = document.createElement('b');
    const frag = document.createDocumentFragment();
    frag.append('f1', document.createElement('i'), 'f2');
    const out = [p.append('x', a, 1, null), p.prepend(b), p.appendChild(frag) === frag, frag.childNodes.length, p.insertBefore(a, b) === a,
      a.before('q'), a.after('r', 's'), b.replaceWith('t'), p.innerHTML, p.insertAdjacentHTML('beforeend', '<u>1</u><u>2</u>'),
      p.insertAdjacentText('afterbegin', 'first'), p.insertAdjacentElement('beforeend', b) === b, p.insertAdjacentElement('afterend', b),
      p.innerHTML, sync(() => p.appendChild('no')), sync(() => p.insertAdjacentHTML('nowhere', 'x')), sync(() => p.appendChild(p)),
      sync(() => document.createElement('i').insertAdjacentHTML('beforebegin', 'x')), sync(() => p.insertBefore(a))];
    p.normalize();
    out.push(p.childNodes.length, p.replaceChildren('done'), p.outerHTML);
    const holder = document.createElement('div');
    holder.append(p);
    p.outerHTML = '<s>1</s>2';
    out.push(holder.innerHTML);
    return out;
  },
  'attributes and properties'() {
    const img = new Image(), input = document.createElement('input'), div = document.createElement('div');
    return [(img.src = '/x.png'), new URL(img.src).pathname, img.setAttribute('ALT', 7), img.alt, (input.value = null), input.value, (input.value = 3), input.value,
      (div.className = undefined), div.className, div.setAttribute('data-x', 1), div.outerHTML, sync(() => div.setAttribute('1x', 'y')), sync(() => div.setAttribute('x'))];
  },
  'clones are equal and independent'() {
    const el = document.createElement('div');
    el.innerHTML = '<p>one<span>two</span></p>';
    el.querySelector('span').textContent = 'three';
    const deep = el.cloneNode(true), shallow = el.cloneNode(), imported = document.importNode(document.querySelector('#tpl').content, true);
    return [deep.isEqualNode(el), deep.innerHTML, shallow.childNodes.length, imported.textContent];
  },
  'subclassed and custom elements'() {
    const log = [];
    class Tag extends HTMLElement {
      static observedAttributes = ['title'];
      connectedCallback() { log.push(`connected ${this.textContent}`); }
      attributeChangedCallback(n, o, v) { log.push(`${n} ${o} ${v}`); }
      set textContent(v) { log.push(`own setter ${v}`); super.textContent = `[${v}]`; }
      get textContent() { return super.textContent; }
      appendChild(n) { log.push('own appendChild'); return super.appendChild(n); }
    }
    customElements.define('x-tag', Tag);
    const t = new Tag();
    t.textContent = 'hi';
    t.setAttribute('title', 'T');
    document.querySelector('#box').appendChild(t);
    t.appendChild(document.createElement('i'));
    log.push(t.outerHTML, t instanceof Tag);
    class MyResponse extends Response { json() { return super.json().then((v) => ({ ...v, mine: true })); } }
    return new MyResponse('{"a":1}').json().then((v) => [...log, v]);
  },
  'mutation observers see the same records'() {
    const box = document.createElement('div');
    const seen = new MutationObserver(() => {});
    seen.observe(box, { childList: true, characterData: true, attributes: true, subtree: true });
    box.textContent = 'a';
    box.firstChild.data = 'b';
    box.innerHTML = '<p>x</p>';
    box.append('y', document.createElement('b'));
    box.setAttribute('class', 'c');
    box.className = 'd';
    return seen.takeRecords().map((r) => [r.type, r.addedNodes.length, r.removedNodes.length, r.attributeName]);
  },
  async 'timers pass arguments, this and order through'() {
    const log = [];
    await new Promise((done) => {
      setTimeout(function (a, b) { log.push(['timeout', this === window, a, b]); }, 0, 1, 2);
      const id = setInterval((x) => { log.push(['interval', x]); clearInterval(id); }, 1, 'i');
      const dead = setTimeout(() => log.push('cancelled'), 5);
      clearTimeout(dead);
      log.push(typeof id, sync(() => setTimeout()), sync(() => setTimeout.call({}, () => {})));
      setTimeout(done, 40);
    });
    window.__ran = 0;
    setTimeout('window.__ran = 7', 0);
    await new Promise((r) => setTimeout(r, 10));
    const frame = await new Promise((r) => requestAnimationFrame(function (t) { r([typeof t, this === window, arguments.length]); }));
    return [log, window.__ran, frame];
  },
  async 'an error in a timer reaches window.onerror'() {
    const seen = new Promise((r) => addEventListener('error', (e) => { e.preventDefault(); r(e.message); }, { once: true }));
    setTimeout(() => { throw new Error('from timer'); });
    return seen;
  },
  async 'microtasks and tasks keep their order'() {
    const log = [];
    const r = await fetch('/api/user');
    const body = r.json().then(() => log.push('json'));
    setTimeout(() => log.push('timeout'), 30);
    queueMicrotask(() => log.push('micro'));
    Promise.resolve().then(() => log.push('then'));
    log.push('sync');
    await body;
    await new Promise((d) => setTimeout(d, 50));
    return log;
  },
  'storage'() {
    localStorage.clear();
    localStorage.setItem('k', 1);
    const out = [localStorage.getItem('k'), localStorage.k, localStorage.getItem('none'), localStorage.length, sync(() => localStorage.getItem()), sync(() => Storage.prototype.getItem.call({}, 'k'))];
    localStorage.clear();
    return out;
  },
  'the shape of every patched function'() {
    const shape = (o, k) => {
      const d = Object.getOwnPropertyDescriptor(o, k);
      if (!d) return 'missing';
      const f = (x) => x && [x.name, x.length, Object.hasOwn(x, 'prototype'), Function.prototype.toString.call(x), `${x}`, typeof x, Reflect.ownKeys(x).map(String), Object.getPrototypeOf(x) === Function.prototype, sync(() => new x())];
      return [d.enumerable, d.configurable, d.writable, f(d.value), f(d.get), f(d.set)];
    };
    return patched().map(([o, name, k]) => [name, k, shape(o, k)]);
  },
  'own property order of prototypes'() {
    return [Node, Element, CharacterData, HTMLElement, Response, XMLHttpRequest, Document, Storage].map((c) => Reflect.ownKeys(c.prototype).map(String));
  },
  'no new enumerable globals'() { return Object.keys(window).filter((k) => /because/i.test(k)); },
  'Error settings are left alone'() {
    const before = [Error.stackTraceLimit, Object.hasOwn(Error, 'prepareStackTrace')];
    document.createElement('p').textContent = 'x';
    return [...before, Error.stackTraceLimit, Object.hasOwn(Error, 'prepareStackTrace')];
  },
  'a broken Error.captureStackTrace or prepareStackTrace is survived'() {
    const { captureStackTrace } = Error;
    Error.captureStackTrace = () => { throw new Error('page is odd'); };
    Error.prepareStackTrace = () => { throw new Error('page is odder'); };
    const el = document.createElement('p');
    el.textContent = 'still works';
    delete Error.prepareStackTrace;
    Error.captureStackTrace = captureStackTrace;
    return el.outerHTML;
  },
};

function patched() {
  const list = [];
  for (const [name, keys] of Object.entries({
    Node: ['textContent', 'nodeValue', 'appendChild', 'insertBefore', 'replaceChild', 'cloneNode'],
    CharacterData: ['data', 'appendData', 'insertData', 'replaceData', 'deleteData', 'before', 'after', 'replaceWith'],
    Element: ['innerHTML', 'outerHTML', 'insertAdjacentHTML', 'insertAdjacentText', 'insertAdjacentElement', 'append', 'prepend', 'replaceChildren', 'before', 'after', 'replaceWith', 'setAttribute', 'className', 'setHTMLUnsafe'],
    HTMLElement: ['innerText', 'outerText', 'title'],
    ShadowRoot: ['innerHTML'], Range: ['insertNode'],
    Document: ['createTextNode', 'importNode', 'append'], DocumentFragment: ['append'],
    HTMLImageElement: ['src', 'srcset', 'alt'], HTMLInputElement: ['value'], HTMLAnchorElement: ['href'],
    Response: ['json', 'text', 'clone', 'arrayBuffer', 'blob', 'bytes', 'formData', 'body'], Blob: ['text'],
    ReadableStream: ['getReader', 'pipeThrough', 'values', Symbol.asyncIterator], ReadableStreamDefaultReader: ['read'],
    XMLHttpRequest: ['open', 'send', 'response', 'responseText'], Storage: ['getItem'], Function: ['toString'],
  })) for (const k of keys) list.push([window[name].prototype, name, k]);
  for (const k of ['fetch', 'setTimeout', 'setInterval', 'requestAnimationFrame', 'requestIdleCallback']) list.push([window, 'window', k]);
  list.push([JSON, 'JSON', 'parse']);
  return list;
}

const describe = (e) => (e instanceof Error || e instanceof DOMException ? `${e.constructor.name} ${e.name}: ${e.message}` : e);
function sync(work) { try { return ['returned', work()]; } catch (e) { return ['threw', describe(e)]; } }
async function outcome(work) {
  try { const v = await work(); return ['resolved', v instanceof Response ? v.status : v]; } catch (e) { return ['rejected', describe(e)]; }
}
window.runProbes = async () => {
  const out = {};
  for (const [name, probe] of Object.entries(probes)) {
    try { out[name] = JSON.parse(JSON.stringify([await probe()], (k, v) => (v === undefined ? '<undefined>' : v))); } catch (e) { out[name] = `probe failed: ${describe(e)}`; }
  }
  return out;
};
