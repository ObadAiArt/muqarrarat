import {t} from '../strings.js';
import {button, el, get, notice, showDialog, store} from './ui.js';

const appleMobile = /iPhone|iPad|iPod/.test(navigator.userAgent) ||
  (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
const mobile = appleMobile || navigator.userAgentData?.mobile === true || /Android|Mobile/.test(navigator.userAgent);
let promptEvent;
let installAction;
let presented = false;
let installed = false;

export function canShowInstallGuide() {
  const standalone = navigator.standalone || matchMedia('(display-mode: standalone)').matches;
  return mobile && !standalone && !installed;
}

function rememberGuide() {
  presented = true;
  store('install-guide-seen', '1');
}

function markInstalled() {
  installed = true;
  promptEvent = null;
  rememberGuide();
  if (installAction) installAction.hidden = true;
  for (const control of document.querySelectorAll('[data-install-guide]')) control.hidden = true;
}

addEventListener('beforeinstallprompt', event => {
  if (!canShowInstallGuide()) return;
  event.preventDefault();
  promptEvent = event;
  if (installAction) installAction.hidden = false;
});

addEventListener('appinstalled', markInstalled);

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('./sw.js').catch(() => {});
}

function phoneIllustration() {
  return el('figure', {class: 'install-illustration'},
    el('div', {class: 'install-phone', 'aria-hidden': 'true'},
      el('div', {class: 'install-phone-top'}),
      el('div', {class: 'install-phone-grid'}, Array.from({length: 9}, (_, index) =>
        index === 4 ? el('span', {class: 'install-app-feature'},
          el('img', {src: 'assets/icons/icon-192.png', alt: '', width: 52, height: 52}),
          el('span', null, t.brand))
          : el('span', {class: 'install-app-placeholder'}))),
      el('div', {class: 'install-phone-dock'}, Array.from({length: 3}, () =>
        el('span', {class: 'install-app-placeholder'})))),
    el('figcaption', null, t.installIconCaption));
}

export function showInstallGuide() {
  if (!canShowInstallGuide()) return;
  rememberGuide();
  const feedback = notice('');
  const action = button(t.installNow, async () => {
    const event = promptEvent;
    if (!event) return;
    promptEvent = null;
    action.hidden = true;
    try {
      const result = await event.prompt() || await event.userChoice;
      if (result?.outcome === 'accepted') {
        markInstalled();
        if (content.isConnected && dialog.open) dialog.close();
      }
    } catch {
      feedback.textContent = t.installManualPrompt;
    }
  }, 'button primary');
  action.hidden = !promptEvent;
  installAction = action;

  const steps = appleMobile ? t.installAppleSteps : t.installAndroidSteps;
  const content = el('div', {class: 'stack install-guide'},
    el('p', {class: 'muted'}, t.installIntro),
    el('div', {class: 'install-guide-body'}, phoneIllustration(),
      el('div', {class: 'stack-sm'}, el('h3', null, t.installStepsTitle),
        el('ol', {class: 'install-steps'}, steps.map(step => el('li', null, step))),
        appleMobile ? el('p', {class: 'muted small'}, t.installAppleSignIn) : null)),
    feedback, el('div', {class: 'actions'}, action, button(t.installLater, () => dialog.close(), 'button')));
  const dialog = showDialog(t.installTitle, content);
  dialog.addEventListener('close', () => {
    if (installAction === action) installAction = null;
  }, {once: true});
}

export function offerInstallGuide() {
  if (presented || get('install-guide-seen') || document.querySelector('#dialog').open) return;
  showInstallGuide();
}
