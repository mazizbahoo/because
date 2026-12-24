// Fetched while the module loads, before a single line of main.js runs.
export const settings = fetch('./settings.json').then((r) => r.json());
