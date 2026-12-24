import { settings } from './settings.js';
document.querySelector('#shop').textContent = (await settings).shopName;
