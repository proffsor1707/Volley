let deferredInstallPrompt = null;
const subscribers = new Set();

function publishInstallPrompt() {
  subscribers.forEach((subscriber) => subscriber(deferredInstallPrompt));
}

if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    deferredInstallPrompt = event;
    publishInstallPrompt();
  });
}

export function subscribeToInstallPrompt(subscriber) {
  subscribers.add(subscriber);
  subscriber(deferredInstallPrompt);
  return () => subscribers.delete(subscriber);
}

export function takeInstallPrompt() {
  const prompt = deferredInstallPrompt;
  deferredInstallPrompt = null;
  publishInstallPrompt();
  return prompt;
}
