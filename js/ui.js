import {API_URL} from '../config.js';
import {t} from '../strings.js';

export const $ = selector => document.querySelector(selector);
export const app = $('#app');
export const top = $('#top');
export const footer = $('#footer');
const dialog = $('#dialog');

export const number = value => String(value).replace(/[0-9]/g, digit => '٠١٢٣٤٥٦٧٨٩'[digit]);
export const digits = value => String(value).replace(/[٠-٩۰-۹]/g, digit => String(digit.charCodeAt(0) & 15));
export const date = value => el('bdi', {dir: 'ltr', class: 'date'}, number(value || ''));
export const uid = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), byte => byte.toString(16).padStart(2, '0')).join('');

export function el(tag, attrs, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs || {})) {
    if (value == null || value === false) continue;
    if (key.startsWith('on')) node.addEventListener(key.slice(2).toLowerCase(), value);
    else if (['value', 'checked', 'disabled', 'selected'].includes(key)) node[key] = value;
    else node.setAttribute(key, value === true ? '' : value);
  }
  for (const child of children.flat(Infinity)) {
    if (child != null && child !== false) node.append(child);
  }
  return node;
}

export const button = (label, handler, className = 'button', attrs = {}) =>
  el('button', {class: className, type: handler ? 'button' : 'submit', onclick: handler, ...attrs}, label);
export const label = (title, control) => el('label', {class: 'field'}, el('span', null, title), control);
export const check = (title, attrs = {}) => el('label', {class: 'check'}, el('input', {type: 'checkbox', ...attrs}), title);
export const input = (attrs = {}) => el('input', attrs);
export const option = (value, title, selected = false) => el('option', {value, selected}, title);
export const badge = (text, groups = []) => text && el('span', {class: 'badge badge-' + Math.max(0, groups.indexOf(text) % 3)}, text);
export const notice = (text, kind = '') => el('p', {class: 'notice ' + kind, role: kind === 'error' ? 'alert' : 'status'}, text);
export const message = error => t.errors[error?.code] || t.errors.server;
export const brand = (href, heading = t.tracker) => el('a', {class: 'brand', href},
  el('img', {src: 'assets/logo.svg', alt: t.brand}), el('span', null, heading));

export function routeFocus(node) {
  node.setAttribute('tabindex', '-1');
  requestAnimationFrame(() => node.focus({preventScroll: true}));
}

export function loading() {
  return el('div', {class: 'skeleton', role: 'status', 'aria-label': t.loading}, el('span'), el('span'), el('span'));
}

export function get(key) {
  try { return localStorage.getItem('jeel:' + key); } catch { return null; }
}

export function store(key, value) {
  try {
    if (value == null) localStorage.removeItem('jeel:' + key);
    else localStorage.setItem('jeel:' + key, value);
    return true;
  } catch { return false; }
}

export function readJson(key) {
  try { return JSON.parse(get(key)); } catch { return null; }
}

let temporaryDevice;
export function deviceId() {
  const existing = get('device');
  if (existing) return existing;
  temporaryDevice ||= uid();
  store('device', temporaryDevice);
  return temporaryDevice;
}

export async function api(action, fields = {}) {
  if (!API_URL) throw Object.assign(new Error('config'), {code: 'config'});
  let result;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 45000);
  try {
    const response = await fetch(API_URL, {
      method: 'POST', credentials: 'omit', headers: {'Content-Type': 'text/plain;charset=utf-8'},
      body: JSON.stringify({action, ...fields}), signal: controller.signal
    });
    if (!response.ok) throw new Error(String(response.status));
    result = await response.json();
  } catch {
    throw Object.assign(new Error('network'), {code: 'network'});
  } finally { clearTimeout(timeout); }
  if (!result.ok) throw Object.assign(new Error(result.error), {
    code: result.error, matchesTwoPartNames: result.matchesTwoPartNames === true
  });
  return result.data;
}

export function showDialog(title, content) {
  if (dialog.open) dialog.close();
  dialog.replaceChildren(el('header', {class: 'dialog-header'},
    el('h2', {id: 'dialog-title'}, title),
    button('×', () => dialog.close(), 'button icon ghost', {'aria-label': t.close})), content);
  dialog.setAttribute('aria-labelledby', 'dialog-title');
  dialog.showModal();
  return dialog;
}

export function confirm(text) {
  return new Promise(resolve => {
    const result = () => resolve(dialog.returnValue === 'yes');
    if (dialog.open) dialog.close();
    dialog.returnValue = '';
    showDialog(t.confirm, el('form', {method: 'dialog', class: 'stack'}, el('p', null, text),
      el('div', {class: 'actions'}, button(t.confirm, null, 'button primary', {value: 'yes'}),
        button(t.cancel, null, 'button ghost', {value: 'no', autofocus: true}))));
    dialog.addEventListener('close', result, {once: true});
  });
}
